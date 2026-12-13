import * as THREE from 'three';
import './style.css';
import OUJDA from './venues/oujda.js';
import OSM from './data/oujda-osm.json';
import { buildSeatRegistry, makeSeatGeometry, standSlab, metresPerT } from './geometry/bowl.js';
import {
  buildPitch, buildGoals, buildTrack, buildRoof,
  buildFloodlights, buildScoreboard, buildSky, buildCity,
  buildAdBoards, buildDugouts, buildOutside, buildTelecomTower, buildLounge,
  buildStandShell, buildTunnel, buildStairs, buildTribune,
  buildNeighbourhood, PROMENADE,
} from './geometry/props.js';
import { ViewController, FOV } from './camera.js';

const VENUE = OUJDA;
const REDUCED = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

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
camera.position.set(190, 150, 210);

const view = new ViewController(camera, renderer.domElement);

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

scene.add(buildSky());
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
const hood = buildNeighbourhood(OSM, PLAZA);
hood.position.y = GROUND_Y;
scene.add(hood);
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
    scene.add(new THREE.Mesh(standSlab(hx, stand.t0, stand.t1, r0, rb, y0, yb), concrete));
    scene.add(
      new THREE.Mesh(
        standSlab(hx, stand.t0, stand.t1, rb + brkR, r1, yb + brkY, y1),
        concrete
      )
    );
  } else {
    scene.add(new THREE.Mesh(standSlab(hx, stand.t0, stand.t1, r0, r1, y0, y1), concrete));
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
  scene.add(new THREE.Mesh(buildStairs(VENUE, stand, aisles), stairs));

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

// ambient night light
scene.add(new THREE.HemisphereLight(0x7d9cc8, 0x20262c, 1.05));
scene.add(new THREE.AmbientLight(0xffffff, 0.3));
// nappe de lumiere des projecteurs sur la pelouse
const pitchLight = new THREE.DirectionalLight(0xfff4e2, 0.75);
pitchLight.position.set(0, 90, 20);
pitchLight.target.position.set(0, 0, 0);
scene.add(pitchLight, pitchLight.target);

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

function paint(i, color) {
  seatMesh.setColorAt(i, color);
  seatMesh.instanceColor.needsUpdate = true;
}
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
  el.innerHTML = `${sec.number}<small>${fmt(sec.price)}</small>`;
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
    el.style.display = visible ? 'block' : 'none';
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
  if (state.seat !== null) { restore(state.seat.index); state.seat = null; }
  view.toOverview(maxRadius + 40);
  renderHUD();
}

function goSection(sec) {
  setRoofOpacity(sec.covered ? 0.5 : 1);
  clearSeatHover();
  setPadHover(null);
  if (state.seat) { restore(state.seat.index); state.seat = null; }
  state.mode = 'section';
  state.section = sec;
  view.toSection(sec);
  renderHUD();
}

function goSeat(seat) {
  setRoofOpacity(1);
  clearSeatHover();
  renderer.domElement.style.cursor = 'grab';
  if (state.seat) restore(state.seat.index);
  state.mode = 'seat';
  state.seat = seat;
  state.section = sectionById.get(seat.sectionId);
  paint(seat.index, PICKED);
  view.toSeat(seat);
  renderHUD();
}

$('btn-back').addEventListener('click', () => {
  if (state.mode === 'seat') goSection(state.section);
  else goOverview();
});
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
  const overUI = e.target.closest('.panel, .ticket, .topbar, .hud-left, .hud-right, .listbtn');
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
  $('ticket').hidden = false;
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

const clock = new THREE.Clock();
function tick() {
  const dt = Math.min(0.05, clock.getDelta());
  view.update(dt);
  updateHover();
  updateLabels();
  renderer.render(scene, camera);
  requestAnimationFrame(tick);
}

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

goOverview();
tick();

requestAnimationFrame(() => {
  const l = $('loading');
  l.classList.add('gone');
  setTimeout(() => l.remove(), 700);
});

// handy in the console
window.__stadium = { VENUE, seats, sections, state, goSection, goSeat, goOverview, scene, renderer, view };
console.log(
  `%c${VENUE.name}%c\n${seats.length.toLocaleString('fr-FR')} sièges · ${sections.length} secteurs · ${VENUE.stands.length} tribunes`,
  'font-weight:700', 'color:#9aa6a1'
);
