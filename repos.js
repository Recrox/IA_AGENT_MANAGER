import fs from 'node:fs';
import path from 'node:path';

const SKIP = new Set(['node_modules', 'bin', 'obj', 'dist', 'build', 'out']);
// Default development port of each tool, when its configuration names no other.
const TOOLS = [['@angular/core', 4200], ['next', 3000], ['nuxt', 3000], ['react-scripts', 3000], ['astro', 4321], ['vite', 5173], ['wrangler', 8787]];

const read = (file) => { try { return fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''); } catch { return ''; } };
const parse = (text) => { try { return JSON.parse(text); } catch { return {}; } };
const list = (dir) => { try { return fs.readdirSync(dir, { withFileTypes: true }); } catch { return []; } };

function webUrl(dir, names) {
  const manifest = parse(read(path.join(dir, 'package.json')));
  const uses = { ...manifest.dependencies, ...manifest.devDependencies };
  if (names.some((name) => /^wrangler\.(jsonc?|toml)$/.test(name))) uses.wrangler = true;
  const tool = TOOLS.find(([name]) => uses[name]);
  if (!tool) return '';
  const config = names.filter((name) => /^(angular\.json|vite\.config\.\w+)$/.test(name)).map((name) => read(path.join(dir, name))).join('\n');
  const port = /--port[ =](\d+)/.exec(Object.values(manifest.scripts ?? {}).join('\n'))?.[1] ?? /\bport"?\s*:\s*(\d+)/.exec(config)?.[1] ?? tool[1];
  return `http://localhost:${port}`;
}

function dotnetUrl(dir) {
  const { profiles = {} } = parse(read(path.join(dir, 'launchSettings.json')));
  const urls = Object.values(profiles).filter((p) => p.commandName === 'Project' && p.applicationUrl).flatMap((p) => p.applicationUrl.split(';'));
  return urls.find((url) => url.startsWith('http://')) ?? urls[0] ?? '';
}

// The address the project opens on in development: its web page first, else its .NET server.
export function guessUrl(root) {
  let server = '';
  const pending = [[root, 0]];
  for (const [dir, depth] of pending) {
    const entries = list(dir);
    const names = entries.map((entry) => entry.name);
    const web = webUrl(dir, names);
    if (web) return web;
    if (names.includes('launchSettings.json')) server ||= dotnetUrl(dir);
    if (depth < 3) for (const entry of entries) if (entry.isDirectory() && !SKIP.has(entry.name) && !entry.name.startsWith('.')) pending.push([path.join(dir, entry.name), depth + 1]);
  }
  return server;
}

// The Git repositories of a folder, the most recently used first.
export function findRepos(parent) {
  const used = (dir) => ['logs/HEAD', ''].map((name) => fs.statSync(path.join(dir, '.git', name), { throwIfNoEntry: false })?.mtimeMs).find(Boolean) ?? 0;
  return list(parent)
    .filter((entry) => entry.isDirectory() && fs.existsSync(path.join(parent, entry.name, '.git')))
    .map((entry) => ({ name: entry.name.slice(0, 40), cwd: path.join(parent, entry.name), used: used(path.join(parent, entry.name)) }))
    .sort((a, b) => b.used - a.used)
    .map(({ name, cwd }) => ({ name, cwd, url: guessUrl(cwd) }));
}
