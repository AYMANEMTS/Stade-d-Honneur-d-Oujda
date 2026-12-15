/**
 * PLAYERS WALKING OUT — the referees lead both teams out of the tunnel under
 * the Tribune d'Honneur, the players fan out to the line-up in front of the
 * stand, turn to face it and wait for kick-off. The ball sits on the centre spot.
 *
 * The rigged player (22 bones, Walk + Idle clips) comes from Blender:
 * blender/build_players.py -> public/models/players.glb. Its six material
 * slots (kit_skin, kit_shirt, kit_shorts, kit_socks, kit_boots, kit_hair) are
 * recoloured here per team.
 *
 * Each player casts four soft shadows on the grass, one per floodlight mast,
 * and they follow him as he walks.
 */
import * as THREE from 'three';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';

const SKIN_TONES = [0x8d5a3b, 0xb07a55, 0x6b4128, 0xc79270, 0x9a6544];
const WALK_SPEED = 1.35; // m/s, matches the stride of the Walk clip at 1x
const TURN_SPEED = 3.2; // rad/s

function kit(shirt, shorts, socks) {
  return { kit_shirt: shirt, kit_shorts: shorts, kit_socks: socks };
}

function shadowTexture() {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 256;
  const x = c.getContext('2d');
  const g = x.createLinearGradient(0, 0, 0, 256);
  g.addColorStop(0, 'rgba(0,0,0,0.95)');
  g.addColorStop(0.5, 'rgba(0,0,0,0.55)');
  g.addColorStop(1, 'rgba(0,0,0,0)');
  x.fillStyle = g;
  x.fillRect(0, 0, 64, 256);
  x.globalCompositeOperation = 'destination-in';
  const h = x.createLinearGradient(0, 0, 64, 0);
  h.addColorStop(0, 'rgba(0,0,0,0)');
  h.addColorStop(0.35, 'rgba(0,0,0,1)');
  h.addColorStop(0.65, 'rgba(0,0,0,1)');
  h.addColorStop(1, 'rgba(0,0,0,0)');
  x.fillStyle = h;
  x.fillRect(0, 0, 64, 256);
  return new THREE.CanvasTexture(c);
}

const angleTo = (from, to) => {
  let d = (to - from) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return d;
};

/**
 * @param {{scene: THREE.Object3D, animations: THREE.AnimationClip[]}} gltf
 * @param {object} venue  venue definition (fixture colours, masts, bowl)
 */
export function buildLineup(gltf, venue) {
  const grp = new THREE.Group();
  grp.name = 'lineup';

  let rigRoot = null;
  let ball = null;
  gltf.scene.traverse((o) => {
    if (o.name === 'PlayerRig' && !rigRoot) rigRoot = o;
    if (o.name === 'Ball' && !ball) ball = o;
  });
  if (!rigRoot) return { group: grp, update() {}, replay() {}, setDay() {} };
  const walkClip = THREE.AnimationClip.findByName(gltf.animations, 'Walk');
  const idleClip = THREE.AnimationClip.findByName(gltf.animations, 'Idle');

  const home = new THREE.Color(venue.fixture.homeColor).getHex();
  const away = new THREE.Color(venue.fixture.awayColor).getHex();
  const KITS = {
    home: kit(home, 0xf4f4f2, home),
    homeGk: kit(0xf08a1c, 0x1b1b1b, 0xf08a1c),
    away: kit(away, 0x14213d, away),
    awayGk: kit(0x7d3cc8, 0x2a1748, 0x7d3cc8),
    ref: kit(0x161616, 0x161616, 0x161616),
  };

  const matCache = new Map();
  const material = (src, kitName, skin) => {
    const key = `${src.name}|${kitName}|${skin}`;
    if (matCache.has(key)) return matCache.get(key);
    const m = src.clone();
    const k = KITS[kitName];
    if (src.name === 'kit_skin') m.color.setHex(skin);
    else if (k[src.name] != null) m.color.setHex(k[src.name]);
    if (/shirt|shorts|socks/.test(src.name)) m.roughness = 0.55;
    matCache.set(key, m);
    return m;
  };

  let seed = 31;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);

  /* ---------- the route: tunnel -> pitch -> line-up ---------- */
  const IR = venue.bowl.innerRadius;
  const TUNNEL_Z = IR + 4; // inside the tunnel, hidden by its walls
  const OUT_Z = 29; // just past the touchline
  const LINE_Z = 23; // the line-up, facing the Tribune d'Honneur (+Z)
  const GAP = 0.95;

  const players = [];
  const add = (kitName, fileX, lineX, delay) => {
    const skin = SKIN_TONES[Math.floor(rnd() * SKIN_TONES.length)];
    const p = cloneSkinned(rigRoot);
    p.traverse((o) => {
      if (!o.isMesh) return;
      o.frustumCulled = false; // skinned bounds do not follow the walk
      o.material = Array.isArray(o.material)
        ? o.material.map((m) => material(m, kitName, skin))
        : material(o.material, kitName, skin);
    });
    const s = 0.94 + rnd() * 0.1;
    p.scale.setScalar(s);
    const mixer = new THREE.AnimationMixer(p);
    const walk = mixer.clipAction(walkClip);
    const idle = mixer.clipAction(idleClip);
    walk.timeScale = 1 / s; // shorter legs, quicker steps
    idle.time = rnd() * idleClip.duration;
    const route = [
      new THREE.Vector3(fileX, 0.02, TUNNEL_Z),
      new THREE.Vector3(fileX, 0.02, OUT_Z),
      new THREE.Vector3(lineX, 0.02, LINE_Z + (rnd() - 0.5) * 0.12),
    ];
    const pl = {
      obj: p, mixer, walk, idle, route, delay, height: 1.8 * s,
      leg: 0, state: 'wait', faceYaw: (rnd() - 0.5) * 0.14,
    };
    grp.add(p);
    players.push(pl);
    return pl;
  };

  // referees lead, then the two teams side by side, captains (and keepers) first
  add('ref', -0.9, -GAP, 0);
  add('ref', 0, 0, 0);
  add('ref', 0.9, GAP, 0);
  for (let i = 0; i < 11; i++) {
    const d = 2.2 + i * 1.05;
    add(i === 0 ? 'homeGk' : 'home', -0.75, -(2.2 + i * GAP), d);
    add(i === 0 ? 'awayGk' : 'away', 0.75, 2.2 + i * GAP, d);
  }

  if (ball) {
    const b = ball.clone();
    b.position.set(0, 0.13, 0);
    grp.add(b);
  }

  /* ---------- floodlight shadows, rebuilt every frame ---------- */
  const masts = venue.props.masts;
  const nQuads = players.length * masts.length;
  const sPos = new Float32Array(nQuads * 4 * 3);
  const sUv = new Float32Array(nQuads * 4 * 2);
  const sIdx = [];
  for (let q = 0; q < nQuads; q++) {
    sUv.set([0, 1, 1, 1, 1, 0, 0, 0], q * 8);
    const b = q * 4;
    sIdx.push(b, b + 1, b + 2, b, b + 2, b + 3);
  }
  const sg = new THREE.BufferGeometry();
  sg.setAttribute('position', new THREE.BufferAttribute(sPos, 3).setUsage(THREE.DynamicDrawUsage));
  sg.setAttribute('uv', new THREE.BufferAttribute(sUv, 2));
  sg.setIndex(sIdx);
  const shadows = new THREE.Mesh(
    sg,
    new THREE.MeshBasicMaterial({
      map: shadowTexture(), transparent: true, opacity: 0.32, depthWrite: false,
      color: 0x000000, polygonOffset: true, polygonOffsetFactor: -2,
    })
  );
  shadows.frustumCulled = false;
  shadows.renderOrder = 1;
  grp.add(shadows);

  // by day: one long shadow away from the sun instead of four floodlight ones
  let sunDir = null;
  const writeShadows = () => {
    let k = 0;
    for (const pl of players) {
      const { x: px, z: pz } = pl.obj.position;
      const show = pl.state !== 'wait' && pz < IR - 0.5;
      for (let mi = 0; mi < masts.length; mi++) {
        const m = masts[mi];
        let ux, uz, len;
        if (sunDir) {
          const h = Math.hypot(sunDir.x, sunDir.z) || 1;
          ux = -sunDir.x / h;
          uz = -sunDir.z / h;
          len = show && mi === 0 ? (pl.height * h) / Math.max(0.05, sunDir.y) : 0;
        } else {
          const dx = px - m.x;
          const dz = pz - m.z;
          const dist = Math.hypot(dx, dz) || 1;
          ux = dx / dist;
          uz = dz / dist;
          len = show ? (pl.height * dist) / Math.max(1, m.height - pl.height) : 0;
        }
        const w = len > 0 ? 0.275 : 0;
        const nx = -uz * w;
        const nz = ux * w;
        const ex = px + ux * len;
        const ez = pz + uz * len;
        const y = 0.035;
        sPos.set([px + nx, y, pz + nz, px - nx, y, pz - nz, ex - nx, y, ez - nz, ex + nx, y, ez + nz], k);
        k += 12;
      }
    }
    sg.attributes.position.needsUpdate = true;
  };

  /* ---------- the walk-out ---------- */
  let clock = 0;
  const reset = (immediateLineup) => {
    clock = 0;
    for (const pl of players) {
      pl.mixer.stopAllAction();
      if (immediateLineup) {
        const end = pl.route[pl.route.length - 1];
        pl.obj.position.copy(end);
        pl.obj.rotation.y = pl.faceYaw;
        pl.state = 'idle';
        pl.idle.play();
      } else {
        pl.obj.position.copy(pl.route[0]);
        pl.obj.rotation.y = Math.PI; // walking out towards the pitch (-Z)
        pl.leg = 0;
        pl.state = 'wait';
        pl.obj.visible = false;
      }
      if (immediateLineup) pl.obj.visible = true;
    }
    writeShadows();
  };

  const step = (pl, dt) => {
    if (pl.state === 'wait') {
      if (clock < pl.delay) return;
      pl.state = 'walk';
      pl.obj.visible = true;
      pl.walk.reset().play();
    }
    if (pl.state === 'walk') {
      const target = pl.route[pl.leg + 1];
      const pos = pl.obj.position;
      const dx = target.x - pos.x;
      const dz = target.z - pos.z;
      const d = Math.hypot(dx, dz);
      const move = WALK_SPEED * dt;
      const yaw = Math.atan2(dx, dz);
      pl.obj.rotation.y += angleTo(pl.obj.rotation.y, yaw) * Math.min(1, dt * 6);
      if (d <= move) {
        pos.set(target.x, target.y, target.z);
        pl.leg++;
        if (pl.leg >= pl.route.length - 1) {
          pl.state = 'turn';
        }
      } else {
        pos.x += (dx / d) * move;
        pos.z += (dz / d) * move;
      }
    }
    if (pl.state === 'turn') {
      const diff = angleTo(pl.obj.rotation.y, pl.faceYaw);
      const turn = TURN_SPEED * dt;
      if (Math.abs(diff) <= turn) {
        pl.obj.rotation.y = pl.faceYaw;
        pl.state = 'idle';
        pl.idle.reset().play();
        pl.walk.crossFadeTo(pl.idle, 0.45, false);
      } else {
        pl.obj.rotation.y += Math.sign(diff) * turn;
      }
    }
  };

  const update = (dt) => {
    clock += dt;
    for (const pl of players) {
      step(pl, dt);
      pl.mixer.update(dt);
    }
    writeShadows();
  };

  /** restart the walk-out from the tunnel */
  const replay = () => reset(false);
  /** how long the whole walk-out takes, for the camera */
  const duration = Math.max(...players.map((p) => p.delay)) + 20;

  /** day: a single sun shadow (darker, sharper); night: floodlight shadows */
  const setDay = (day, dir) => {
    sunDir = day ? dir.clone().normalize() : null;
    shadows.material.opacity = day ? 0.5 : 0.32;
    writeShadows();
  };

  // no walk-out: the teams are already lined up when the page opens
  reset(true);
  return { group: grp, update, replay, setDay, duration, tunnelZ: IR };
}
