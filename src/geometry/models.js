/**
 * MODELS — detailed assets built in Blender (blender/build_stadium.py) and
 * exported to public/models/*.glb.
 *
 *  seat_lo.glb   ~40 tris  : every seat in the stadium
 *  seat_hi.glb   ~280 tris : the section being browsed (bucket shell, drain
 *                            hole, number plate, steel pedestal)
 *  stadium.glb             : stepped concrete terraces, aisle stairs,
 *                            handrails, pitch-side fence, pavilion
 *
 * The app keeps working on its procedural fallback if a file is missing.
 */
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const loader = new GLTFLoader();
// the Blender exports are Draco-compressed; decoder copied from three/examples
const draco = new DRACOLoader();
draco.setDecoderPath(`${import.meta.env.BASE_URL}draco/`);
loader.setDRACOLoader(draco);
const BASE = `${import.meta.env.BASE_URL}models/`;

function load(name) {
  return new Promise((resolve, reject) =>
    loader.load(BASE + name, (g) => resolve(g.scene), undefined, reject)
  );
}

/** Seat materials: the shell is white so the per-seat instance colour shows
 *  through unchanged (green, OUJDA black, VIP, sold, hover...). */
export const seatMaterials = [
  // moulded polypropylene: satin, not glossy, slightly sun-faded
  new THREE.MeshStandardMaterial({ color: 0xe8ece6, roughness: 0.62, metalness: 0.0 }),
  new THREE.MeshStandardMaterial({ color: 0x141619, roughness: 0.6 }),
  new THREE.MeshStandardMaterial({ color: 0x45484c, roughness: 0.45, metalness: 0.6 }),
];
const SLOT = { seat_shell: 0, seat_dark: 1, seat_metal: 2 };

/** Merge every primitive of a seat model into one geometry with groups that
 *  index into seatMaterials. */
function seatGeometry(root) {
  const parts = [];
  const slots = [];
  root.updateMatrixWorld(true);
  root.traverse((o) => {
    if (!o.isMesh) return;
    const g = o.geometry.clone();
    g.applyMatrix4(o.matrixWorld);
    for (const k of Object.keys(g.attributes)) {
      if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k);
    }
    if (!g.attributes.uv) {
      g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
    }
    parts.push(g.index ? g.toNonIndexed() : g);
    slots.push(SLOT[o.material.name] ?? 0);
  });
  const merged = mergeGeometries(parts, true);
  merged.groups.forEach((gr, i) => { gr.materialIndex = slots[i]; });
  return merged;
}

/** Fine concrete grain, tiled every 2 m (the Blender UVs are in metres / 2). */
function concreteTexture() {
  const S = 256;
  const cv = document.createElement('canvas');
  cv.width = cv.height = S;
  const c = cv.getContext('2d');
  const img = c.createImageData(S, S);
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  // a few soft stains
  const stains = Array.from({ length: 14 }, () => [rnd() * S, rnd() * S, 18 + rnd() * 50, rnd() * 0.12]);
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      let v = 0.9 + (rnd() - 0.5) * 0.16;
      for (const [sx, sy, r, k] of stains) {
        const dx = Math.min(Math.abs(x - sx), S - Math.abs(x - sx));
        const dy = Math.min(Math.abs(y - sy), S - Math.abs(y - sy));
        const d = Math.hypot(dx, dy);
        if (d < r) v -= k * (1 - d / r);
      }
      const i = (y * S + x) * 4;
      const b = Math.max(0, Math.min(255, v * 255));
      img.data[i] = b;
      img.data[i + 1] = b;
      img.data[i + 2] = b;
      img.data[i + 3] = 255;
    }
  }
  c.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(cv);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

/**
 * Detailed apartment blocks on the OSM footprints near the stadium.
 * Returns the model and the set of OSM building indices it replaces.
 * Night look: facades are dimmed (the floodlights do not reach the
 * neighbourhood) and some windows glow.
 */
export async function loadApartments() {
  const [model, info] = await Promise.all([
    load('apartments.glb'),
    fetch(BASE + 'apartments.json').then((r) => r.json()),
  ]);
  model.traverse((o) => {
    if (!o.isMesh) return;
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    o.material = mats.map((m) => {
      // userData.dayColor: what the day/night switch in main.js puts back by day
      if (m.name === 'window_lit') {
        const w = new THREE.MeshBasicMaterial({ color: 0xffb867, side: THREE.DoubleSide });
        w.userData.dayColor = 0x3a4650;
        return w;
      }
      const c = m.color.clone().multiplyScalar(m.name === 'window_dark' ? 0.5 : 0.22);
      const f = new THREE.MeshLambertMaterial({ color: c, side: THREE.DoubleSide });
      f.userData.dayColor = m.color.getHex();
      return f;
    });
    if (o.material.length === 1) o.material = o.material[0];
  });
  return { model, replaced: new Set(info.replaced) };
}

/** Rigged footballer with Walk / Idle clips + match ball
 *  (blender/build_players.py). Resolves to { scene, animations }. */
export function loadPlayers() {
  return new Promise((resolve, reject) =>
    loader.load(BASE + 'players.glb', (g) => resolve(g), undefined, reject)
  );
}

export async function loadStadiumModels() {
  const [lo, hi, stadium] = await Promise.all([
    load('seat_lo.glb'),
    load('seat_hi.glb'),
    load('stadium.glb'),
  ]);

  const grain = concreteTexture();
  stadium.traverse((o) => {
    if (!o.isMesh) return;
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    for (const m of mats) {
      if (/concrete|stair/.test(m.name)) {
        m.map = grain;
        m.needsUpdate = true;
      }
      if (m.name === 'fence_mesh') {
        m.transparent = true;
        m.depthWrite = false;
      }
      m.side = THREE.DoubleSide;
    }
  });

  return { seatLo: seatGeometry(lo), seatHi: seatGeometry(hi), stadium };
}
