import * as THREE from 'three';
import { Kit } from './kit.js';
import { deskPlace, SEATS } from './office.js';

const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8 });
const SKIN = ['#f0c8a4', '#d9a57c', '#a86f48', '#7a4a2e', '#543220', '#eab98f'];
const HAIR = ['#1c1613', '#3b2417', '#6e4526', '#b98544', '#8a8a88', '#7c2f1c'];
const TOP = ['#e8e4da', '#8c2f2b', '#23625f', '#d98a35', '#2f4a78', '#5c6b45', '#6d4f3a', '#c9ced0'];
const PANTS = ['#1f2733', '#3b3f46', '#51443a', '#22385a'];

// Bones, in order. Everything is modelled standing up and facing -z.
const BONES = [
  ['hips', -1, 0, 0.92, 0], ['chest', 0, 0, 1.0, 0], ['head', 1, 0, 1.47, 0],
  ['armL', 1, -0.215, 1.39, 0], ['armR', 1, 0.215, 1.39, 0], ['foreL', 3, -0.225, 1.12, 0], ['foreR', 4, 0.225, 1.12, 0],
  ['legL', 0, -0.095, 0.9, 0], ['legR', 0, 0.095, 0.9, 0], ['shinL', 7, -0.095, 0.5, 0], ['shinR', 8, 0.095, 0.5, 0],
];

const hash = (value) => [...value].reduce((h, c) => Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0, 2166136261);

// A skinned mesh and its bones, each placed by its position in the standing model.
export function rig(bones, geometry, sphere, look = material) {
  const named = {};
  const list = bones.map(([name]) => (named[name] = new THREE.Bone()));
  bones.forEach(([, parent, x, y, z], i) => {
    const from = parent < 0 ? [0, 0, 0] : bones[parent].slice(2);
    list[i].position.set(x - from[0], y - from[1], z - from[2]);
    if (parent >= 0) list[parent].add(list[i]);
  });
  const mesh = new THREE.SkinnedMesh(geometry, look);
  mesh.add(list[0]);
  mesh.updateMatrixWorld(true);
  mesh.bind(new THREE.Skeleton(list));
  mesh.boundingSphere = sphere;
  mesh.raycast = () => {};
  return { mesh, bones: named };
}

function body(seed, outfit) {
  const pick = (list, shift) => list[(seed >>> shift) % list.length];
  const { skin, hair, top, pants } = { skin: pick(SKIN, 2), hair: pick(HAIR, 5), top: pick(TOP, 8), pants: pick(PANTS, 11), ...outfit };
  const k = new Kit();
  k.bone = 0;
  k.soft(0.33, 0.2, 0.22, 0.08, pants, 0, 0.92, 0).box(0.3, 0.035, 0.2, '#2b1f18', 0, 1.0, 0);
  k.bone = 1;
  k.soft(0.4, 0.44, 0.24, 0.1, top, 0, 1.22, 0).soft(0.35, 0.2, 0.22, 0.08, top, 0, 1.06, 0).ball(0.2, 0.08, 0.11, top, 0, 1.39, 0);
  k.tube(0.052, 0.06, 0.1, skin, 0, 1.47, 0).ring(0.066, 0.016, top, 0, 1.44, 0, Math.PI / 2, 0, 0);
  if (seed & 1) k.box(0.05, 0.3, 0.012, '#1c3557', 0, 1.23, -0.123).box(0.05, 0.05, 0.02, '#1c3557', 0, 1.4, -0.105);
  else if (seed & 2) k.box(0.05, 0.42, 0.012, '#f1efe8', 0, 1.2, -0.121);
  k.bone = 2;
  k.ball(0.093, 0.118, 0.105, skin, 0, 1.615, 0).ball(0.07, 0.055, 0.07, skin, 0, 1.535, -0.022).ball(0.015, 0.02, 0.022, skin, 0, 1.6, -0.108);
  for (const side of [-1, 1]) {
    k.ball(0.017, 0.028, 0.02, skin, side * 0.093, 1.61, 0.005);
    k.ball(0.017, 0.012, 0.01, '#ffffff', side * 0.036, 1.632, -0.093).ball(0.008, 0.009, 0.006, '#20160f', side * 0.036, 1.632, -0.101);
    k.box(0.04, 0.009, 0.012, hair, side * 0.037, 1.659, -0.097, 0, side * -0.25, side * -0.08);
  }
  k.box(0.042, 0.007, 0.008, '#8e4a3f', 0, 1.553, -0.093);
  const style = (seed >>> 14) % 4;
  const cap = (scale, cut) => k.add(new THREE.SphereGeometry(1, 20, 12, 0, Math.PI * 2, 0, cut).scale(0.103 * scale, 0.125 * scale, 0.115 * scale), hair, 0, 1.625, 0.012, 0.32, 0, 0);
  if (style === 0) cap(1.02, 1.45);
  if (style === 1) { cap(1.08, 1.6); k.soft(0.2, 0.24, 0.08, 0.04, hair, 0, 1.52, 0.085); }
  if (style === 2) { cap(1.03, 1.35); k.ball(0.055, 0.055, 0.055, hair, 0, 1.75, 0.06); }
  if (style === 3) { cap(1.02, 1.5); k.tube(0.1, 0.112, 0.09, '#b98f58', 0, 1.735, 0.005).tube(0.17, 0.17, 0.012, '#b98f58', 0, 1.692, 0.005).tube(0.113, 0.113, 0.02, '#4a2c1a', 0, 1.705, 0.005); }
  if (seed & 64) for (const side of [-1, 1]) k.ring(0.028, 0.0035, '#15181b', side * 0.037, 1.63, -0.108);
  if (seed & 64) k.box(0.022, 0.004, 0.004, '#15181b', 0, 1.634, -0.112);
  if (seed & 128 && style !== 1) k.ball(0.064, 0.045, 0.05, hair, 0, 1.522, -0.045);
  for (const [side, arm, fore, leg, shin] of [[-1, 3, 5, 7, 9], [1, 4, 6, 8, 10]]) {
    k.bone = arm;
    k.capsule(0.052, 0.2, top, side * 0.222, 1.27, 0).ball(0.064, 0.06, 0.064, top, side * 0.21, 1.38, 0);
    k.bone = fore;
    k.capsule(0.043, 0.18, seed & 4 ? skin : top, side * 0.225, 1.02, 0).ball(0.036, 0.055, 0.026, skin, side * 0.225, 0.865, 0).ball(0.012, 0.03, 0.012, skin, side * 0.195, 0.875, -0.015);
    k.bone = leg;
    k.capsule(0.074, 0.3, pants, side * 0.095, 0.7, 0);
    k.bone = shin;
    k.capsule(0.055, 0.3, pants, side * 0.095, 0.3, 0).soft(0.095, 0.085, 0.26, 0.035, '#241c17', side * 0.095, 0.045, -0.045);
  }
  return k.skinned();
}

// Beats per second of the terrace music, so the dancers follow it.
export const BEAT = 118 / 60;

const HURT = ['Hé ! Arrête !', 'Aïe ! Ça va pas, non ?', "J'appelle les RH !", 'Je bosse, là !', 'Doucement, patron !'];

export class Person {
  constructor(agent, outfit) {
    const seed = outfit?.seed ?? hash(agent.id);
    this.pitch = 0.75 + (seed % 60) / 100;
    this.phase = seed % 100;
    this.desk = deskPlace(agent.desk);
    Object.assign(this, rig(BONES, body(seed, outfit), new THREE.Sphere(new THREE.Vector3(0, 0.9, 0), 1.6)));
    this.path = [];
    this.seat = null;
    this.hurt = 0;
    this.air = 0;
    this.down = 0;
    this.cheer = 0;
    this.sit(this.desk.seat, this.desk.turn);
  }

  get walking() { return this.path.length > 0; }
  get x() { return this.mesh.position.x; }
  get z() { return this.mesh.position.z; }
  get eye() { return this.down > 0 ? 0.4 : this.walking ? 1.6 : 1.2; }

  sit({ x, z }, turn) {
    this.mesh.position.set(x, 0, z);
    this.mesh.rotation.y = turn;
  }

  // Routes follow the aisles, so nobody walks through a desk or a wall.
  route(seat) {
    const { x, z } = SEATS[seat];
    const side = x < 0 ? -1 : 1;
    const lane = side * (0.4 + (seat % 2) * 0.35);
    return [
      { x: this.desk.seat.x + 0.55, z: this.desk.seat.z }, { x: this.desk.seat.x + 0.55, z: this.desk.aisle }, { x: lane, z: this.desk.aisle },
      { x: lane, z: -10.2 }, { x: side * 5.6, z: -12 }, { x: side * 5.6, z }, { x, z },
    ];
  }

  goTo(seat) {
    if (this.seat !== null || this.walking) return;
    this.seat = seat;
    this.path = this.route(seat);
  }

  goBack() {
    if (this.seat === null) return;
    const route = this.route(this.seat);
    const done = route.length - this.path.length;
    this.path = [...route.slice(0, done).reverse(), this.desk.seat];
    this.seat = null;
  }

  hit(force) {
    this.hurt = 1;
    if (force > 1) this.down = 3.5;
    if (force > 2) this.air = 0.9;
    return HURT[Math.floor(Math.random() * HURT.length)];
  }

  // Sprayed clothes keep their colour until the page is reloaded.
  paint(color) {
    if (this.mesh.material === material) this.mesh.material = material.clone();
    this.mesh.material.color.set(color);
  }

  update(dt, time, status) {
    const b = this.bones;
    const t = time + this.phase;
    this.hurt = Math.max(0, this.hurt - dt * 1.6);
    this.down = Math.max(0, this.down - dt);
    this.cheer = Math.max(0, this.cheer - dt);
    this.air = Math.max(0, this.air - dt);
    const pose = { y: 0.5, lean: 0, look: 0, nod: 0, arm: [0.42, 0.42], fore: [1.12, 1.12], leg: [1.5, 1.5], shin: [-1.45, -1.45], spread: 0 };

    if (this.walking && !this.down) {
      const [to] = this.path;
      const [dx, dz] = [to.x - this.x, to.z - this.z];
      const distance = Math.hypot(dx, dz);
      const step = dt * 2.3;
      if (distance <= step) {
        this.path.shift();
        this.mesh.position.set(to.x, 0, to.z);
        if (!this.path.length) this.seat === null ? this.sit(this.desk.seat, this.desk.turn) : this.sit(SEATS[this.seat], Math.PI);
      } else {
        this.mesh.position.x += (dx / distance) * step;
        this.mesh.position.z += (dz / distance) * step;
        const turn = Math.atan2(-dx, -dz) - this.mesh.rotation.y;
        this.mesh.rotation.y += Math.atan2(Math.sin(turn), Math.cos(turn)) * Math.min(1, dt * 9);
      }
      const swing = Math.sin(t * 8.5) * 0.55;
      Object.assign(pose, { y: 0.92 + Math.abs(Math.cos(t * 8.5)) * 0.025, arm: [-swing, swing], fore: [0.35, 0.35], leg: [swing, -swing], shin: [-Math.max(0, -swing) * 1.1 - 0.05, -Math.max(0, swing) * 1.1 - 0.05] });
    } else if (this.cheer) {
      const wave = Math.sin(t * 12) * 0.15;
      Object.assign(pose, { arm: [2.8 + wave, 2.8 - wave], fore: [0.3, 0.3], nod: 0.15 });
    } else if (this.seat !== null) {
      Object.assign(pose, { arm: [0.5, 0.5], fore: [0.95, 0.95], look: Math.sin(t * 0.5) * 0.3, nod: Math.sin(t * 1.3) * 0.05 });
    } else if (status === 'massage') {
      const press = Math.sin(t * 2.2) * 0.18;
      Object.assign(pose, { y: 0.92, lean: -0.22 + press * 0.3, nod: -0.3, look: Math.sin(t * 0.5) * 0.1, arm: [0.75 + press, 0.75 - press], fore: [0.65, 0.65], leg: [0, 0], shin: [0, 0] });
    } else if (status === 'dance') {
      const swing = Math.sin(time * BEAT * Math.PI);
      const lift = [Math.max(0, swing), Math.max(0, -swing)];
      const [arm, fore] = [
        [[2.6 + swing * 0.3, 2.6 - swing * 0.3], [0.5, 0.5]],
        [[0.5 + swing * 0.7, 0.5 - swing * 0.7], [1.4, 1.4]],
        [[0.4 - swing * 0.3, 2.7 + swing * 0.35], [1.2, 0.3]],
      ][this.phase % 3];
      Object.assign(pose, { y: 0.9 + Math.abs(swing) * 0.03, lean: swing * 0.06, look: swing * 0.25, nod: -Math.abs(swing) * 0.12, arm, fore, leg: lift.map((l) => l * 0.5), shin: lift.map((l) => -l * 0.9) });
    } else if (status === 'working') {
      const typing = [Math.sin(t * 17) * 0.05, Math.sin(t * 19 + 1) * 0.05];
      Object.assign(pose, { lean: -0.08, look: Math.sin(t * 0.4) * 0.12, nod: -0.08 + Math.sin(t * 0.9) * 0.04, fore: [1.1 + typing[0], 1.1 + typing[1]] });
    } else if (status === 'blocked') {
      Object.assign(pose, { arm: [0.42, 2.9 + Math.sin(t * 3) * 0.08], fore: [1.12, 0.15], look: Math.sin(t * 0.8) * 0.3 });
    } else if (status === 'error') {
      Object.assign(pose, { lean: -0.35, nod: -0.5, arm: [0.75, 0.75], fore: [1.5, 1.5] });
    } else {
      Object.assign(pose, { lean: 0.13, look: Math.sin(t * 0.35) * 0.6, nod: Math.sin(t * 0.6) * 0.06, arm: [0.15, 0.15], fore: [0.9, 0.9] });
    }

    // Knocked out: slides to the floor, then gets back up.
    const fall = this.down ? Math.min(1, (3.5 - this.down) * 4, this.down * 2) : 0;
    this.mesh.rotation.x = fall * 1.35;
    this.mesh.position.y = fall * 0.12 + Math.sin((this.air / 0.9) * Math.PI) * 1.2;
    this.mesh.rotation.z = (this.air / 0.9) * Math.PI * 2;
    if (this.hurt) { pose.lean += this.hurt * 0.35; pose.look += Math.sin(this.hurt * 25) * 0.35 * this.hurt; pose.arm = pose.arm.map((a) => a + this.hurt * 1.3); }

    const ease = Math.min(1, dt * 14);
    const mix = (object, key, value) => { object[key] += (value - object[key]) * ease; };
    mix(b.hips.position, 'y', pose.y);
    mix(b.chest.rotation, 'x', pose.lean);
    mix(b.head.rotation, 'x', pose.nod);
    mix(b.head.rotation, 'y', pose.look);
    ['L', 'R'].forEach((s, i) => {
      mix(b[`arm${s}`].rotation, 'x', pose.arm[i]);
      mix(b[`fore${s}`].rotation, 'x', pose.fore[i]);
      mix(b[`leg${s}`].rotation, 'x', pose.leg[i]);
      mix(b[`shin${s}`].rotation, 'x', pose.shin[i]);
    });
  }

  dispose() {
    this.mesh.geometry.dispose();
    this.mesh.skeleton.dispose();
    if (this.mesh.material !== material) this.mesh.material.dispose();
  }
}
