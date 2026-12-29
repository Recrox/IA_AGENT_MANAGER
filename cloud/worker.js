// The office on the Internet. The agents stay on the owner's computer, which opens a WebSocket to this Worker
// (relay.js): each request of a signed-in browser goes down that socket, and the answer comes back up.
// Whoever gets in can run programs on that computer, so only an administrator of DRM is let through.
import { LOGIN, OFFLINE } from './pages.js';

const COOKIE = '__Host-session';
const MONTH = 30 * 24 * 3600;
const MAX_BODY = 200_000;
const SAFE = {
  'strict-transport-security': 'max-age=31536000', 'referrer-policy': 'no-referrer', 'x-robots-tag': 'noindex', 'x-content-type-options': 'nosniff', 'cache-control': 'no-store',
};
const PAGE = "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; img-src data:; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'";

const json = (status, data, headers) => Response.json(data, { status, headers: { ...SAFE, ...headers } });
const html = (status, page, headers) => new Response(page, { status, headers: { ...SAFE, 'content-type': 'text/html; charset=utf-8', 'content-security-policy': PAGE, ...headers } });
const wantsPage = (request) => (request.headers.get('accept') ?? '').includes('text/html');
const cookie = (value, age) => ({ 'set-cookie': `${COOKIE}=${encodeURIComponent(value)}; Path=/; Max-Age=${age}; HttpOnly; Secure; SameSite=Strict` });
const signIn = (request, headers) => (wantsPage(request) ? html(401, LOGIN, headers) : json(401, { error: 'Connexion expirée, rechargez la page.' }, headers));

function tokenOf(request) {
  const found = (request.headers.get('cookie') ?? '').split(/; */).find((part) => part.startsWith(`${COOKIE}=`));
  try { return found ? decodeURIComponent(found.slice(COOKIE.length + 1)) : ''; } catch { return ''; }
}
async function digest(value) {
  return [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value)))].join();
}
async function drm(env, action, body, token, ip = '') {
  const response = await env.DRM.fetch(`https://drm/auth/${action}`, {
    method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json', authorization: `Bearer ${token}`, 'cf-connecting-ip': ip },
  });
  return { status: response.status, data: await response.json() };
}

async function login(request, env) {
  const { name, pass } = await request.json().catch(() => null) ?? {};
  let answer;
  // DRM limits the attempts, by address and by name.
  try { answer = await drm(env, 'login', { name, pass }, '', request.headers.get('cf-connecting-ip') ?? ''); } catch { return json(502, { error: 'Le serveur de DRM ne répond pas.' }); }
  const { status, data } = answer;
  if (status !== 200) return json(status, { error: data.error ?? 'Connexion refusée.' });
  if (data.role !== 'admin') {
    await drm(env, 'logout', {}, data.token).catch(() => {});
    return json(403, { error: "Ce bureau est réservé à l'administrateur de DRM." });
  }
  return json(200, { ok: true }, cookie(data.token, MONTH));
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const office = () => env.OFFICE.get(env.OFFICE.idFromName('office'));
    if (url.pathname === '/relay') {
      const key = (request.headers.get('sec-websocket-protocol') ?? '').split(/, */)[1];
      if (request.headers.get('upgrade') !== 'websocket' || !env.RELAY_KEY || !key || await digest(key) !== await digest(env.RELAY_KEY)) return json(401, { error: 'Clé refusée.' });
      return office().fetch(request);
    }
    if (url.protocol === 'http:' && url.hostname !== 'localhost') return Response.redirect(`https://${url.host}${url.pathname}`, 301);
    if (request.method !== 'GET' && request.headers.get('origin') !== url.origin) return json(403, { error: 'Origine refusée' });
    if (url.pathname === '/login' && request.method === 'POST') return login(request, env);
    return tokenOf(request) ? office().fetch(request) : signIn(request);
  },
};

// One instance for everyone: it holds the socket of the computer and the answers under way.
export class Office {
  constructor(ctx, env) {
    this.ctx = ctx;
    this.env = env;
    this.sessions = new Map();
    this.pending = new Map();
    // Answered without waking this object up, so an idle night costs nothing.
    if (globalThis.WebSocketRequestResponsePair) ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'));
  }

  async fetch(request) {
    const { pathname } = new URL(request.url);
    if (pathname === '/relay') return this.attach();
    const token = tokenOf(request);
    if (pathname === '/logout' && request.method === 'POST') {
      this.sessions.delete(token);
      await drm(this.env, 'logout', {}, token).catch(() => {});
      return json(200, {}, cookie('', 0));
    }
    try { if (!await this.isAdmin(token)) return signIn(request, cookie('', 0)); } catch { return json(502, { error: 'Le serveur de DRM ne répond pas.' }); }
    return this.forward(request);
  }

  // Asked again every five minutes: a banned or signed-out account does not stay in longer.
  async isAdmin(token) {
    if (this.sessions.get(token) > Date.now()) return true;
    this.sessions.delete(token);
    const { status, data } = await drm(this.env, 'me', {}, token);
    if (status >= 500) throw new Error('DRM');
    if (status !== 200 || data.role !== 'admin') return false;
    this.sessions.set(token, Date.now() + 300_000);
    return true;
  }

  attach() {
    for (const old of this.ctx.getWebSockets()) old.close(4000, 'replaced');
    this.drop();
    const [client, server] = Object.values(new WebSocketPair());
    this.ctx.acceptWebSocket(server);
    return new Response(null, { status: 101, webSocket: client, headers: { 'sec-websocket-protocol': 'relay' } });
  }

  offline(request) {
    if (wantsPage(request)) return html(503, OFFLINE);
    // An event stream that ends is reopened by the browser, one that fails is not.
    if ((request.headers.get('accept') ?? '').includes('event-stream')) return new Response('retry: 5000\n\n', { headers: { ...SAFE, 'content-type': 'text/event-stream' } });
    return json(503, { error: "Le PC des agents n'est pas relié : lancez « npm start » dessus." });
  }

  async forward(request) {
    const socket = this.ctx.getWebSockets().find((one) => one.readyState === 1);
    if (!socket) return this.offline(request);
    const url = new URL(request.url);
    const body = request.method === 'GET' ? '' : await request.text();
    if (body.length > MAX_BODY) return json(413, { error: 'Requête trop grande' });
    const id = crypto.getRandomValues(new Uint32Array(1))[0];
    return new Promise((resolve) => {
      const entry = { socket, timer: setTimeout(() => { this.pending.delete(id); this.tell(socket, { id, cancel: true }); resolve(json(504, { error: 'Le PC des agents met trop de temps à répondre.' })); }, 45_000) };
      entry.stream = new ReadableStream({
        start: (controller) => { entry.controller = controller; },
        cancel: () => { this.pending.delete(id); this.tell(socket, { id, cancel: true }); },
      });
      entry.answer = (response) => { clearTimeout(entry.timer); entry.answered = true; resolve(response); };
      entry.offline = () => this.offline(request);
      this.pending.set(id, entry);
      this.tell(socket, { id, method: request.method, path: url.pathname + url.search, type: request.headers.get('content-type') ?? '', body });
    });
  }

  tell(socket, message) {
    try { socket.send(JSON.stringify(message)); } catch { /* the close handler answers */ }
  }

  webSocketMessage(socket, message) {
    if (typeof message !== 'string') {
      const id = new DataView(message).getUint32(0);
      const entry = this.pending.get(id);
      // Nobody is waiting any more, for instance after an update of this Worker.
      if (!entry) return this.tell(socket, { id, cancel: true });
      return entry.controller.enqueue(new Uint8Array(message, 4));
    }
    const { id, status, headers, end } = JSON.parse(message);
    const entry = this.pending.get(id);
    if (!entry) return;
    if (status) return entry.answer(new Response(entry.stream, { status, headers: { ...SAFE, ...headers } }));
    this.pending.delete(id);
    if (end) return entry.controller.close();
    this.fail(entry);
  }

  fail(entry) {
    if (entry.answered) entry.controller.error(new Error('Le PC des agents ne répond plus'));
    else entry.answer(entry.offline());
  }

  drop(socket) {
    for (const [id, entry] of this.pending) {
      if (socket && entry.socket !== socket) continue;
      this.pending.delete(id);
      this.fail(entry);
    }
  }
  webSocketClose(socket) { this.drop(socket); }
  webSocketError(socket) { this.drop(socket); }
}
