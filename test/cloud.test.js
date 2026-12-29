import { test } from 'node:test';
import assert from 'node:assert/strict';
import worker, { Office } from '../cloud/worker.js';

const SITE = 'https://bureau.example';
// DRM knows an administrator ("boss") and a player; the computer answers whatever `pc` says.
function cloud({ pc } = {}) {
  const asked = [];
  const accounts = { boss: 'admin', player: 'user' };
  const env = {
    RELAY_KEY: 'secret',
    DRM: { async fetch(url, { body, headers }) {
      const action = url.split('/').pop();
      asked.push(action);
      const role = accounts[action === 'login' ? JSON.parse(body).name : headers.authorization.slice(7)];
      return role ? Response.json({ role, token: JSON.parse(body).name }) : Response.json({ error: 'Pseudo ou mot de passe incorrect.' }, { status: 401 });
    } },
  };
  const sockets = [];
  const office = new Office({ getWebSockets: () => sockets }, env);
  const sent = [];
  if (pc) sockets.push({ readyState: 1, send(text) { const message = JSON.parse(text); sent.push(message); if (!message.cancel) queueMicrotask(() => pc(office, message)); } });
  env.OFFICE = { idFromName: () => 'office', get: () => office };
  const call = (path, { method = 'GET', as, body, ...headers } = {}) => worker.fetch(new Request(SITE + path, { method, body, headers: { ...(as && { cookie: `__Host-session=${as}` }), ...(method !== 'GET' && { origin: SITE }), ...headers } }), env);
  return { call, asked, sent, office, accounts };
}
const frame = (id, text) => { const bytes = new TextEncoder().encode(text); const out = new Uint8Array(bytes.length + 4); new DataView(out.buffer).setUint32(0, id); out.set(bytes, 4); return out.buffer; };
const echo = (office, { id, method, path, body }) => {
  office.webSocketMessage(null, JSON.stringify({ id, status: 200, headers: { 'content-type': 'text/plain' } }));
  office.webSocketMessage(null, frame(id, `${method} ${path} ${body}`));
  office.webSocketMessage(null, JSON.stringify({ id, end: true }));
};

test('only an administrator of DRM reaches the computer', async () => {
  const { call, asked, sent } = cloud({ pc: echo });
  assert.match(await (await call('/', { accept: 'text/html' })).text(), /Se connecter/);
  assert.equal((await call('/api/events')).status, 401);
  assert.equal((await call('/api/events', { as: 'stranger' })).status, 401);
  assert.equal((await call('/api/events', { as: 'player' })).status, 401);
  const login = (name, headers) => call('/login', { method: 'POST', body: JSON.stringify({ name, pass: 'x' }), ...headers });
  assert.equal((await login('stranger')).status, 401);
  const player = await login('player');
  assert.deepEqual([player.status, player.headers.get('set-cookie')], [403, null]);
  assert.equal(asked.at(-1), 'logout', 'the useless session is closed');
  assert.equal((await login('boss', { origin: 'https://evil.example' })).status, 403);
  assert.match((await login('boss')).headers.get('set-cookie'), /^__Host-session=boss; .*HttpOnly; Secure; SameSite=Strict/);
  assert.equal((await call('/api/agents', { method: 'POST', as: 'boss', body: '{}', origin: 'https://evil.example' })).status, 403);
  assert.equal((await call('/relay', { upgrade: 'websocket', 'sec-websocket-protocol': 'relay, wrong' })).status, 401);
  assert.equal(sent.length, 0);
  assert.equal(await (await call('/api/agents?x=1', { method: 'POST', as: 'boss', body: '{"a":1}' })).text(), 'POST /api/agents?x=1 {"a":1}');
  assert.equal(sent.length, 1);
});

test('a session ends with the sign-out, and a lost computer never leaves a page waiting', async () => {
  const { call, sent, office, accounts } = cloud({ pc: (_, message) => { if (message.path === '/slow') office.webSocketMessage(null, JSON.stringify({ id: message.id, status: 200, headers: {} })); } });
  const slow = await call('/slow', { as: 'boss' });
  const waiting = call('/never', { as: 'boss' });
  await new Promise((resolve) => setTimeout(resolve, 10));
  office.drop();
  assert.equal((await waiting).status, 503);
  await assert.rejects(slow.text());
  const left = await call('/slow', { as: 'boss' });
  await left.body.cancel();
  assert.equal(sent.at(-1).cancel, true, 'a closed page stops the work on the computer');
  delete accounts.boss;
  await call('/logout', { method: 'POST', as: 'boss' });
  assert.equal((await call('/slow', { as: 'boss' })).status, 401);
});
