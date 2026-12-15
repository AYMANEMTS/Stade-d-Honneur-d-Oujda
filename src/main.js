import * as THREE from 'three';
import './style.css';
import OUJDA from './venues/oujda.js';
import OSM from './data/oujda-osm.json';
import { buildSeatRegistry, makeSeatGeometry, standSlab, metresPerT, pathPoint } from './geometry/bowl.js';
import { Line2 } from 'three/examples/jsm/lines/Line2.js';
import { LineGeometry } from 'three/examples/jsm/lines/LineGeometry.js';
import { LineMaterial } from 'three/examples/jsm/lines/LineMaterial.js';
import {
  buildPitch, buildGoals, buildTrack, buildRoof,
  buildFloodlights, buildScoreboard, buildSky, buildCity,
  buildAdBoards, buildDugouts, buildOutside, buildTelecomTower, buildLounge,
  buildStandShell, buildTunnel, buildStairs, buildTribune,
  buildNeighbourhood, PROMENADE,
} from './geometry/props.js';
import { ViewController, FOV } from './camera.js';
import { loadStadiumModels, loadApartments, seatMaterials } from './geometry/models.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { GTAOPass } from 'three/examples/jsm/postprocessing/GTAOPass.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';

const VENUE = OUJDA;
// The animations are part of the experience the club asked for, so they run
// even when Windows reports 'reduce animations' (often switched off on slow PCs
// for speed). Each one is short and a click skips the opening flight.
const REDUCED = false;

/* ================================================================== */
/* Renderer, scene, camera                                             */
/* ================================================================== */

const stage = document.getElementById('stage');
const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.32;
stage.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.fog = new THREE.FogExp2(0x0a111c, 0.0016);

const camera = new THREE.PerspectiveCamera(FOV, window.innerWidth / window.innerHeight, 0.25, 3000);
camera.position.set(170, 150, -190);

const view = new ViewController(camera, renderer.domElement);

/* ------------------------------------------------------------------ */
/* Image quality: HD (reflections + bloom) or Performance               */
/* ------------------------------------------------------------------ */
/* Reflections: a soft studio environment so plastic seats, steel and   */
/* glass catch highlights instead of looking flat. Bloom: floodlights,  */
/* lamp posts and lit windows glow like they do on a TV picture.        */
const envMap = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture;
/* The composer's own buffers get 4x MSAA: without it every edge (seat rows,
   roof trusses, lines on the pitch) is jagged in HD, since the canvas
   antialiasing does not apply to off-screen passes. */
const composer = new EffectComposer(
  renderer,
  new THREE.WebGLRenderTarget(window.innerWidth, window.innerHeight, {
    type: THREE.HalfFloatType,
    samples: renderer.capabilities.isWebGL2 ? 4 : 0,
  })
);
composer.addPass(new RenderPass(scene, camera));
/* Ambient occlusion: the soft darkening under seats, in stair corners, under
   the roof and where walls meet the ground. It is what makes a render stop
   looking like plastic toys. Computed at half resolution to stay affordable. */
const ao = new GTAOPass(scene, camera, window.innerWidth / 2, window.innerHeight / 2);
{
  const setSize = ao.setSize.bind(ao);
  ao.setSize = (w, h) => setSize(Math.max(1, w / 2), Math.max(1, h / 2));
  // pick pads (invisible) and glow sprites must not count as geometry
  const hide = ao._overrideVisibility.bind(ao);
  ao._overrideVisibility = () => {
    hide();
    scene.traverse((o) => {
      if (!o.visible) return;
      const m = o.material;
      if (o.isSprite || (m && !Array.isArray(m) && m.transparent && m.opacity < 0.05)) {
        o.visible = false;
        ao._visibilityCache.push(o);
      }
    });
  };
  ao.updateGtaoMaterial({ radius: 1.4, distanceExponent: 1.6, thickness: 2.5, scale: 1.0, samples: 12 });
  ao.updatePdMaterial({ samples: 12, radius: 6, rings: 2 });
  ao.blendIntensity = 0.85;
}
composer.addPass(ao);
const bloom = new UnrealBloomPass(
  new THREE.Vector2(window.innerWidth / 2, window.innerHeight / 2), 0.42, 0.4, 0.9
);
composer.addPass(bloom);
composer.addPass(new OutputPass());

/* Film grade, applied to the final picture: a gentle S-curve, warm
   highlights and cool shadows, a vignette, a hint of lens fringing at the
   edges and fine animated grain — the look of a match broadcast / film. */
const grade = new ShaderPass({
  uniforms: {
    tDiffuse: { value: null },
    time: { value: 0 },
    res: { value: new THREE.Vector2(window.innerWidth, window.innerHeight) },
    grain: { value: 0.012 },
    vignette: { value: 0.32 },
    sharpen: { value: 0.45 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float time, grain, vignette, sharpen;
    uniform vec2 res;
    varying vec2 vUv;
    float rand(vec2 c) { return fract(sin(dot(c, vec2(12.9898, 78.233))) * 43758.5453); }
    void main() {
      vec2 d = vUv - 0.5;
      // unsharp mask: crisp seat rows, lines and lettering
      vec2 px = 1.0 / res;
      vec3 c0 = texture2D(tDiffuse, vUv).rgb;
      vec3 blur = (
        texture2D(tDiffuse, vUv + vec2(px.x, 0.0)).rgb + texture2D(tDiffuse, vUv - vec2(px.x, 0.0)).rgb +
        texture2D(tDiffuse, vUv + vec2(0.0, px.y)).rgb + texture2D(tDiffuse, vUv - vec2(0.0, px.y)).rgb
      ) * 0.25;
      vec3 col = c0 + (c0 - blur) * sharpen;
      float l = dot(col, vec3(0.299, 0.587, 0.114));
      col = mix(col, col * col * (3.0 - 2.0 * col), 0.2);              // contrast
      col += vec3(0.022, 0.008, -0.018) * smoothstep(0.45, 1.0, l);     // warm highs
      col += vec3(-0.012, 0.002, 0.02) * (1.0 - smoothstep(0.0, 0.4, l)); // cool lows
      col = mix(vec3(l), col, 1.08);                                    // saturation
      float v = smoothstep(0.95, 0.25, length(d * vec2(1.0, 0.85)) * 1.25);
      col *= mix(1.0, v, vignette);
      col += (rand(floor(vUv * res) + fract(time) * 91.7) - 0.5) * grain;
      gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
    }`,
});
composer.addPass(grade);

/* ---------- adaptive resolution ----------
   The picture is drawn at the screen's full sharpness while the GPU keeps
   up; when the frame rate drops (weak laptop GPU, big window) the internal
   resolution steps down a little, and climbs back when there is headroom.
   Motion stays fluid instead of stuttering. */
/* While the camera moves, resolution may step down a little (never below
   80 %) to keep motion fluid. As soon as it stops, ONE frame is drawn
   supersampled at 1.6x the screen resolution, which is far sharper than
   any real-time frame, and nothing is redrawn until something changes. So
   the still picture is top quality and costs the GPU nothing. */
const perf = { scale: 1, acc: 0, frames: 0, last: performance.now(), sharp: false };
const motion = { key: '', lastActive: 0, dirty: true, lastRender: 0 };
/** something on screen changed: redraw (at motion resolution, then sharp) */
function poke() {
  motion.dirty = true;
  motion.lastActive = performance.now();
}
const maxPixelRatio = () => (HQ ? Math.min(window.devicePixelRatio, 2) : 1);
const sharpPixelRatio = () => Math.min(2.5, Math.max(maxPixelRatio(), window.devicePixelRatio * 1.6));
let onResolution = null;
function applyResolution() {
  renderer.setPixelRatio(perf.sharp ? sharpPixelRatio() : maxPixelRatio() * perf.scale);
  renderer.setSize(window.innerWidth, window.innerHeight);
  composer.setPixelRatio(renderer.getPixelRatio());
  composer.setSize(window.innerWidth, window.innerHeight);
  grade.uniforms.res.value.set(
    window.innerWidth * renderer.getPixelRatio(), window.innerHeight * renderer.getPixelRatio()
  );
  if (onResolution) onResolution();
}
function adaptResolution() {
  const now = performance.now();
  const dt = now - perf.last;
  perf.last = now;
  if (dt > 250) return; // tab was hidden / page paused: not a GPU measure
  perf.acc += dt;
  perf.frames++;
  if (perf.acc < 1200) return;
  const fps = (1000 * perf.frames) / perf.acc;
  perf.acc = 0;
  perf.frames = 0;
  let s = perf.scale;
  if (fps < 40) s = Math.max(0.8, s - 0.1);
  else if (fps > 55 && s < 1) s = Math.min(1, s + 0.1);
  if (s !== perf.scale) {
    perf.scale = s;
    applyResolution();
  }
}

let HQ = true;
try { HQ = localStorage.getItem('oujda-quality') !== 'perf'; } catch (e) { /* private mode */ }
function applyQuality() {
  scene.environment = HQ ? envMap : null;
  scene.environmentIntensity = 0.28;
  // a touch less exposure in HD: the reflections add light, and the night
  // keeps its contrast instead of turning grey
  renderer.toneMappingExposure = HQ ? 1.12 : 1.32;
  perf.scale = 1;
  perf.sharp = false;
  applyResolution();
  poke();
  const b = document.getElementById('btn-hd');
  b.textContent = HQ ? 'HD' : 'PERF';
  b.classList.toggle('on', HQ);
}
document.getElementById('btn-hd').addEventListener('click', () => {
  HQ = !HQ;
  try { localStorage.setItem('oujda-quality', HQ ? 'hd' : 'perf'); } catch (e) { /* ignore */ }
  applyQuality();
});
applyQuality();

/* ================================================================== */
/* Seat registry — the data model the ticketing backend would own       */
/* ================================================================== */

const registry = buildSeatRegistry(VENUE);
const { seats, sections, maxRadius, hx } = registry;
const sectionById = new Map(sections.map((s) => [s.id, s]));
const standById = new Map(VENUE.stands.map((s) => [s.id, s]));

/* ================================================================== */
/* Scene contents                                                      */
/* ================================================================== */

/* ------------------------------------------------------------------ */
/* Le stade est CREUSE dans le sol : le haut des virages est au niveau  */
/* du sol exterieur, la pelouse est ~10 m plus bas. On entre par le     */
/* haut et on descend vers sa place.                                    */
/* ------------------------------------------------------------------ */
const standTopY = (st) =>
  st.firstRowHeight + st.rows * VENUE.bowl.rowRise + (st.tierBreak ? st.tierBreak.riseM : 0);
const GROUND_Y = Math.min(...VENUE.stands.filter((x) => !x.covered).map(standTopY)) + 0.35;
const standTopR = (st) =>
  VENUE.bowl.innerRadius + st.rows * VENUE.bowl.rowDepth + (st.tierBreak ? st.tierBreak.gapM : 0);
const PIT_R = Math.max(...VENUE.stands.map(standTopR)) + PROMENADE;

const sky = buildSky();
scene.add(sky);
// Le quartier reel autour du stade : empreintes OpenStreetMap.
// Au-dela de leur portee, des volumes generes prennent le relais pour
// que l'horizon reste habite.
const city = buildCity(790, hx, PIT_R);
city.position.y = GROUND_Y;
scene.add(city);
const PLAZA = {
  hx: VENUE.props.perimeter.radiusX + 1,
  hz: VENUE.props.perimeter.radiusZ + 1,
  r: 22,
};
let hood = buildNeighbourhood(OSM, PLAZA);
hood.position.y = GROUND_Y;
scene.add(hood);
// detailed Blender blocks replace the nearest OSM extrusions once loaded
loadApartments()
  .then(({ model, replaced }) => {
    scene.remove(hood);
    hood.traverse((o) => o.geometry && o.geometry.dispose());
    hood = buildNeighbourhood(OSM, PLAZA, replaced);
    hood.position.y = GROUND_Y;
    hood.add(model);
    scene.add(hood);
    applyTimeOfDay(hood);
    shadowify(hood);
  })
  .catch((err) => console.warn('Apartment blocks unavailable, keeping OSM extrusions', err));
scene.add(buildOutside(VENUE, GROUND_Y, PIT_R));
scene.add(buildPitch(VENUE));
scene.add(buildGoals(VENUE));
scene.add(buildTrack(VENUE));
scene.add(buildAdBoards(VENUE));
scene.add(buildDugouts(VENUE));

// raked concrete under each stand
let roofGroup = null;
const concrete = new THREE.MeshStandardMaterial({
  color: 0x5d5a52, roughness: 0.97, side: THREE.DoubleSide,
});
const outerSkin = new THREE.MeshStandardMaterial({
  color: 0x8e8878, roughness: 0.95, side: THREE.DoubleSide,
});
const stairs = new THREE.MeshStandardMaterial({
  color: 0xa89b86, roughness: 0.96, side: THREE.DoubleSide,
});
/** smooth slabs and simple stairs: shown until the Blender terraces load */
const fallbackStands = [];
const addFallback = (m) => { fallbackStands.push(m); scene.add(m); };
for (const stand of VENUE.stands) {
  const { innerRadius: IR, rowDepth: RD, rowRise: RR } = VENUE.bowl;
  const brkR = stand.tierBreak ? stand.tierBreak.gapM : 0;
  const brkY = stand.tierBreak ? stand.tierBreak.riseM : 0;
  const r0 = IR - 0.6;
  const r1 = IR + stand.rows * RD + brkR;
  const y0 = stand.firstRowHeight - 0.5;
  const y1 = stand.firstRowHeight + stand.rows * RR + brkY;

  if (stand.tierBreak) {
    // deux volees separees par la coursive
    const rb = IR + stand.tierBreak.afterRow * RD;
    const yb = stand.firstRowHeight + stand.tierBreak.afterRow * RR;
    addFallback(new THREE.Mesh(standSlab(hx, stand.t0, stand.t1, r0, rb, y0, yb), concrete));
    addFallback(
      new THREE.Mesh(
        standSlab(hx, stand.t0, stand.t1, rb + brkR, r1, yb + brkY, y1),
        concrete
      )
    );
  } else {
    addFallback(new THREE.Mesh(standSlab(hx, stand.t0, stand.t1, r0, r1, y0, y1), concrete));
  }

  // coursive au niveau du sol, garde-corps, et la coupure haut/bas
  scene.add(buildStandShell(VENUE, stand, GROUND_Y, PIT_R));

  // escaliers : de vraies marches, une bande fixe d'environ 1,5 m, et les
  // gradins restent colles de part et d'autre
  const span = stand.t1 - stand.t0;
  const per = span / stand.sections;
  const midR = IR + ((stand.rows - 1) * RD) / 2;
  const g = (VENUE.bowl.aisleWidth ?? 1.5) / 2 / metresPerT(stand.t0, midR, hx);
  const aisles = [];
  for (let a2 = 0; a2 <= stand.sections; a2++) {
    const tc = stand.t0 + per * a2;
    aisles.push([Math.max(stand.t0, tc - g), Math.min(stand.t1, tc + g)]);
  }
  addFallback(new THREE.Mesh(buildStairs(VENUE, stand, aisles), stairs));

  if (stand.tunnel) scene.add(buildTunnel(VENUE, stand));

  if (stand.covered) {
    roofGroup = buildRoof(VENUE, stand);
    scene.add(roofGroup);
    scene.add(buildLounge(VENUE, stand));
    scene.add(buildTribune(VENUE, stand));
  }
}

// Aux quatre angles il n'y a pas de gradins : du beton plein qui descend
// de la coursive jusqu'au pied du bol, comme sur la photo aerienne.
{
  const corner = new THREE.MeshStandardMaterial({
    color: 0xa89e8b, roughness: 0.96, side: THREE.DoubleSide,
  });
  const cornerDark = new THREE.MeshStandardMaterial({
    color: 0x4a443a, roughness: 0.98, side: THREE.DoubleSide,
  });
  const IR = VENUE.bowl.innerRadius;
  const ends = VENUE.stands
    .map((st) => [st.t0, st.t1])
    .sort((a, b) => a[0] - b[0]);
  for (let i = 0; i < ends.length; i++) {
    const g0 = ends[i][1];
    const g1 = (i + 1 < ends.length ? ends[i + 1][0] : ends[0][0] + 4);
    if (g1 - g0 < 1e-4) continue;
    scene.add(new THREE.Mesh(standSlab(hx, g0, g1, IR - 2, PIT_R, GROUND_Y, GROUND_Y, 20), corner));
    scene.add(new THREE.Mesh(standSlab(hx, g0, g1, IR - 2, IR - 2, 0, GROUND_Y, 20), cornerDark));
  }
}

// outer skin of the bowl
const outerRadius = VENUE.bowl.innerRadius + 26 * VENUE.bowl.rowDepth + 6;
const flood = buildFloodlights(VENUE);
scene.add(flood.group);
for (const l of flood.lights) scene.add(l);
scene.add(buildScoreboard(VENUE, outerRadius));
const telecom = buildTelecomTower(VENUE, outerRadius);
telecom.position.y = GROUND_Y;
scene.add(telecom);

// ambient light (night values; setTimeOfDay retunes them)
const hemi = new THREE.HemisphereLight(0x7d9cc8, 0x20262c, 1.05);
const ambient = new THREE.AmbientLight(0xffffff, 0.3);
scene.add(hemi, ambient);
// nappe de lumiere des projecteurs sur la pelouse
const pitchLight = new THREE.DirectionalLight(0xfff4e2, 0.75);
pitchLight.position.set(0, 90, 20);
pitchLight.target.position.set(0, 0, 0);
scene.add(pitchLight, pitchLight.target);

/* ------------------------------------------------------------------ */
/* Late-afternoon sun, as in the aerial photo: low, behind the Tribune   */
/* d'Honneur, so its roof throws a long shadow across the pitch.         */
/* The shadow map is static (re-rendered only when the scene changes):   */
/* a second pass over ~900k triangles every frame is too much for most   */
/* laptops. The players keep their own cheap blob shadows.               */
/* ------------------------------------------------------------------ */
const SUN_DIR = new THREE.Vector3(-0.55, 0.3, 1).normalize(); // ~15 deg up
const sun = new THREE.DirectionalLight(0xffdcae, 3.8);
sun.position.copy(SUN_DIR).multiplyScalar(300);
sun.target.position.set(0, 0, 0);
sun.castShadow = true;
{
  const cam = sun.shadow.camera;
  cam.left = -170; cam.right = 170; cam.top = 150; cam.bottom = -150;
  cam.near = 50; cam.far = 620;
  sun.shadow.bias = -0.0006;
  sun.shadow.normalBias = 0.5;
}
scene.add(sun, sun.target);
function applyShadowQuality() {
  const s = HQ ? 4096 : 2048;
  if (sun.shadow.mapSize.x === s) return;
  sun.shadow.mapSize.set(s, s);
  if (sun.shadow.map) { sun.shadow.map.dispose(); sun.shadow.map = null; }
  refreshShadows();
}
applyShadowQuality();
document.getElementById('btn-hd').addEventListener('click', applyShadowQuality);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.shadowMap.autoUpdate = false;

/** every solid mesh in the stadium casts and receives the sun's shadow */
const NO_SHADOW = new Set();
const MAX_ANISO = renderer.capabilities.getMaxAnisotropy();
function shadowify(root) {
  root.traverse((o) => {
    // textures seen at a grazing angle (pitch, track, boards) stay sharp
    if (o.material) {
      for (const m of Array.isArray(o.material) ? o.material : [o.material]) {
        for (const k of ['map', 'normalMap', 'roughnessMap']) {
          const t = m[k];
          if (t && t.anisotropy < MAX_ANISO) { t.anisotropy = MAX_ANISO; t.needsUpdate = true; }
        }
      }
    }
    if (!o.isMesh || o.isSkinnedMesh || o.isLineSegments2 || NO_SHADOW.has(o)) return;
    const m = Array.isArray(o.material) ? o.material[0] : o.material;
    if (!m || m.isMeshBasicMaterial && !o.userData.dayMaterial && m.userData.dayColor == null) return;
    if (m.transparent && m.opacity < 0.5) { o.receiveShadow = true; return; }
    o.castShadow = true;
    o.receiveShadow = true;
  });
  refreshShadows();
}
function refreshShadows() { renderer.shadowMap.needsUpdate = true; poke(); }

/* ------------------------------------------------------------------ */
/* Seats                                                               */
/* ------------------------------------------------------------------ */

const seatMesh = new THREE.InstancedMesh(
  makeSeatGeometry(),
  new THREE.MeshStandardMaterial({ roughness: 0.72, metalness: 0.02 }),
  seats.length
);
seatMesh.instanceMatrix.setUsage(THREE.StaticDrawUsage);

// gris clair : il faut qu'un siege vendu ne se confonde pas avec
// une lettre noire de la mosaique OUJDA
const SOLD = new THREE.Color(0x6b7279);
const HOVER = new THREE.Color(0xffe9a3);
const PICKED = new THREE.Color(0xf5d36b);
const baseColors = new Float32Array(seats.length * 3);
{
  const d = new THREE.Object3D();
  const c = new THREE.Color();
  seats.forEach((s, i) => {
    d.position.set(s.x, s.y, s.z);
    d.rotation.set(0, Math.atan2(-s.nx, -s.nz), 0);
    d.updateMatrix();
    seatMesh.setMatrixAt(i, d.matrix);

    // la couleur vient du siege : vert, noir pour les lettres OUJDA, VIP, presse
    c.set(s.tint);
    // les sieges noirs ne doivent pas etre eclaircis autant que les verts
    const amp = s.white ? 0.07 : 0.16;
    const j = 1 - amp / 2 + (((i * 1103515245 + 12345) >>> 8) % 1000) / 1000 * amp;
    c.multiplyScalar(j);
    baseColors[i * 3] = c.r;
    baseColors[i * 3 + 1] = c.g;
    baseColors[i * 3 + 2] = c.b;
    seatMesh.setColorAt(i, s.sold ? SOLD : c);
  });
  seatMesh.instanceMatrix.needsUpdate = true;
  seatMesh.instanceColor.needsUpdate = true;
  seatMesh.computeBoundingSphere();
}
scene.add(seatMesh);

/* ------------------------------------------------------------------ */
/* Detailed seats (Blender) for the section being browsed               */
/* ------------------------------------------------------------------ */
/* Every seat uses the light model; the open section swaps to the       */
/* detailed one. Its own copies of those seats are hidden meanwhile.    */
let seatHi = null;
const hiState = { section: null, first: 0, count: 0 };
const HIDDEN = new THREE.Matrix4().makeScale(0, 0, 0);
const tmpMat = new THREE.Matrix4();
const savedMatrices = [];

/** Seat-index range of a section, optionally widened to its neighbours in the
 *  same stand (seats of one stand are stored contiguously). */
function detailRange(sec, neighbours) {
  let lo = sec.firstSeatIndex;
  let hi = sec.firstSeatIndex + sec.seatCount;
  if (neighbours) {
    for (const s of sections) {
      if (s.standId !== sec.standId || Math.abs(s.number - sec.number) !== 1) continue;
      lo = Math.min(lo, s.firstSeatIndex);
      hi = Math.max(hi, s.firstSeatIndex + s.seatCount);
    }
  }
  return { first: lo, count: hi - lo };
}

function showDetailedSection(sec, neighbours = false) {
  const key = sec ? `${sec.id}:${neighbours}` : null;
  if (!seatHi || hiState.section === key) return;
  hideDetailedSection();
  if (!sec) return;
  const { first, count } = detailRange(sec, neighbours);
  for (let k = 0; k < count; k++) {
    seatMesh.getMatrixAt(first + k, tmpMat);
    seatHi.setMatrixAt(k, tmpMat);
    savedMatrices[k] = tmpMat.clone();
    seatMesh.getColorAt(first + k, tmpColor);
    seatHi.setColorAt(k, tmpColor);
    seatMesh.setMatrixAt(first + k, HIDDEN);
  }
  seatHi.count = count;
  seatHi.instanceMatrix.needsUpdate = true;
  seatHi.instanceColor.needsUpdate = true;
  seatHi.computeBoundingSphere();
  seatHi.visible = true;
  seatMesh.instanceMatrix.needsUpdate = true;
  Object.assign(hiState, { section: key, first, count });
  refreshShadows();
}

function hideDetailedSection() {
  if (!hiState.section) return;
  for (let k = 0; k < hiState.count; k++) seatMesh.setMatrixAt(hiState.first + k, savedMatrices[k]);
  seatMesh.instanceMatrix.needsUpdate = true;
  seatHi.visible = false;
  hiState.section = null;
  refreshShadows();
}

function paint(i, color) {
  poke();
  seatMesh.setColorAt(i, color);
  seatMesh.instanceColor.needsUpdate = true;
  if (hiState.section && i >= hiState.first && i < hiState.first + hiState.count) {
    seatHi.setColorAt(i - hiState.first, color);
    seatHi.instanceColor.needsUpdate = true;
  }
}

loadStadiumModels()
  .then(({ seatLo, seatHi: hiGeo, stadium }) => {
    for (const m of fallbackStands) {
      scene.remove(m);
      m.geometry.dispose();
    }
    scene.add(stadium);

    seatMesh.geometry.dispose();
    seatMesh.geometry = seatLo;
    seatMesh.material = seatMaterials;

    const maxCount = Math.max(...sections.map((s) => detailRange(s, true).count));
    seatHi = new THREE.InstancedMesh(hiGeo, seatMaterials, maxCount);
    seatHi.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(maxCount * 3), 3);
    seatHi.count = 0;
    seatHi.visible = false;
    scene.add(seatHi);
    if (state.section) showDetailedSection(state.section, state.mode === 'seat');
    shadowify(stadium);
    shadowify(seatMesh);
    shadowify(seatHi);
  })
  .catch((err) => console.warn('Blender models unavailable, keeping procedural stands', err));
function restore(i) {
  const s = seats[i];
  if (s.sold) return paint(i, SOLD);
  tmpColor.setRGB(baseColors[i * 3], baseColors[i * 3 + 1], baseColors[i * 3 + 2]);
  paint(i, tmpColor);
}
const tmpColor = new THREE.Color();

/* ------------------------------------------------------------------ */
/* Section pads — easy pick targets in the overview                     */
/* ------------------------------------------------------------------ */

const padGroup = new THREE.Group();
const pads = [];
for (const sec of sections) {
  const r0 = VENUE.bowl.innerRadius - 0.4;
  const r1 = sec.topRadius + 0.8;
  const y0 = sec.firstRowHeight - 0.2;
  const y1 = sec.firstRowHeight + (sec.rows - 1) * VENUE.bowl.rowRise + 1.1;
  const mat = new THREE.MeshBasicMaterial({
    color: 0xf5d36b, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide,
  });
  const pad = new THREE.Mesh(standSlab(hx, sec.t0, sec.t1, r0, r1, y0, y1, 24), mat);
  pad.userData.sectionId = sec.id;
  pads.push(pad);
  padGroup.add(pad);
}
scene.add(padGroup);

/* ------------------------------------------------------------------ */
/* Section outline — a bright line around the block under the mouse     */
/* and around the open section, like the arena map in the reference     */
/* video, but drawn on the real daylight stadium.                       */
/* ------------------------------------------------------------------ */
const outlineMat = new LineMaterial({
  color: 0xffd35a, linewidth: 3.5, transparent: true, opacity: 0.95,
  depthTest: true, worldUnits: false,
});
const outlineSelMat = new LineMaterial({
  color: 0x5ff0a8, linewidth: 4, transparent: true, opacity: 0.95, worldUnits: false,
});
function sectionOutline(sec) {
  const IR = VENUE.bowl.innerRadius;
  const r0 = IR - 0.5;
  const r1 = sec.topRadius + 0.7;
  const y0 = sec.firstRowHeight + 0.9;
  const y1 = sec.firstRowHeight + (sec.rows - 1) * VENUE.bowl.rowRise + 1.5;
  const p = {};
  const pts = [];
  const at = (t, k) => {
    // k: 0 = front edge, 1 = back edge, along the rake
    pathPoint(t, r0 + (r1 - r0) * k, hx, p);
    pts.push(p.x, y0 + (y1 - y0) * k, p.z);
  };
  const N = 28;
  const M = 10;
  for (let i = 0; i <= N; i++) at(sec.t0 + ((sec.t1 - sec.t0) * i) / N, 0);
  for (let j = 1; j <= M; j++) at(sec.t1, j / M);
  for (let i = N - 1; i >= 0; i--) at(sec.t0 + ((sec.t1 - sec.t0) * i) / N, 1);
  for (let j = M - 1; j >= 0; j--) at(sec.t0, j / M);
  const g = new LineGeometry();
  g.setPositions(pts);
  const line = new Line2(g, outlineMat);
  line.computeLineDistances();
  line.visible = false;
  line.renderOrder = 3;
  scene.add(line);
  return line;
}
const outlines = new Map(sections.map((s) => [s.id, sectionOutline(s)]));
function setOutline(sectionId, selected = false) {
  const l = outlines.get(sectionId);
  if (!l) return;
  l.material = selected ? outlineSelMat : outlineMat;
  l.visible = true;
  poke();
}
function clearOutlines(keep = null) {
  for (const [id, l] of outlines) if (id !== keep) l.visible = false;
  poke();
}
function resizeOutlines() {
  // CSS pixels: the outline keeps the same on-screen width whatever the
  // internal resolution (motion vs. supersampled still frame)
  const w = window.innerWidth;
  const h = window.innerHeight;
  outlineMat.resolution.set(w, h);
  outlineSelMat.resolution.set(w, h);
}
resizeOutlines();
onResolution = resizeOutlines;

/* ================================================================== */
/* State                                                               */
/* ================================================================== */

const state = { mode: 'overview', section: null, seat: null, hoverSeat: -1, hoverPad: null };

/* ================================================================== */
/* UI                                                                  */
/* ================================================================== */

const $ = (id) => document.getElementById(id);
const fmt = (n) => `${n.toLocaleString('fr-FR')} ${VENUE.currency}`;

$('fx-home').textContent = VENUE.fixture.home;
$('fx-away').textContent = VENUE.fixture.away;
$('fx-when').textContent = `${VENUE.fixture.date} · ${VENUE.fixture.competition}`;

const totalSeats = seats.length;
const totalFree = seats.filter((s) => !s.sold).length;

function renderHUD() {
  const back = $('btn-back');
  const hudR = $('hud-right');
  // from a seat, "Retour" goes to its section; "Vue du stade" goes all the way out
  $('btn-home').hidden = state.mode !== 'seat';
  if (state.mode === 'overview') {
    back.hidden = true;
    hudR.hidden = true;
    $('big').textContent = sections.length;
    $('line1').textContent = 'SECTEURS';
    $('line2').textContent = `${totalSeats.toLocaleString('fr-FR')} places · ${totalFree.toLocaleString('fr-FR')} disponibles`;
    $('hint').textContent = 'Cliquez un secteur · glissez pour tourner';
  } else if (state.mode === 'section') {
    back.hidden = false;
    $('back-label').textContent = 'Tous les secteurs';
    hudR.hidden = true;
    const s = state.section;
    $('big').textContent = s.number;
    $('line1').textContent = `${s.standName.toUpperCase()}${s.covered ? ' · COUVERTE' : ''}`;
    $('line2').textContent = `${s.availableCount} places libres · à partir de ${fmt(s.price)}`;
    $('hint').textContent = 'Cliquez un siège libre pour voir sa vue';
  } else {
    back.hidden = false;
    $('back-label').textContent = `Secteur ${state.section.number}`;
    hudR.hidden = false;
    const st = state.seat;
    $('big').textContent = st.sectionNumber;
    $('line1').textContent = `RANG ${st.row} · SIÈGE ${st.seat}`;
    $('line2').textContent = st.covered
      ? `${st.standName} · place couverte`
      : `${st.standName} · plein air`;
    $('viewlabel').textContent = `Vue depuis rang ${st.row}, siège ${st.seat}`;
    $('buy-price').textContent = fmt(st.price);
    $('btn-buy').disabled = st.sold;
    $('btn-buy').querySelector('span').textContent = st.sold ? 'DÉJÀ VENDU' : 'ACHETER CE SIÈGE';
    $('hint').textContent = 'Glissez pour regarder autour · Échap pour revenir';
  }
}

/* ---------- section labels ---------- */
const labelLayer = $('labels');
const labelEls = sections.map((sec) => {
  const el = document.createElement('div');
  el.className = 'lab';
  // like the video's "BOWL FROM $240": block, stand and starting price
  const stand = sec.standName.replace(/^Tribune\s+/i, '').toUpperCase();
  el.innerHTML = `<b>${sec.number}</b><span>${stand}</span><small>DÈS ${fmt(sec.price)}</small>`;
  el.addEventListener('click', (e) => { e.stopPropagation(); goSection(sec); });
  el.addEventListener('pointerenter', () => setPadHover(sec.id));
  el.addEventListener('pointerleave', () => setPadHover(null));
  labelLayer.appendChild(el);
  return el;
});

const projected = new THREE.Vector3();
const camDir = new THREE.Vector3();
function updateLabels() {
  const show = state.mode === 'overview';
  camera.getWorldDirection(camDir);
  sections.forEach((sec, i) => {
    const el = labelEls[i];
    if (!show) { el.style.display = 'none'; return; }
    projected.copy(sec.anchor);
    projected.y += 3;
    projected.project(camera);
    const facing = sec.normal.x * camDir.x + sec.normal.z * camDir.z;
    const visible = projected.z < 1 && facing > 0.06;
    el.style.display = visible ? '' : 'none';
    if (!visible) return;
    el.style.left = `${(projected.x * 0.5 + 0.5) * window.innerWidth}px`;
    el.style.top = `${(-projected.y * 0.5 + 0.5) * window.innerHeight}px`;
    el.style.opacity = String(Math.min(1, Math.max(0.3, facing * 1.7)));
  });
}

/* ---------- section list panel ---------- */
const body = $('panel-body');
for (const stand of VENUE.stands) {
  const g = document.createElement('div');
  g.className = 'grp';
  g.textContent = stand.name + (stand.covered ? ' · couverte' : '');
  body.appendChild(g);
  for (const sec of sections.filter((s) => s.standId === stand.id)) {
    const r = document.createElement('div');
    r.className = 'row';
    r.innerHTML = `<span class="n">${sec.number}</span><span class="s">${sec.availableCount} libres / ${sec.seatCount}</span><span class="p">${fmt(sec.price)}</span>`;
    r.addEventListener('click', () => { $('panel').hidden = true; goSection(sec); });
    body.appendChild(r);
  }
}
$('btn-list').addEventListener('click', () => { $('panel').hidden = false; });
$('panel-close').addEventListener('click', () => { $('panel').hidden = true; });

/* ================================================================== */
/* Navigation                                                          */
/* ================================================================== */

/* ---------- choice animations ---------- */
const restartAnim = (el, cls) => {
  el.classList.remove(cls);
  void el.offsetWidth; // reflow so the CSS animation starts again
  el.classList.add(cls);
};
/** banner with the crest while the camera flies in */
function stinger(kicker, title) {
  if (REDUCED) return;
  $('st-kicker').textContent = kicker;
  $('st-title').textContent = title;
  restartAnim($('stinger'), 'play');
}
const swapHud = () => restartAnim(document.querySelector('.info'), 'swap');

/** gold rings rising from the chosen seat while the camera flies to it */
const beacon = new THREE.Group();
{
  const ringMat = new THREE.MeshBasicMaterial({
    color: 0xffd35a, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide,
    toneMapped: false,
  });
  for (let i = 0; i < 3; i++) {
    const r = new THREE.Mesh(new THREE.RingGeometry(0.55, 0.75, 40), ringMat.clone());
    r.rotation.x = -Math.PI / 2;
    beacon.add(r);
  }
  const pin = new THREE.Mesh(
    new THREE.ConeGeometry(0.35, 0.9, 16),
    new THREE.MeshBasicMaterial({ color: 0xffd35a, transparent: true, opacity: 0, toneMapped: false })
  );
  pin.rotation.x = Math.PI;
  beacon.add(pin);
  beacon.visible = false;
  beacon.userData.t = 0;
  scene.add(beacon);
}
function showBeacon(seat) {
  if (REDUCED) return;
  beacon.position.set(seat.x, seat.y + 0.55, seat.z);
  beacon.userData.t = 0;
  beacon.visible = true;
}
function updateBeacon(dt) {
  if (!beacon.visible) return;
  const t = (beacon.userData.t += dt);
  const life = 2.1;
  if (t > life) { beacon.visible = false; return; }
  const fade = Math.min(1, t * 4) * Math.min(1, (life - t) * 2.5);
  beacon.children.forEach((m, i) => {
    if (m.geometry.type === 'ConeGeometry') {
      m.position.y = 1.4 + Math.sin(t * 6) * 0.18;
      m.material.opacity = fade;
      return;
    }
    const k = ((t * 0.9 + i / 3) % 1);
    m.scale.setScalar(0.6 + k * 2.4);
    m.position.y = k * 0.6;
    m.material.opacity = fade * (1 - k);
  });
}

function setRoofOpacity(o) {
  if (!roofGroup) return;
  roofGroup.traverse((m) => {
    if (!m.material) return;
    m.material.transparent = o < 1;
    m.material.opacity = o;
    m.material.depthWrite = o >= 1;
    m.material.needsUpdate = true;
  });
}

function goOverview() {
  setRoofOpacity(0.38);
  clearSeatHover();
  setPadHover(null);
  state.mode = 'overview';
  state.section = null;
  clearOutlines();
  hideDetailedSection();
  if (state.seat !== null) { restore(state.seat.index); state.seat = null; }
  view.toOverview(maxRadius + 40);
  renderHUD();
  swapHud();
}

function goSection(sec) {
  setRoofOpacity(sec.covered ? 0.5 : 1);
  clearSeatHover();
  setPadHover(null);
  if (state.seat) { restore(state.seat.index); state.seat = null; }
  state.mode = 'section';
  state.section = sec;
  clearOutlines();
  setOutline(sec.id, true);
  showDetailedSection(sec);
  view.toSection(sec);
  renderHUD();
  swapHud();
  stinger(sec.standName, `Secteur ${sec.number} · dès ${fmt(sec.price)}`);
}

function goSeat(seat) {
  setRoofOpacity(1);
  clearSeatHover();
  renderer.domElement.style.cursor = 'grab';
  if (state.seat) restore(state.seat.index);
  state.mode = 'seat';
  state.seat = seat;
  clearOutlines(); // no line drawn across the view from the seat
  state.section = sectionById.get(seat.sectionId);
  showDetailedSection(state.section, true);
  paint(seat.index, PICKED);
  showBeacon(seat);
  view.toSeat(seat);
  renderHUD();
  swapHud();
  stinger(`Secteur ${seat.sectionNumber} · votre vue`, `Rang ${seat.row} · Siège ${seat.seat}`);
}

$('btn-back').addEventListener('click', () => {
  if (state.mode === 'seat') goSection(state.section);
  else goOverview();
});
$('btn-home').addEventListener('click', () => goOverview());
window.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    if (!$('ticket').hidden) { $('ticket').hidden = true; return; }
    if (state.mode === 'seat') goSection(state.section);
    else if (state.mode === 'section') goOverview();
  }
  if (e.key === 'Enter' && state.mode === 'seat' && !state.seat.sold) buy();
  if (e.key === ' ') view.skipFlight();
});

/* ================================================================== */
/* Picking                                                             */
/* ================================================================== */

const ray = new THREE.Raycaster();
const pointer = new THREE.Vector2(-10, -10);
let pointerOnScreen = false;
let moved = false;

// listen on the window: pointer capture during an orbit drag, and synthetic
// pointer events, both stop the canvas from seeing every move
window.addEventListener('pointermove', (e) => {
  pointer.x = (e.clientX / window.innerWidth) * 2 - 1;
  pointer.y = -(e.clientY / window.innerHeight) * 2 + 1;
  const overUI = e.target.closest('.panel, .ticket, .topbar, .hud-left, .hud-right, .listbtn, .navbtns');
  pointerOnScreen = !overUI;
  moved = true;
  const tt = $('tooltip');
  tt.style.left = `${e.clientX}px`;
  tt.style.top = `${e.clientY}px`;
});
document.addEventListener('pointerleave', (e) => {
  if (e.target !== document.documentElement) return;
  pointerOnScreen = false;
  clearSeatHover();
  setPadHover(null);
});

let downAt = null;
renderer.domElement.addEventListener('pointerdown', (e) => { downAt = { x: e.clientX, y: e.clientY }; });
renderer.domElement.addEventListener('pointerup', (e) => {
  if (!downAt) return;
  const drag = Math.hypot(e.clientX - downAt.x, e.clientY - downAt.y);
  downAt = null;
  if (drag > 6) return; // that was an orbit, not a click
  if (view.tween) return;

  // a click can arrive without a preceding move (touch, or a synthetic click),
  // so take the ray straight from the release point
  pointer.x = (e.clientX / window.innerWidth) * 2 - 1;
  pointer.y = -(e.clientY / window.innerHeight) * 2 + 1;

  if (state.mode === 'overview') {
    const hit = pickPad();
    if (hit) goSection(sectionById.get(hit.object.userData.sectionId));
  } else if (state.mode === 'section') {
    const i = pickSeat();
    if (i >= 0 && !seats[i].sold) goSeat(seats[i]);
  }
});

function pickPad() {
  ray.setFromCamera(pointer, camera);
  return ray.intersectObjects(pads, false)[0] || null;
}

const padBySection = new Map(pads.map((p) => [p.userData.sectionId, p]));

/**
 * Pick a seat. Seats are small and there are gaps between the rows, so a ray
 * often slips between them. When that happens, fall back to the section's own
 * surface and snap to the nearest seat, so a click inside a section always
 * lands on a seat.
 */
function pickSeat() {
  if (!state.section) return -1;
  ray.setFromCamera(pointer, camera);

  // the open section is drawn by the detailed mesh
  if (seatHi && hiState.section) {
    for (const h of ray.intersectObject(seatHi, false)) {
      const i = hiState.first + h.instanceId;
      if (seats[i].sectionId === state.section.id) return i;
    }
  }

  const hits = ray.intersectObject(seatMesh, false);
  for (const h of hits) {
    const s = seats[h.instanceId];
    if (s && s.sectionId === state.section.id) return h.instanceId;
  }

  const pad = padBySection.get(state.section.id);
  if (!pad) return -1;
  const padHit = ray.intersectObject(pad, false)[0];
  if (!padHit) return -1;

  const p = padHit.point;
  const sec = state.section;
  let best = -1;
  let bestD = 2.5 * 2.5; // never snap further than 2.5 m away
  for (let i = sec.firstSeatIndex; i < sec.firstSeatIndex + sec.seatCount; i++) {
    const s = seats[i];
    const dx = s.x - p.x;
    const dy = s.y + 0.5 - p.y;
    const dz = s.z - p.z;
    const d = dx * dx + dy * dy + dz * dz;
    if (d < bestD) { bestD = d; best = i; }
  }
  return best;
}

function setPadHover(sectionId) {
  if (state.hoverPad === sectionId) return;
  for (const p of pads) {
    p.material.opacity = p.userData.sectionId === sectionId ? 0.16 : 0;
  }
  clearOutlines(state.section ? state.section.id : null);
  if (sectionId) setOutline(sectionId);
  state.hoverPad = sectionId;
  labelEls.forEach((el, i) => el.classList.toggle('hot', sections[i].id === sectionId));
  renderer.domElement.style.cursor = sectionId ? 'pointer' : '';
}

function clearSeatHover() {
  if (state.hoverSeat >= 0) {
    if (!state.seat || state.seat.index !== state.hoverSeat) restore(state.hoverSeat);
    state.hoverSeat = -1;
  }
  $('tooltip').hidden = true;
}

let frame = 0;
function updateHover() {
  if (!pointerOnScreen || view.tween) return;
  frame++;

  if (state.mode === 'overview') {
    if (frame % 2) return;
    const hit = pickPad();
    setPadHover(hit ? hit.object.userData.sectionId : null);
    return;
  }

  if (state.mode === 'section') {
    if (frame % 2) return;
    const i = pickSeat();
    if (i === state.hoverSeat) return;
    clearSeatHover();
    if (i < 0) { renderer.domElement.style.cursor = ''; return; }
    state.hoverSeat = i;
    const s = seats[i];
    if (!s.sold) paint(i, HOVER);
    const tt = $('tooltip');
    tt.hidden = false;
    tt.classList.toggle('sold', s.sold);
    tt.innerHTML = s.sold
      ? `RANG ${s.row} · SIÈGE ${s.seat} · <b>VENDU</b>`
      : `RANG ${s.row} · SIÈGE ${s.seat} · <b>${fmt(s.price)}</b>`;
    renderer.domElement.style.cursor = s.sold ? 'not-allowed' : 'pointer';
  }
}

/* ================================================================== */
/* Demo checkout                                                       */
/* ================================================================== */

function buy() {
  const s = state.seat;
  if (!s || s.sold) return;
  s.sold = true;
  state.section.availableCount--;
  $('tk-match').textContent = `${VENUE.fixture.home} — ${VENUE.fixture.away}`;
  $('tk-date').textContent = VENUE.fixture.date;
  $('tk-stand').textContent = s.standName;
  $('tk-section').textContent = s.sectionNumber;
  $('tk-row').textContent = s.row;
  $('tk-seat').textContent = s.seat;
  $('tk-price').textContent = fmt(s.price);
  $('tk-code').title = `${VENUE.id}:${s.sectionNumber}:${s.row}:${s.seat}`;
  // confetti in the club colours
  const box = $('confetti');
  box.innerHTML = '';
  if (!REDUCED) {
    const cols = ['#018400', '#ffffff', '#3ccf6e', '#f5d36b'];
    for (let i = 0; i < 70; i++) {
      const c = document.createElement('i');
      c.style.left = `${Math.random() * 100}%`;
      c.style.background = cols[i % cols.length];
      c.style.setProperty('--x', `${(Math.random() - 0.5) * 220}px`);
      c.style.setProperty('--r', `${(Math.random() - 0.5) * 1080}deg`);
      c.style.setProperty('--d', `${1.6 + Math.random() * 1.6}s`);
      c.style.setProperty('--w', `${Math.random() * 0.5}s`);
      box.appendChild(c);
    }
  }
  $('ticket').hidden = false;
  paint(s.index, SOLD);
  renderHUD();
}
$('btn-buy').addEventListener('click', buy);
$('tk-close').addEventListener('click', () => { $('ticket').hidden = true; });

/* ================================================================== */
/* Loop                                                                */
/* ================================================================== */

if (REDUCED) {
  const origFly = view.flyTo.bind(view);
  view.flyTo = (p, t, d, l, cb) => origFly(p, t, 0.01, 0, cb);
}

/* ================================================================== */
/* Jour / Nuit                                                          */
/* ================================================================== */
/* Day is the late-afternoon look of the aerial photo; night is the      */
/* floodlit match. Materials built for the night carry a day variant:    */
/* `material.userData.dayColor` or `mesh.userData.dayMaterial`.          */
let DAY = true;
try { DAY = localStorage.getItem('oujda-time') !== 'night'; } catch (e) { /* private mode */ }

function applyTimeOfDay(root) {
  root.traverse((o) => {
    if (o.userData.dayMaterial) {
      o.userData.nightMaterial ??= o.material;
      o.material = DAY ? o.userData.dayMaterial : o.userData.nightMaterial;
    }
    if (!o.material) return;
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    for (const m of mats) {
      if (m.userData.dayColor == null) continue;
      m.userData.nightColor ??= m.color.getHex();
      m.color.setHex(DAY ? m.userData.dayColor : m.userData.nightColor);
    }
    // floodlight halos, lamp glows, city lights: night only
    if ((o.isSprite || o.isPoints) && o.material.blending === THREE.AdditiveBlending) o.visible = !DAY;
  });
}

function setTimeOfDay(day) {
  DAY = day;
  try { localStorage.setItem('oujda-time', DAY ? 'day' : 'night'); } catch (e) { /* ignore */ }
  sky.userData.setDay(DAY);
  applyTimeOfDay(scene);
  sun.visible = DAY;
  pitchLight.intensity = DAY ? 0 : 0.75;
  for (const l of flood.lights) l.intensity = DAY ? 0 : 0.55;
  hemi.color.setHex(DAY ? 0xb9d0ec : 0x7d9cc8);
  hemi.groundColor.setHex(DAY ? 0x8a7458 : 0x20262c);
  // weak blue fill: the shade must stay clearly darker than the sunlit side
  hemi.intensity = DAY ? 0.62 : 1.05;
  ambient.intensity = DAY ? 0.06 : 0.3;
  scene.fog.color.setHex(DAY ? 0xc9cfd0 : 0x0a111c);
  // light haze only: the far side of the bowl stays crisp
  scene.fog.density = DAY ? 0.0006 : 0.0016;
  bloom.strength = DAY ? 0.12 : 0.42;
  bloom.threshold = DAY ? 0.97 : 0.9;
  renderer.toneMappingExposure = (HQ ? 1.12 : 1.32) * (DAY ? 0.8 : 1);  refreshShadows();
  const b = document.getElementById('btn-day');
  b.textContent = DAY ? '☀ Jour' : '☾ Nuit';
  b.classList.toggle('on', DAY);
}
document.getElementById('btn-day').addEventListener('click', () => setTimeOfDay(!DAY));
// HD/PERF resets the exposure: put the day correction back
document.getElementById('btn-hd').addEventListener('click', () => setTimeOfDay(DAY));
shadowify(scene);
setTimeOfDay(DAY);

const clock = new THREE.Clock();
function tick() {
  const dt = Math.min(0.05, clock.getDelta());
  view.update(dt);
  updateBeacon(dt);
  updateHover();
  updateLabels();
  // cinema bars while the camera is flying, like a film cut
  const flying = !!view.tween;
  if (flying !== cine) {
    cine = flying;
    document.body.classList.toggle('cine', cine);
  }

  // --- render on demand: fluid while moving, one supersampled frame when still
  camera.updateMatrixWorld();
  const e = camera.matrixWorld.elements;
  const key = `${e[12].toFixed(3)},${e[13].toFixed(3)},${e[14].toFixed(3)},${e[8].toFixed(4)},${e[9].toFixed(4)},${e[10].toFixed(4)},${camera.fov}`;
  const now = performance.now();
  if (key !== motion.key || view.tween || beacon.visible) {
    motion.key = key;
    poke();
  }
  const active = now - motion.lastActive < 280;
  if (active && perf.sharp) {
    perf.sharp = false;
    applyResolution();
  }
  let draw = motion.dirty || now - motion.lastRender > 4000;
  if (!active && !perf.sharp && HQ) {
    perf.sharp = true;
    applyResolution();
    draw = true;
  }
  if (draw) {
    if (active) grade.uniforms.time.value += dt;
    if (HQ) composer.render(dt);
    else renderer.render(scene, camera);
    motion.dirty = false;
    motion.lastRender = now;
    if (active) adaptResolution();
    else perf.last = performance.now();
  }
  requestAnimationFrame(tick);
}
let cine = false;

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  applyResolution();
  poke();
});
document.getElementById('btn-hd').addEventListener('click', resizeOutlines);

// opening drone shot (skipped for people who ask for reduced motion)
setRoofOpacity(0.38);
renderHUD();
if (REDUCED) goOverview();
else view.intro(maxRadius + 40);
tick();

requestAnimationFrame(() => {
  const l = $('loading');
  l.classList.add('gone');
  setTimeout(() => l.remove(), 700);
});

// handy in the console
window.__stadium = {
  VENUE, seats, sections, state, goSection, goSeat, goOverview, scene, renderer, view, camera, ao, composer,
};
console.log(
  `%c${VENUE.name}%c\n${seats.length.toLocaleString('fr-FR')} sièges · ${sections.length} secteurs · ${VENUE.stands.length} tribunes`,
  'font-weight:700', 'color:#9aa6a1'
);
