import * as THREE from 'three';
import { Kit, solid } from './kit.js';
import { blocked, colliders } from './office.js';
import { rig } from './people.js';

// --- Cats ---
const CAT_BONES = [
  ['body', -1, 0, 0.22, 0], ['head', 0, 0, 0.29, -0.17], ['tail', 0, 0, 0.26, 0.17],
  ['fl', 0, -0.045, 0.2, -0.12], ['fr', 0, 0.045, 0.2, -0.12], ['bl', 0, -0.045, 0.2, 0.12], ['br', 0, 0.045, 0.2, 0.12],
];
const COATS = [['Pixel', '#e08a3c', '#f6e3c8'], ['Token', '#2a2a2e', '#f2f2f0'], ['Cache', '#9a9da3', '#e4e6e8'], ['Bug', '#f0e6d6', '#7d5a40'], ['Merlin', '#5a4636', '#c9a27c']];
export const CAT_LINES = ['Miaou.', 'Prrrrr…', 'Mrrraou ?', 'Miaou ! (Il veut des croquettes.)'];

function catBody(coat, patch) {
  const k = new Kit();
  k.bone = 0;
  k.capsule(0.075, 0.24, coat, 0, 0.23, 0, Math.PI / 2, 0, 0).ball(0.055, 0.05, 0.13, patch, 0, 0.19, -0.02);
  k.bone = 1;
  k.ball(0.068, 0.06, 0.062, coat, 0, 0.33, -0.22).ball(0.034, 0.024, 0.03, patch, 0, 0.312, -0.272).ball(0.008, 0.006, 0.006, '#d98a8a', 0, 0.323, -0.302);
  for (const side of [-1, 1]) {
    k.add(new THREE.ConeGeometry(0.026, 0.055, 4), coat, side * 0.04, 0.395, -0.21, 0, 0, side * -0.2).add(new THREE.ConeGeometry(0.014, 0.034, 4), '#e2a3a0', side * 0.04, 0.392, -0.222, 0, 0, side * -0.2);
    k.ball(0.013, 0.014, 0.008, '#b8d95a', side * 0.028, 0.342, -0.274).ball(0.005, 0.011, 0.005, '#101010', side * 0.028, 0.342, -0.281);
  }
  k.bone = 2;
  k.capsule(0.018, 0.26, coat, 0, 0.36, 0.25, 0.65, 0, 0).ball(0.021, 0.035, 0.021, patch, 0, 0.475, 0.335);
  for (const [bone, x, z] of [[3, -0.045, -0.12], [4, 0.045, -0.12], [5, -0.045, 0.12], [6, 0.045, 0.12]]) {
    k.bone = bone;
    k.capsule(0.022, 0.13, coat, x, 0.11, z).ball(0.026, 0.018, 0.034, patch, x, 0.018, z - 0.01);
  }
  return k.skinned();
}

class Cat {
  constructor([name, coat, patch], index) {
    this.name = name;
    Object.assign(this, rig(CAT_BONES, catBody(coat, patch), new THREE.Sphere(new THREE.Vector3(0, 0.25, 0), 0.6)));
    this.phase = index * 7;
    this.mesh.position.set((index - 2) * 0.9, 0, index % 2 ? 1 : -1);
    this.mood = 'sit';
    this.wait = index;
    this.to = null;
    this.fear = 0;
  }
  get x() { return this.mesh.position.x; }
  get z() { return this.mesh.position.z; }

  scare() { this.fear = 3; this.wait = 0; this.to = null; }
  pet() { this.mood = 'sit'; this.to = null; this.wait = 5; }

  choose() {
    for (let i = 0; i < 12; i++) {
      const [angle, distance] = [Math.random() * Math.PI * 2, 1.5 + Math.random() * 6];
      const to = { x: this.x + Math.sin(angle) * distance, z: this.z + Math.cos(angle) * distance };
      if (!blocked(this.x, this.z, to.x, to.z, 0.2)) { this.mood = 'walk'; this.to = to; return; }
    }
    this.wait = 1;
  }

  update(dt, time) {
    this.fear = Math.max(0, this.fear - dt);
    if (this.to) {
      const [dx, dz] = [this.to.x - this.x, this.to.z - this.z];
      const distance = Math.hypot(dx, dz);
      const step = dt * (this.fear ? 4.5 : 0.8);
      if (distance <= step) {
        this.to = null;
        this.mood = Math.random() < 0.35 ? 'sleep' : 'sit';
        this.wait = this.fear ? 0 : 3 + Math.random() * 9;
      } else {
        this.mesh.position.x += (dx / distance) * step;
        this.mesh.position.z += (dz / distance) * step;
        const turn = Math.atan2(-dx, -dz) - this.mesh.rotation.y;
        this.mesh.rotation.y += Math.atan2(Math.sin(turn), Math.cos(turn)) * Math.min(1, dt * 8);
      }
    } else if ((this.wait -= dt) <= 0) this.choose();

    const t = time + this.phase;
    const b = this.bones;
    const swing = Math.sin(t * (this.fear ? 26 : 9)) * (this.fear ? 0.9 : 0.5);
    const pose = this.mood === 'walk' ? { y: 0.22, tilt: 0, head: 0, front: swing, back: -swing }
      : this.mood === 'sit' ? { y: 0.19, tilt: 0.62, head: -0.55 + Math.sin(t * 0.8) * 0.1, front: -0.62, back: 0.85 }
        : { y: 0.085, tilt: 0, head: -0.55, front: 1.45, back: 1.45 };
    const ease = Math.min(1, dt * 9);
    const mix = (object, key, value) => { object[key] += (value - object[key]) * ease; };
    mix(b.body.position, 'y', pose.y + (this.mood === 'sleep' ? Math.sin(t * 1.6) * 0.004 : 0));
    mix(b.body.rotation, 'x', pose.tilt);
    mix(b.head.rotation, 'x', pose.head);
    mix(b.head.rotation, 'y', this.mood === 'sit' ? Math.sin(t * 0.5) * 0.6 : 0);
    mix(b.tail.rotation, 'z', this.mood === 'sleep' ? 1.3 : Math.sin(t * 1.7) * 0.4);
    mix(b.fl.rotation, 'x', pose.front);
    mix(b.fr.rotation, 'x', this.mood === 'walk' ? -pose.front : pose.front);
    mix(b.bl.rotation, 'x', pose.back);
    mix(b.br.rotation, 'x', this.mood === 'walk' ? -pose.back : pose.back);
  }
}
export const createCats = (scene) => COATS.map((coat, i) => { const cat = new Cat(coat, i); scene.add(cat.mesh); return cat; });

// --- Spray paint: the oldest spots are reused once the limit is reached ---
export const PAINTS = ['#ff4fa3', '#39d98a', '#ffd23f', '#3fa9ff', '#ff6b35', '#a66bff', '#ffffff'];
const SPOTS = 1500;
// A white dot with soft edges, tinted for paint, fire and smoke.
function softDot() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 64;
  const ctx = canvas.getContext('2d');
  const fade = ctx.createRadialGradient(32, 32, 4, 32, 32, 32);
  fade.addColorStop(0, 'rgba(255,255,255,.95)');
  fade.addColorStop(0.55, 'rgba(255,255,255,.7)');
  fade.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = fade;
  ctx.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(canvas);
}
const dot = softDot();

export function createPaint(scene, camera) {
  const spots = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshStandardMaterial({ map: dot, transparent: true, depthWrite: false, roughness: 0.6 }), SPOTS);
  spots.count = 0;
  spots.frustumCulled = false;
  spots.raycast = () => {};
  scene.add(spots);
  const ray = new THREE.Raycaster();
  ray.far = 5;
  const [center, dummy, normal, matrix, color] = [new THREE.Vector2(), new THREE.Object3D(), new THREE.Vector3(), new THREE.Matrix4(), new THREE.Color()];
  let next = 0;
  return (paint) => {
    center.set((Math.random() - 0.5) * 0.07, (Math.random() - 0.5) * 0.12);
    ray.setFromCamera(center, camera);
    const [hit] = ray.intersectObjects(scene.children.filter((object) => object !== camera), true);
    if (!hit) return;
    matrix.copy(hit.object.matrixWorld);
    if (hit.instanceId !== undefined) { hit.object.getMatrixAt(hit.instanceId, dummy.matrix); matrix.multiply(dummy.matrix); }
    normal.copy(hit.face.normal).transformDirection(matrix);
    // Each spot sits a hair above the previous ones, so they never flicker.
    dummy.position.copy(hit.point).addScaledVector(normal, 0.004 + (next % 40) * 0.0001);
    dummy.lookAt(hit.point.x + normal.x, hit.point.y + normal.y, hit.point.z + normal.z);
    dummy.rotateZ(Math.random() * 6);
    dummy.scale.setScalar(0.06 + hit.distance * 0.05);
    dummy.updateMatrix();
    spots.setMatrixAt(next, dummy.matrix);
    spots.setColorAt(next, color.set(paint));
    spots.instanceMatrix.needsUpdate = spots.instanceColor.needsUpdate = true;
    next = (next + 1) % SPOTS;
    spots.count = Math.max(spots.count, next || SPOTS);
  };
}

// --- Bazooka ---
export const rocketKit = () => new Kit().tube(0.045, 0.045, 0.3, '#5c6b45', 0, 0, 0, Math.PI / 2, 0, 0).add(new THREE.ConeGeometry(0.045, 0.12, 14), '#c7432f', 0, 0, -0.21, -Math.PI / 2, 0, 0).box(0.17, 0.008, 0.07, '#3a4249', 0, 0, 0.13).box(0.008, 0.17, 0.07, '#3a4249', 0, 0, 0.13);

export function createRockets(scene, onBlast) {
  const rockets = [];
  const blasts = [];
  const shape = rocketKit().geometry();
  const chip = new THREE.BoxGeometry(0.07, 0.07, 0.07);
  const gone = ({ x, y, z }) => y < 0.05 || y > 3.15 || Math.abs(x) > 40 || Math.abs(z) > 40 || colliders.some((c) => (c.tall || y < 1.2) && x > c.x1 && x < c.x2 && z > c.z1 && z < c.z2);

  function explode(point) {
    const group = new THREE.Group();
    group.position.copy(point);
    // Smoke first, then the fire that outshines it.
    const puffs = [...Array(26)].map((_, i) => {
      const smoke = i < 12;
      const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: dot, color: smoke ? ['#4a4340', '#6b625d'][i % 2] : ['#ffd27a', '#ff8a2a', '#ff5a1f'][i % 3], transparent: true, depthWrite: false, blending: smoke ? THREE.NormalBlending : THREE.AdditiveBlending }));
      const angle = Math.random() * Math.PI * 2;
      const reach = Math.random() * (smoke ? 1.3 : 0.9);
      sprite.userData = { smoke, size: 0.7 + Math.random() * 0.9, way: new THREE.Vector3(Math.cos(angle) * reach, Math.random() * 1.1, Math.sin(angle) * reach) };
      sprite.renderOrder = smoke ? 1 : 2;
      group.add(sprite);
      return sprite;
    });
    const chips = [...Array(26)].map((_, i) => {
      const mesh = new THREE.Mesh(chip, solidChips[i % solidChips.length]);
      mesh.userData.speed = new THREE.Vector3((Math.random() - 0.5) * 9, Math.random() * 6 + 1, (Math.random() - 0.5) * 9);
      group.add(mesh);
      return mesh;
    });
    group.traverse((object) => { object.raycast = () => {}; });
    scene.add(group);
    blasts.push({ group, puffs, chips, age: 0 });
    onBlast(point);
  }

  return {
    fire(from, direction) {
      const mesh = new THREE.Mesh(shape, solid);
      mesh.raycast = () => {};
      mesh.position.copy(from).addScaledVector(direction, 0.7);
      mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, -1), direction);
      scene.add(mesh);
      rockets.push({ mesh, direction: direction.clone() });
    },
    update(dt, bodies) {
      for (const rocket of [...rockets]) {
        // Small steps, so a slow frame never lets the rocket jump through a wall.
        let hit = false;
        for (let i = 0; i < 8 && !hit; i++) {
          rocket.mesh.position.addScaledVector(rocket.direction, (dt * 20) / 8);
          const { x, y, z } = rocket.mesh.position;
          hit = gone(rocket.mesh.position) || bodies.some((b) => Math.hypot(b.x - x, b.z - z) < 0.4 && y < b.eye + 0.3);
        }
        if (!hit) continue;
        scene.remove(rocket.mesh);
        rockets.splice(rockets.indexOf(rocket), 1);
        explode(rocket.mesh.position);
      }
      for (const blast of [...blasts]) {
        blast.age += dt;
        for (const { userData: { smoke, size, way }, position, scale, material } of blast.puffs) {
          const spread = 1 - Math.exp(-blast.age * 7);
          position.copy(way).multiplyScalar(spread);
          if (smoke) position.y += blast.age * 0.5;
          scale.setScalar(size * (0.3 + spread * (smoke ? 1.3 : 1)));
          material.opacity = Math.max(0, smoke ? Math.min(1, blast.age * 6) * (0.75 - blast.age * 0.33) : 1 - blast.age * 2.4);
        }
        for (const mesh of blast.chips) {
          mesh.userData.speed.y -= dt * 12;
          mesh.position.addScaledVector(mesh.userData.speed, dt);
          mesh.rotation.x += dt * 9;
          if (mesh.position.y + blast.group.position.y < 0.04) { mesh.position.y = 0.04 - blast.group.position.y; mesh.userData.speed.set(0, 0, 0); }
        }
        if (blast.age < 2.5) continue;
        scene.remove(blast.group);
        blast.puffs.forEach((sprite) => sprite.material.dispose());
        blasts.splice(blasts.indexOf(blast), 1);
      }
    },
  };
}
const solidChips = ['#c98f5a', '#2f5b86', '#e4e9ea', '#14181d'].map((color) => new THREE.MeshStandardMaterial({ color, roughness: 0.8 }));

export const bazookaKit = () => new Kit().tube(0.06, 0.06, 0.95, '#5c6b45', 0, 0, 0, Math.PI / 2, 0, 0).tube(0.058, 0.085, 0.12, '#47543a', 0, 0, -0.52, Math.PI / 2, 0, 0).tube(0.09, 0.06, 0.14, '#47543a', 0, 0, 0.52, Math.PI / 2, 0, 0).tube(0.05, 0.05, 0.002, '#0a0a0a', 0, 0, -0.581, Math.PI / 2, 0, 0).soft(0.035, 0.12, 0.05, 0.01, '#22272c', 0, -0.11, 0.02).soft(0.035, 0.1, 0.05, 0.01, '#22272c', 0, -0.1, -0.2).box(0.02, 0.07, 0.1, '#22272c', -0.07, 0.05, -0.1).ring(0.062, 0.008, '#e98b4a', 0, 0, -0.3).ring(0.062, 0.008, '#e98b4a', 0, 0, 0.25);
export const sprayKit = () => new Kit().tube(0.032, 0.032, 0.15, '#dfe5e6', 0, 0.075, 0).tube(0.0325, 0.0325, 0.07, '#ff4fa3', 0, 0.07, 0).tube(0.018, 0.031, 0.02, '#aeb8bb', 0, 0.16, 0).tube(0.011, 0.011, 0.025, '#ffffff', 0, 0.182, 0);
