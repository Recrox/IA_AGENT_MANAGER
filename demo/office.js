// A full office with pretend agents. Nothing is sent to Claude.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createOffice } from '../server.js';

const PROJECTS = ['Rootfall', 'Black Gold', 'The Last Drive'];
const TEAM = [['Finn', 'Capture météo'], ['Rose', 'Éclairage'], ['Quinn', 'Gameplay'], ['Tess', 'Intégration'], ['Hugo', 'Notes de vérification'], ['Milo', 'Hub'], ['Ada', 'Routes'], ['Grace', 'Santé'], ['Ravi', 'Vista'], ['Zoé', 'Virages'], ['Olive', 'Visiteurs'], ['Vera', 'Vêtements']];
const TASKS = ['Refais le ciel, IMAGE à la fin', 'LONG : règle les lumières', 'Publie le build, BLOQUE', 'Fusionne les branches, ERREUR', ''];

export function openDemo() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'office-demo-'));
  const office = createOffice({ dataDir: path.join(dir, 'data'), claude: path.join(import.meta.dirname, 'fake-claude.js'), base: '/demo/api' });
  for (const name of PROJECTS) {
    fs.mkdirSync(path.join(dir, name));
    office.saveProject({ name, cwd: path.join(dir, name), url: 'http://localhost:5173' });
  }
  TEAM.forEach(([name, role], i) => office.hire({ name, role, project: PROJECTS[i % PROJECTS.length], mode: 'acceptEdits', model: '', effort: 'high', task: TASKS[i % TASKS.length] }));
  return {
    ...office,
    close() {
      office.close();
      try { fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }); } catch { /* a stopped agent may still hold its folder: the system clears it later */ }
    },
  };
}
