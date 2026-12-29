import { STATUS } from './office.js';

export const $ = (selector, root = document) => root.querySelector(selector);
export const MODES = { acceptEdits: 'Modifie les fichiers', auto: 'Auto (commandes comprises)', plan: 'Lecture seule' };
export const EFFORTS = { low: 'Faible', medium: 'Moyen', high: 'Élevé', xhigh: 'Très élevé', max: 'Maximum', '': 'Réglage de Claude Code' };
const NAMES = ['Finn', 'Rose', 'Quinn', 'Tess', 'Hugo', 'Milo', 'Ada', 'Grace', 'Ravi', 'Zoé', 'Olive', 'Vera', 'Arlo', 'Hank', 'Nina', 'Théo', 'Lou', 'Sacha', 'Iris', 'Marius', 'Jade', 'Oscar', 'Léa', 'Noé'];
const FRESH = '\u0000new';

// "/api" for the real office, "/demo/api" for the demo.
let base = '/api';
export const useDemo = () => { base = '/demo/api'; };
export const address = (url) => `${base}/${url}`;

export async function api(method, url, body) {
  const response = await fetch(address(url), { method, headers: body && { 'content-type': 'application/json' }, body: body && JSON.stringify(body) });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error);
  return data;
}

export function element(tag, content = '', props = {}) {
  const node = Object.assign(document.createElement(tag), props);
  node.textContent = content;
  return node;
}

const plural = (count, one, many) => `${count} ${count > 1 ? many : one}`;
export const sentence = (value) => (value.replace(/[*#`]/g, '').trim().match(/^[^\n]*?[.!?](?=\s|$)|^[^\n]+/)?.[0] ?? '').slice(0, 220);

export function createUi({ agents, projects, visit, fired }) {
  const dialogs = { inspect: $('#inspect'), directory: $('#directory'), hire: $('#hire') };
  let reports = [];
  let page = 0;
  let inspected = null;
  let request = 0;

  // --- Reports ---
  function showReport() {
    const agent = agents.get(inspected);
    if (!agent) return dialogs.inspect.close();
    const report = reports[page];
    const status = STATUS[report?.status ?? agent.status];
    dialogs.inspect.style.setProperty('--tag', projects.get(agent.project).color);
    $('#who').textContent = `${agent.name} / ${agent.role}`;
    $('#feed').textContent = agent.status === 'working' ? `En direct : ${agent.activity}` : STATUS[agent.status].label;
    $('#sheet h2').textContent = agent.project;
    $('#sheet h3').textContent = agent.role;
    $('#state').textContent = status.label;
    $('#state').style.color = status.color;
    $('#sheet time').textContent = report ? new Date(report.date).toLocaleString('fr-FR', { dateStyle: 'medium', timeStyle: 'short' }) : '';
    $('#facts').textContent = report ? [`${report.seconds} s de travail`, report.files.length && plural(report.files.length, 'fichier modifié', 'fichiers modifiés'), report.denied.length && plural(report.denied.length, 'action refusée', 'actions refusées')].filter(Boolean).join(', ') : '';
    $('#summary').textContent = report ? sentence(report.text) : 'Aucun rapport pour le moment.';
    $('#shot').replaceChildren(...(report?.images.length
      ? report.images.map((name, i) => element('img', '', { src: address(`agents/${agent.id}/images/${report.id}/${i}`), alt: name }))
      : [element('pre', report ? `> ${report.task}` : agent.task ? `> ${agent.task}` : '> en attente de consigne')]));
    $('#full').textContent = report ? [report.text, report.images.length && `Captures\n${report.images.join('\n')}`, report.files.length && `Fichiers modifiés\n${report.files.join('\n')}`, report.denied.length && `Actions refusées\n${report.denied.join('\n')}`].filter(Boolean).join('\n\n') : '';
    $('#full').scrollTop = 0;
    $('#page').textContent = reports.length ? `${page + 1} / ${reports.length}` : '';
  }
  async function loadReports() {
    const mine = ++request;
    const list = await api('GET', `agents/${inspected}/reports`);
    if (mine !== request) return;
    const current = reports[page]?.id;
    reports = list;
    page = page && Math.max(0, reports.findIndex((r) => r.id === current));
    showReport();
  }
  async function inspect(agent) {
    [inspected, reports, page] = [agent.id, [], 0];
    showReport();
    if (!dialogs.inspect.open) dialogs.inspect.showModal();
    await loadReports();
  }
  dialogs.inspect.addEventListener('keydown', (event) => {
    if (event.key === 'ArrowUp' || event.key === 'ArrowDown') { $('#full').scrollBy(0, event.key === 'ArrowDown' ? 90 : -90); event.preventDefault(); }
    const step = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0;
    if (!step || !reports[page + step]) return;
    event.preventDefault();
    page += step;
    showReport();
  });

  // --- Directory ---
  function drawDirectory() {
    const body = $('tbody', dialogs.directory);
    // Keeps the keyboard focus on the same button when the list refreshes.
    const focus = document.activeElement?.dataset?.key;
    body.replaceChildren(...[...agents.values()].sort((a, b) => a.project.localeCompare(b.project) || a.desk - b.desk).map((agent) => {
      const row = element('tr');
      const status = element('td', STATUS[agent.status].label + (agent.queued ? ` (+${agent.queued})` : ''));
      status.style.color = STATUS[agent.status].color;
      const now = agent.activity || (agent.last ? sentence(agent.last.text) : '');
      const name = element('td', agent.name);
      name.append(element('br'), element('small', agent.role));
      const actions = element('td');
      const button = (label, run) => {
        const node = element('button', label);
        node.dataset.key = agent.id + label;
        node.onclick = run;
        actions.append(node);
      };
      button('Aller voir', () => { dialogs.directory.close(); visit(agent); });
      button('Rapports', () => { dialogs.directory.close(); inspect(agent); });
      if (agent.status === 'working') button('Interrompre', () => attempt(api('POST', `agents/${agent.id}/stop`, {})));
      button('Licencier', () => {
        if (confirm(`Licencier ${agent.name} ? Ses rapports seront supprimés du bureau. Les fichiers du projet ne sont pas touchés.`)) attempt(api('DELETE', `agents/${agent.id}`).then(() => fired(agent)));
      });
      row.append(name, element('td', agent.project), status, element('td', now, { title: now }), element('td', `${agent.cost.toFixed(2)}\u00a0$`), actions);
      return row;
    }));
    if (focus) [...body.querySelectorAll('button')].find((b) => b.dataset.key === focus)?.focus();
    $('table', dialogs.directory).hidden = !agents.size;
    $('#nobody').hidden = agents.size > 0;
  }
  function directory() { drawDirectory(); dialogs.directory.showModal(); }
  $('#new').onclick = () => { dialogs.directory.close(); hire(); };

  // --- Hiring ---
  const form = $('form', dialogs.hire);
  const field = form.elements;
  let desk;
  let repos = [];
  field.mode.append(...Object.entries(MODES).map(([value, label]) => element('option', label, { value })));
  field.effort.append(...Object.entries(EFFORTS).map(([value, label]) => element('option', label, { value })));
  field.effort.value = 'high';
  const toggleFresh = () => {
    const fresh = field.project.value === FRESH;
    $('#fresh').hidden = !fresh;
    field.projectName.required = field.cwd.required = fresh;
    $('#fresh').disabled = !fresh;
    const place = projects.get(field.project.value) ?? repos.find((repo) => repo.name === field.project.value);
    $('#where').textContent = place ? `${place.cwd}${place.url ? `, s'ouvre sur ${place.url}` : ''}` : '';
  };
  field.project.onchange = toggleFresh;
  function listProjects() {
    const last = field.project.value;
    field.project.replaceChildren(...[...projects.keys(), ...repos.map((repo) => repo.name)].map((name) => element('option', name, { value: name })), element('option', 'Autre dossier…', { value: FRESH }));
    if (projects.has(last) || repos.some((repo) => repo.name === last)) field.project.value = last;
    toggleFresh();
  }
  async function hire(place) {
    desk = place;
    // Opens first: the office takes the mouse back as soon as no dialog is open.
    dialogs.hire.showModal();
    const used = new Set([...agents.values()].map((a) => a.name));
    field.name.value = NAMES.find((name) => !used.has(name)) ?? '';
    field.role.value = 'Développeur';
    field.task.value = '';
    $('.error', form).textContent = '';
    field.task.focus();
    listProjects();
    // The local Git repositories, minus those already in the office.
    repos = (await attempt(api('GET', 'repos')) ?? []).filter((repo) => ![...projects.values()].some((p) => p.name === repo.name || p.cwd === repo.cwd));
    listProjects();
  }
  form.onsubmit = async (event) => {
    event.preventDefault();
    const submit = $('[type=submit]', form);
    submit.disabled = true;
    $('.error', form).textContent = '';
    try {
      let project = field.project.value;
      if (project === FRESH) {
        if (projects.has(field.projectName.value.trim())) throw new Error('Ce projet existe déjà, choisissez-le dans la liste.');
        project = (await api('POST', 'projects', { name: field.projectName.value, cwd: field.cwd.value, url: field.url.value })).name;
        field.projectName.value = field.cwd.value = field.url.value = '';
      } else if (!projects.has(project)) await api('POST', 'projects', repos.find((repo) => repo.name === project));
      await api('POST', 'agents', { name: field.name.value, role: field.role.value, project, model: field.model.value, effort: field.effort.value, mode: field.mode.value, task: field.task.value, desk });
      dialogs.hire.close();
    } catch (error) {
      $('.error', form).textContent = error.message;
    } finally {
      submit.disabled = false;
    }
  };

  // --- Licence ---
  async function license(read) {
    const show = async () => {
      $('#license button').disabled = true;
      const data = await read();
      $('#license button').disabled = false;
      $('#license pre').textContent = data?.details || 'Aucun détail disponible.';
    };
    $('#license button').onclick = show;
    $('#license pre').textContent = 'Lecture en cours…';
    $('#license').showModal();
    await show();
  }

  let timer;
  function notify(message, sticky) {
    clearTimeout(timer);
    $('#banner').textContent = message;
    $('#banner').hidden = !message;
    if (message && !sticky) timer = setTimeout(() => { $('#banner').hidden = true; }, 5000);
  }
  const attempt = (promise) => promise.catch((error) => notify(error.message));

  for (const button of document.querySelectorAll('[data-close]')) button.onclick = () => button.closest('dialog').close();

  return {
    inspect: (agent) => attempt(inspect(agent)), directory, hire, license, notify, attempt,
    get open() { return Boolean($('dialog[open]')); },
    refresh(agent) {
      if (dialogs.directory.open) drawDirectory();
      if (dialogs.inspect.open && (!agent || agent.id === inspected)) {
        if (agent && agent.last?.date !== reports[0]?.date) attempt(loadReports());
        else if (!agent) showReport();
        else $('#feed').textContent = agent.status === 'working' ? `En direct : ${agent.activity}` : STATUS[agent.status].label;
      }
    },
  };
}
