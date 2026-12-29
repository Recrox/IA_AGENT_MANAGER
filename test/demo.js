// A full office with pretend agents: npm run demo. Nothing is sent to Claude.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createOffice } from '../server.js';

process.env.FAKE_DELAY ??= '6000';
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'office-demo-'));
const port = Number(process.env.PORT ?? 4318);
const office = createOffice({ dataDir: path.join(dir, 'data'), claude: path.join(import.meta.dirname, 'fake-claude.js') });
await new Promise((resolve) => office.server.listen(port, '127.0.0.1', resolve));

const post = (url, body) => fetch(`http://127.0.0.1:${port}/api/${url}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
for (const name of ['Rootfall', 'Black Gold', 'The Last Drive']) {
  fs.mkdirSync(path.join(dir, name));
  await post('projects', { name, cwd: path.join(dir, name), url: 'http://localhost:5173' });
}
const team = [['Finn', 'Capture météo'], ['Rose', 'Éclairage'], ['Quinn', 'Gameplay'], ['Tess', 'Intégration'], ['Hugo', 'Notes de vérification'], ['Milo', 'Hub'], ['Ada', 'Routes'], ['Grace', 'Santé'], ['Ravi', 'Vista'], ['Zoé', 'Virages'], ['Olive', 'Visiteurs'], ['Vera', 'Vêtements']];
const tasks = ['Refais le ciel, IMAGE à la fin', 'LONG : règle les lumières', 'Publie le build, BLOQUE', 'Fusionne les branches, ERREUR', ''];
const count = Number(process.env.AGENTS ?? team.length);
for (let i = 0; i < count; i++) {
  const [name, role] = team[i % team.length];
  await post('agents', { name, role, project: ['Rootfall', 'Black Gold', 'The Last Drive'][i % 3], mode: 'acceptEdits', model: '', task: tasks[i % tasks.length] });
}
console.log(`Bureau de démonstration : http://localhost:${port}`);
for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(signal, () => { office.close(); fs.rmSync(dir, { recursive: true, force: true }); process.exit(0); });
