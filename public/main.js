import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { Kit, Panel } from './kit.js';
import { buildOffice, deskPlace, drawDeskSign, drawLicense, drawProject, drawScreen, loadImage, nameplate, blocked, batKit, pistolKit, colliders, onTerrace, BAR, DESKS, LOUNGERS, MASSAGE, SEATS, STATUS } from './office.js';
import { Person } from './people.js';
import { createMusic } from './music.js';
import { bazookaKit, CAT_LINES, createCats, createGlass, createPaint, createRockets, createSea, DRINKS, meow, PAINTS, purr, SIPS, sprayKit } from './fun.js';
import { createMarket } from './market.js';
import { $, address, api, createUi, useDemo, element, sentence, EFFORTS, MODES } from './ui.js';

const agents = new Map();
const projects = new Map();
const people = new Map();

// --- Rendering ---
const canvas = $('#view');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
renderer.shadowMap.enabled = true;
renderer.shadowMap.autoUpdate = false;

const scene = new THREE.Scene();
scene.background = new THREE.Color('#0d1a20');
const generator = new THREE.PMREMGenerator(renderer);
scene.environment = generator.fromScene(new RoomEnvironment(), 0.04).texture;
scene.environmentIntensity = 0.55;
generator.dispose();
scene.add(new THREE.HemisphereLight('#eaf4ff', '#2b57a0', 0.7));
const sun = new THREE.DirectionalLight('#ffffff', 1.5);
sun.position.set(2.5, 20, 1.5);
sun.target.position.set(-1, 0, -1.5);
sun.castShadow = true;
sun.shadow.mapSize.set(4096, 4096);
Object.assign(sun.shadow.camera, { left: -26, right: 26, top: 23, bottom: -23, near: 1, far: 40 });
sun.shadow.bias = -0.0006;
sun.shadow.normalBias = 0.03;
scene.add(sun, sun.target);

const camera = new THREE.PerspectiveCamera(72, 1, 0.05, 60);
camera.rotation.order = 'YXZ';
scene.add(camera);

let ratio = Math.min(devicePixelRatio, 2);
function resize() {
  renderer.setPixelRatio(ratio);
  renderer.setSize(innerWidth, innerHeight, false);
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
}
addEventListener('resize', () => { ratio = Math.min(devicePixelRatio, 2); resize(); });
resize();

// --- Office, desks and project screens ---
const office = buildOffice(scene, DESKS);
// Furniture never moves: its shadows are computed once.
renderer.shadowMap.needsUpdate = true;
const desks = [...Array(DESKS).keys()].map((index) => {
  const place = deskPlace(index);
  const group = new THREE.Group();
  group.position.set(place.x, 0, place.z);
  group.rotation.y = place.turn;
  const sign = new Panel(2.1, 0.44, 512, drawDeskSign(null));
  sign.position.set(0, 1.5, 0.03);
  group.add(sign);
  scene.add(group);
  return { index, place, group, sign, screen: null };
});

function paintDesk(agent) {
  const desk = desks[agent.desk];
  desk.sign.paint(drawDeskSign(agent));
  if (!desk.screen) {
    desk.screen = new Panel(0.88, 0.5, 640);
    desk.screen.position.set(-0.12, 1.09, 0.24);
    desk.group.add(desk.screen);
  }
  desk.screen.paint(drawScreen(agent, projects.get(agent.project).color, agent.image && loadImage(agent.image, () => agents.has(agent.id) && dirty.add(agent.id))));
}

const walls = [];
const WALL_SPOTS = [[-24.85, -3.6, 1], [-24.85, 0, 1], [-24.85, 3.6, 1], [-21.5, -5.85, 0], [-17, -5.85, 0], [-21.5, 5.85, 2], [-17, 5.85, 2]];
function paintProjects() {
  // shortcut: seven project screens, add a second studio wall beyond that.
  [...projects.values()].slice(0, WALL_SPOTS.length).forEach((project, i) => {
    if (!walls[i]) {
      const [x, z, side] = WALL_SPOTS[i];
      const panel = new Panel(3.4, 2.3, 768);
      panel.position.set(x, 1.6, z);
      panel.rotation.y = side * Math.PI / 2;
      const frame = new Kit().soft(3.56, 2.46, 0.06, 0.02, '#14263f', 0, 0, -0.04).mesh();
      panel.add(frame);
      scene.add(panel);
      walls[i] = { panel, x, z };
    }
    const team = [...agents.values()].filter((a) => a.project === project.name);
    const latest = team.filter((a) => a.image).sort((a, b) => b.last.date.localeCompare(a.last.date))[0];
    walls[i].project = project;
    walls[i].panel.paint(drawProject(project, team, latest && loadImage(latest.image, () => { projectsDirty = true; })));
  });
}

// --- Licence ---
let license = null;
let licenseError = '';
function paintLicense() {
  const pictures = drawLicense(license, licenseError, [...agents.values()]);
  office.licenseScreens.forEach((screen, i) => screen.paint(pictures[i]));
}
async function readLicense() {
  try { [license, licenseError] = [await api('GET', 'license'), '']; } catch (error) { licenseError = error.message; }
  paintLicense();
  return license;
}
// Kept fresh only while someone is there to read it.
setInterval(() => { if (chosen && player.z > 9 && Math.abs(player.x) < 6 && !document.hidden && Date.now() - new Date(license?.date ?? 0) > 60_000) readLicense(); }, 3000);

// --- Stock market: read only while someone can see the screens ---
const market = createMarket(office.market, () => chosen && player.z > 9 && player.x < 6);

// Screens are repainted at most four times per second, and only when something changed.
const dirty = new Set();
let projectsDirty = false;
setInterval(() => {
  for (const id of dirty) if (agents.has(id)) paintDesk(agents.get(id));
  if (dirty.size || projectsDirty) { paintProjects(); paintMeeting(); paintLicense(); }
  dirty.clear();
  projectsDirty = false;
}, 250);

// --- Meeting: seat number to agent id ---
const seats = [null, null, null, null];
const present = () => seats.filter((id) => id && people.get(id).seat !== null && !people.get(id).walking);
function paintMeeting() {
  const agent = agents.get(talk?.id) ?? agents.get(present()[0]);
  office.plates.forEach((plate, i) => plate.paint(nameplate(agents.get(seats[i])?.name ?? `0${i + 1}`)));
  office.meetingScreen.paint(agent
    ? drawScreen(agent, projects.get(agent.project).color, agent.image && loadImage(agent.image, () => { projectsDirty = true; }))
    : nameplate('Salle de réunion', '#7e95a3', '#0c1518'));
}
function invite(agent) {
  const taken = seats.indexOf(agent.id);
  if (taken >= 0) { seats[taken] = null; speak(agent, 'Je retourne à mon poste.'); }
  else if (seats.includes(null)) { seats[seats.indexOf(null)] = agent.id; speak(agent, "D'accord, j'arrive en réunion."); }
  else return ui.notify('Les quatre places sont prises.');
  projectsDirty = true;
}
function callMeeting() {
  if (seats.some(Boolean)) { seats.fill(null); projectsDirty = true; return ui.notify('Réunion terminée, tout le monde retourne à son poste.'); }
  // Those who need the boss come first.
  const rank = { blocked: 0, error: 1, working: 2 };
  const team = [...agents.values()].sort((a, b) => (rank[a.status] ?? 3) - (rank[b.status] ?? 3)).slice(0, 4);
  if (!team.length) return ui.notify("Recrutez d'abord un agent.");
  team.forEach((agent, i) => { seats[i] = agent.id; });
  speak(team[0], 'Tout le monde en salle de réunion !');
  projectsDirty = true;
}

// --- Voices and sounds ---
let muted = false;
let voices = [];
const loadVoices = () => { voices = speechSynthesis.getVoices().filter((v) => v.lang.startsWith('fr') && v.localService); };
loadVoices();
speechSynthesis.addEventListener('voiceschanged', loadVoices);
let speechTimer;
// Without a person, the line is only written.
function speak(agent, line, person = people.get(agent.id)) {
  if (!line) return;
  $('#speech b').textContent = agent.name;
  $('#speech p').textContent = line;
  $('#speech').hidden = Boolean(talk);
  clearTimeout(speechTimer);
  speechTimer = setTimeout(() => { $('#speech').hidden = true; }, 1800 + line.length * 55);
  if (muted || !person) return;
  const utterance = new SpeechSynthesisUtterance(line);
  utterance.lang = 'fr-FR';
  utterance.voice = voices[Math.floor(person.phase) % (voices.length || 1)] ?? null;
  utterance.pitch = person.pitch;
  utterance.rate = 1.1;
  speechSynthesis.cancel();
  speechSynthesis.speak(utterance);
}

let audio;
function thud(length, tone, volume) {
  if (muted) return;
  audio ??= new AudioContext();
  const buffer = audio.createBuffer(1, audio.sampleRate * length, audio.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / data.length) ** 4;
  const source = new AudioBufferSourceNode(audio, { buffer });
  source.connect(new BiquadFilterNode(audio, { type: 'lowpass', frequency: tone })).connect(new GainNode(audio, { gain: volume })).connect(audio.destination);
  source.start();
}

// Cats are heard within 9 metres, softer from afar and through walls.
function catSound(cat, purring) {
  const distance = Math.hypot(cat.x - player.x, cat.z - player.z);
  if (muted || distance > 9) return;
  audio ??= new AudioContext();
  const volume = (1 - distance / 9) ** 2 * (blocked(cat.x, cat.z, player.x, player.z) ? 0.3 : 1);
  if (purring) purr(audio, volume * 1.2, 3.6);
  else meow(audio, volume * 0.35, 0.85 + (cat.phase % 5) * 0.09);
}

// --- Jukebox ---
const music = createMusic();
const audible = () => !muted && chosen && !listening && !$('#start').open && (music.everywhere || onTerrace(player));
function playMusic() {
  if (!audible()) return;
  audio ??= new AudioContext();
  music.play(audio, talk ? 0.25 : onTerrace(player) ? 1 : 0.55);
}
const paintJukebox = () => office.jukebox.paint((ctx, w, h) => {
  nameplate(music.station.name, '#ffd9a0', '#2b1420')(ctx, w, h * 0.8);
  ctx.fillStyle = '#2b1420';
  ctx.fillRect(0, h * 0.8, w, h * 0.2);
  for (let i = 0; i < 10; i++) { ctx.fillStyle = i < music.volume ? '#7fe0d6' : '#54303f'; ctx.fillRect(w * (0.1 + i * 0.081), h * 0.78, w * 0.066, h * 0.1); }
});
function turnMusic(by) {
  music.turn(by);
  paintJukebox();
}
function changeMusic() {
  music.change();
  paintJukebox();
  ui.notify(`Musique : ${music.station.name}`);
}
paintJukebox();

// --- Weapons ---
const GLOVE = '#2a3138';
function hand(kit, x, y, z) {
  kit.soft(0.085, 0.075, 0.1, 0.03, GLOVE, x, y, z);
  for (let i = 0; i < 4; i++) kit.capsule(0.011, 0.045, GLOVE, x - 0.032 + i * 0.021, y - 0.005, z - 0.062, 1.2, 0, 0);
  return kit.capsule(0.043, 0.34, '#14181d', x, y - 0.075, z + 0.23, -1.25, 0, 0).ring(0.045, 0.006, '#e98b4a', x, y - 0.03, z + 0.09, 0.32, 0, 0);
}
const WEAPONS = {
  fists: { label: 'Poings', range: 1.9, aim: 0.8, force: 1, delay: 0.35, mesh: hand(hand(new Kit(), -0.24, -0.25, -0.42), 0.24, -0.25, -0.42).mesh(), sound: [0.12, 700, 0.5] },
  bat: { label: 'Batte', range: 2.5, aim: 0.75, force: 2, delay: 0.6, mesh: hand(hand(new Kit(), 0.12, -0.27, -0.42), 0.19, -0.2, -0.46).mesh(), sound: [0.18, 1100, 0.8] },
  pistol: { label: 'Pistolet', range: 30, aim: 0.985, force: 2, delay: 0.4, mesh: hand(new Kit(), 0.2, -0.22, -0.42).mesh(), sound: [0.45, 3200, 0.7] },
  bazooka: { label: 'Bazooka', delay: 1.1, mesh: hand(new Kit(), 0.27, -0.33, -0.48).mesh(), sound: [0.5, 900, 0.9] },
  spray: { label: 'Spray, R change la couleur', delay: 0.03, mesh: hand(new Kit(), 0.2, -0.15, -0.42).mesh(), sound: [0.07, 7000, 0.1] },
  drink: { label: 'Verre', delay: 1.3, mesh: hand(new Kit(), 0.17, -0.23, -0.42).mesh() },
};
const glass = createGlass();
glass.mesh.position.set(0.17, -0.225, -0.48);
WEAPONS.drink.mesh.add(glass.mesh);
const bazooka = bazookaKit().mesh();
bazooka.position.set(0.27, -0.21, -0.5);
bazooka.scale.setScalar(0.8);
WEAPONS.bazooka.mesh.add(bazooka);
const can = sprayKit().mesh();
can.position.set(0.2, -0.2, -0.45);
WEAPONS.spray.mesh.add(can);
const bat = batKit().mesh();
bat.position.set(0.155, -0.24, -0.47);
bat.rotation.set(-0.35, 0, 0.12);
WEAPONS.bat.mesh.add(bat);
const pistol = pistolKit().mesh();
pistol.position.set(0.2, -0.155, -0.5);
WEAPONS.pistol.mesh.add(pistol);
for (const { mesh } of Object.values(WEAPONS)) { mesh.visible = false; camera.add(mesh); }
let weapon = WEAPONS.fists;
let swing = 0;
function equip(name) {
  weapon.mesh.visible = false;
  weapon = WEAPONS[name];
  $('#weapon').style.color = name === 'spray' ? PAINTS[paint] : '';
  $('#weapon').textContent = name === 'fists' ? 'Poings' : `${weapon.label}, 0 pour ranger`;
}
equip('fists');

// Rack in the armoury: bazooka on the wall, spray can on the counter.
const shelf = bazookaKit().mesh();
shelf.position.set(22.7, 1.35, -2.1);
shelf.scale.setScalar(1.5);
const stand = sprayKit().mesh();
stand.position.set(22.3, 0.9, 0);
stand.scale.setScalar(1.8);
scene.add(shelf, stand);

const cats = createCats(scene);
const spray = createPaint(scene, camera);
let shake = 0;
const rockets = createRockets(scene, (point) => {
  thud(1.3, 420, 1.4);
  shake = 0.5;
  for (const cat of cats) cat.scare();
  const near = [...people].filter(([, p]) => Math.hypot(p.x - point.x, p.z - point.z) < 3.2 && !blocked(point.x, point.z, p.x, p.z));
  near.forEach(([id, person], i) => { const line = person.hit(3); if (!i) speak(agents.get(id), line); });
});
let paint = 0;
function changePaint() {
  paint = (paint + 1) % PAINTS.length;
  $('#weapon').style.color = PAINTS[paint];
}

// Nadia works in the massage room; she is not an agent.
const masseuse = new Person({ id: 'nadia', desk: 0 }, { seed: 16384 + 40, skin: '#d9a57c', hair: '#3b2417', top: '#f4f7f6', pants: '#8fc7bd' });
masseuse.sit({ x: MASSAGE.x, z: MASSAGE.z - 1.42 }, Math.PI);
scene.add(masseuse.mesh);
// The terrace crew: a barman and dancers in summer clothes.
const CREW = [
  { x: BAR.x, z: 9.85, turn: Math.PI, seed: 4 + 16 * 64, skin: '#a86f48', hair: '#1c1613', top: '#f4f7f6', pants: '#1f2733' },
  { x: 9.5, z: 10.4, turn: 2.6, seed: 4 + 16384, skin: '#d9a57c', hair: '#3b2417', top: '#f2c14e', pants: '#e8e4da' },
  { x: 11.9, z: 10.3, turn: -2.7, seed: 4 + 16384 * 3 + 1024, skin: '#7a4a2e', hair: '#1c1613', top: '#3fb8af', pants: '#e8dcc0' },
  { x: 9.7, z: 12.2, turn: 1.2, seed: 4 + 16384 * 2 + 32, skin: '#f0c8a4', hair: '#b98544', top: '#e2557a', pants: '#5b8fc7' },
  { x: 11.8, z: 12.1, turn: -1.1, seed: 4 + 16384 * 5 + 16, skin: '#eab98f', hair: '#7c2f1c', top: '#ff8a5c', pants: '#f4f7f6' },
].map(({ x, z, turn, ...outfit }, i) => {
  const person = new Person({ id: `terrasse-${i}`, desk: 0 }, outfit);
  person.sit({ x, z }, turn);
  scene.add(person.mesh);
  return { person, turn };
});
const drawSea = createSea(scene);
let lounge = null;
let served = -1;
let sips = 0;
let tipsy = 0;
function serve() {
  served = (served + 1) % DRINKS.length;
  const [name, color] = DRINKS[served];
  sips = SIPS;
  WEAPONS.drink.label = `${name}, clic pour boire`;
  glass.show(color, sips);
  equip('drink');
  speak({ name: 'Marco' }, `Et un ${name}, un ! Santé, patron.`, CREW[0].person);
}
function lieDown(place) {
  lounge = place;
  keys.clear();
  Object.assign(player, { x: place.x + 0.95, z: place.z, yaw: Math.PI, pitch: -0.03 });
}

let rest = 0;
function massage() {
  rest = 9;
  keys.clear();
  speak({ name: 'Nadia' }, 'Allongez-vous et respirez. Vos agents se débrouillent très bien sans vous.', masseuse);
}

function strike() {
  if (swing > 0 || rest > 0) return;
  swing = weapon.delay;
  if (weapon === WEAPONS.drink) {
    if (!sips) return ui.notify('Verre vide. Marco vous ressert au bar.');
    glass.show(DRINKS[served][1], --sips);
    tipsy = Math.min(1, tipsy + 0.12);
    return;
  }
  if (weapon === WEAPONS.bazooka) { thud(...weapon.sound); return rockets.fire(camera.position, forward); }
  if (weapon === WEAPONS.spray) {
    if (Math.random() < 0.4) thud(...weapon.sound);
    const near = lookAt([...people].map(([id, person]) => ({ id, person, x: person.x, y: person.eye - 0.2, z: person.z })), 2.4, 0.93);
    if (!near) return spray(PAINTS[paint]);
    if (near.person.colour !== paint) speak(agents.get(near.id), 'Hé ! Ma chemise !');
    near.person.colour = paint;
    return near.person.paint(PAINTS[paint]);
  }
  const target = lookAt([...people].filter(([, p]) => !p.down).map(([id, person]) => ({ id, person, x: person.x, y: person.eye, z: person.z })), weapon.range, weapon.aim);
  if (target || weapon === WEAPONS.pistol) thud(...weapon.sound);
  if (weapon === WEAPONS.pistol) for (const cat of cats) cat.scare();
  // Purely theatrical: the agent's real session is never touched.
  if (target) speak(agents.get(target.id), target.person.hit(weapon.force));
}

// --- Player ---
const player = { x: 0, z: 7.6, yaw: 0, pitch: -0.04, bob: 0 };
const keys = new Set();
const forward = new THREE.Vector3();
function free(x, z) {
  return !colliders.some((c) => x > c.x1 - 0.3 && x < c.x2 + 0.3 && z > c.z1 - 0.3 && z < c.z2 + 0.3);
}
function walk(dt) {
  const ahead = keys.has('KeyW') + keys.has('ArrowUp') - keys.has('KeyS') - keys.has('ArrowDown');
  const side = keys.has('KeyD') + keys.has('ArrowRight') - keys.has('KeyA') - keys.has('ArrowLeft');
  if (!ahead && !side) return;
  lounge = null;
  const step = ((keys.has('ShiftLeft') ? 6.5 : 3.6) * dt) / Math.hypot(ahead, side);
  const [sin, cos] = [Math.sin(player.yaw), Math.cos(player.yaw)];
  const x = player.x + (-sin * ahead + cos * side) * step;
  const z = player.z + (-cos * ahead - sin * side) * step;
  if (free(x, player.z)) player.x = x;
  if (free(player.x, z)) player.z = z;
  player.bob += step * 3.6;
}

// The closest thing to the centre of the view, within reach and not behind a wall.
function lookAt(things, range, aim) {
  let best = null;
  let score = aim;
  for (const thing of things) {
    const [dx, dy, dz] = [thing.x - camera.position.x, thing.y - camera.position.y, thing.z - camera.position.z];
    const distance = Math.hypot(dx, dy, dz);
    if (distance > (thing.range ?? range)) continue;
    const facing = (dx * forward.x + dy * forward.y + dz * forward.z) / distance;
    if (facing > score && !blocked(camera.position.x, camera.position.z, thing.x, thing.z)) { best = thing; score = facing; }
  }
  return best;
}

function things() {
  const list = [
    { x: 0, y: 1, z: -13.9, range: 2.4, title: seats.some(Boolean) ? 'Réunion en cours' : 'Pupitre', keys: [...(present().length ? [['F', 'Parler']] : []), ['E', seats.some(Boolean) ? 'Terminer la réunion' : 'Convoquer une réunion']], e: callMeeting, f: () => present().length && startTalk(present()[0]) },
    { x: 22.6, y: 1.95, z: -2, range: 2.6, title: 'Batte de baseball', keys: [['E', 'Prendre']], e: () => equip('bat') },
    { x: 22.6, y: 1.5, z: 1.6, range: 2.6, title: 'Pistolet', keys: [['E', 'Prendre']], e: () => equip('pistol') },
    { x: 22.6, y: 1.3, z: -2, range: 2.6, title: 'Bazooka', keys: [['E', 'Prendre']], e: () => equip('bazooka') },
    { x: 22.3, y: 1, z: 0, range: 2.6, title: 'Spray de peinture', keys: [['E', 'Prendre']], e: () => equip('spray') },
    { x: masseuse.x, y: 1.3, z: masseuse.z, range: 3.4, title: 'Nadia / Masseuse', keys: [['E', 'Se faire masser']], e: massage },
    { x: BAR.x, y: 1.3, z: 9.95, range: 2.8, title: 'Marco / Barman', note: `Ensuite : ${DRINKS[(served + 1) % DRINKS.length][0]}`, keys: [['E', 'Prendre un verre']], e: serve },
    ...LOUNGERS.filter((place) => place !== lounge).map((place) => ({ x: place.x, y: 0.5, z: place.z, range: 2.6, title: 'Transat', keys: [['E', "S'allonger face à la mer"]], e: () => lieDown(place) })),
    ...market.things(overlay),
    { x: 7.2, y: 1.1, z: 9.5, range: 2.8, title: 'Juke-box', note: `${music.station.name}, volume ${music.volume} sur 10`, keys: [['E', 'Changer de musique'], ['F', 'Plus fort'], ['L', 'Moins fort'], ['C', music.everywhere ? 'Seulement sur la terrasse' : 'Diffuser dans tout le bureau']], e: changeMusic, f: () => turnMusic(1), l: () => turnMusic(-1), c: music.spread },
    ...cats.map((cat) => ({ x: cat.x, y: 0.25, z: cat.z, range: 2.6, title: `${cat.name}, chat de bureau`, keys: [['E', 'Caresser']], e: () => {
      const line = CAT_LINES[Math.floor(Math.random() * CAT_LINES.length)];
      cat.pet();
      speak(cat, line, null);
      catSound(cat, true);
      if (!line.startsWith('Prr')) catSound(cat, false);
    } })),
  ];
  for (const x of [3.6, 0, -3.6]) list.push({ x, y: 1.9, z: 17.8, range: 5, title: 'Licence Claude', note: license ? license.limits.map((l) => `${l.name} : ${Math.round(l.used)} % utilisés`).join(', ') : licenseError, keys: [['E', 'Voir le détail']], e: () => overlay(() => ui.license(readLicense)) });
  for (const { place, index } of desks) {
    if (![...agents.values()].some((a) => a.desk === index)) list.push({ x: place.x, y: 1.1, z: place.z + Math.cos(place.turn) * 0.3, range: 2.4, title: 'Poste libre', keys: [['E', 'Recruter un agent']], e: () => overlay(() => ui.hire(index)) });
  }
  for (const [id, person] of people) {
    const agent = agents.get(id);
    list.push({ x: person.x, y: person.eye, z: person.z, range: 2.8, title: `${agent.name} / ${agent.role}`, note: STATUS[agent.status].label, keys: [['E', 'Inspecter'], ['F', 'Parler'], ['C', seats.includes(id) ? 'Renvoyer à son poste' : 'Inviter en réunion']], e: () => overlay(() => ui.inspect(agent)), f: () => startTalk(id), c: () => invite(agent) });
  }
  for (const { x, z, project } of walls) {
    list.push({ x, y: 1.6, z, range: 4, title: project.name, note: project.url || 'Aucune adresse enregistrée', keys: [...(project.url ? [['E', 'Lancer']] : []), ['L', "Changer l'adresse"]], e: () => project.url && overlay(() => open(project.url, '_blank', 'noopener')), l: () => overlay(() => changeUrl(project)) });
  }
  return list;
}
function changeUrl(project) {
  const url = prompt(`Adresse pour lancer ${project.name}`, project.url || 'http://localhost:5173');
  if (url !== null) ui.attempt(api('POST', 'projects', { ...project, url: url.trim() }));
}

let focus = null;
let promptText = '';
function showPrompt() {
  focus = talk || rest > 0 || !locked() ? null : lookAt(things(), 3, 0.8);
  const signature = focus ? JSON.stringify([focus.title, focus.note, focus.keys]) : '';
  if (signature === promptText) return;
  promptText = signature;
  $('#prompt').hidden = !focus;
  if (!focus) return;
  $('#prompt p').textContent = focus.title + (focus.note ? ` · ${focus.note}` : '');
  $('#prompt small').replaceChildren(...focus.keys.flatMap(([key, label]) => [element('b', key), ` ${label}`]));
}

// --- Conversation ---
let talk = null;
const ORDERS = {
  review: 'Fais une revue de code critique de ton propre travail sur ce projet : bugs, cas limites, sécurité, simplifications. Ne modifie rien, donne les constats du plus grave au moins grave.',
  challenge: "Remets ton travail en question : quelle hypothèse n'as-tu pas vérifiée, qu'est-ce qui risque de casser, et que ferais-tu autrement ? Vérifie ce que tu peux avant de répondre. Ne modifie rien.",
};
const following = (list, value) => { const keys = Object.keys(list); return keys[(keys.indexOf(value) + 1) % keys.length]; };
const CHOICES = [
  ['Progrès', (a) => reply(a, a.status === 'working' ? `Je suis dessus : ${a.activity}` : a.last?.text ?? "Je n'ai encore reçu aucune consigne.")],
  ['Blocages', (a) => reply(a, a.last?.denied.length ? `Il me manque une autorisation pour : ${a.last.denied.join(' ; ')}. Changez mon autonomie avec la touche 6, puis redemandez-moi.` : a.status === 'error' ? `J'ai échoué : ${a.last.text}` : 'Aucun blocage.')],
  ['Revue de code', (a) => order(a, ORDERS.review, 'Je relis mon code.')],
  ['Challenger', (a) => order(a, ORDERS.challenge, 'Bonne question, je vérifie.')],
  ['Féliciter', (a) => { people.get(a.id).cheer = 2.5; reply(a, 'Merci patron !'); }],
  ['Autonomie', (a) => {
    const mode = following(MODES, a.mode);
    ui.attempt(api('POST', `agents/${a.id}/mode`, { mode }).then(() => reply(a, `Compris. Mon autonomie : ${MODES[mode]}.`)));
  }],
  ['Effort', (a) => {
    const effort = following(EFFORTS, a.effort);
    ui.attempt(api('POST', `agents/${a.id}/effort`, { effort }).then(() => reply(a, `Compris. Mon effort dès la prochaine consigne : ${EFFORTS[effort]}.`)));
  }],
];
function reply(agent, line) {
  $('#talk blockquote b').textContent = agent.name;
  $('#talk blockquote p').textContent = line;
  $('#talk blockquote small').textContent = agent.last && agent.status !== 'working' ? `${STATUS[agent.status].label}, ${new Date(agent.last.date).toLocaleString('fr-FR')}` : STATUS[agent.status].label;
  speak(agent, sentence(line));
}
const order = (agent, message, line) => ui.attempt(api('POST', `agents/${agent.id}/message`, { text: message }).then(() => talk?.id === agent.id && reply(agent, line)));

// --- Microphone: hold V to talk, release to send ---
const Recognition = globalThis.SpeechRecognition ?? globalThis.webkitSpeechRecognition;
const MIC_ERRORS = {
  'not-allowed': "Micro refusé. Autorisez-le avec l'icône à gauche de l'adresse, puis réessayez.",
  'audio-capture': 'Aucun micro trouvé.',
  'no-speech': "Je n'ai rien entendu.",
  network: 'La reconnaissance vocale du navigateur est injoignable.',
};
let listening = null;
let onDevice = null;
// Prefers recognition on this machine. While its language pack downloads, the browser's online service is used.
async function checkDevice() {
  const options = { langs: ['fr-FR'], processLocally: true };
  try {
    const state = await Recognition.available(options);
    if (state === 'downloadable') Recognition.install(options).then((done) => { onDevice = done; }, () => {});
    return state === 'available';
  } catch { return false; }
}
function heard(line) {
  $('#talk blockquote b').textContent = 'Vous';
  $('#talk blockquote p').textContent = line || 'Je vous écoute…';
  $('#talk blockquote small').textContent = `Relâchez V pour envoyer, E pour annuler. Voix reconnue ${onDevice ? 'sur cette machine' : 'par le service en ligne du navigateur'}.`;
}
async function askMicrophone() {
  // The permission question needs the mouse, so the view lets go of it first.
  overlay(() => {});
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    stream.getTracks().forEach((track) => track.stop());
    ui.notify("Micro prêt. Parlez à l'agent avec F, puis maintenez V.");
  } catch (error) { ui.notify(MIC_ERRORS[error.name === 'NotFoundError' ? 'audio-capture' : 'not-allowed']); }
  lock();
}
async function listen() {
  if (listening) return;
  const mine = listening = { id: talk.id, line: '', error: '', released: false, recognition: null };
  speechSynthesis.cancel();
  const permission = await navigator.permissions.query({ name: 'microphone' }).catch(() => null);
  onDevice ??= await checkDevice();
  if (listening !== mine) return;
  if (permission?.state === 'prompt') { listening = null; return askMicrophone(); }
  if (mine.released) { listening = null; return; }
  const recognition = mine.recognition = new Recognition();
  Object.assign(recognition, { lang: 'fr-FR', continuous: true, interimResults: true });
  if (onDevice) recognition.processLocally = true;
  recognition.onresult = ({ results }) => {
    mine.line = [...results].map((result) => result[0].transcript.trim()).join(' ').trim();
    if (listening === mine) heard(mine.line);
  };
  recognition.onerror = ({ error }) => {
    mine.error = MIC_ERRORS[error] ?? `Reconnaissance vocale impossible (${error}).`;
    if (error === 'language-not-supported') onDevice = false;
  };
  recognition.onend = () => {
    if (listening !== mine) return;
    listening = null;
    const agent = agents.get(mine.id);
    // Only a deliberate release sends: a cut-off sentence is shown, never executed.
    if (mine.released && mine.line) return order(agent, mine.line, "C'est noté, je m'y mets.");
    $('#talk blockquote b').textContent = agent.name;
    $('#talk blockquote p').textContent = mine.error || (mine.line ? `Le micro s'est coupé après : « ${mine.line} ». Rien n'a été envoyé.` : MIC_ERRORS['no-speech']);
    $('#talk blockquote small').textContent = '';
  };
  heard('');
  recognition.start();
}
function release() {
  if (!listening) return;
  listening.released = true;
  listening.recognition?.stop();
}
function cancelListening() {
  const { recognition } = listening ?? {};
  listening = null;
  recognition?.abort();
}

function startTalk(id) {
  cancelListening();
  const group = present();
  talk = { id, group: group.includes(id) ? group : [id] };
  keys.clear();
  $('#talk').hidden = false;
  $('#speech').hidden = true;
  drawTalk();
  reply(agents.get(id), agents.get(id).status === 'working' ? 'Oui, patron ? Je suis en plein travail.' : 'Oui, patron ?');
  projectsDirty = true;
}
function endTalk() {
  cancelListening();
  talk = null;
  $('#talk').hidden = true;
  $('#say').hidden = true;
  $('#words').blur();
  projectsDirty = true;
}
function drawTalk() {
  const agent = agents.get(talk.id);
  $('#speaker').textContent = `${agent.name} / ${agent.role}`;
  $('#turns').textContent = talk.group.length > 1 ? `← → Interlocuteur ${talk.group.indexOf(talk.id) + 1} sur ${talk.group.length}` : '';
  const options = CHOICES.map(([label], i) => [i + 1, i === 5 ? `Autonomie : ${MODES[agent.mode]}` : i === 6 ? `Effort : ${EFFORTS[agent.effort]}` : label]);
  if (Recognition) options.push(['V', 'Maintenir pour parler']);
  options.push(['T', 'Écrire une consigne']);
  if (talk.group.length > 1) options.push(['G', 'Consigne à tous']);
  if (agent.status === 'working') options.push(['X', 'Interrompre']);
  $('#choices').replaceChildren(...options.map(([key, label]) => { const item = element('span'); item.append(element('kbd', key), label); return item; }));
}
function write(everyone) {
  talk.everyone = everyone;
  $('#say').hidden = false;
  $('#say label').textContent = everyone ? 'Consigne pour toute la table' : `Consigne pour ${agents.get(talk.id).name}`;
  $('#words').value = '';
  $('#words').focus();
}
$('#say').onsubmit = (event) => {
  event.preventDefault();
  const words = $('#words').value.trim();
  $('#say').hidden = true;
  $('#words').blur();
  if (!words) return;
  for (const id of talk.everyone ? talk.group : [talk.id]) order(agents.get(id), words, "C'est noté, je m'y mets.");
};
function talkKey(event) {
  const key = event.key.toLowerCase();
  if (listening && key !== 'e' && key !== 'escape') return event.preventDefault();
  const digit = /^(?:Digit|Numpad)([1-7])$/.exec(event.code)?.[1];
  if (digit) CHOICES[digit - 1][1](agents.get(talk.id));
  else if (key === 'e' || key === 'escape') endTalk();
  else if (key === 'v' && Recognition) listen();
  else if (key === 't' || key === 'enter') write(false);
  else if (key === 'g' && talk.group.length > 1) write(true);
  else if (key === 'x' && agents.get(talk.id).status === 'working') ui.attempt(api('POST', `agents/${talk.id}/stop`, {}));
  else if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
    const { group } = talk;
    if (group.length > 1) startTalk(group[(group.indexOf(talk.id) + (event.key === 'ArrowRight' ? 1 : group.length - 1)) % group.length]);
  } else return;
  event.preventDefault();
}

// --- Input ---
const ui = createUi({
  agents, projects,
  visit(agent) {
    const person = people.get(agent.id);
    const back = person.seat === null ? Math.cos(person.desk.turn) : 0;
    if (back) Object.assign(player, { x: person.desk.seat.x + 0.75, z: person.desk.seat.z + 0.95 * back, yaw: person.desk.turn + 0.42, pitch: -0.2 });
    else Object.assign(player, { x: 0, z: -12.6, yaw: 0, pitch: -0.05 });
  },
  fired(agent) { ui.notify(`${agent.name} a quitté l'équipe.`); },
});
const locked = () => document.pointerLockElement === canvas;
// Browsers refuse the lock for a moment after Escape: the start screen then offers a button.
const lock = () => Promise.resolve(canvas.requestPointerLock()).catch(() => { if (!ui.open) $('#start').showModal(); });
function overlay(run) {
  keys.clear();
  leaving = true;
  document.exitPointerLock();
  run();
}
let leaving = false;
document.addEventListener('pointerlockchange', () => {
  if (locked()) { if ($('#start').open) $('#start').close(); return; }
  keys.clear();
  if (talk) endTalk();
  if (!leaving && !ui.open) $('#start').showModal();
  leaving = false;
});
for (const dialog of document.querySelectorAll('dialog:not(#start)')) dialog.addEventListener('close', () => { if (!ui.open) setTimeout(() => ui.open || lock()); });
$('#start').addEventListener('cancel', (event) => event.preventDefault());
$('#enter').onclick = () => { $('#start').close(); lock(); };
$('#switch').onclick = () => location.reload();
// On the Internet (cloud/worker.js), the office is behind a sign-in page.
const online = !/^(localhost|127\.0\.0\.1)$/.test(location.hostname);
$('#logout').hidden = !online;
$('#logout').onclick = () => fetch('/logout', { method: 'POST' }).then(() => location.reload(), () => ui.notify('Déconnexion impossible, réessayez.'));
let chosen = false;
for (const id of ['real', 'demo']) $(`#${id}`).onclick = () => {
  chosen = true;
  if (id === 'demo') useDemo();
  $('#mode').hidden = id !== 'demo';
  $('#offices').hidden = true;
  $('#pause').hidden = false;
  $('#question').textContent = 'En pause. Vos agents continuent de travailler.';
  connect();
  $('#start').close();
  lock();
};
canvas.addEventListener('mousedown', () => { if (!locked()) lock(); else if (!talk) { strike(); spraying = weapon === WEAPONS.spray; } });
let spraying = false;
addEventListener('mouseup', () => { spraying = false; });
document.addEventListener('mousemove', (event) => {
  if (!locked() || talk) return;
  player.yaw -= event.movementX * 0.0021;
  player.pitch = THREE.MathUtils.clamp(player.pitch - event.movementY * 0.0021, -1.35, 1.35);
});
addEventListener('keydown', (event) => {
  if (event.target.matches('input, textarea, select')) return;
  if (event.ctrlKey || event.altKey || event.metaKey) return;
  const key = event.key.toLowerCase();
  const reading = $('#inspect[open], #license[open]');
  if (reading && key === 'e' && !event.repeat) { event.preventDefault(); return reading.close(); }
  if ($('#directory').open && event.key === 'Tab' && !event.repeat && !event.target.closest('td, header')) { event.preventDefault(); return $('#directory').close(); }
  if (ui.open || !locked()) return;
  if (event.key === 'Tab') event.preventDefault();
  if (talk) return event.repeat ? undefined : talkKey(event);
  keys.add(event.code);
  if (event.repeat) return;
  if (event.key === 'Tab') overlay(ui.directory);
  else if (/^(Digit|Numpad)0$/.test(event.code)) equip('fists');
  else if (key === 'r' && weapon === WEAPONS.spray) changePaint();
  else if (key === 'n' && audible()) changeMusic();
  else if (key === 'm') { muted = !muted; speechSynthesis.cancel(); audio?.[muted ? 'suspend' : 'resume'](); ui.notify(muted ? 'Son coupé' : 'Son activé'); }
  else if (['e', 'f', 'c', 'l'].includes(key)) focus?.[key]?.();
});
addEventListener('keyup', (event) => {
  keys.delete(event.code);
  if (event.key.toLowerCase() === 'v') release();
});
addEventListener('blur', () => { keys.clear(); if (talk && listening) endTalk(); });

// --- Live data ---
function update(agent) {
  const before = agents.get(agent.id);
  agents.set(agent.id, agent);
  if (!people.has(agent.id)) {
    const person = new Person(agent);
    people.set(agent.id, person);
    scene.add(person.mesh);
  }
  dirty.add(agent.id);
  ui.refresh(agent);
  const finished = before?.status === 'working' && agent.status !== 'working';
  if (talk?.id === agent.id) {
    drawTalk();
    if (listening) return;
    if (finished) reply(agent, agent.last.text);
    else if (agent.status === 'working' && agent.activity !== before?.activity) $('#talk blockquote small').textContent = agent.activity;
  } else if (finished) ui.notify(`${agent.name} : ${STATUS[agent.status].label.toLowerCase()}. ${sentence(agent.last.text)}`);
}
function remove(id) {
  const agent = agents.get(id);
  if (!agent) return;
  if (talk?.id === id) endTalk();
  if (talk) talk.group = talk.group.filter((other) => other !== id);
  if (seats.includes(id)) seats[seats.indexOf(id)] = null;
  const person = people.get(id);
  scene.remove(person.mesh);
  person.dispose();
  people.delete(id);
  agents.delete(id);
  const desk = desks[agent.desk];
  desk.group.remove(desk.screen);
  desk.screen.dispose();
  desk.screen = null;
  desk.sign.paint(drawDeskSign(null));
  projectsDirty = true;
  ui.refresh();
}
const RESTART = 'Le bureau a été mis à jour : arrêtez le serveur (Ctrl+C) puis relancez « npm start ».';
function connect() {
  const events = new EventSource(address('events'));
  events.addEventListener('state', ({ data }) => {
    const state = JSON.parse(data);
    ui.notify(state.outdated ? RESTART : '', true);
    for (const project of state.projects) projects.set(project.name, project);
    for (const id of [...agents.keys()]) if (!state.agents.some((a) => a.id === id)) remove(id);
    state.agents.forEach(update);
    projectsDirty = true;
    readLicense();
  });
  events.addEventListener('agent', ({ data }) => update(JSON.parse(data)));
  events.addEventListener('fired', ({ data }) => remove(JSON.parse(data).id));
  events.addEventListener('project', ({ data }) => { const project = JSON.parse(data); projects.set(project.name, project); projectsDirty = true; });
  events.onerror = () => ui.notify(events.readyState === EventSource.CLOSED ? (online ? 'Connexion perdue : rechargez la page.' : RESTART) : 'Serveur injoignable, nouvelle tentative…', true);
}

// --- Loop ---
let last = performance.now();
let slow = 0;
let frames = 0;
function frame(now) {
  const elapsed = now - last;
  last = now;
  const dt = Math.min(elapsed / 1000, 0.05);
  const time = now / 1000;
  if (rest > 0) rest = keys.size ? 0 : rest - dt;
  else if (!talk && locked()) walk(dt);
  if (spraying && locked() && !talk && weapon === WEAPONS.spray) strike();
  camera.position.set(player.x, 1.66 + Math.sin(player.bob) * 0.018, player.z);
  camera.rotation.set(player.pitch, player.yaw, 0);
  if (lounge) camera.position.set(lounge.x, 1.2, lounge.z - 0.6);
  if (rest > 0) {
    camera.position.set(MASSAGE.x, 1.02 + Math.sin(time * 2.2) * 0.012, MASSAGE.z - 0.35);
    camera.rotation.set(0.5 + Math.sin(time * 0.6) * 0.05, Math.sin(time * 0.4) * 0.08, 0);
  }
  shake = Math.max(0, shake - dt);
  tipsy = Math.max(0, tipsy - dt / 90);
  camera.rotation.z = Math.sin(time * 70) * shake * 0.05 + Math.sin(time * 1.1) * tipsy * 0.05;
  drawSea(time);
  market.scroll(dt);
  playMusic();
  for (const { person, turn } of CREW) {
    person.mesh.rotation.y = turn + Math.sin(time * 0.6 + person.phase) * 0.3;
    person.update(dt, time, 'dance', music.station.bpm / 60);
  }
  for (const cat of cats) {
    cat.update(dt, time);
    // About once every 40 seconds per cat; a sleeping cat only purrs.
    if (locked() && Math.random() < dt / 40) catSound(cat, cat.mood === 'sleep' || Math.random() < 0.3);
  }
  masseuse.update(dt, time, 'massage');
  rockets.update(dt, [...people.values()]);
  camera.getWorldDirection(forward);
  seats.forEach((id, seat) => { if (id && people.get(id).seat === null) people.get(id).goTo(seat); });
  for (const [id, person] of people) {
    if (person.seat !== null && seats[person.seat] !== id) person.goBack();
    person.update(dt, time, agents.get(id).status);
  }
  swing = Math.max(0, swing - dt);
  const push = Math.sin((swing / weapon.delay) * Math.PI);
  weapon.mesh.visible = !talk && rest <= 0 && (weapon !== WEAPONS.fists || swing > 0);
  weapon.mesh.position.set(0, Math.sin(player.bob) * 0.006, weapon === WEAPONS.pistol || weapon === WEAPONS.bazooka ? push * 0.05 : weapon === WEAPONS.spray ? 0 : -push * 0.18);
  weapon.mesh.rotation.set(weapon === WEAPONS.bat ? -push * 0.9 : weapon === WEAPONS.pistol ? push * 0.12 : 0, weapon === WEAPONS.bat ? push * 0.5 : 0, 0);
  if (weapon === WEAPONS.drink) {
    weapon.mesh.position.set(-push * 0.13, 0, push * 0.1);
    weapon.mesh.rotation.set(push * 0.3, 0, 0);
  }
  showPrompt();
  renderer.render(scene, camera);

  // Lowers the resolution when the machine cannot keep up.
  if (elapsed < 200) { frames++; if (elapsed > 21) slow++; }
  if (frames === 90) {
    if (slow > 45 && ratio > 0.6) { ratio = Math.max(0.6, ratio * 0.85); resize(); }
    frames = slow = 0;
  }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
$('#start').showModal();

// Handy in the browser console, and used by the browser check.
globalThis.office = { player, agents, people, renderer, seats, cats };
