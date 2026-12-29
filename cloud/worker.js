// The office on the Internet. The agents stay on the owner's computer, which opens a WebSocket to this Worker
// (relay.js): each request of a signed-in browser goes down that socket, and the answer comes back up.
// Whoever gets in can run programs on that computer: the password is the only door.
import { LOGIN, OFFLINE } from './pages.js';

const COOKIE = '__Host-session';
const MONTH = 30 * 24 * 3600;
const MAX_BODY = 200_000;
const HOUR = 3_600_000;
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
const sameText = (value) => value.trim().toLowerCase();
// A session is an expiry date signed with both secrets: changing the password signs everyone out.
async function sign(env, until) {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(`${env.RELAY_KEY}\n${sameText(env.PASSWORD)}`), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const mark = new Uint8Array(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(String(until))));
  return `${until}.${[...mark].map((byte) => byte.toString(16).padStart(2, '0')).join('')}`;
}
async function signedIn(request, env) {
  const token = tokenOf(request);
  const until = Number(token.split('.')[0]);
  return Boolean(env.PASSWORD && env.RELAY_KEY) && until > Date.now() && await digest(token) === await digest(await sign(env, until));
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
    if (url.pathname === '/login' && request.method === 'POST') return office().fetch(request);
    if (url.pathname === '/logout' && request.method === 'POST') return json(200, {}, cookie('', 0));
    return await signedIn(request, env) ? office().fetch(request) : signIn(request);
  },
};

// One instance for everyone: it holds the socket of the computer and the answers under way.
export class Office {
  constructor(ctx, env) {
    this.ctx = ctx;
    this.env = env;
    this.pending = new Map();
    // Answered without waking this object up, so an idle night costs nothing.
    if (globalThis.WebSocketRequestResponsePair) ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'));
  }

  async fetch(request) {
    const { pathname } = new URL(request.url);
    if (pathname === '/relay') return this.attach();
    if (pathname === '/login') return this.login(request);
    // Checked here too: during a deployment, an older entrance can talk to this newer object.
    return await signedIn(request, this.env) ? this.forward(request) : signIn(request);
  }

  // At most 5 wrong passwords an hour from one address, and 30 from everyone: a short password cannot be guessed by trying.
  async login(request) {
    const { password } = await request.json().catch(() => null) ?? {};
    const { storage } = this.ctx;
    const ip = request.headers.get('cf-connecting-ip') ?? '';
    const failures = (await storage.get('failures') ?? []).filter(({ at }) => at > Date.now() - HOUR);
    if (failures.length >= 30 || failures.filter((one) => one.ip === ip).length >= 5) return json(429, { error: "Trop d'essais : réessayez dans une heure." });
    // Counted before the check, so that attempts sent together are all counted.
    await storage.put('failures', [...failures, { ip, at: Date.now() }]);
    if (!this.env.PASSWORD || !this.env.RELAY_KEY || typeof password !== 'string' || await digest(sameText(password)) !== await digest(sameText(this.env.PASSWORD))) return json(401, { error: 'Mot de passe incorrect.' });
    await storage.put('failures', failures);
    return json(200, { ok: true }, cookie(await sign(this.env, Date.now() + MONTH * 1000), MONTH));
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
