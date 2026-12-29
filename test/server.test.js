import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { createOffice, parseUsage } from '../server.js';
import { findRepos } from '../repos.js';
import { createMarket } from '../quotes.js';
import { openDemo } from '../demo/office.js';

process.env.FAKE_DELAY = '5';
const claude = path.join(import.meta.dirname, '../demo/fake-claude.js');

async function open(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'office-'));
  const office = createOffice({ dataDir: path.join(dir, 'data'), claude, openDemo });
  await new Promise((resolve) => office.server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${office.server.address().port}`;
  t.after(async () => { await office.close(); fs.rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); });
  const call = async (method, url, body, headers = {}) => {
    const res = await fetch(base + url, { method, headers: { ...(body && { 'content-type': 'application/json' }), ...headers }, body: body && JSON.stringify(body) });
    return { status: res.status, type: res.headers.get('content-type'), data: await res.json().catch(() => null) };
  };
  const reports = async (id, count) => {
    for (let i = 0; i < 200; i++) {
      const { data } = await call('GET', `/api/agents/${id}/reports`);
      if (data.length >= count) return data;
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
    assert.fail(`never reached ${count} reports`);
  };
  await call('POST', '/api/projects', { name: 'Jeu', cwd: dir });
  const hire = async (extra = {}) => (await call('POST', '/api/agents', { name: 'Finn', role: 'Météo', project: 'Jeu', mode: 'acceptEdits', model: '', effort: '', ...extra })).data;
  return { dir, base, call, reports, hire, office };
}

async function officeState(base) {
  const reader = (await fetch(`${base}/events`)).body.pipeThrough(new TextDecoderStream()).getReader();
  const { value } = await reader.read();
  await reader.cancel();
  return JSON.parse(value.split('data: ')[1]);
}

test('the demo and the real office never mix', async (t) => {
  const { base, call, hire } = await open(t);
  const { id } = await hire();
  const demo = await officeState(`${base}/demo/api`);
  assert.equal(demo.agents.length, 12);
  assert.equal(demo.outdated, false);
  assert.equal((await call('GET', '/demo/api/license')).data.organisation, 'Studio de démonstration');
  assert.deepEqual((await officeState(`${base}/api`)).agents.map((a) => a.id), [id]);
  assert.equal((await call('DELETE', `/api/agents/${demo.agents[0].id}`)).status, 404);
  assert.equal((await call('DELETE', `/demo/api/agents/${demo.agents[0].id}`)).status, 200);
  assert.equal((await call('POST', '/demo/api/agents', {}, { origin: 'https://evil.example' })).status, 403);
});

test('the licence shows what is left, without the e-mail address', async (t) => {
  const { call, dir } = await open(t);
  fs.writeFileSync(path.join(dir, 'data', 'offer.json'), '{"label":"x2","until":"2999-01-03"}');
  const { status, data } = await call('GET', '/api/license');
  assert.equal(data.offer.label, 'x2');
  assert.equal(status, 200);
  assert.deepEqual(data.limits.map((l) => [l.name, l.used]), [['Session actuelle', 27], ['Semaine, tous les modèles', 93]]);
  assert.equal(data.limits[1].resetsAt, new Date(2027, 0, 1, 2).toISOString());
  assert.equal(data.plan, 'max');
  assert.doesNotMatch(JSON.stringify(data), /secret@/);
  assert.deepEqual(parseUsage('Current week (Opus): 0% used\nCurrent session: 12% used · resets soon'), [
    { name: 'Semaine, Opus', used: 0, resetsAt: null, resets: '' },
    { name: 'Session actuelle', used: 12, resetsAt: null, resets: 'soon' },
  ]);
  assert.deepEqual(parseUsage('Usage is billed to your API key'), []);
});

test('local repositories come with their folder and address', (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'repos-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const files = {
    'ng/.git/HEAD': '', 'ng/package.json': '{"dependencies":{"@angular/core":"1"}}', 'ng/angular.json': '{"serve":{"options":{"port": 4300}}}',
    'vite/.git/HEAD': '', 'vite/web/package.json': '\uFEFF{"devDependencies":{"vite":"1"}}', 'vite/api/Properties/launchSettings.json': '{"profiles":{"a":{"commandName":"Project","applicationUrl":"http://localhost:1"}}}',
    'net/.git/HEAD': '', 'net/api/Properties/launchSettings.json': '{"profiles":{"iis":{"commandName":"IISExpress"},"https":{"commandName":"Project","applicationUrl":"https://localhost:7272;http://localhost:5132"}}}',
    'plain/.git/HEAD': '', 'plain/package.json': 'not json', 'nogit/package.json': '{"dependencies":{"next":"1"}}',
  };
  for (const [name, content] of Object.entries(files)) {
    fs.mkdirSync(path.join(root, path.dirname(name)), { recursive: true });
    fs.writeFileSync(path.join(root, name), content);
  }
  const found = Object.fromEntries(findRepos(root).map((repo) => [repo.name, repo.url]));
  assert.deepEqual(found, { ng: 'http://localhost:4300', vite: 'http://localhost:5173', net: 'http://localhost:5132', plain: '' });
});

test('an agent works, reports, keeps its session and queues messages', async (t) => {
  const { call, reports, hire, base } = await open(t);
  const { id } = await hire({ task: 'Fais une IMAGE' });
  await call('POST', `/api/agents/${id}/message`, { text: 'é"&|%PATH% suite' });
  const [second, first] = await reports(id, 2);
  assert.equal(first.status, 'done');
  assert.deepEqual(first.files, ['src/level.js']);
  assert.equal(first.images.length, 1);
  assert.match(first.text, /^Je suis Finn.*n° 1/);
  assert.match(second.text, /n° 2/);
  assert.ok(second.text.includes('« é"&|%PATH% suite »'));
  // Two turns of one session: the totals are read, not added up again.
  const { cost, tokens } = (await officeState(`${base}/api`)).agents.find((a) => a.id === id);
  assert.equal(cost, 0.04);
  assert.deepEqual(tokens, { input: 2000, cached: 10000, output: 600 });
  const image = await fetch(`${base}/api/agents/${id}/images/${first.id}/0`);
  assert.equal(image.headers.get('content-type'), 'image/png');
  assert.equal((await fetch(`${base}/api/agents/${id}/images/${first.id}/9`)).status, 404);
});

test('denied tools, failures and interruptions get their own status', async (t) => {
  const { call, reports, hire } = await open(t);
  const { id } = await hire({ task: 'BLOQUE' });
  assert.deepEqual((await reports(id, 1))[0].denied, ['Bash npm publish']);
  assert.equal((await call('POST', `/api/agents/${id}/mode`, { mode: 'auto' })).status, 200);
  assert.equal((await call('POST', `/api/agents/${id}/mode`, { mode: 'bypassPermissions' })).status, 400);
  await call('POST', `/api/agents/${id}/message`, { text: 'ERREUR' });
  assert.equal((await reports(id, 2))[0].status, 'error');
  assert.equal((await call('POST', `/api/agents/${id}/effort`, { effort: 'énorme' })).status, 400);
  assert.equal((await call('POST', `/api/agents/${id}/effort`, { effort: 'xhigh' })).status, 200);
  await call('POST', `/api/agents/${id}/message`, { text: 'ok' });
  assert.match((await reports(id, 3))[0].text, /effort xhigh/);
  await call('POST', `/api/agents/${id}/message`, { text: 'LONG' });
  await call('POST', `/api/agents/${id}/message`, { text: 'jamais lancé' });
  await call('POST', `/api/agents/${id}/stop`, {});
  assert.equal((await reports(id, 4))[0].status, 'stopped');
  assert.equal((await call('GET', `/api/agents/${id}/reports`)).data.length, 4);
  assert.equal((await call('DELETE', `/api/agents/${id}`)).status, 200);
  assert.equal((await call('GET', `/api/agents/${id}/reports`)).status, 404);
});

test('other sites, bad input and paths outside public are refused', async (t) => {
  const { call, base, dir } = await open(t);
  const agent = { name: 'X', role: 'Y', project: 'Jeu', mode: 'acceptEdits', model: '', effort: '' };
  assert.equal((await call('POST', '/api/agents', agent, { origin: 'https://evil.example' })).status, 403);
  const rebound = await new Promise((resolve) => http.get(`${base}/api/events`, { headers: { host: 'evil.example' } }, (res) => { res.resume(); resolve(res.statusCode); }));
  assert.equal(rebound, 403);
  assert.equal((await fetch(`${base}/api/agents`, { method: 'POST', body: JSON.stringify(agent) })).status, 415);
  assert.equal((await call('POST', '/api/agents', { ...agent, mode: 'bypassPermissions' })).status, 400);
  assert.equal((await call('POST', '/api/agents', { ...agent, model: '--help' })).status, 400);
  assert.equal((await call('POST', '/api/agents', { ...agent, effort: '--help' })).status, 400);
  assert.equal((await call('POST', '/api/projects', { name: 'Z', cwd: 'relatif' })).status, 400);
  assert.equal((await call('POST', '/api/projects', { name: 'Z', cwd: dir, url: 'javascript:alert(1)' })).status, 400);
  assert.match(await (await fetch(base)).text(), /Bureau des agents/);
  assert.equal((await fetch(`${base}/main.js`)).headers.get('content-type'), 'text/javascript');
  assert.equal((await fetch(`${base}/three/build/three.module.js`)).status, 200);
  assert.equal((await fetch(`${base}/..%2fserver.js`)).status, 404);
  assert.equal((await fetch(`${base}/three/..%2f..%2fserver.js`)).status, 404);
  assert.equal((await fetch(`${base}/%`)).status, 400);
});

test('agents survive a restart and a missing CLI is reported', async (t) => {
  const { dir, hire, reports } = await open(t);
  const { id } = await hire({ task: 'ok' });
  await reports(id, 1);
  const again = createOffice({ dataDir: path.join(dir, 'data'), claude: 'no-such-claude-binary' });
  await new Promise((resolve) => again.server.listen(0, '127.0.0.1', resolve));
  t.after(() => again.close());
  const url = `http://127.0.0.1:${again.server.address().port}/api/agents/${id}`;
  await fetch(`${url}/message`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{"text":"coucou"}' });
  await new Promise((resolve) => setTimeout(resolve, 300));
  const list = await (await fetch(`${url}/reports`)).json();
  assert.equal(list.length, 2);
  assert.equal(list[0].status, 'error');
  assert.match(list[0].text, /Impossible de lancer/);
});

test('stock prices: one bad symbol never hides the others', async () => {
  const now = Math.floor(Date.now() / 1000);
  const asked = [];
  const market = createMarket(async (url) => {
    asked.push(url);
    if (url.includes('NOPE')) throw Object.assign(new Error('Valeur introuvable'), { status: 404 });
    if (url.includes('search')) return { quotes: [{ symbol: 'MC.PA', longname: 'LVMH', exchDisp: 'Paris' }, { symbol: '../etc' }] };
    const hours = { start: now - 3600, end: now + 3600 };
    return { chart: { result: [{ meta: { symbol: 'ANT', longName: 'Anthropic, PBC', instrumentType: 'EQUITY', currency: 'USD', regularMarketPrice: 110, regularMarketTime: url.includes('OLD') ? now - 90000 : now, chartPreviousClose: 100, currentTradingPeriod: { regular: hours }, tradingPeriods: [[hours]] }, timestamp: [now - 120, now - 60, now], indicators: { quote: [{ close: [101, null, 110] }] } }] } };
  });
  const [good, bad, closed] = await market.quotes('ANT,NOPE,OLD', '1d');
  assert.deepEqual([good.price, good.base, good.open, good.points.length], [110, 100, true, 2]);
  assert.equal(bad.error, 'Valeur introuvable');
  assert.equal(closed.open, false);
  await market.quotes('ANT', '1d');
  assert.equal(asked.length, 3, 'the second reading comes from the cache');
  assert.throws(() => market.quotes('ANT/../../x', '1d'), { status: 400 });
  assert.throws(() => market.quotes('ANT', 'constructor'), { status: 400 });
  assert.throws(() => market.quotes(null, '1d'), { status: 400 });
  assert.deepEqual(await market.search('lvmh'), [{ symbol: 'MC.PA', name: 'LVMH', exchange: 'Paris' }]);
  await assert.rejects(market.search(' '), { status: 400 });
});
