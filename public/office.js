import * as THREE from 'three';
import { Kit, Panel, FONT, solid, glow, wrap } from './kit.js';

const HEIGHT = 3.2;
const NAVY = '#14263f';
const BLUE = '#2f5b86';
const WOOD = '#c98f5a';
const DARK = '#14181d';

export const STATUS = {
  idle: { label: 'Disponible', color: '#9fb2ba' },
  working: { label: 'En cours', color: '#4fb6e8' },
  done: { label: 'Terminé', color: '#5fd9a0' },
  blocked: { label: 'Bloqué', color: '#f2a14a' },
  error: { label: 'En échec', color: '#ef6b5b' },
  stopped: { label: 'Interrompu', color: '#c9b27a' },
};

// Desks fill from the entrance outwards. Local frame: the partition is at z = 0 and the employee sits at +z.
const COLUMNS = [-4.6, 4.6, -7.2, 7.2, -9.8, 9.8];
const ROWS = [{ z: 4, turn: 0 }, { z: 4, turn: Math.PI }, { z: -4, turn: 0 }, { z: -4, turn: Math.PI }];
export function deskPlace(index) {
  const { z, turn } = ROWS[Math.floor(index / COLUMNS.length)];
  const side = turn ? -1 : 1;
  return { x: COLUMNS[index % COLUMNS.length], z, turn, seat: { x: COLUMNS[index % COLUMNS.length] + 0.1 * side, z: z + 1.16 * side }, aisle: z + 2.7 * side };
}
export const DESKS = COLUMNS.length * ROWS.length;
export const SEATS = [-3, -1, 1, 3].map((x) => ({ x, z: -19.3 }));

export const MASSAGE = { x: 18, z: -11.6 };
export const TERRACE = { x1: 6, x2: 20, z1: 9, z2: 18 };
export const BAR = { x: 16.6, z: 10.7 };
export const LOUNGERS = [9.2, 11.6, 14].map((x) => ({ x, z: 16.2 }));
export const onTerrace = ({ x, z }) => x > TERRACE.x1 && z > TERRACE.z1;

export const colliders = [];
const collide = (x, z, w, d, tall = false) => colliders.push({ x1: x - w / 2, x2: x + w / 2, z1: z - d / 2, z2: z + d / 2, tall });

// True when a wall stands between two points. With a margin, furniture counts too: can something that wide walk there?
export function blocked(ax, az, bx, bz, margin) {
  const dx = bx - ax;
  const dz = bz - az;
  return colliders.some((c) => {
    if (!c.tall && margin === undefined) return false;
    const m = margin ?? 0;
    let from = 0;
    let to = 1;
    for (const [start, delta, low, high] of [[ax, dx, c.x1 - m, c.x2 + m], [az, dz, c.z1 - m, c.z2 + m]]) {
      if (Math.abs(delta) < 1e-6) { if (start < low || start > high) return false; continue; }
      const a = (low - start) / delta;
      const b = (high - start) / delta;
      from = Math.max(from, Math.min(a, b));
      to = Math.min(to, Math.max(a, b));
    }
    return from <= to;
  });
}

function carpet(base, stripes) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 256;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 9000; i++) {
    ctx.fillStyle = Math.random() < 0.5 ? 'rgba(255,255,255,.055)' : 'rgba(0,0,20,.09)';
    ctx.fillRect(Math.random() * 256, Math.random() * 256, 2, 2);
  }
  if (stripes) for (let i = 0; i < 8; i++) { ctx.fillStyle = 'rgba(0,10,30,.2)'; ctx.fillRect(0, i * 32, 256, 5); }
  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}

const sign = (value, color = '#eef4f6', background = NAVY) => (ctx, w, h) => {
  ctx.fillStyle = background;
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = color;
  const size = h * 0.52;
  ctx.font = `600 ${size}px ${FONT}`;
  ctx.font = `600 ${Math.min(size, (size * w * 0.84) / ctx.measureText(value).width)}px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(value, w / 2, h * 0.54);
};

function deskKit() {
  const k = new Kit();
  // Partitions
  k.box(2.44, 1.2, 0.05, NAVY, 0, 0.62, 0).box(2.3, 0.62, 0.02, BLUE, 0, 0.88, 0.03).box(2.5, 0.05, 0.08, '#8296a5', 0, 1.24, 0);
  for (const side of [-1, 1]) {
    k.box(0.05, 1.0, 0.95, BLUE, side * 1.21, 0.52, 0.48).box(0.07, 0.05, 0.99, '#8296a5', side * 1.21, 1.04, 0.48);
    k.box(0.05, 0.4, 0.05, DARK, side * 0.95, 1.45, -0.01);
  }
  // Table and drawers
  k.soft(2.3, 0.045, 0.82, 0.015, WOOD, 0, 0.73, 0.45);
  k.box(0.05, 0.7, 0.7, DARK, -1.08, 0.36, 0.45).soft(0.42, 0.62, 0.6, 0.02, '#e9ecec', 0.88, 0.36, 0.48);
  for (const y of [0.18, 0.38, 0.56]) k.box(0.12, 0.018, 0.02, '#8c989c', 0.88, y, 0.79);
  // Monitor
  k.soft(0.92, 0.54, 0.035, 0.012, DARK, -0.12, 1.09, 0.22).box(0.07, 0.2, 0.04, DARK, -0.12, 0.84, 0.19).soft(0.3, 0.02, 0.2, 0.008, DARK, -0.12, 0.762, 0.24);
  // Keyboard, mat, mouse
  k.soft(0.86, 0.008, 0.34, 0.003, '#24476b', 0.12, 0.757, 0.66).soft(0.42, 0.022, 0.14, 0.006, '#d9dedd', 0.05, 0.772, 0.66);
  for (let row = 0; row < 4; row++) for (let key = 0; key < 12; key++) k.box(0.026, 0.01, 0.024, (row + key) % 11 ? '#3b4650' : '#e98b4a', -0.127 + key * 0.0322, 0.786, 0.612 + row * 0.031);
  k.ball(0.034, 0.02, 0.055, '#f2f4f2', 0.42, 0.775, 0.67);
  // PC tower
  k.soft(0.24, 0.5, 0.46, 0.015, DARK, 0.88, 1.0, 0.36);
  // Speakers, mug, pencils, notebook
  k.soft(0.1, 0.2, 0.1, 0.012, '#20262c', 0.46, 0.85, 0.2).ring(0.03, 0.006, '#65727a', 0.46, 0.83, 0.252).soft(0.1, 0.2, 0.1, 0.012, '#20262c', -0.7, 0.85, 0.2).ring(0.03, 0.006, '#65727a', -0.7, 0.83, 0.252);
  k.tube(0.04, 0.035, 0.09, '#f4f1ea', -0.55, 0.8, 0.62).ring(0.024, 0.006, '#f4f1ea', -0.6, 0.8, 0.62).tube(0.034, 0.034, 0.005, '#4a2c1a', -0.55, 0.843, 0.62);
  k.tube(0.04, 0.04, 0.1, NAVY, -0.88, 0.8, 0.5);
  for (const [dx, tilt, color] of [[0, 0.12, '#e98b4a'], [0.015, -0.15, '#d8483b'], [-0.015, 0.02, '#efc65a']]) k.tube(0.005, 0.005, 0.17, color, -0.88 + dx, 0.88, 0.5, tilt, 0, tilt);
  k.box(0.17, 0.018, 0.23, '#d3643f', -0.86, 0.762, 0.72, 0, 0.25, 0);
  // Plant
  k.tube(0.075, 0.055, 0.13, '#f1efe8', -0.95, 0.82, 0.24).tube(0.066, 0.066, 0.01, '#3a2a1e', -0.95, 0.884, 0.24);
  for (let i = 0; i < 9; i++) k.add(new THREE.SphereGeometry(1, 8, 6).scale(0.028, 0.13, 0.01).translate(0, 0.12, 0), i % 2 ? '#3f8f4c' : '#5aac58', -0.95, 0.88, 0.24, 0.25 + (i % 3) * 0.24, i * 0.7, 0);
  // Pinned papers
  k.box(0.17, 0.23, 0.005, '#f3f1ea', -0.82, 0.93 + 0.12, 0.045, 0, 0, 0.05).box(0.12, 0.1, 0.005, '#dd4f3d', 0.62, 1.1, 0.045, 0, 0, -0.06).box(0.11, 0.09, 0.005, '#f3f1ea', 0.63, 0.97, 0.045, 0, 0, 0.05);
  // Chair
  k.soft(0.5, 0.08, 0.48, 0.035, NAVY, 0.1, 0.46, 1.2).soft(0.46, 0.58, 0.06, 0.03, NAVY, 0.1, 0.86, 1.5, 0.1, 0, 0).box(0.05, 0.3, 0.03, DARK, 0.1, 0.6, 1.49);
  k.tube(0.03, 0.03, 0.3, '#5d676d', 0.1, 0.28, 1.2);
  for (let i = 0; i < 5; i++) {
    const a = i * Math.PI * 0.4;
    k.box(0.04, 0.03, 0.28, DARK, 0.1 + Math.sin(a) * 0.14, 0.11, 1.2 + Math.cos(a) * 0.14, 0, a, 0).ball(0.032, 0.032, 0.032, DARK, 0.1 + Math.sin(a) * 0.27, 0.035, 1.2 + Math.cos(a) * 0.27);
  }
  return k;
}

function deskLights() {
  const k = new Kit();
  for (const y of [0.88, 1.12]) k.ring(0.085, 0.006, '#7fdcff', 0.88, y, 0.592).ring(0.05, 0.003, '#3d8fc0', 0.88, y, 0.592);
  return k.box(0.014, 0.014, 0.004, '#ffffff', 0.96, 1.225, 0.592);
}

export function buildOffice(scene, desks) {
  const walls = new Kit();
  const lamps = new Kit();
  const add = (object, x, y, z, turn = 0) => { object.position.set(x, y, z); object.rotation.y = turn; scene.add(object); return object; };

  function wall(x1, z1, x2, z2, color = '#e4e9ea') {
    const alongX = z1 === z2;
    const length = Math.abs(alongX ? x2 - x1 : z2 - z1);
    const [x, z] = [(x1 + x2) / 2, (z1 + z2) / 2];
    const box = (l, h, t, c, y, shift = 0) => (alongX ? walls.box(l, h, t, c, x + shift, y, z) : walls.box(t, h, l, c, x, y, z + shift));
    box(length + 0.16, HEIGHT, 0.16, color, HEIGHT / 2);
    box(length + 0.17, 0.12, 0.2, DARK, 0.06);
    box(length + 0.17, 0.16, 0.2, NAVY, HEIGHT - 0.08);
    const count = Math.round(length / 1.3);
    for (let i = 1; i < count; i++) box(0.018, HEIGHT - 0.28, 0.168, '#7d8b92', HEIGHT / 2 - 0.02, -length / 2 + (i * length) / count);
    collide(x, z, alongX ? length + 0.16 : 0.16, alongX ? 0.16 : length + 0.16, true);
  }
  // A wall with a 2.4 m opening in its middle.
  function doorway(x1, z1, x2, z2) {
    const alongX = z1 === z2;
    const [x, z] = [(x1 + x2) / 2, (z1 + z2) / 2];
    if (alongX) { wall(x1, z, x - 1.2, z); wall(x + 1.2, z, x2, z); } else { wall(x, z1, x, z - 1.2); wall(x, z + 1.2, x, z2); }
    walls.box(alongX ? 2.4 : 0.2, 0.85, alongX ? 0.2 : 2.4, NAVY, x, HEIGHT - 0.425, z);
    for (const side of [-1, 1]) walls.box(alongX ? 0.08 : 0.24, 2.4, alongX ? 0.24 : 0.08, DARK, x + (alongX ? side * 1.2 : 0), 1.2, z + (alongX ? 0 : side * 1.2));
  }
  function room(x1, x2, z1, z2, floor, outdoor) {
    const [w, d, x, z] = [x2 - x1, z2 - z1, (x1 + x2) / 2, (z1 + z2) / 2];
    floor.repeat.set(w / 2, d / 2);
    const ground = add(new THREE.Mesh(new THREE.PlaneGeometry(w, d).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ map: floor, roughness: 0.95 })), x, 0, z);
    ground.receiveShadow = true;
    if (outdoor) return;
    add(new THREE.Mesh(new THREE.PlaneGeometry(w, d).rotateX(Math.PI / 2), new THREE.MeshStandardMaterial({ color: '#2a343d', roughness: 1 })), x, HEIGHT, z);
    const [nx, nz] = [Math.round(w / 2.6), Math.round(d / 2)];
    for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) lamps.box(1.5, 0.02, 0.85, '#f4faff', x1 + ((i + 0.5) * w) / nx, HEIGHT - 0.012, z1 + ((j + 0.5) * d) / nz);
    for (let i = 1; i < nx; i++) walls.box(0.05, 0.05, d, DARK, x1 + (i * w) / nx, HEIGHT - 0.025, z);
    for (let j = 1; j < nz; j++) walls.box(w, 0.05, 0.05, DARK, x, HEIGHT - 0.025, z1 + (j * d) / nz);
  }

  room(-13, 13, -9, 9, carpet('#1750a6'));
  room(-7, 7, -21, -9, carpet('#17436f', true));
  room(13, 23, -6, 6, carpet('#a9b4b6'));
  room(-25, -13, -6, 6, carpet('#1750a6'));
  room(-6, 6, 9, 18, carpet('#17436f', true));
  room(13, 23, -15, -6, carpet('#8a5f42', true));
  room(-19, -6, 9, 18, carpet('#26343f', true));
  room(TERRACE.x1, TERRACE.x2, TERRACE.z1, TERRACE.z2, carpet('#b58a60', true), true);

  doorway(-13, 9, 13, 9);
  doorway(-6, 9, -6, 18); wall(-19, 9, -13, 9); wall(-19, 9, -19, 18); wall(-19, 18, -6, 18); doorway(6, 9, 6, 18); wall(-6, 18, 6, 18); wall(13, 9, 20, 9);
  doorway(-13, -9, 13, -9);
  doorway(-13, -9, -13, 9);
  doorway(13, -9, 13, 9);
  wall(-7, -21, -7, -9); wall(7, -21, 7, -9); wall(-7, -21, 7, -21, '#2b2420');
  wall(23, -6, 23, 6); doorway(13, -6, 23, -6); wall(13, 6, 23, 6);
  wall(13, -15, 13, -6, '#ead9c4'); wall(23, -15, 23, -6, '#ead9c4'); wall(13, -15, 23, -15, '#d9c0a3');
  wall(-25, -6, -25, 6); wall(-25, -6, -13, -6); wall(-25, 6, -13, 6);

  // Door signs, on both sides
  for (const [label, back, x, z, turn] of [['RÉUNION', 'BULLPEN', 0, -9, 0], ['ARMURERIE', 'BULLPEN', 13, 0, -Math.PI / 2], ['STUDIO', 'BULLPEN', -13, 0, Math.PI / 2], ['LICENCE', 'BULLPEN', 0, 9, Math.PI], ['MASSAGE', 'ARMURERIE', 18, -6, 0], ['TERRASSE', 'LICENCE', 6, 13.5, -Math.PI / 2], ['BOURSE', 'LICENCE', -6, 13.5, Math.PI / 2]]) {
    const [nx, nz] = [Math.sin(turn) * 0.11, Math.cos(turn) * 0.11];
    add(new Panel(2.2, 0.42, 512, sign(label)), x + nx, 2.78, z + nz, turn);
    add(new Panel(2.2, 0.42, 512, sign(back)), x - nx, 2.78, z - nz, turn + Math.PI);
  }
  add(new Panel(3.6, 0.7, 768, sign('BULLPEN')), 7, 2.3, 8.9, Math.PI);

  // Desks: one instanced mesh for all of them
  const spots = [...Array(desks).keys()].map(deskPlace);
  const instanced = (kit, material) => {
    const mesh = new THREE.InstancedMesh(kit.geometry(), material, desks);
    const dummy = new THREE.Object3D();
    spots.forEach((s, i) => { dummy.position.set(s.x, 0, s.z); dummy.rotation.y = s.turn; dummy.updateMatrix(); mesh.setMatrixAt(i, dummy.matrix); });
    mesh.computeBoundingSphere();
    scene.add(mesh);
    return mesh;
  };
  const deskMesh = instanced(deskKit(), solid);
  deskMesh.castShadow = deskMesh.receiveShadow = true;
  instanced(deskLights(), glow);
  for (const s of spots) collide(s.x, s.z + Math.cos(s.turn) * 0.45, 2.5, 0.98);

  // Meeting room
  const meeting = new Kit();
  meeting.soft(8.6, 0.09, 1.1, 0.04, '#c4703a', 0, 0.78, -18.2).box(8.2, 0.62, 0.06, NAVY, 0, 0.42, -17.8).box(8.2, 0.05, 0.08, '#e98b4a', 0, 0.14, -17.79);
  for (const s of SEATS) meeting.soft(0.52, 0.09, 0.5, 0.03, NAVY, s.x, 0.46, s.z - 0.04).soft(0.5, 0.75, 0.08, 0.03, '#d9a676', s.x, 0.92, s.z - 0.34).tube(0.04, 0.2, 0.42, DARK, s.x, 0.22, s.z);
  for (const side of [-1, 1]) for (let i = 0; i < 14; i++) meeting.box(0.09, 2.75, 0.07, i % 2 ? '#b5622f' : '#c9783f', side * (2.35 + i * 0.16), 1.5, -20.88);
  meeting.soft(0.9, 0.95, 0.45, 0.03, NAVY, 0, 0.48, -13.9).box(0.7, 0.03, 0.47, '#e98b4a', 0, 0.2, -13.9).soft(1.35, 0.07, 0.75, 0.03, '#e2a878', 0, 1.02, -13.9, 0.32, 0, 0);
  collide(0, -18.2, 8.6, 1.1); collide(0, -13.9, 1.35, 0.7);
  const meetingMesh = add(meeting.mesh(), 0, 0, 0);
  meetingMesh.castShadow = meetingMesh.receiveShadow = true;
  const podium = add(new Panel(1.25, 0.64, 512, sign('RÉUNION', '#eef4f6', '#23405e')), 0, 1.062, -13.89);
  podium.rotation.x = -Math.PI / 2 + 0.32;
  add(new Panel(0.7, 0.95, 256, sign('STUDIO', '#eef4f6', '#23405e')), -3.4, 1.9, -20.82);
  add(new Panel(0.7, 0.95, 256, sign('REVUE', '#eef4f6', '#23405e')), 3.4, 1.9, -20.82);
  const meetingScreen = add(new Panel(3.4, 1.9, 1024), 0, 1.95, -20.88);
  const plates = SEATS.map((s, i) => add(new Panel(0.7, 0.17, 256, sign(`0${i + 1}`)), s.x, 0.73, -17.63));

  // Licence room: three wall screens above a counter
  const counter = add(new Kit().soft(10.6, 0.8, 0.5, 0.03, NAVY, 0, 0.4, 17.55).soft(10.7, 0.05, 0.58, 0.02, WOOD, 0, 0.82, 17.55).box(10.4, 0.04, 0.52, '#e98b4a', 0, 0.12, 17.55).mesh(), 0, 0, 0);
  counter.castShadow = counter.receiveShadow = true;
  collide(0, 17.55, 10.7, 0.6);
  const licenseScreens = [3.6, 0, -3.6].map((x) => {
    add(new Kit().soft(3.5, 2.14, 0.06, 0.02, NAVY, 0, 0, 0).mesh(), x, 1.98, 17.88);
    return add(new Panel(3.36, 2, 1024), x, 1.98, 17.84, Math.PI);
  });

  // Stock room: a big screen, eight around it, a ticker, and a desk facing them
  const trading = new Kit().soft(5.1, 2.64, 0.06, 0.02, NAVY, -18.88, 1.45, 13.5, 0, Math.PI / 2, 0);
  const screens = [9.12, 17.88].flatMap((z) => [-17.2, -14.4, -11.6, -8.8].map((x) => {
    trading.soft(2.52, 1.64, 0.06, 0.02, NAVY, x, 1.75, z);
    return add(new Panel(2.4, 1.52, 640), x, 1.75, z === 9.12 ? 9.16 : 17.84, z === 9.12 ? 0 : Math.PI);
  }));
  trading.soft(0.9, 0.06, 4.4, 0.02, WOOD, -13.6, 0.76, 13.5).box(0.06, 0.6, 4.2, NAVY, -13.95, 0.42, 13.5).box(0.08, 0.04, 4.2, '#e98b4a', -13.95, 0.14, 13.5);
  for (const z of [12, 13.5, 15]) {
    trading.soft(0.16, 0.02, 0.44, 0.006, '#d9dedd', -13.45, 0.8, z).ball(0.055, 0.02, 0.034, '#f2f4f2', -13.45, 0.8, z - 0.36).tube(0.04, 0.035, 0.09, '#f4f1ea', -13.7, 0.835, z + 0.45);
    trading.soft(0.48, 0.08, 0.5, 0.035, NAVY, -12.75, 0.46, z).soft(0.06, 0.5, 0.46, 0.03, NAVY, -12.48, 0.8, z).tube(0.03, 0.22, 0.42, DARK, -12.75, 0.21, z);
    collide(-12.7, z, 0.5, 0.5);
  }
  collide(-13.6, 13.5, 0.9, 4.4);
  const tradingMesh = add(trading.mesh(), 0, 0, 0);
  tradingMesh.castShadow = tradingMesh.receiveShadow = true;
  const ticker = add(new Panel(8.7, 0.24, 2048), -18.9, 2.92, 13.5, Math.PI / 2);
  ticker.material.map.wrapS = THREE.RepeatWrapping;
  const market = { main: add(new Panel(4.96, 2.5, 1400), -18.84, 1.45, 13.5, Math.PI / 2), wall: screens, ticker };

  // Armory
  const armory = new Kit();
  armory.box(0.1, 2.2, 7, '#20303f', 22.86, 1.4, 0).box(0.12, 0.05, 7, '#e98b4a', 22.85, 2.45, 0).box(0.12, 0.05, 7, '#e98b4a', 22.85, 0.42, 0);
  armory.soft(0.7, 0.85, 6.4, 0.03, '#20303f', 22.35, 0.43, 0).soft(0.76, 0.05, 6.5, 0.02, WOOD, 22.35, 0.88, 0);
  for (const [x, z] of [[14.9, -5.3], [17, 5.3]]) armory.soft(3, 0.08, 0.5, 0.03, '#7b4527', x, 0.46, z).box(0.08, 0.42, 0.4, DARK, x - 1.2, 0.22, z).box(0.08, 0.42, 0.4, DARK, x + 1.2, 0.22, z);
  collide(22.35, 0, 0.8, 6.5); collide(14.9, -5.3, 3, 0.5); collide(17, 5.3, 3, 0.5);
  const armoryMesh = add(armory.mesh(), 0, 0, 0);
  armoryMesh.castShadow = armoryMesh.receiveShadow = true;
  add(new Panel(3.4, 0.5, 512, sign('ARMURERIE')), 22.8, 2.75, 0, -Math.PI / 2);
  const rack = add(batKit().mesh(), 22.72, 1.95, -2.3);
  rack.rotation.x = Math.PI / 2;
  rack.scale.setScalar(1.7);
  add(new Panel(1.9, 0.9, 256, sign('', '#fff', '#c9d2d3')), 22.79, 1.55, 1.6, -Math.PI / 2);
  add(pistolKit().mesh(), 22.72, 1.5, 1.6).scale.setScalar(3.2);

  // Massage room
  const spa = new Kit();
  const { x: mx, z: mz } = MASSAGE;
  spa.soft(0.78, 0.12, 2, 0.05, '#f3eee4', mx, 0.76, mz).soft(0.8, 0.05, 1.1, 0.02, '#8fc7bd', mx, 0.83, mz + 0.42).soft(0.5, 0.1, 0.3, 0.045, '#ffffff', mx, 0.86, mz - 0.8);
  for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) spa.box(0.06, 0.7, 0.06, '#7b4527', mx + sx * 0.32, 0.35, mz + sz * 0.88);
  for (let i = 0; i < 30; i++) spa.box(0.1, 2.75, 0.07, i % 2 ? '#a9744a' : '#bd8857', 15.7 + i * 0.16, 1.5, -14.88);
  spa.soft(2.4, 0.85, 0.45, 0.03, '#7b4527', 14.6, 0.43, -14.6).soft(2.5, 0.05, 0.5, 0.02, WOOD, 14.6, 0.87, -14.6);
  for (let i = 0; i < 4; i++) spa.tube(0.075, 0.075, 0.36, i % 2 ? '#ffffff' : '#8fc7bd', 14 + (i % 2) * 0.2, 0.97 + Math.floor(i / 2) * 0.14, -14.6, Math.PI / 2, 0, 0);
  for (const [px, pz] of [[22.4, -14.4], [22.4, -6.7], [13.6, -6.7]]) {
    spa.tube(0.2, 0.15, 0.4, '#e8dfd0', px, 0.2, pz);
    for (let i = 0; i < 14; i++) spa.add(new THREE.SphereGeometry(1, 8, 6).scale(0.055, 0.42, 0.015).translate(0, 0.42, 0), i % 2 ? '#3f8f4c' : '#5aac58', px, 0.38, pz, 0.2 + (i % 3) * 0.25, i * 0.75, 0);
    collide(px, pz, 0.4, 0.4);
  }
  const candles = new Kit();
  for (const [cx, h] of [[15, 0.12], [15.15, 0.18], [15.32, 0.09]]) { spa.tube(0.035, 0.035, h, '#f6ecd9', cx, 0.9 + h / 2, -14.6); candles.ball(0.012, 0.028, 0.012, '#ffc46b', cx, 0.93 + h, -14.6); }
  collide(mx, mz, 0.85, 2.05); collide(14.6, -14.6, 2.5, 0.5);
  const spaMesh = add(spa.mesh(), 0, 0, 0);
  spaMesh.castShadow = spaMesh.receiveShadow = true;
  add(candles.mesh(glow), 0, 0, 0);

  // Terrace: glass railing, dance floor, bar, sunbeds and a string of lights
  const deck = new Kit();
  const bulbs = new Kit();
  const glass = new Kit();
  const { x1, x2, z1, z2 } = TERRACE;
  glass.box(x2 - x1, 0.86, 0.02, '#cfeaf2', (x1 + x2) / 2, 0.47, z2).box(0.02, 0.86, z2 - z1, '#cfeaf2', x2, 0.47, (z1 + z2) / 2);
  deck.box(x2 - x1 + 0.1, 0.05, 0.1, WOOD, (x1 + x2) / 2, 0.92, z2).box(0.1, 0.05, z2 - z1, WOOD, x2, 0.92, (z1 + z2) / 2);
  for (let x = x1 + 2; x <= x2; x += 2) deck.box(0.05, 0.92, 0.05, '#eef1f0', x, 0.46, z2);
  for (let z = z1 + 1.5; z < z2; z += 1.5) deck.box(0.05, 0.92, 0.05, '#eef1f0', x2, 0.46, z);
  collide((x1 + x2) / 2, z2, x2 - x1, 0.12); collide(x2, (z1 + z2) / 2, 0.12, z2 - z1);
  for (let i = 0; i < 6; i++) for (let j = 0; j < 5; j++) deck.box(0.68, 0.02, 0.68, ['#e2557a', '#f2c14e', '#3fb8af'][(i + j) % 3], 9 + i * 0.7, 0.01, 9.75 + j * 0.7);
  deck.soft(4, 1.02, 0.5, 0.03, '#8a5532', BAR.x, 0.52, BAR.z).soft(4.2, 0.06, 0.7, 0.025, '#f1e3cb', BAR.x, 1.06, BAR.z).box(4.02, 0.05, 0.52, '#3fb8af', BAR.x, 0.2, BAR.z);
  collide(BAR.x, BAR.z, 4.2, 0.7);
  const drinks = ['#3f8f4c', '#b5651d', '#f5a3a8', '#e9e4d2', '#ff7a2a', '#7c2f1c'];
  for (const y of [1.45, 1.95]) {
    deck.box(3.6, 0.04, 0.24, WOOD, BAR.x, y, 9.22);
    for (let i = 0; i < 14; i++) deck.tube(0.036, 0.036, 0.2, drinks[(i * 5 + Math.round(y)) % 6], BAR.x - 1.6 + i * 0.246, y + 0.12, 9.22).tube(0.012, 0.02, 0.09, drinks[(i * 5 + Math.round(y)) % 6], BAR.x - 1.6 + i * 0.246, y + 0.265, 9.22);
  }
  for (const x of [-1.3, 0, 1.3]) { deck.tube(0.19, 0.19, 0.06, '#e2557a', BAR.x + x, 0.76, BAR.z + 0.85).tube(0.025, 0.16, 0.74, '#eef1f0', BAR.x + x, 0.37, BAR.z + 0.85); collide(BAR.x + x, BAR.z + 0.85, 0.36, 0.36); }
  for (const { x, z } of LOUNGERS) {
    deck.soft(0.7, 0.1, 1.35, 0.04, '#fbf6ea', x, 0.4, z + 0.3).soft(0.7, 0.1, 0.85, 0.04, '#fbf6ea', x, 0.65, z - 0.62, 0.75, 0, 0).soft(0.4, 0.09, 0.22, 0.04, '#3fb8af', x, 0.86, z - 0.77, 0.75, 0, 0);
    for (const side of [-1, 1]) deck.box(0.05, 0.05, 1.9, WOOD, x + side * 0.33, 0.32, z).box(0.05, 0.32, 0.05, WOOD, x + side * 0.33, 0.16, z + 0.85).box(0.05, 0.32, 0.05, WOOD, x + side * 0.33, 0.16, z - 0.7);
    collide(x, z, 0.75, 1.95);
  }
  for (const [x, color] of [[10.4, '#e2557a'], [12.8, '#3fb8af']]) {
    deck.tube(0.025, 0.025, 2.4, '#eef1f0', x, 1.2, 14.9).tube(0.24, 0.28, 0.08, '#8296a5', x, 0.04, 14.9).add(new THREE.ConeGeometry(1.25, 0.4, 8), color, x, 2.5, 14.9);
    collide(x, 14.9, 0.3, 0.3);
  }
  for (const [px, pz] of [[19.3, 17.3], [6.8, 17.3], [19.4, 9.7]]) {
    deck.tube(0.3, 0.22, 0.5, '#e8dfd0', px, 0.25, pz).tube(0.06, 0.09, 1.9, '#8a6a48', px, 1.4, pz);
    for (let i = 0; i < 9; i++) deck.add(new THREE.SphereGeometry(1, 8, 6).scale(0.11, 0.62, 0.02).translate(0, 0.55, 0).rotateX(1 + (i % 3) * 0.3).rotateY(i * 0.7), i % 2 ? '#3f8f4c' : '#5aac58', px, 2.3, pz);
    collide(px, pz, 0.6, 0.6);
  }
  deck.soft(1, 1.5, 0.5, 0.08, '#8a2f3f', 7.2, 0.75, 9.42).soft(0.8, 0.34, 0.06, 0.02, '#2b1420', 7.2, 1.16, 9.67).box(0.76, 0.5, 0.03, '#2b1420', 7.2, 0.52, 9.68);
  for (let i = 0; i < 7; i++) deck.box(0.03, 0.46, 0.03, '#c9a05a', 6.9 + i * 0.1, 0.52, 9.7);
  for (const side of [-1, 1]) bulbs.capsule(0.03, 1.1, side < 0 ? '#ff9ac0' : '#7fe0d6', 7.2 + side * 0.45, 0.8, 9.67);
  bulbs.capsule(0.03, 0.8, '#ffd9a0', 7.2, 1.42, 9.67, 0, 0, Math.PI / 2);
  collide(7.2, 9.42, 1, 0.55);
  const jukebox = add(new Panel(0.74, 0.28, 384), 7.2, 1.16, 9.705);
  for (const z of [9.6, 13.4]) for (let i = 0; i <= 28; i++) {
    const sag = 2.95 - Math.sin((i / 28) * Math.PI) * 0.4;
    bulbs.ball(0.035, 0.045, 0.035, i % 2 ? '#ffd9a0' : '#fff1cf', x1 + 0.2 + i * 0.48, sag, z);
  }
  for (const z of [9.6, 13.4]) deck.tube(0.03, 0.03, 3, '#eef1f0', x2 - 0.1, 1.5, z);
  const deckMesh = add(deck.mesh(), 0, 0, 0);
  deckMesh.castShadow = deckMesh.receiveShadow = true;
  add(bulbs.mesh(glow), 0, 0, 0);
  add(glass.mesh(new THREE.MeshStandardMaterial({ vertexColors: true, transparent: true, opacity: 0.18, roughness: 0.05, depthWrite: false })), 0, 0, 0);

  const shell = add(walls.mesh(), 0, 0, 0);
  shell.receiveShadow = true;
  add(lamps.mesh(glow), 0, 0, 0);

  // Bullpen furniture: clock and water cooler
  add(new Panel(0.7, 0.7, 128, (ctx) => {
    ctx.fillStyle = NAVY; ctx.fillRect(0, 0, 128, 128);
    ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(64, 64, 56, 0, 7); ctx.fill();
    ctx.lineWidth = 5; ctx.strokeStyle = DARK; ctx.beginPath(); ctx.moveTo(64, 30); ctx.lineTo(64, 64); ctx.lineTo(88, 76); ctx.stroke();
  }), 5, 2.4, -8.9);
  const cooler = new Kit().soft(0.36, 1, 0.36, 0.03, '#eef1f0', -2.6, 0.5, -8.6).tube(0.14, 0.14, 0.4, '#7cc4ea', -2.6, 1.22, -8.6).box(0.2, 0.2, 0.02, DARK, -2.6, 0.78, -8.41).mesh();
  add(cooler, 0, 0, 0);
  collide(-2.6, -8.6, 0.4, 0.4);

  return { meetingScreen, plates, licenseScreens, market, jukebox };
}

export const nameplate = sign;

export const batKit = () => new Kit().tube(0.035, 0.017, 0.62, '#d9a05e', 0, 0.42, 0).ball(0.035, 0.018, 0.035, '#d9a05e', 0, 0.73, 0).tube(0.018, 0.018, 0.22, '#2b2420', 0, 0.02, 0).tube(0.028, 0.028, 0.02, '#2b2420', 0, -0.1, 0);
export const pistolKit = () => new Kit().soft(0.034, 0.045, 0.21, 0.006, '#22272c', 0, 0.05, -0.05).box(0.028, 0.03, 0.18, '#3a4249', 0, 0.018, -0.04).soft(0.032, 0.12, 0.05, 0.008, '#191d21', 0, -0.045, 0.035, 0.22, 0, 0).ring(0.02, 0.004, '#22272c', 0, -0.01, -0.015, 0, Math.PI / 2, 0).tube(0.008, 0.008, 0.01, '#0a0a0a', 0, 0.055, -0.157, Math.PI / 2, 0, 0);

const images = new Map();
export function loadImage(url, ready) {
  let image = images.get(url);
  if (!image) {
    if (images.size > 80) images.delete(images.keys().next().value);
    images.set(url, image = new Image());
    image.src = url;
  }
  if (image.complete) return image.naturalWidth ? image : null;
  image.addEventListener('load', ready, { once: true });
  return null;
}

function cover(ctx, image, x, y, w, h) {
  const scale = Math.max(w / image.naturalWidth, h / image.naturalHeight);
  const [sw, sh] = [w / scale, h / scale];
  ctx.drawImage(image, (image.naturalWidth - sw) / 2, (image.naturalHeight - sh) / 2, sw, sh, x, y, w, h);
}

// The employee's monitor: latest capture, project, role, status, current activity.
export const drawScreen = (agent, color, image) => (ctx, w, h) => {
  const u = w / 100;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = '#0c1518';
  ctx.fillRect(0, 0, w, h);
  if (image) cover(ctx, image, 0, 0, w * 0.62, h * 0.66);
  else {
    ctx.fillStyle = '#8fd6cd';
    ctx.font = `${3.2 * u}px Consolas, monospace`;
    wrap(ctx, agent.task ? `> ${agent.task}` : '> en attente de consigne', 3 * u, 7 * u, 56 * u, 4.6 * u, 6);
  }
  ctx.fillStyle = color;
  ctx.fillRect(w * 0.62, 0, w * 0.38, 9 * u);
  ctx.fillStyle = '#0c1518';
  ctx.font = `600 ${4.4 * u}px ${FONT}`;
  ctx.fillText(agent.project.toUpperCase(), 65 * u, 6.2 * u, 33 * u);
  ctx.fillStyle = '#f0f5f4';
  ctx.font = `600 ${5 * u}px ${FONT}`;
  ctx.fillText(agent.role, 65 * u, 16 * u, 33 * u);
  ctx.fillStyle = STATUS[agent.status].color;
  ctx.font = `${4 * u}px ${FONT}`;
  ctx.fillText(STATUS[agent.status].label, 65 * u, 24 * u, 33 * u);
  ctx.fillStyle = '#9fb2ba';
  if (agent.last) ctx.fillText(new Date(agent.last.date).toLocaleString('fr-FR', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }), 65 * u, 31 * u, 33 * u);
  ctx.fillStyle = '#e8e1d6';
  ctx.fillRect(0, h * 0.66, w, h * 0.34);
  ctx.fillStyle = '#14181d';
  ctx.font = `${4.4 * u}px ${FONT}`;
  wrap(ctx, agent.activity || agent.last?.text || 'Aucun rapport pour le moment', 4 * u, h * 0.66 + 7.5 * u, 92 * u, 5.4 * u, 2);
};

export const drawProject = (project, agents, image) => (ctx, w, h) => {
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#101c22';
  ctx.fillRect(0, 0, w, h);
  if (image) cover(ctx, image, 0, h * 0.16, w, h * 0.7);
  ctx.fillStyle = NAVY;
  ctx.fillRect(0, 0, w, h * 0.16);
  ctx.fillRect(0, h * 0.86, w, h * 0.14);
  ctx.fillStyle = '#eef4f6';
  ctx.font = `700 ${h * 0.09}px ${FONT}`;
  ctx.fillText(project.name.toUpperCase(), w / 2, h * 0.085, w * 0.9);
  ctx.fillStyle = project.color;
  ctx.font = `${h * 0.05}px ${FONT}`;
  const busy = agents.filter((a) => a.status === 'working').length;
  ctx.fillText(`${agents.length} agent${agents.length > 1 ? 's' : ''}, ${busy} au travail`, w / 2, h * 0.93, w * 0.9);
  if (!image) { ctx.fillStyle = '#6f8791'; ctx.fillText('Pas encore de capture', w / 2, h * 0.5); }
};

const board = (title, draw) => (ctx, w, h) => {
  ctx.fillStyle = '#0c1518';
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = '#5fd9cb';
  ctx.fillRect(0, 0, w, 84);
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  const write = (value, x, y, size, color = '#f0f5f4', width = w - x - 48) => {
    ctx.fillStyle = color;
    ctx.font = `${size > 40 ? 600 : 400} ${size}px ${FONT}`;
    ctx.fillText(value, x, y, width);
  };
  write(title, 48, 58, 46, '#0c1518');
  draw(ctx, write, w, h);
};
const DIM = '#9fb2ba';
const when = (iso) => new Date(iso).toLocaleString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });
export const count = (value) => new Intl.NumberFormat('fr-FR', { notation: 'compact', maximumFractionDigits: 1 }).format(value);

// The three licence screens: subscription, what is left, what the team has used.
export function drawLicense(license, error, agents) {
  const waiting = (write) => write(error || 'Lecture en cours…', 48, 170, 34, error ? '#ef6b5b' : DIM);
  const plan = !license?.loggedIn ? 'Non connecté' : license.plan ? `Claude ${license.plan[0].toUpperCase()}${license.plan.slice(1)}` : 'Clé API';
  return [
    board('Abonnement', (ctx, write) => {
      if (!license) return waiting(write);
      write(plan, 48, 190, 84);
      if (!license.loggedIn) return write('Lancez « claude auth login » dans un terminal.', 48, 260, 34, DIM);
      write('Organisation', 48, 280, 32, DIM);
      write(license.organisation || 'Aucune', 48, 326, 42);
      write('Connexion valable jusqu’au', 48, 408, 32, DIM);
      write(license.loginExpiresAt ? when(license.loginExpiresAt) : 'Non précisé', 48, 454, 42);
      if (license.offer) write(`Offre ${license.offer.label} jusqu’au ${new Date(license.offer.until).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' })}`, 48, 512, 32, '#4fb6e8');
      write(`Relevé à ${new Date(license.date).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}`, 48, 560, 28, DIM);
    }),
    board('Utilisation', (ctx, write, w) => {
      if (!license) return waiting(write);
      if (!license.limits.length) return write('Claude Code n’indique aucune limite pour ce compte.', 48, 170, 34, DIM);
      // shortcut: the screen has room for three limits, the details sheet lists them all.
      license.limits.slice(0, 3).forEach((limit, i) => {
        const y = 150 + i * 168;
        const color = limit.used >= 90 ? '#ef6b5b' : limit.used >= 70 ? '#f2a14a' : '#5fd9a0';
        write(limit.name, 48, y, 36, '#f0f5f4', w - 470);
        if (license.offer) write(license.offer.label, 64 + ctx.measureText(limit.name).width, y, 34, '#4fb6e8', 90);
        ctx.textAlign = 'right';
        write(`${Math.round(limit.used)} % utilisés`, w - 48, y + 2, 44, color, 320);
        ctx.textAlign = 'left';
        ctx.fillStyle = '#22363d';
        ctx.fillRect(48, y + 22, w - 96, 30);
        ctx.fillStyle = color;
        ctx.fillRect(48, y + 22, ((w - 96) * Math.min(100, limit.used)) / 100, 30);
        const reset = limit.resetsAt ? when(limit.resetsAt) : limit.resets;
        write(`Reste ${Math.max(0, Math.round(100 - limit.used))} %${reset ? `, remise à zéro ${reset}` : ''}`, 48, y + 90, 28, DIM);
      });
    }),
    board('Tokens de l’équipe', (ctx, write, w) => {
      const total = (a) => a.tokens.input + a.tokens.cached + a.tokens.output;
      const sum = (pick) => agents.reduce((value, a) => value + pick(a), 0);
      write(count(sum(total)), 48, 190, 84);
      write(`${count(sum((a) => a.tokens.input))} lus, ${count(sum((a) => a.tokens.cached))} relus du cache, ${count(sum((a) => a.tokens.output))} écrits`, 48, 240, 30, DIM);
      [...agents].sort((a, b) => total(b) - total(a)).slice(0, 5).forEach((agent, i) => {
        const y = 312 + i * 58;
        write(agent.name, 48, y, 36, '#f0f5f4', 260);
        write(agent.role, 320, y, 30, DIM, w - 620);
        ctx.textAlign = 'right';
        write(count(total(agent)), w - 48, y, 36, '#f0f5f4', 220);
        ctx.textAlign = 'left';
      });
    }),
  ];
}

export const drawDeskSign = (agent) => (ctx, w, h) => {
  ctx.fillStyle = '#101a28';
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = agent ? STATUS[agent.status].color : '#3d5163';
  ctx.fillRect(0, 0, w * 0.018, h);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = agent ? '#f2f6f7' : '#7e95a3';
  ctx.font = `600 ${h * 0.4}px ${FONT}`;
  ctx.fillText(agent ? agent.name : 'Poste libre', w / 2, h * (agent ? 0.32 : 0.53), w * 0.92);
  if (!agent) return;
  ctx.font = `${h * 0.29}px ${FONT}`;
  ctx.fillText(agent.role, w / 2, h * 0.74, w * 0.92);
};
