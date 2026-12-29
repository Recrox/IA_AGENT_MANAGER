import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

export const solid = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.72, metalness: 0.02 });
export const glow = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false });

const euler = new THREE.Euler();
const matrix = new THREE.Matrix4();
const quaternion = new THREE.Quaternion();
const one = new THREE.Vector3(1, 1, 1);

// Collects coloured shapes and merges them into one geometry, so a whole desk or person is one draw call.
export class Kit {
  parts = [];
  bone = 0;

  add(source, color, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) {
    const geometry = source.index ? source.toNonIndexed() : source;
    geometry.deleteAttribute('uv');
    geometry.applyMatrix4(matrix.compose(new THREE.Vector3(x, y, z), quaternion.setFromEuler(euler.set(rx, ry, rz)), one));
    const { r, g, b } = new THREE.Color(color);
    const count = geometry.attributes.position.count;
    const colors = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) colors.set([r, g, b], i * 3);
    geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geometry.userData.bone = this.bone;
    this.parts.push(geometry);
    return this;
  }

  box(w, h, d, color, x, y, z, rx, ry, rz) { return this.add(new THREE.BoxGeometry(w, h, d), color, x, y, z, rx, ry, rz); }
  soft(w, h, d, radius, color, x, y, z, rx, ry, rz) { return this.add(new RoundedBoxGeometry(w, h, d, 2, radius), color, x, y, z, rx, ry, rz); }
  tube(top, bottom, h, color, x, y, z, rx, ry, rz) { return this.add(new THREE.CylinderGeometry(top, bottom, h, 16), color, x, y, z, rx, ry, rz); }
  ball(rx, ry, rz, color, x, y, z) { return this.add(new THREE.SphereGeometry(1, 18, 14).scale(rx, ry, rz), color, x, y, z); }
  capsule(radius, length, color, x, y, z, rx, ry, rz) { return this.add(new THREE.CapsuleGeometry(radius, length, 5, 12), color, x, y, z, rx, ry, rz); }
  ring(radius, thick, color, x, y, z, rx, ry, rz) { return this.add(new THREE.TorusGeometry(radius, thick, 6, 24), color, x, y, z, rx, ry, rz); }

  geometry() { return mergeGeometries(this.parts); }
  mesh(material = solid) { return new THREE.Mesh(this.geometry(), material); }

  // Every vertex follows exactly one bone.
  skinned() {
    for (const part of this.parts) {
      const count = part.attributes.position.count;
      const index = new Uint16Array(count * 4);
      const weight = new Float32Array(count * 4);
      for (let i = 0; i < count; i++) { index[i * 4] = part.userData.bone; weight[i * 4] = 1; }
      part.setAttribute('skinIndex', new THREE.BufferAttribute(index, 4));
      part.setAttribute('skinWeight', new THREE.BufferAttribute(weight, 4));
    }
    return this.geometry();
  }
}

export const FONT = '"Bahnschrift", "DIN Alternate", "Roboto Condensed", "Segoe UI", sans-serif';

// A flat panel whose picture is a 2D canvas.
export class Panel extends THREE.Mesh {
  constructor(width, height, pixels, draw) {
    const canvas = document.createElement('canvas');
    canvas.width = pixels;
    canvas.height = Math.round(pixels * height / width);
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = 8;
    super(new THREE.PlaneGeometry(width, height), new THREE.MeshBasicMaterial({ map: texture, toneMapped: false }));
    this.canvas = canvas;
    if (draw) this.paint(draw);
  }

  paint(draw) {
    const ctx = this.canvas.getContext('2d');
    draw(ctx, this.canvas.width, this.canvas.height);
    this.material.map.needsUpdate = true;
  }

  dispose() {
    this.material.map.dispose();
    this.material.dispose();
    this.geometry.dispose();
  }
}

export function wrap(ctx, value, x, y, width, lineHeight, maxLines) {
  const words = value.replace(/[*#`]/g, '').split(/\s+/);
  let line = '';
  let count = 0;
  for (const word of words) {
    if (line && ctx.measureText(`${line} ${word}`).width > width) {
      if (++count === maxLines) return ctx.fillText(`${line}…`, x, y, width);
      ctx.fillText(line, x, y, width);
      y += lineHeight;
      line = word;
    } else line = line ? `${line} ${word}` : word;
  }
  ctx.fillText(line, x, y, width);
}
