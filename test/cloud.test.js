import { test } from 'node:test';
import assert from 'node:assert/strict';
import worker, { Office } from '../cloud/worker.js';

const SITE = 'https://bureau.example';
// The computer answers whatever `pc` says.
function cloud({ pc } = {}) {
  const env = { RELAY_KEY: 'secret', PASSWORD: 'Sésame' };
  const sockets = [];
  const memory = new Map();
  const office = new Office({ getWebSockets: () => sockets, storage: { get: async (key) => memory.get(key), put: async (key, value) => { memory.set(key, value); } } }, env);
  const sent = [];
  if (pc) sockets.push({ readyState: 1, send(text) { const message = JSON.parse(text); sent.push(message); if (!message.cancel) queueMicrotask(() => pc(office, message)); } });
  env.OFFICE = { idFromName: () => 'office', get: () => office };
  const call = (path, { method = 'GET', as, body, ...headers } = {}) => worker.fetch(new Request(SITE + path, { method, body, headers: { ...(as && { cookie: as }), ...(method !== 'GET' && { origin: SITE }), ...headers } }), env);
  const login = (password, headers) => call('/login', { method: 'POST', body: JSON.stringify({ password }), ...headers });
  const enter = async () => (await login('sésame')).headers.get('set-cookie').split(';')[0];
  return { call, login, enter, sent, office, env };
}
const frame = (id, text) => { const bytes = new TextEncoder().encode(text); const out = new Uint8Array(bytes.length + 4); new DataView(out.buffer).setUint32(0, id); out.set(bytes, 4); return out.buffer; };
const echo = (office, { id, method, path, body }) => {
  office.webSocketMessage(null, JSON.stringify({ id, status: 200, headers: { 'content-type': 'text/plain' } }));
  office.webSocketMessage(null, frame(id, `${method} ${path} ${body}`));
  office.webSocketMessage(null, JSON.stringify({ id, end: true }));
};

test('nothing reaches the computer without the password', async () => {
  const { call, login, enter, sent, office, env } = cloud({ pc: echo });
  assert.match(await (await call('/', { accept: 'text/html' })).text(), /Mot de passe/);
  assert.equal((await call('/api/events')).status, 401);
  const later = Date.now() + 1e9;
  assert.equal((await office.fetch(new Request(`${SITE}/api/events`))).status, 401);
  for (const forged of ['x', `${later}.`, `${later}.${'0'.repeat(64)}`, 'NaN.NaN']) assert.equal((await call('/api/events', { as: `__Host-session=${forged}` })).status, 401);
  assert.equal((await login('sésame', { origin: 'https://evil.example' })).status, 403);
  assert.equal((await call('/relay', { upgrade: 'websocket', 'sec-websocket-protocol': 'relay, wrong' })).status, 401);
  assert.match((await login('Sésame')).headers.get('set-cookie'), /^__Host-session=.*HttpOnly; Secure; SameSite=Strict/);
  const as = await enter();
  // A session cannot be made to last longer.
  assert.equal((await call('/api/events', { as: as.replace(/=(\d+)/, (_, until) => `=${Number(until) + 1}`) })).status, 401);
  assert.equal((await call('/api/agents', { method: 'POST', as, body: '{}', origin: 'https://evil.example' })).status, 403);
  assert.equal(sent.length, 0);
  assert.equal(await (await call('/api/agents?x=1', { method: 'POST', as, body: '{"a":1}' })).text(), 'POST /api/agents?x=1 {"a":1}');
  env.PASSWORD = 'autre';
  assert.equal((await call('/api/agents', { as })).status, 401, 'a new password signs everyone out');
  delete env.PASSWORD;
  assert.equal((await login('undefined')).status, 401);
  assert.equal(sent.length, 1);
});

test('wrong passwords are limited, by address and overall', async () => {
  const { login } = cloud();
  const at = (ip) => ({ 'cf-connecting-ip': ip });
  for (let i = 0; i < 5; i++) assert.equal((await login('faux', at('1.1.1.1'))).status, 401);
  assert.equal((await login('sésame', at('1.1.1.1'))).status, 429);
  for (let i = 0; i < 8; i++) assert.equal((await login('sésame', at('2.2.2.2'))).status, 200);
  for (let i = 0; i < 25; i++) await login('faux', at(`3.3.3.${i}`));
  assert.equal((await login('sésame', at('4.4.4.4'))).status, 429);
});

test('a lost computer never leaves a page waiting', async () => {
  const { call, enter, sent, office } = cloud({ pc: (_, message) => { if (message.path === '/slow') office.webSocketMessage(null, JSON.stringify({ id: message.id, status: 200, headers: {} })); } });
  const as = await enter();
  const slow = await call('/slow', { as });
  const waiting = call('/never', { as });
  await new Promise((resolve) => setTimeout(resolve, 20));
  office.drop();
  assert.equal((await waiting).status, 503);
  await assert.rejects(slow.text());
  const left = await call('/slow', { as });
  await left.body.cancel();
  assert.equal(sent.at(-1).cancel, true, 'a closed page stops the work on the computer');
});
