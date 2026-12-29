import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { spawn, spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { findRepos } from './repos.js';
import { createMarket } from './quotes.js';
import { goOnline } from './relay.js';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const DESKS = 24; // same as the layout in public/office.js
const MAX_REPORTS = 50;
const MODES = ['acceptEdits', 'auto', 'plan'];
const MODELS = ['', 'claude-opus-5-6', 'claude-fable-5-2', 'claude-sonnet-5-6', 'claude-haiku-5-5'];
const EFFORTS = ['', 'low', 'medium', 'high', 'xhigh', 'max'];
const COLORS = ['#5fd9cb', '#4fb6e8', '#f2a14a', '#e87a6a', '#b6d158', '#e8c94f'];
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.gif': 'image/gif',
};
const IMAGE = /\.(png|jpe?g|webp|gif)$/i;

// The page is kept in memory from the start, so it always matches this program, even once the files are updated.
const PUBLIC = path.join(ROOT, 'public');
const page = new Map(fs.readdirSync(PUBLIC).map((name) => [`/${name}`, fs.readFileSync(path.join(PUBLIC, name))]));
const codeDate = () => Math.max(...[fileURLToPath(import.meta.url), ...fs.readdirSync(PUBLIC).map((name) => path.join(PUBLIC, name))].map((file) => fs.statSync(file).mtimeMs));
const startedWith = codeDate();

class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

function findClaude() {
  if (process.env.CLAUDE_BIN) return process.env.CLAUDE_BIN;
  const local = path.join(os.homedir(), '.local', 'bin', process.platform === 'win32' ? 'claude.exe' : 'claude');
  return fs.existsSync(local) ? local : 'claude';
}

// shortcut: images are matched by modification date, so two agents sharing a folder can both claim one; use a worktree per agent if that matters.
function newImages(root, since) {
  const found = [];
  const pending = [[root, 0]];
  let seen = 0;
  while (pending.length && seen < 5000 && found.length < 12) {
    const [dir, depth] = pending.shift();
    let entries;
    try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { continue; }
    for (const entry of entries) {
      seen++;
      const file = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        if (depth < 4 && entry.name !== 'node_modules' && !entry.name.startsWith('.')) pending.push([file, depth + 1]);
      } else if (entry.isFile() && IMAGE.test(entry.name)) {
        try { if (fs.statSync(file).mtimeMs >= since) found.push(path.relative(root, file)); } catch { /* deleted meanwhile */ }
      }
    }
  }
  return found.slice(0, 12);
}

const text = (value, name, max) => {
  if (typeof value !== 'string' || !value.trim()) throw new HttpError(400, `${name} est obligatoire`);
  if (value.length > max) throw new HttpError(400, `${name} : ${max} caractères maximum`);
  return value.trim();
};

function describeTool({ name, input = {} }) {
  const target = input.file_path ?? input.command ?? input.pattern ?? input.url ?? input.query ?? input.description ?? '';
  return `${name} ${String(target).replace(/\s+/g, ' ')}`.trim().slice(0, 160);
}

function launch(claude, args, cwd) {
  // Set by a parent Claude Code session; agents must start as independent ones.
  const { CLAUDECODE, CLAUDE_CODE_ENTRYPOINT, ...env } = process.env;
  const script = claude.endsWith('.js');
  return spawn(script ? process.execPath : claude, script ? [claude, ...args] : args, {
    cwd, env, windowsHide: true, detached: process.platform !== 'win32',
  });
}

// "Dec 29, 5:40pm" or "Jan 1, 2027, 2am", in this machine's time zone. Null when the wording is unknown.
function resetDate(value) {
  const match = /^(\w{3} \d+)(?:, (\d{4}))?, (\d+)(?::(\d+))?(am|pm)$/.exec(value ?? '');
  if (!match) return null;
  const [, day, year, hour, minute = '0', half] = match;
  const date = new Date(`${day}, ${year ?? new Date().getFullYear()}`);
  date.setHours((hour % 12) + (half === 'pm' ? 12 : 0), minute);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

export function parseUsage(output) {
  const limits = [];
  for (const line of output.split(/\r?\n/)) {
    const match = /^Current (session|week)(?: \((.+?)\))?: (\d+(?:\.\d+)?)% used(?:.*?resets (.+?)(?: \([^)]*\))?)?$/.exec(line.trim());
    if (!match) continue;
    const [, kind, scope, used, resets] = match;
    limits.push({
      name: kind === 'session' ? 'Session actuelle' : !scope || scope === 'all models' ? 'Semaine, tous les modèles' : `Semaine, ${scope}`,
      used: Number(used), resetsAt: resetDate(resets), resets: resets ?? '',
    });
  }
  return limits;
}

// Shared by the real office and the demo, so prices are read once.
const sharedMarket = createMarket();

export function createOffice({ dataDir = path.join(ROOT, 'data'), claude = findClaude(), base = '/api', openDemo, reposDir, market = sharedMarket } = {}) {
  const stateFile = path.join(dataDir, 'state.json');
  const state = { projects: [], agents: [] };
  const running = new Map();
  const clients = new Set();
  let demo = null;

  if (fs.existsSync(stateFile)) Object.assign(state, JSON.parse(fs.readFileSync(stateFile, 'utf8')));
  for (const agent of state.agents) {
    agent.queue = [];
    if (agent.status === 'working') agent.status = 'stopped';
    agent.totals ??= {};
    agent.effort ??= '';
    delete agent.cost;
  }

  function save() {
    fs.mkdirSync(dataDir, { recursive: true });
    fs.writeFileSync(`${stateFile}.tmp`, JSON.stringify(state));
    fs.renameSync(`${stateFile}.tmp`, stateFile);
  }

  function view({ reports, queue, sessionId, totals, ...agent }) {
    const sum = (key) => Object.values(totals).reduce((total, session) => total + session[key], 0);
    const withImage = reports.find((r) => r.images.length);
    const last = reports[0];
    return {
      ...agent,
      queued: queue.length,
      cost: sum('cost'),
      tokens: { input: sum('input'), cached: sum('cached'), output: sum('output') },
      reportCount: reports.length,
      last: last && { text: last.text.slice(0, 400), date: last.date, status: last.status, denied: last.denied },
      image: withImage && `${base}/agents/${agent.id}/images/${withImage.id}/0`,
    };
  }

  const emit = (type, data) => {
    for (const res of clients) res.write(`event: ${type}\ndata: ${JSON.stringify(data)}\n\n`);
  };
  // Keeps quiet connections from being cut on the way.
  const heartbeat = setInterval(() => { for (const res of clients) res.write(':\n\n'); }, 25_000).unref();
  const changed = (agent) => emit('agent', view(agent));

  function finish(agent, turn, status, body) {
    if (running.get(agent.id) !== turn) return;
    running.delete(agent.id);
    if (!state.agents.includes(agent)) return;
    const { cwd } = state.projects.find((p) => p.name === agent.project);
    agent.status = status;
    agent.activity = '';
    agent.reports.unshift({
      id: randomUUID(), date: new Date().toISOString(), task: turn.task, text: body || '(aucun texte)', status,
      seconds: Math.round((Date.now() - turn.started) / 1000),
      files: [...turn.files], denied: turn.denied, images: newImages(cwd, turn.started),
    });
    agent.reports.length = Math.min(agent.reports.length, MAX_REPORTS);
    save();
    changed(agent);
    next(agent);
  }

  function onEvent(agent, turn, event) {
    if (event.session_id) agent.sessionId = event.session_id;
    if (event.type === 'assistant') {
      for (const block of event.message?.content ?? []) {
        if (block.type === 'text' && block.text.trim()) agent.activity = turn.lastText = block.text.trim().slice(0, 400);
        if (block.type === 'tool_use') {
          agent.activity = describeTool(block);
          if (/^(Edit|Write|NotebookEdit)$/.test(block.name)) turn.files.add(block.input.file_path ?? block.input.notebook_path);
        }
      }
      changed(agent);
    } else if (event.type === 'result') {
      // Claude Code reports totals for the whole session, earlier turns included.
      const models = Object.values(event.modelUsage ?? {});
      const sum = (key) => models.reduce((total, model) => total + (model[key] ?? 0), 0);
      agent.totals[agent.sessionId] = {
        cost: event.total_cost_usd ?? 0, input: sum('inputTokens') + sum('cacheCreationInputTokens'), cached: sum('cacheReadInputTokens'), output: sum('outputTokens'),
      };
      turn.denied = [...new Set((event.permission_denials ?? []).map((d) => describeTool({ name: d.tool_name, input: d.tool_input })))];
      turn.result = {
        status: event.is_error ? 'error' : turn.denied.length ? 'blocked' : 'done',
        body: event.result ?? event.errors?.join('\n') ?? event.subtype,
      };
    }
  }

  function next(agent) {
    if (running.has(agent.id) || !agent.queue.length) return;
    const task = agent.queue.shift();
    const { cwd } = state.projects.find((p) => p.name === agent.project);
    const turn = { task, started: Date.now(), files: new Set(), denied: [] };
    const args = [
      '-p', '--output-format', 'stream-json', '--verbose', '--permission-mode', agent.mode,
      '--append-system-prompt',
      `Tu es ${agent.name}, dans l'équipe du projet ${agent.project}. Ton rôle : ${agent.role}. Termine chaque tour par un compte rendu court : une première phrase qui résume, puis les détails utiles.`,
    ];
    if (agent.model) args.push('--model', agent.model);
    if (agent.effort) args.push('--effort', agent.effort);
    if (agent.sessionId) args.push('--resume', agent.sessionId);
    const child = launch(claude, args, cwd);
    turn.child = child;
    running.set(agent.id, turn);
    Object.assign(agent, { status: 'working', task, activity: 'Se met au travail', startedAt: turn.started });
    save();
    changed(agent);

    let buffer = '';
    let stderr = '';
    child.stdout.setEncoding('utf8').on('data', (chunk) => {
      buffer += chunk;
      const lines = buffer.split('\n');
      buffer = lines.pop();
      for (const line of lines) {
        let event;
        try { event = JSON.parse(line); } catch { continue; }
        if (running.get(agent.id) === turn) onEvent(agent, turn, event);
      }
    });
    child.stderr.setEncoding('utf8').on('data', (chunk) => { stderr = (stderr + chunk).slice(-2000); });
    child.on('error', (error) => finish(agent, turn, 'error', `Impossible de lancer Claude Code (${claude}) : ${error.message}`));
    child.on('close', (code) => {
      if (turn.stopped) return finish(agent, turn, 'stopped', turn.lastText || 'Interrompu par le patron.');
      const body = turn.result?.body || stderr.trim() || `Claude Code s'est arrêté (code ${code}).`;
      if (/No conversation found/i.test(body + stderr)) agent.sessionId = null;
      finish(agent, turn, turn.result?.status ?? 'error', body);
    });
    child.stdin.on('error', () => { /* the close handler reports the failure */ });
    child.stdin.end(task);
  }

  function kill(turn) {
    turn.stopped = true;
    if (!turn.child.pid) return;
    if (process.platform === 'win32') spawnSync('taskkill', ['/pid', String(turn.child.pid), '/T', '/F'], { windowsHide: true });
    else try { process.kill(-turn.child.pid, 'SIGTERM'); } catch { /* already gone */ }
  }

  function ask(args, input = '') {
    return new Promise((resolve, reject) => {
      const child = launch(claude, args, os.tmpdir());
      const timer = setTimeout(() => kill({ child }), 20_000);
      let output = '';
      child.stdout.setEncoding('utf8').on('data', (chunk) => { output += chunk; });
      child.stderr.resume();
      child.on('error', (error) => { clearTimeout(timer); reject(new HttpError(502, `Impossible de lancer Claude Code : ${error.message}`)); });
      child.on('close', () => { clearTimeout(timer); resolve(output); });
      child.stdin.on('error', () => { /* the close handler answers */ });
      child.stdin.end(input);
    });
  }

  // Claude Code does not report temporary offers, so the user can note one: data/offer.json, { "label": "x2", "until": "2027-01-03" }.
  function readOffer() {
    try {
      const { label, until } = JSON.parse(fs.readFileSync(path.join(dataDir, 'offer.json'), 'utf8'));
      const end = new Date(`${until}T23:59:59`);
      return typeof label === 'string' && end > new Date() ? { label: label.slice(0, 12), until: end.toISOString() } : null;
    } catch { return null; }
  }

  // Both commands are answered by Claude Code itself: they use no tokens.
  async function readLicense() {
    const [status, usage] = await Promise.all([ask(['auth', 'status', '--json']), ask(['-p', '--no-session-persistence'], '/usage')]);
    let account;
    try { account = JSON.parse(status); } catch { throw new HttpError(502, "Claude Code n'a pas donné l'état du compte"); }
    // The e-mail address and internal identifiers stay out of the page: this room can end up on a stream.
    return {
      date: new Date().toISOString(), loggedIn: account.loggedIn === true, plan: account.subscriptionType ?? '', method: account.authMethod ?? '',
      organisation: account.orgName ?? '', loginExpiresAt: account.loginExpiresAt ?? null, limits: parseUsage(usage), offer: readOffer(), details: usage.trim(),
    };
  }
  let license = null;
  function getLicense() {
    if (!license || Date.now() - license.at > 10_000) {
      license = { at: Date.now(), result: readLicense() };
      license.result.catch(() => { license = null; });
    }
    return license.result;
  }

  const getAgent = (id) => {
    const agent = state.agents.find((a) => a.id === id);
    if (!agent) throw new HttpError(404, 'Agent introuvable');
    return agent;
  };

  function assign(agent, message) {
    if (agent.queue.length >= 20) throw new HttpError(409, `${agent.name} a déjà 20 consignes en attente`);
    agent.queue.push(message);
    if (running.has(agent.id)) changed(agent);
    next(agent);
  }

  function saveProject(body) {
    const name = text(body.name, 'Le nom du projet', 40);
    const cwd = path.normalize(text(body.cwd, 'Le dossier', 500));
    if (!path.isAbsolute(cwd) || !fs.statSync(cwd, { throwIfNoEntry: false })?.isDirectory()) {
      throw new HttpError(400, `Dossier introuvable : ${cwd} (il faut un chemin absolu existant)`);
    }
    const url = body.url ? text(body.url, "L'URL", 500) : '';
    if (url && !/^https?:\/\//i.test(url)) throw new HttpError(400, "L'URL doit commencer par http:// ou https://");
    let project = state.projects.find((p) => p.name === name);
    if (project) Object.assign(project, { cwd, url });
    else state.projects.push(project = { name, cwd, url, color: COLORS[state.projects.length % COLORS.length] });
    save();
    emit('project', project);
    return project;
  }

  function hire(body) {
    const taken = new Set(state.agents.map((a) => a.desk));
    const free = [...Array(DESKS).keys()].filter((d) => !taken.has(d));
    if (!free.length) throw new HttpError(409, 'Tous les postes sont occupés');
    const name = text(body.name, 'Le nom', 20);
    const role = text(body.role, 'Le rôle', 60);
    const task = body.task?.trim() ? text(body.task, 'La consigne', 20000) : '';
    if (!state.projects.some((p) => p.name === body.project)) throw new HttpError(400, 'Projet inconnu');
    if (!MODES.includes(body.mode)) throw new HttpError(400, 'Mode inconnu');
    if (!MODELS.includes(body.model)) throw new HttpError(400, 'Modèle inconnu');
    if (!EFFORTS.includes(body.effort)) throw new HttpError(400, 'Effort inconnu');
    const agent = {
      id: randomUUID(), name, role, project: body.project, mode: body.mode, model: body.model, effort: body.effort,
      desk: free.includes(body.desk) ? body.desk : free[0],
      status: 'idle', activity: '', task: '', totals: {}, sessionId: null, queue: [], reports: [],
    };
    state.agents.push(agent);
    save();
    changed(agent);
    if (task) assign(agent, task);
    return view(agent);
  }

  function fire(agent) {
    state.agents.splice(state.agents.indexOf(agent), 1);
    const turn = running.get(agent.id);
    if (turn) kill(turn);
    save();
    emit('fired', { id: agent.id });
  }

  async function readJson(req) {
    if (!/^application\/json\b/.test(req.headers['content-type'] ?? '')) throw new HttpError(415, 'JSON attendu');
    let size = 0;
    const chunks = [];
    for await (const chunk of req) {
      if ((size += chunk.length) > 100_000) throw new HttpError(413, 'Requête trop grande');
      chunks.push(chunk);
    }
    let body;
    try { body = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}'); } catch { throw new HttpError(400, 'JSON invalide'); }
    if (!body || typeof body !== 'object') throw new HttpError(400, 'JSON invalide');
    return body;
  }

  const headers = (file) => ({
    'content-type': TYPES[path.extname(file).toLowerCase()] ?? 'application/octet-stream',
    'cache-control': 'no-cache', 'x-content-type-options': 'nosniff',
    'content-security-policy': "frame-ancestors 'none'",
  });
  function sendFile(res, file) {
    const stream = fs.createReadStream(file);
    stream.on('open', () => res.writeHead(200, headers(file)));
    stream.on('error', () => { if (!res.headersSent) res.writeHead(404); res.end(); });
    stream.pipe(res);
  }

  function sendStatic(res, pathname) {
    const name = pathname === '/' ? '/index.html' : pathname;
    if (page.has(name)) return res.writeHead(200, headers(name)).end(page.get(name));
    const three = path.join(ROOT, 'node_modules', 'three');
    const file = path.join(three, pathname.slice('/three'.length));
    if (!pathname.startsWith('/three/') || !file.startsWith(three + path.sep)) throw new HttpError(404, 'Introuvable');
    sendFile(res, file);
  }

  async function route(req, res) {
    // This API starts programs: only pages served by this very server may call it (blocks CSRF and DNS rebinding).
    const { host, origin } = req.headers;
    if (!/^(localhost|127\.0\.0\.1)(:\d+)?$/.test(host ?? '')) throw new HttpError(403, 'Hôte refusé');
    if (origin && origin !== `http://${host}`) throw new HttpError(403, 'Origine refusée');

    let pathname;
    let query;
    try { ({ pathname, searchParams: query } = new URL(req.url, `http://${host}`)); pathname = decodeURIComponent(pathname); } catch { throw new HttpError(400, 'Adresse invalide'); }
    // The demo office is only created when someone asks for it.
    if (openDemo && pathname.startsWith('/demo/')) return (await (demo ??= openDemo())).route(req, res);
    const json = (status, data) => res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(data));
    if (!pathname.startsWith(`${base}/`)) {
      if (req.method !== 'GET') throw new HttpError(405, 'Méthode refusée');
      return sendStatic(res, pathname);
    }

    const [resource, id, action, reportId, index] = pathname.slice(base.length + 1).split('/');
    const key = `${req.method} ${resource}${id ? '/:id' : ''}${action ? `/${action}` : ''}`;
    switch (key) {
      case 'GET events':
        res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-cache' });
        res.write(`event: state\ndata: ${JSON.stringify({ projects: state.projects, agents: state.agents.map(view), outdated: codeDate() !== startedWith })}\n\n`);
        clients.add(res);
        return req.on('close', () => clients.delete(res));
      case 'GET license': return json(200, await getLicense());
      case 'GET quotes': return json(200, await market.quotes(query.get('symbols'), query.get('range')));
      case 'GET symbols': return json(200, await market.search(query.get('q')));
      case 'GET repos': return json(200, reposDir ? findRepos(reposDir).sort((a, b) => (a.cwd === ROOT) - (b.cwd === ROOT)) : []);
      case 'POST projects': return json(200, saveProject(await readJson(req)));
      case 'POST agents': return json(201, hire(await readJson(req)));
      case 'POST agents/:id/message': {
        const body = await readJson(req);
        assign(getAgent(id), text(body.text, 'La consigne', 20000));
        return json(202, {});
      }
      case 'POST agents/:id/mode':
      case 'POST agents/:id/effort': {
        const { [action]: value } = await readJson(req);
        if (!{ mode: MODES, effort: EFFORTS }[action].includes(value)) throw new HttpError(400, 'Réglage inconnu');
        const agent = getAgent(id);
        agent[action] = value;
        save();
        changed(agent);
        return json(200, {});
      }
      case 'POST agents/:id/stop': {
        await readJson(req);
        const agent = getAgent(id);
        agent.queue = [];
        const turn = running.get(id);
        if (turn) kill(turn);
        return json(202, {});
      }
      case 'DELETE agents/:id':
        fire(getAgent(id));
        return json(200, {});
      case 'GET agents/:id/reports': return json(200, getAgent(id).reports);
      case 'GET agents/:id/images': {
        const agent = getAgent(id);
        const image = agent.reports.find((r) => r.id === reportId)?.images[Number(index)];
        if (!image) throw new HttpError(404, 'Image introuvable');
        return sendFile(res, path.join(state.projects.find((p) => p.name === agent.project).cwd, image));
      }
      default: throw new HttpError(404, 'Introuvable');
    }
  }

  const server = http.createServer((req, res) => {
    route(req, res).catch((error) => {
      if (!error.status) console.error(error);
      if (res.headersSent) return res.end();
      res.writeHead(error.status ?? 500, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ error: error.status ? error.message : 'Erreur interne' }));
    });
  });

  return {
    server, route, saveProject, hire,
    async close() {
      clearInterval(heartbeat);
      for (const [id, turn] of running) {
        kill(turn);
        state.agents.find((a) => a.id === id).status = 'stopped';
      }
      running.clear();
      if (state.agents.length) save();
      for (const res of clients) res.end();
      server.close();
      await (await demo)?.close();
    },
  };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const port = Number(process.env.PORT ?? 4317);
  const office = createOffice({ reposDir: path.dirname(ROOT), openDemo: async () => (await import('./demo/office.js')).openDemo() });
  office.server.listen(port, '127.0.0.1', () => {
    console.log(`Le bureau est ouvert : http://localhost:${port}`);
    // Written once by the setup in README.md. ONLINE=0 keeps this server off the Internet.
    const online = path.join(ROOT, 'data', 'online.json');
    if (process.env.ONLINE !== '0' && fs.existsSync(online)) goOnline({ ...JSON.parse(fs.readFileSync(online, 'utf8')), port });
  });
  for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(signal, async () => { await office.close(); process.exit(0); });
}
