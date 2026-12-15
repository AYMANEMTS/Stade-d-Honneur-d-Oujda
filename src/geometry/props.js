/**
 * PROPS — pitch, athletics track, roof, floodlight masts, scoreboard, city.
 * All procedural. Nothing is imported from a modelling package.
 */
import * as THREE from 'three';
import { pathPoint, capsuleRibbon, capsuleWall, capsuleShape, metresPerT } from './bowl.js';
import { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/* ------------------------------------------------------------------ */
/* Trees — the rows of ficus / pines along the stadium wall and the     */
/* streets in the drone photo. Instanced: one trunk mesh, one crown.    */
/* ------------------------------------------------------------------ */

function crownGeometry() {
  let seed = 99;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const blobs = [];
  for (const [x, y, z, r] of [[0, 3.6, 0, 1.9], [0.9, 3.1, 0.5, 1.4], [-0.8, 3.2, -0.4, 1.5], [0.2, 4.4, -0.3, 1.3]]) {
    const g = new THREE.IcosahedronGeometry(r, 1);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const k = 0.85 + rnd() * 0.3; // lumpy foliage, not a ball
      p.setXYZ(i, p.getX(i) * k, p.getY(i) * k * 0.85, p.getZ(i) * k);
    }
    g.translate(x, y, z);
    blobs.push(g.toNonIndexed());
  }
  const m = mergeGeometries(blobs);
  m.computeVertexNormals();
  return m;
}

/** points every `step` metres on a rounded rectangle, skipping the gates */
function perimeterPoints(rx, rz, r, step, gateGap) {
  const pts = [];
  const segs = [];
  const add = (fn, len) => segs.push({ fn, len });
  const line = (ax, az, bx, bz) => add((u) => [ax + (bx - ax) * u, az + (bz - az) * u], Math.hypot(bx - ax, bz - az));
  const arc = (cx, cz, a0) => add((u) => [cx + Math.cos(a0 + u * Math.PI / 2) * r, cz + Math.sin(a0 + u * Math.PI / 2) * r], (Math.PI / 2) * r);
  line(-rx + r, -rz, rx - r, -rz); arc(rx - r, -rz + r, -Math.PI / 2);
  line(rx, -rz + r, rx, rz - r); arc(rx - r, rz - r, 0);
  line(rx - r, rz, -rx + r, rz); arc(-rx + r, rz - r, Math.PI / 2);
  line(-rx, rz - r, -rx, -rz + r); arc(-rx + r, -rz + r, Math.PI);
  let carry = 0;
  for (const s of segs) {
    for (let d = carry; d < s.len; d += step) {
      const [x, z] = s.fn(d / s.len);
      const nearGate = (Math.abs(x) < gateGap && Math.abs(Math.abs(z) - rz) < 3) ||
        (Math.abs(z) < gateGap && Math.abs(Math.abs(x) - rx) < 3);
      if (!nearGate) pts.push([x, z]);
      carry = d + step - s.len;
    }
  }
  return pts;
}

export function buildTrees(venue) {
  const { radiusX: rx, radiusZ: rz } = venue.props.perimeter;
  let seed = 515;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  // a dense row just outside the wall, a lighter one along the inside
  const spots = [
    ...perimeterPoints(rx + 5, rz + 5, 27, 6.5, 16),
    ...perimeterPoints(rx - 6, rz - 6, 16, 13, 20),
  ];
  const n = spots.length;
  const trunkG = new THREE.CylinderGeometry(0.16, 0.26, 2.8, 6);
  trunkG.translate(0, 1.4, 0);
  const trunks = new THREE.InstancedMesh(trunkG,
    new THREE.MeshStandardMaterial({ color: 0x5a4a3a, roughness: 0.95 }), n);
  const crowns = new THREE.InstancedMesh(crownGeometry(),
    new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.92, flatShading: true }), n);
  const d = new THREE.Object3D();
  const col = new THREE.Color();
  spots.forEach(([x, z], i) => {
    const s = 0.8 + rnd() * 0.6;
    d.position.set(x + (rnd() - 0.5) * 1.5, 0, z + (rnd() - 0.5) * 1.5);
    d.rotation.set(0, rnd() * Math.PI * 2, 0);
    d.scale.set(s, s * (0.9 + rnd() * 0.3), s);
    d.updateMatrix();
    trunks.setMatrixAt(i, d.matrix);
    crowns.setMatrixAt(i, d.matrix);
    // dusty Mediterranean greens: olive to deep green
    col.setHSL(0.24 + rnd() * 0.07, 0.32 + rnd() * 0.18, 0.17 + rnd() * 0.08);
    crowns.setColorAt(i, col);
  });
  trunks.instanceMatrix.needsUpdate = true;
  crowns.instanceMatrix.needsUpdate = true;
  crowns.instanceColor.needsUpdate = true;
  const grp = new THREE.Group();
  grp.add(trunks, crowns);
  return grp;
}

/* ------------------------------------------------------------------ */
/* Pitch                                                               */
/* ------------------------------------------------------------------ */

function drawPitchTexture(L, W) {
  const PPM = 12;
  const cv = document.createElement('canvas');
  cv.width = Math.round(L * PPM);
  cv.height = Math.round(W * PPM);
  const c = cv.getContext('2d');
  const m = (v) => v * PPM;

  // mown stripes
  const bands = 12;
  for (let i = 0; i < bands; i++) {
    c.fillStyle = i % 2 ? '#2f7f44' : '#28713b';
    c.fillRect((cv.width / bands) * i, 0, cv.width / bands + 1, cv.height);
  }

  // blade-level grain and soft worn patches, so the turf does not read as flat paint
  {
    const img = c.getImageData(0, 0, cv.width, cv.height);
    const d = img.data;
    let seed = 1234;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    const patches = Array.from({ length: 26 }, () => [
      rnd() * cv.width, rnd() * cv.height, m(2 + rnd() * 7), 0.05 + rnd() * 0.08,
    ]);
    // the goalmouths and centre circle wear the most
    patches.push([m(5), cv.height / 2, m(6), 0.12], [cv.width - m(5), cv.height / 2, m(6), 0.12]);
    for (let y = 0; y < cv.height; y++) {
      for (let x = 0; x < cv.width; x++) {
        let k = 1 + (rnd() - 0.5) * 0.22;
        for (const [px, py, r, a] of patches) {
          const dx = x - px;
          const dy = y - py;
          if (Math.abs(dx) > r || Math.abs(dy) > r) continue;
          const dist = Math.hypot(dx, dy);
          if (dist < r) k += a * (1 - dist / r) * (rnd() > 0.5 ? 1 : 0.6);
        }
        const i = (y * cv.width + x) * 4;
        d[i] = Math.min(255, d[i] * k * (k > 1.04 ? 1.08 : 1));
        d[i + 1] = Math.min(255, d[i + 1] * k);
        d[i + 2] = Math.min(255, d[i + 2] * k * 0.96);
      }
    }
    c.putImageData(img, 0, 0);
  }

  c.strokeStyle = 'rgba(255,255,255,0.88)';
  c.lineWidth = Math.max(2, m(0.12));
  c.lineCap = 'butt';

  const lw = c.lineWidth / 2;
  c.strokeRect(lw, lw, cv.width - c.lineWidth, cv.height - c.lineWidth);

  // halfway line
  c.beginPath();
  c.moveTo(cv.width / 2, 0);
  c.lineTo(cv.width / 2, cv.height);
  c.stroke();

  // centre circle + spot
  c.beginPath();
  c.arc(cv.width / 2, cv.height / 2, m(9.15), 0, Math.PI * 2);
  c.stroke();
  c.fillStyle = 'rgba(255,255,255,0.9)';
  c.beginPath();
  c.arc(cv.width / 2, cv.height / 2, m(0.3), 0, Math.PI * 2);
  c.fill();

  for (const side of [0, 1]) {
    const sign = side === 0 ? 1 : -1;
    const gx = side === 0 ? 0 : cv.width;

    // penalty area 16.5 x 40.32
    c.strokeRect(
      side === 0 ? lw : cv.width - m(16.5),
      cv.height / 2 - m(20.16),
      m(16.5),
      m(40.32)
    );
    // goal area 5.5 x 18.32
    c.strokeRect(
      side === 0 ? lw : cv.width - m(5.5),
      cv.height / 2 - m(9.16),
      m(5.5),
      m(18.32)
    );
    // penalty spot
    const px = gx + sign * m(11);
    c.beginPath();
    c.arc(px, cv.height / 2, m(0.3), 0, Math.PI * 2);
    c.fill();
    // penalty arc, only the part outside the box
    c.save();
    c.beginPath();
    if (side === 0) c.rect(m(16.5), 0, cv.width, cv.height);
    else c.rect(0, 0, cv.width - m(16.5), cv.height);
    c.clip();
    c.beginPath();
    c.arc(px, cv.height / 2, m(9.15), 0, Math.PI * 2);
    c.stroke();
    c.restore();

    // corner arcs
    for (const cy of [0, cv.height]) {
      c.beginPath();
      c.arc(gx, cy, m(1), 0, Math.PI * 2);
      c.stroke();
    }
  }

  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

export function buildPitch(venue) {
  const { length, width } = venue.pitch;
  const g = new THREE.PlaneGeometry(length, width);
  g.rotateX(-Math.PI / 2);
  const mesh = new THREE.Mesh(
    g,
    new THREE.MeshStandardMaterial({
      map: drawPitchTexture(length, width),
      roughness: 0.95,
      metalness: 0,
    })
  );
  mesh.position.y = 0.02;
  mesh.name = 'pitch';
  return mesh;
}

export function buildGoals(venue) {
  const grp = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({ color: 0xf2f4f3, roughness: 0.5 });
  const halfL = venue.pitch.length / 2;
  for (const sign of [1, -1]) {
    const goal = new THREE.Group();
    const postG = new THREE.CylinderGeometry(0.06, 0.06, 2.44, 8);
    for (const z of [-3.66, 3.66]) {
      const p = new THREE.Mesh(postG, mat);
      p.position.set(0, 1.22, z);
      goal.add(p);
    }
    const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 7.32, 8), mat);
    bar.rotation.x = Math.PI / 2;
    bar.position.y = 2.44;
    goal.add(bar);
    const net = new THREE.Mesh(
      new THREE.BoxGeometry(1.8, 2.44, 7.32),
      new THREE.MeshStandardMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0.12,
        roughness: 1,
      })
    );
    net.position.set(sign * 0.9, 1.22, 0);
    goal.add(net);
    goal.position.x = sign * halfL;
    grp.add(goal);
  }
  return grp;
}

/* ------------------------------------------------------------------ */
/* Track and surrounds                                                 */
/* ------------------------------------------------------------------ */

/** Granular tartan grain with sun-faded patches. ShapeGeometry UVs are in
 *  metres, so the texture repeats every 8 m. */
function trackTexture() {
  const S = 256;
  const cv = document.createElement('canvas');
  cv.width = cv.height = S;
  const c = cv.getContext('2d');
  c.fillStyle = '#fff';
  c.fillRect(0, 0, S, S);
  let seed = 911;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < 14; i++) {
    const g = c.createRadialGradient(rnd() * S, rnd() * S, 0, rnd() * S, rnd() * S, 40 + rnd() * 70);
    const a = 0.02 + rnd() * 0.035; // faint sun-fading, not camouflage
    g.addColorStop(0, rnd() > 0.5 ? `rgba(255,236,220,${a})` : `rgba(90,40,30,${a})`);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    c.fillStyle = g;
    c.fillRect(0, 0, S, S);
  }
  const img = c.getImageData(0, 0, S, S);
  for (let i = 0; i < img.data.length; i += 4) {
    const n = (rnd() - 0.5) * 30;
    img.data[i] += n; img.data[i + 1] += n; img.data[i + 2] += n;
  }
  c.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(cv);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(0.33, 0.33); // 3 m tile: fine rubber grain up close
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

export function buildTrack(venue) {
  const grp = new THREE.Group();
  const hx = venue.bowl.spineHalfLength;
  const bowlR = venue.bowl.innerRadius;

  // blue resin apron (the renovated stadium, 2024 photos): everything from
  // the pitch edge out to the sand-coloured ring at the foot of the stands
  const shape = capsuleShape(hx, bowlR);
  const hole = new THREE.Path();
  const hl = venue.pitch.length / 2;
  const hw = venue.pitch.width / 2;
  hole.moveTo(-hl, -hw);
  hole.lineTo(hl, -hw);
  hole.lineTo(hl, hw);
  hole.lineTo(-hl, hw);
  hole.closePath();
  shape.holes.push(hole);

  const g = new THREE.ShapeGeometry(shape, 64);
  g.rotateX(-Math.PI / 2);
  const apron = new THREE.Mesh(
    g,
    new THREE.MeshStandardMaterial({ color: 0x3a7fd0, map: trackTexture(), roughness: 0.9 })
  );
  apron.position.y = 0.01;
  grp.add(apron);
  // the new surface has no running lanes painted (drone photo)

  // wide sand-coloured ring at the foot of the stands
  const walk = capsuleRibbon(hx, bowlR - 5.5, bowlR, 0.04);
  grp.add(
    new THREE.Mesh(walk, new THREE.MeshStandardMaterial({ color: 0xd8c8a6, roughness: 0.97 }))
  );

  // low wall in front of the first row
  const wall = capsuleWall(hx, bowlR - 0.1, 0.04, 1.15);
  grp.add(
    new THREE.Mesh(
      wall,
      new THREE.MeshStandardMaterial({ color: 0xdcd6c6, roughness: 0.9, side: THREE.DoubleSide })
    )
  );
  return grp;
}

/* ------------------------------------------------------------------ */
/* Roof over the main stand                                            */
/* ------------------------------------------------------------------ */

export function buildRoof(venue, stand) {
  const grp = new THREE.Group();
  const hx = venue.bowl.spineHalfLength;
  const { innerRadius, rowDepth, rowRise } = venue.bowl;
  // la coursive intermediaire recule et sureleve le haut de la tribune :
  // le toit doit en tenir compte, sinon il est trop bas et trop court
  const brkR = stand.tierBreak ? stand.tierBreak.gapM : 0;
  const brkY = stand.tierBreak ? stand.tierBreak.riseM : 0;
  const topRadius = innerRadius + stand.rows * rowDepth + brkR;
  const topY = stand.firstRowHeight + stand.rows * rowRise + brkY;
  const roofY = topY + 7.5;

  const front = innerRadius + venue.roof.frontOffset;
  // la couverture ne va pas d'un bout a l'autre de la tribune : sur la
  // photo aerienne elle couvre la partie centrale de la ligne droite
  const cover = venue.roof.coverFraction ?? 1;
  const tMid = (stand.t0 + stand.t1) / 2;
  const tHalf = ((stand.t1 - stand.t0) / 2) * cover;
  const rt0 = tMid - tHalf;
  const rt1 = tMid + tHalf;

  // couverture : creme dessus, sombre dessous (comme sur la video)
  // trimRibbon oriente ses normales vers le bas : la face « dessus » du
  // toit est donc la BackSide, et le plafond sombre la FrontSide
  const deckMat = new THREE.MeshStandardMaterial({
    color: 0xbfb49c, roughness: 0.85, side: THREE.BackSide,
  });
  const underMat = new THREE.MeshStandardMaterial({
    color: 0x1b1e21, roughness: 0.95, side: THREE.FrontSide,
  });
  grp.add(new THREE.Mesh(trimRibbon(hx, front, topRadius + 5, roofY, rt0, rt1), deckMat));
  grp.add(new THREE.Mesh(trimRibbon(hx, front, topRadius + 5, roofY - 0.9, rt0, rt1), underMat));

  // fermes transversales visibles sous la couverture
  const trussMat = new THREE.MeshStandardMaterial({ color: 0x2b3034, roughness: 0.8 });
  const trussG = new THREE.BoxGeometry(0.22, 0.55, topRadius + 5 - front);
  const q = {};
  for (let i = 0; i <= 22; i++) {
    const t = rt0 + ((rt1 - rt0) * i) / 22;
    pathPoint(t, (front + topRadius + 5) / 2, hx, q);
    const m = new THREE.Mesh(trussG, trussMat);
    m.position.set(q.x, roofY - 0.55, q.z);
    m.rotation.y = Math.atan2(q.nx, q.nz);
    grp.add(m);
  }

  // fascia along the front edge
  const fasciaMat = new THREE.MeshStandardMaterial({ color: 0x2a2f33, roughness: 0.6 });
  grp.add(
    new THREE.Mesh(
      trimWall(hx, front, roofY - 1.1, roofY, rt0, rt1),
      fasciaMat
    )
  );

  // support columns at the back
  const colMat = new THREE.MeshStandardMaterial({ color: 0x6a655c, roughness: 0.92 });
  const colG = new THREE.CylinderGeometry(0.3, 0.4, roofY, 8);
  const p = {};
  const n = 6;
  for (let i = 0; i <= n; i++) {
    const t = rt0 + ((rt1 - rt0) * i) / n;
    pathPoint(t, topRadius + 3.2, hx, p);
    const c = new THREE.Mesh(colG, colMat);
    c.position.set(p.x, roofY / 2, p.z);
    grp.add(c);
  }

  // strip lights under the roof
  const lampMat = new THREE.MeshBasicMaterial({ color: 0xfff0d0 });
  lampMat.userData.dayColor = 0x9aa2a8;
  const lampG = new THREE.BoxGeometry(1.6, 0.12, 0.3);
  for (let i = 0; i < 26; i++) {
    const t = rt0 + ((rt1 - rt0) * (i + 0.5)) / 26;
    pathPoint(t, innerRadius + 7, hx, p);
    const l = new THREE.Mesh(lampG, lampMat);
    l.position.set(p.x, roofY - 0.35, p.z);
    l.rotation.y = Math.atan2(-p.nx, -p.nz);
    grp.add(l);
  }
  return grp;
}

function trimRibbon(hx, r0, r1, y, t0, t1, steps = 90) {
  const pos = [];
  const idx = [];
  const a = {};
  const b = {};
  for (let i = 0; i <= steps; i++) {
    const t = t0 + ((t1 - t0) * i) / steps;
    pathPoint(t, r0, hx, a);
    pathPoint(t, r1, hx, b);
    pos.push(a.x, y, a.z, b.x, y, b.z);
    if (i < steps) {
      const k = i * 2;
      idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

function trimWall(hx, r, y0, y1, t0, t1, steps = 90) {
  const pos = [];
  const idx = [];
  const p = {};
  for (let i = 0; i <= steps; i++) {
    const t = t0 + ((t1 - t0) * i) / steps;
    pathPoint(t, r, hx, p);
    pos.push(p.x, y0, p.z, p.x, y1, p.z);
    if (i < steps) {
      const k = i * 2;
      idx.push(k, k + 2, k + 1, k + 1, k + 2, k + 3);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/* ------------------------------------------------------------------ */
/* Floodlights                                                         */
/* ------------------------------------------------------------------ */

function glowTexture() {
  const cv = document.createElement('canvas');
  cv.width = cv.height = 128;
  const c = cv.getContext('2d');
  const g = c.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, 'rgba(255,248,224,1)');
  g.addColorStop(0.25, 'rgba(255,240,200,0.45)');
  g.addColorStop(1, 'rgba(255,235,190,0)');
  c.fillStyle = g;
  c.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(cv);
}

/* ------------------------------------------------------------------ */
/* Mats treillis — A L'INTERIEUR du bol, aux quatre coins de la pelouse */
/* ------------------------------------------------------------------ */

const STEEL = new THREE.MeshStandardMaterial({ color: 0x9aa0a4, roughness: 0.6, metalness: 0.4 });
const DARK_STEEL = new THREE.MeshStandardMaterial({ color: 0x4a5055, roughness: 0.7, metalness: 0.3 });

/** une tour treillis carree : 4 montants + traverses + croisillons */
function latticeTower(height, width, grp, x, z, mat = STEEL) {
  const legG = new THREE.CylinderGeometry(0.13, 0.17, height, 6);
  const h = width / 2;
  for (const [dx, dz] of [[-h, -h], [h, -h], [h, h], [-h, h]]) {
    const leg = new THREE.Mesh(legG, mat);
    leg.position.set(x + dx, height / 2, z + dz);
    grp.add(leg);
  }
  const rungs = Math.max(5, Math.round(height / 6));
  const barX = new THREE.BoxGeometry(width, 0.09, 0.09);
  const barZ = new THREE.BoxGeometry(0.09, 0.09, width);
  for (let i = 1; i <= rungs; i++) {
    const y = (height * i) / rungs;
    for (const dz of [-h, h]) {
      const m = new THREE.Mesh(barX, mat); m.position.set(x, y, z + dz); grp.add(m);
    }
    for (const dx of [-h, h]) {
      const m = new THREE.Mesh(barZ, mat);
      m.position.set(x + dx, y, z);
      grp.add(m);
    }
  }
}

export function buildFloodlights(venue) {
  const grp = new THREE.Group();
  const lights = [];
  const glow = glowTexture();
  const lampMat = new THREE.MeshBasicMaterial({ color: 0xfff6e0 });
  lampMat.userData.dayColor = 0xb8c0c6; // switched off by day: grey glass
  const lampG = new THREE.BoxGeometry(0.9, 0.7, 0.3);
  const rackMat = DARK_STEEL;
  const poleMat = new THREE.MeshStandardMaterial({ color: 0xc3c8cc, roughness: 0.45, metalness: 0.6 });

  for (const m of venue.props.masts) {
    const { x, z } = m;
    const H = m.height;
    // slim tapered galvanised pole, like the aerial photo (no lattice tower)
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.85, H, 14), poleMat);
    pole.position.set(x, H / 2, z);
    grp.add(pole);
    const foot = new THREE.Mesh(new THREE.CylinderGeometry(1.3, 1.5, 0.8, 14), poleMat);
    foot.position.set(x, 0.4, z);
    grp.add(foot);

    // compact head frame: 4 rows of 5 projectors on a grid
    const rackW = 6.2, rackH = 4.2;
    const rackY = H - rackH / 2 + 0.6;
    const yaw = Math.atan2(-x, -z); // the rack faces the centre spot
    const back = new THREE.Mesh(new THREE.BoxGeometry(rackW + 0.4, rackH + 0.4, 0.25), rackMat);
    back.position.set(x - Math.sin(yaw) * 0.35, rackY, z - Math.cos(yaw) * 0.35);
    back.rotation.y = yaw;
    grp.add(back);
    for (const dy of [-rackH / 2 - 0.2, rackH / 2 + 0.2]) {
      const walk = new THREE.Mesh(new THREE.BoxGeometry(rackW + 0.6, 0.12, 1.1), rackMat);
      walk.position.set(x, rackY + dy, z);
      walk.rotation.y = yaw;
      grp.add(walk);
    }

    for (let r = 0; r < 4; r++) {
      for (let c = 0; c < 5; c++) {
        const lx = (c - 2) * (rackW / 5.1);
        const ly = rackY + (r - 1.5) * (rackH / 4.2);
        const lamp = new THREE.Mesh(lampG, lampMat);
        lamp.position.set(x + lx * Math.cos(yaw), ly, z - lx * Math.sin(yaw));
        lamp.rotation.y = yaw;
        grp.add(lamp);
      }
    }

    // un seul halo par mat : 16 sprites additifs coutaient trop cher
    const halo = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: glow, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0.8,
      })
    );
    halo.scale.set(rackW * 2.6, rackH * 2.9, 1);
    halo.position.set(x, rackY, z);
    grp.add(halo);

    const dl = new THREE.DirectionalLight(0xfff2d8, 0.55);
    dl.position.set(x, H, z);
    dl.target.position.set(0, 0, 0);
    grp.add(dl, dl.target);
    lights.push(dl);
  }
  return { group: grp, lights };
}

/* ------------------------------------------------------------------ */
/* Ecran geant sur deux piliers, derriere le virage                     */
/* ------------------------------------------------------------------ */

/** the giant screen shows the club crest and the fixture before kick-off */
function screenTexture(venue, aspect) {
  const H = 256;
  const W = Math.round(H * aspect);
  const cv = document.createElement('canvas');
  cv.width = W;
  cv.height = H;
  const g = cv.getContext('2d');
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  const draw = () => {
    const bg = g.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, '#0c3d1c');
    bg.addColorStop(1, '#041a0b');
    g.fillStyle = bg;
    g.fillRect(0, 0, W, H);
    const lh = H * 0.7;
    const lw = lh * MCO_ASPECT;
    g.fillStyle = '#ffffff';
    g.beginPath();
    g.arc(H * 0.1 + lw / 2, H / 2, lh / 2 + 6, 0, Math.PI * 2);
    g.fill();
    if (logoReady()) g.drawImage(MCO_LOGO, H * 0.1, (H - lh) / 2, lw, lh);
    const tx = H * 0.1 + lw + H * 0.12;
    g.fillStyle = '#ffffff';
    g.textBaseline = 'middle';
    g.font = `800 ${Math.round(H * 0.17)}px Inter, Arial, sans-serif`;
    g.fillText(`${venue.fixture.home.toUpperCase()}  v  ${venue.fixture.away.toUpperCase()}`, tx, H * 0.38);
    g.fillStyle = '#f5d36b';
    g.font = `600 ${Math.round(H * 0.1)}px Inter, Arial, sans-serif`;
    g.fillText(venue.fixture.date.toUpperCase(), tx, H * 0.64);
  };
  withLogo(tex, draw);
  return tex;
}

export function buildScoreboard(venue, outerRadius) {
  const grp = new THREE.Group();
  const sb = venue.props.scoreboard;
  const hx = venue.bowl.spineHalfLength;
  const p = pathPoint(sb.t, outerRadius + 16, hx, {});

  const yaw = Math.atan2(-p.nx, -p.nz);
  const base = sb.standHeight;

  // deux piliers
  const pil = new THREE.MeshStandardMaterial({ color: 0x4e565c, roughness: 0.8 });
  const pilG = new THREE.CylinderGeometry(0.75, 0.95, base, 10);
  for (const d of [-sb.width * 0.3, sb.width * 0.3]) {
    const c = new THREE.Mesh(pilG, pil);
    c.position.set(p.x + d * Math.cos(yaw), base / 2, p.z - d * Math.sin(yaw));
    grp.add(c);
  }

  // cadre + dalle noire
  const frame = new THREE.Mesh(
    new THREE.BoxGeometry(sb.width + 0.8, sb.height + 0.8, 0.9),
    new THREE.MeshStandardMaterial({ color: 0x23282c, roughness: 0.75 })
  );
  frame.position.set(p.x, base + sb.height / 2, p.z);
  frame.rotation.y = yaw;
  grp.add(frame);

  const screen = new THREE.Mesh(
    new THREE.PlaneGeometry(sb.width, sb.height),
    new THREE.MeshBasicMaterial({ map: screenTexture(venue, sb.width / sb.height), toneMapped: false })
  );
  screen.position.set(
    p.x - p.nx * 0.5, base + sb.height / 2, p.z - p.nz * 0.5
  );
  screen.rotation.y = yaw;
  grp.add(screen);

  return grp;
}

/* ------------------------------------------------------------------ */
/* Pylone telecom apercu dans la video                                  */
/* ------------------------------------------------------------------ */

export function buildTelecomTower(venue, outerRadius) {
  const grp = new THREE.Group();
  const tw = venue.props.telecomTower;
  if (!tw) return grp;
  const p = pathPoint(tw.t, outerRadius + 46, venue.bowl.spineHalfLength, {});
  latticeTower(tw.height, 2.6, grp, p.x, p.z, new THREE.MeshStandardMaterial({
    color: 0xb04a3a, roughness: 0.8,
  }));
  for (let i = 0; i < 3; i++) {
    const d = new THREE.Mesh(
      new THREE.CylinderGeometry(1.6, 1.6, 0.4, 10),
      new THREE.MeshStandardMaterial({ color: 0xd8d4cc, roughness: 0.8 })
    );
    d.position.set(p.x, tw.height - 3 - i * 3.5, p.z);
    grp.add(d);
  }
  return grp;
}

function skyTexture(stops) {
  const cv = document.createElement('canvas');
  cv.width = 8;
  cv.height = 256;
  const c = cv.getContext('2d');
  const g = c.createLinearGradient(0, 0, 0, 256);
  for (const [at, col] of stops) g.addColorStop(at, col);
  c.fillStyle = g;
  c.fillRect(0, 0, 8, 256);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Late-afternoon Oujda sky on the dome's UVs (u around, v from the top):
 * deep blue overhead, dusty warm haze at the horizon, scattered fair-weather
 * clouds, and a glow where the sun sits. `sunDir` is the direction to the sun.
 */
function daySkyTexture(sunDir) {
  const W = 2048;
  const H = 512;
  const cv = document.createElement('canvas');
  cv.width = W;
  cv.height = H;
  const c = cv.getContext('2d');
  // the horizon is the middle row of the dome
  const g = c.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, '#24579c');
  g.addColorStop(0.25, '#3a74b8');
  g.addColorStop(0.4, '#5f92c9');
  g.addColorStop(0.47, '#93b4d2');
  g.addColorStop(0.495, '#c8cfcf');
  g.addColorStop(0.5, '#dcd2bc');
  g.addColorStop(0.56, '#c9b896');
  g.addColorStop(1, '#9d8d70');
  c.fillStyle = g;
  c.fillRect(0, 0, W, H);

  // sphere UVs: x = -cos(u*2pi) sin(theta), z = sin(u*2pi) sin(theta)
  const phi = Math.atan2(sunDir.z, -sunDir.x);
  const su = (((phi / (Math.PI * 2)) % 1) + 1) % 1;
  const sv = Math.acos(Math.min(1, Math.max(-1, sunDir.y))) / Math.PI;
  const sx = su * W;
  const sy = sv * H;

  let seed = 4242;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  // clouds: clusters of soft puffs, flattened, denser low in the sky
  for (let k = 0; k < 12; k++) { // a clear Oujda sky: only a few wisps
    const cx = rnd() * W;
    const cy = H * (0.2 + rnd() * 0.26);
    const size = 18 + rnd() * 46 * (cy / H);
    const puffs = 5 + Math.floor(rnd() * 9);
    for (let p = 0; p < puffs; p++) {
      const px = cx + (rnd() - 0.5) * size * 4;
      const py = cy + (rnd() - 0.5) * size * 0.6;
      const r = size * (0.5 + rnd() * 0.8);
      // a touch of gold on clouds near the sun
      const dx = Math.min(Math.abs(px - sx), W - Math.abs(px - sx));
      const warm = Math.max(0, 1 - Math.hypot(dx, py - sy) / 500);
      for (const [ox, a] of [[0, 1], [W, 1], [-W, 1]]) {
        c.save();
        c.translate(px + ox, py);
        c.scale(1.9, 0.75);
        const pg = c.createRadialGradient(0, 0, 0, 0, 0, r);
        const al = (0.16 + rnd() * 0.2) * a;
        pg.addColorStop(0, `rgba(255,${Math.round(250 - 18 * warm)},${Math.round(244 - 50 * warm)},${al})`);
        pg.addColorStop(0.6, `rgba(236,238,240,${al * 0.45})`);
        pg.addColorStop(1, 'rgba(230,235,240,0)');
        c.fillStyle = pg;
        c.beginPath();
        c.arc(0, 0, r, 0, Math.PI * 2);
        c.fill();
        c.restore();
      }
    }
  }

  // sun: wide warm haze + bright core (the bloom pass adds the glare)
  for (const ox of [0, W, -W]) {
    const hz = c.createRadialGradient(sx + ox, sy, 0, sx + ox, sy, 260);
    hz.addColorStop(0, 'rgba(255,236,196,0.75)');
    hz.addColorStop(0.3, 'rgba(255,222,170,0.28)');
    hz.addColorStop(1, 'rgba(255,214,160,0)');
    c.fillStyle = hz;
    c.fillRect(sx + ox - 260, sy - 260, 520, 520);
    const core = c.createRadialGradient(sx + ox, sy, 0, sx + ox, sy, 14);
    core.addColorStop(0, 'rgba(255,255,250,1)');
    core.addColorStop(0.7, 'rgba(255,250,232,1)');
    core.addColorStop(1, 'rgba(255,240,210,0)');
    c.fillStyle = core;
    c.fillRect(sx + ox - 16, sy - 16, 32, 32);
  }

  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/** Sky dome. `sphere.userData.setDay(bool)` swaps night / late afternoon. */
export function buildSky(sunDir = new THREE.Vector3(-0.55, 0.3, 1).normalize()) {
  const night = skyTexture([[0, '#03060f'], [0.55, '#0a1424'], [0.82, '#1b2a3d'], [1, '#2d3240']]);
  const day = daySkyTexture(sunDir);
  const mat = new THREE.MeshBasicMaterial({ map: night, side: THREE.BackSide, depthWrite: false, fog: false });
  const sphere = new THREE.Mesh(new THREE.SphereGeometry(1600, 32, 24), mat);
  sphere.userData.setDay = (d) => { mat.map = d ? day : night; mat.needsUpdate = true; };
  return sphere;
}

export function buildCity(innerKeepOut = 130, hx = 0, holeR = 0, { blocks = true } = {}) {
  const grp = new THREE.Group();

  // terrain : il est au niveau du sol, donc il faut y percer la fosse du
  // stade, sinon il recouvre tout le bol (le stade est creuse)
  let groundGeo;
  if (holeR > 0) {
    const ring = new THREE.Shape();
    ring.absarc(0, 0, 1500, 0, Math.PI * 2, false);
    const pit = capsuleShape(hx, holeR);
    ring.holes.push(new THREE.Path(pit.getPoints(72)));
    groundGeo = new THREE.ShapeGeometry(ring, 48);
  } else {
    groundGeo = new THREE.CircleGeometry(1500, 48);
  }
  // world-space UVs (one texture tile every 36 m) whatever the geometry type
  {
    const p = groundGeo.attributes.position;
    const uv = new Float32Array(p.count * 2);
    for (let i = 0; i < p.count; i++) {
      uv[i * 2] = p.getX(i) / 36;
      uv[i * 2 + 1] = p.getY(i) / 36;
    }
    groundGeo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  }
  const ground = new THREE.Mesh(
    groundGeo,
    new THREE.MeshStandardMaterial({ color: 0x14161a, roughness: 1, map: groundTexture() })
  );
  // the texture carries the dusty ochre; the colour only lifts it by day
  ground.material.userData.dayColor = 0xe4dccb;
  ground.rotateX(-Math.PI / 2);
  ground.position.y = -0.4;
  grp.add(ground);
  if (!blocks) return grp; // match zone only: no city around
  grp.add(buildMountains());

  // low-rise blocks, the way Oujda surrounds the ground in the drone photos
  const COUNT = 2600;
  const geo = new THREE.BoxGeometry(1, 1, 1);
  // non eclaire, comme le quartier OSM : les projecteurs du stade ne
  // portent pas jusqu'a l'horizon
  const mat = new THREE.MeshBasicMaterial({ color: 0x24262c });
  const inst = new THREE.InstancedMesh(geo, mat, COUNT);
  // by day the blocks are lit by the sun: same tints, brought up to the
  // ochre / beige of Oujda's facades
  {
    // facades on the four sides (about 4 windows x 3 storeys per block),
    // plain terrace on top and bottom
    const fac = facadeTexture().clone();
    fac.repeat.set(2, 3);
    fac.needsUpdate = true;
    // instance colours (v ~0.1–0.22, warm) multiply in: this lifts them back
    // to a light beige, slightly varied from block to block
    const side = new THREE.MeshLambertMaterial({ color: new THREE.Color(5.0, 5.3, 5.9), map: fac });
    const top = new THREE.MeshLambertMaterial({ color: new THREE.Color(5.0, 5.4, 6.1), map: roofTexture() });
    inst.userData.dayMaterial = [side, side, top, top, side, side];
  }
  const d = new THREE.Object3D();
  const col = new THREE.Color();
  let rnd = 1337;
  const rand = () => {
    rnd = (rnd * 16807) % 2147483647;
    return rnd / 2147483647;
  };
  for (let i = 0; i < COUNT; i++) {
    const a = rand() * Math.PI * 2;
    // stops short of the hills on the horizon (buildMountains, from 1240 m)
    const r = innerKeepOut + Math.pow(rand(), 0.6) * 420;
    const w = 5 + rand() * 8;
    const dp = 5 + rand() * 8;
    const h = 4 + rand() * 9;
    d.position.set(Math.cos(a) * r, h / 2, Math.sin(a) * r);
    d.rotation.set(0, rand() * Math.PI, 0);
    d.scale.set(w, h, dp);
    d.updateMatrix();
    inst.setMatrixAt(i, d.matrix);
    const v = 0.1 + rand() * 0.12;
    col.setRGB(v * 1.15, v, v * 0.85);
    inst.setColorAt(i, col);
  }
  inst.instanceMatrix.needsUpdate = true;
  grp.add(inst);

  // scattered street and window lights
  const pts = 2600;
  const pos = new Float32Array(pts * 3);
  const colors = new Float32Array(pts * 3);
  for (let i = 0; i < pts; i++) {
    const a = rand() * Math.PI * 2;
    const r = innerKeepOut * 0.8 + Math.pow(rand(), 0.55) * 760;
    pos[i * 3] = Math.cos(a) * r;
    pos[i * 3 + 1] = 2 + rand() * 12;
    pos[i * 3 + 2] = Math.sin(a) * r;
    const warm = rand();
    colors[i * 3] = 1;
    colors[i * 3 + 1] = 0.75 + warm * 0.2;
    colors[i * 3 + 2] = 0.45 + warm * 0.35;
  }
  const pg = new THREE.BufferGeometry();
  pg.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  pg.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  grp.add(
    new THREE.Points(
      pg,
      new THREE.PointsMaterial({
        size: 2.4,
        sizeAttenuation: true,
        vertexColors: true,
        transparent: true,
        opacity: 0.9,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      })
    )
  );
  return grp;
}

/* ------------------------------------------------------------------ */
/* Panneaux publicitaires autour de la pelouse  (sponsors FICTIFS)      */
/* ------------------------------------------------------------------ */

/* The club crest (public/mco-logo.svg). Canvases that use it are drawn
   once straight away and redrawn when the image has loaded. */
const MCO_LOGO = new Image();
MCO_LOGO.src = `${import.meta.env.BASE_URL}mco-logo.svg`;
const MCO_ASPECT = 578.17 / 600;
const logoReady = () => MCO_LOGO.complete && MCO_LOGO.naturalWidth > 0;
function withLogo(tex, draw) {
  draw();
  if (logoReady()) return;
  MCO_LOGO.addEventListener('load', () => { draw(); tex.needsUpdate = true; }, { once: true });
}

/** Pitch-side boards: every sponsor slot carries the Mouloudia crest,
 *  alternating a green panel and a white one. */
function adTexture(names, repeats = 6) {
  const cv = document.createElement('canvas');
  cv.width = 2048;
  cv.height = 128;
  const g = cv.getContext('2d');
  const tex = new THREE.CanvasTexture(cv);
  tex.anisotropy = 8;
  tex.colorSpace = THREE.SRGBColorSpace;
  const n = repeats;
  const w = cv.width / n;
  const slogans = ['MCO'];
  void names; // sponsor slots now all carry the club's own branding
  const draw = () => {
    for (let i = 0; i < n; i++) {
      const dark = true; // every board in the club green
      const x0 = i * w;
      g.fillStyle = dark ? '#0b5a25' : '#f4f6f2';
      g.fillRect(x0, 0, w, cv.height);
      g.fillStyle = dark ? '#ffffff' : '#018400';
      g.fillRect(x0, 0, w, 5);
      g.fillRect(x0, cv.height - 5, w, 5);
      const lh = 100;
      const lw = lh * MCO_ASPECT;
      const text = slogans[i % slogans.length];
      g.font = '900 78px Inter, Arial Black, Arial, sans-serif';
      const tw = g.measureText(text).width;
      const total = lw + 24 + tw;
      let x = x0 + (w - total) / 2;
      if (dark) {
        // the crest sits on a white disc on the green panels
        g.fillStyle = '#ffffff';
        g.beginPath();
        g.arc(x + lw / 2, cv.height / 2, lh / 2 + 4, 0, Math.PI * 2);
        g.fill();
      }
      if (logoReady()) g.drawImage(MCO_LOGO, x, (cv.height - lh) / 2, lw, lh);
      x += lw + 24;
      g.fillStyle = dark ? '#ffffff' : '#0b5a25';
      g.textAlign = 'left';
      g.textBaseline = 'middle';
      g.fillText(text, x, cv.height / 2 + 3);
    }
  };
  withLogo(tex, draw);
  return tex;
}

/** une ligne de panneaux : deux faces lisibles, jamais de texte en miroir */
function adRun(len, h, x, z, yaw, names, repeats) {
  const g = new THREE.Group();
  const tex = adTexture(names, repeats);
  const face = new THREE.PlaneGeometry(len, h);
  for (const flip of [0, Math.PI]) {
    const m = new THREE.Mesh(
      face,
      new THREE.MeshStandardMaterial({ map: tex, roughness: 0.6, side: THREE.FrontSide })
    );
    m.rotation.y = yaw + flip;
    m.position.set(0, 0, flip ? -0.07 : 0.07);
    // on recule la face arriere dans son propre repere
    m.position.set(
      Math.sin(yaw + flip) * 0.07,
      0,
      Math.cos(yaw + flip) * 0.07
    );
    g.add(m);
  }
  const core = new THREE.Mesh(
    new THREE.BoxGeometry(len, h, 0.1),
    new THREE.MeshStandardMaterial({ color: 0x11161d, roughness: 0.9 })
  );
  core.rotation.y = yaw;
  g.add(core);
  g.position.set(x, h / 2 + 0.02, z);
  return g;
}

export function buildAdBoards(venue) {
  const grp = new THREE.Group();
  const L = venue.pitch.length / 2 + 2.5;
  const W = venue.pitch.width / 2 + 3.5;
  const names = venue.props.ads;
  const h = 0.95;

  // chaque ligne regarde la pelouse, sinon on en voit le dos et le
  // texte apparait en miroir
  // cote +Z : rien. C'est la tribune d'honneur, avec le tunnel des joueurs
  // et les bancs de touche — sur les photos du stade il n'y a pas de
  // panneaux devant cette tribune.
  grp.add(adRun(L * 2, h, 0, -W, 0, names, 9));
  grp.add(adRun(W * 2, h, L, 0, Math.PI / 2, names, 6));
  grp.add(adRun(W * 2, h, -L, 0, Math.PI / 2, names, 6));
  return grp;
}

/* ------------------------------------------------------------------ */
/* Bancs de touche couverts (coques grises)  +  drapeaux de corner       */
/* ------------------------------------------------------------------ */

export function buildDugouts(venue) {
  const grp = new THREE.Group();
  const z = venue.pitch.width / 2 + 6.5; // cote tribune d'honneur (+Z)
  // 2024 photos: frosted light-grey polycarbonate shells on grey arches,
  // dark red bucket seats inside, on a concrete plinth
  const red = new THREE.MeshStandardMaterial({ color: 0xbfc3c6, roughness: 0.4, metalness: 0.55 });
  // pas de `transmission` : three.js re-rend toute la scene a chaque image
  const glass = new THREE.MeshStandardMaterial({
    color: 0xd9dcdd, roughness: 0.45, metalness: 0.05,
    transparent: true, opacity: 0.62, depthWrite: false, side: THREE.DoubleSide,
  });
  const seatMat = new THREE.MeshStandardMaterial({ color: 0x7a1c22, roughness: 0.55 });
  const turf = new THREE.MeshStandardMaterial({ color: 0x9a968c, roughness: 0.95 });

  // two team benches and the short officials' bench between them
  for (const [sx, len] of [[-11.5, 11], [0, 3.4], [11.5, 11]]) {
    const d = new THREE.Group();

    // socle en gazon synthetique
    const base = new THREE.Mesh(new THREE.BoxGeometry(len + 1.2, 0.3, 2.8), turf);
    base.position.set(0, 0.17, 0);
    d.add(base);

    // coque vitree en demi-cylindre
    const shell = new THREE.Mesh(
      new THREE.CylinderGeometry(1.45, 1.45, len, 18, 1, true, 0, Math.PI),
      glass
    );
    shell.rotation.z = Math.PI / 2;
    shell.position.set(0, 1.3, 0);
    d.add(shell);

    // arceaux rouges
    const arc = new THREE.TorusGeometry(1.47, 0.065, 6, 18, Math.PI);
    const nArc = Math.max(2, Math.round(len / 1.4));
    for (let i = 0; i <= nArc; i++) {
      const a = new THREE.Mesh(arc, red);
      a.position.set(-len / 2 + (len * i) / nArc, 1.3, 0);
      a.rotation.y = Math.PI / 2;
      d.add(a);
    }
    // lisses rouges
    const railG = new THREE.CylinderGeometry(0.07, 0.07, len, 6);
    for (const [ry, rz] of [[1.3, 1.45], [1.3, -1.45], [2.75, 0]]) {
      const r = new THREE.Mesh(railG, red);
      r.rotation.z = Math.PI / 2;
      r.position.set(0, ry, rz);
      d.add(r);
    }

    // sieges
    const sg = new THREE.BoxGeometry(0.42, 0.45, 0.42);
    const nSeat = Math.floor((len - 0.6) / 0.76);
    for (let i = 0; i < nSeat; i++) {
      const st = new THREE.Mesh(sg, seatMat);
      st.position.set(-len / 2 + 0.55 + i * 0.76, 0.72, 0.25);
      d.add(st);
    }

    d.position.set(sx, 0, z);
    d.rotation.y = Math.PI; // ouvert vers le terrain
    grp.add(d);
  }

  // drapeaux de corner
  const poleG = new THREE.CylinderGeometry(0.035, 0.035, 1.5, 6);
  const poleM = new THREE.MeshStandardMaterial({ color: 0xf0f0ec });
  const flagM = new THREE.MeshStandardMaterial({
    color: 0xd8232a, roughness: 0.8, side: THREE.DoubleSide,
  });
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const pole = new THREE.Mesh(poleG, poleM);
      pole.position.set(sx * venue.pitch.length / 2, 0.75, sz * venue.pitch.width / 2);
      grp.add(pole);
      const f = new THREE.Mesh(new THREE.PlaneGeometry(0.42, 0.3), flagM);
      f.position.set(
        sx * venue.pitch.length / 2 + sx * 0.21, 1.3, sz * venue.pitch.width / 2
      );
      grp.add(f);
    }
  }
  return grp;
}

/* ------------------------------------------------------------------ */
/* Exterieur : esplanade, mur d'enceinte, portails, parking             */
/* ------------------------------------------------------------------ */

function roundedRect(rx, rz, r) {
  const sh = new THREE.Shape();
  sh.moveTo(-rx + r, -rz);
  sh.lineTo(rx - r, -rz);
  sh.quadraticCurveTo(rx, -rz, rx, -rz + r);
  sh.lineTo(rx, rz - r);
  sh.quadraticCurveTo(rx, rz, rx - r, rz);
  sh.lineTo(-rx + r, rz);
  sh.quadraticCurveTo(-rx, rz, -rx, rz - r);
  sh.lineTo(-rx, -rz + r);
  sh.quadraticCurveTo(-rx, -rz, -rx + r, -rz);
  return sh;
}

/** le portail de la video : deux piles blanches, auvent sombre, vantaux */
function gatePortal(main, labelTex) {
  const g = new THREE.Group();
  const white = new THREE.MeshStandardMaterial({ color: 0xe8e6df, roughness: 0.9 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x3c454e, roughness: 0.75 });
  const w = main ? 15 : 9;
  const h = main ? 8.5 : 6;

  // pile gauche (loge du gardien) et pile droite
  const left = new THREE.Mesh(new THREE.BoxGeometry(4.4, h, 4.2), white);
  left.position.set(-w / 2, h / 2, 0);
  g.add(left);
  const right = new THREE.Mesh(new THREE.BoxGeometry(2.2, h * 0.82, 3.2), white);
  right.position.set(w / 2, (h * 0.82) / 2, 0);
  g.add(right);

  // bandes verticales sombres sur la pile principale
  for (const dx of [-1.1, 0.4]) {
    const b = new THREE.Mesh(new THREE.BoxGeometry(0.75, h * 0.72, 0.2), dark);
    b.position.set(-w / 2 + dx, h * 0.42, 2.15);
    g.add(b);
  }

  // poutre d'auvent + pergola
  const beam = new THREE.Mesh(new THREE.BoxGeometry(w + 2.5, 0.75, 1.1), dark);
  beam.position.set(0, h - 0.4, -1.6);
  g.add(beam);
  for (let i = 0; i < 5; i++) {
    const r = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.45, 5.6), white);
    r.position.set(-w / 2 + 2.6 + i * ((w - 3) / 4), h - 1.1, 0.5);
    g.add(r);
  }
  for (let i = 0; i < 3; i++) {
    const r = new THREE.Mesh(new THREE.BoxGeometry(w - 1, 0.4, 0.4), white);
    r.position.set(0.8, h - 1.1, -1.2 + i * 1.8);
    g.add(r);
  }

  // vantaux coulissants
  const leafG = new THREE.BoxGeometry(w / 2 - 1.6, h * 0.46, 0.28);
  for (const sx of [-1, 1]) {
    const leaf = new THREE.Mesh(leafG, dark);
    leaf.position.set(sx * (w / 4 + 0.3), (h * 0.46) / 2, 0.6);
    g.add(leaf);
  }

  // enseigne arabe sur la pile principale
  if (main && labelTex) {
    const sign = new THREE.Mesh(
      new THREE.PlaneGeometry(3.6, 1.5),
      new THREE.MeshBasicMaterial({ map: labelTex, transparent: true })
    );
    sign.position.set(-w / 2, h * 0.63, 2.25);
    g.add(sign);
  }
  return g;
}

function signTexture(text) {
  const cv = document.createElement('canvas');
  cv.width = 768;
  cv.height = 320;
  const g = cv.getContext('2d');
  g.clearRect(0, 0, cv.width, cv.height);
  g.fillStyle = '#ffffff';
  g.font = 'bold 86px Tahoma, Arial, sans-serif';
  g.textAlign = 'center';
  g.direction = 'rtl';
  const parts = text.split(' ');
  const l1 = parts.slice(0, 2).join(' ');
  const l2 = parts.slice(2).join(' ');
  g.fillText(l1, cv.width / 2, 130);
  if (l2) g.fillText(l2, cv.width / 2, 240);
  return new THREE.CanvasTexture(cv);
}

/** Stone paving for the esplanade: 1 m slabs with dark joints and wear.
 *  ShapeGeometry UVs are in metres, so the texture repeats every 4 m. */
function pavingTexture() {
  const S = 256;
  const cv = document.createElement('canvas');
  cv.width = cv.height = S;
  const c = cv.getContext('2d');
  let seed = 77;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const T = S / 4;
  for (let y = 0; y < 4; y++) {
    for (let x = 0; x < 4; x++) {
      const v = 150 + Math.floor(rnd() * 40);
      c.fillStyle = `rgb(${v},${v - 4},${v - 12})`;
      // running bond: every other row shifted by half a slab
      const ox = (y % 2) * (T / 2);
      c.fillRect(x * T + ox, y * T, T, T);
      if (ox) c.fillRect(x * T + ox - S, y * T, T, T);
    }
  }
  const img = c.getImageData(0, 0, S, S);
  for (let i = 0; i < img.data.length; i += 4) {
    const n = (rnd() - 0.5) * 26;
    img.data[i] += n; img.data[i + 1] += n; img.data[i + 2] += n;
  }
  c.putImageData(img, 0, 0);
  c.strokeStyle = 'rgba(40,34,26,0.85)';
  c.lineWidth = 3;
  for (let y = 0; y <= 4; y++) {
    c.beginPath(); c.moveTo(0, y * T); c.lineTo(S, y * T); c.stroke();
    const ox = (y % 2) * (T / 2);
    for (let x = 0; x <= 4; x++) {
      c.beginPath(); c.moveTo(x * T + ox, y * T); c.lineTo(x * T + ox, y * T + T); c.stroke();
    }
  }
  const t = new THREE.CanvasTexture(cv);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(0.25, 0.25);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

export function buildOutside(venue, groundY = 0, holeR = 0) {
  const grp = new THREE.Group();
  grp.position.y = groundY; // le stade est creuse : tout ceci est en haut
  const { radiusX: rx, radiusZ: rz } = venue.props.perimeter;
  const hx = venue.bowl.spineHalfLength;

  // esplanade, percee par la fosse du stade
  const plazaShape = roundedRect(rx + 1, rz + 1, 22);
  if (holeR > 0) {
    const h = capsuleShape(hx, holeR);
    plazaShape.holes.push(new THREE.Path(h.getPoints(72)));
  }
  const plaza = new THREE.Mesh(
    new THREE.ShapeGeometry(plazaShape, 24),
    new THREE.MeshStandardMaterial({
      color: 0x8a7e68, map: pavingTexture(), roughness: 0.95, side: THREE.DoubleSide,
    })
  );
  plaza.rotation.x = -Math.PI / 2;
  plaza.position.y = -0.02;
  grp.add(plaza);

  // mur d'enceinte : blanc, couronnement bleu
  const outer = roundedRect(rx, rz, 22);
  outer.holes.push(roundedRect(rx - 0.5, rz - 0.5, 21.6));
  const wallG = new THREE.ExtrudeGeometry(outer, { depth: 2.7, bevelEnabled: false });
  wallG.rotateX(-Math.PI / 2);
  grp.add(new THREE.Mesh(wallG, new THREE.MeshStandardMaterial({
    color: 0xe8e6df, roughness: 0.95, side: THREE.DoubleSide,
  })));

  const capO = roundedRect(rx + 0.25, rz + 0.25, 22);
  capO.holes.push(roundedRect(rx - 0.75, rz - 0.75, 21.4));
  const capG = new THREE.ExtrudeGeometry(capO, { depth: 0.45, bevelEnabled: false });
  capG.rotateX(-Math.PI / 2);
  capG.translate(0, 2.7, 0);
  grp.add(new THREE.Mesh(capG, new THREE.MeshStandardMaterial({
    color: 0x2c3f5c, roughness: 0.8, side: THREE.DoubleSide,
  })));

  // portails
  const place = { 0.5: [0, rz, 0], 1.5: [-rx, 0, -Math.PI / 2], 2.5: [0, -rz, Math.PI], 3.5: [rx, 0, Math.PI / 2] };
  for (const gate of venue.props.gates) {
    const pos = place[gate.t];
    if (!pos) continue;
    const portal = gatePortal(!!gate.main, gate.main ? signTexture(gate.label) : null);
    portal.position.set(pos[0], 0, pos[1]);
    portal.rotation.y = pos[2];
    grp.add(portal);
  }

  // eclairage public de l'esplanade
  const glowT = glowTexture();
  const poleM = new THREE.MeshStandardMaterial({ color: 0x565f66, roughness: 0.7 });
  const poleG = new THREE.CylinderGeometry(0.14, 0.2, 9, 6);
  const headG = new THREE.BoxGeometry(1.4, 0.3, 0.7);
  const headM = new THREE.MeshBasicMaterial({ color: 0xffeec4 });
  headM.userData.dayColor = 0xa9b0b5;
  for (let i = 0; i < 28; i++) {
    const a = (i / 28) * Math.PI * 2;
    const lx = Math.cos(a) * (rx - 9);
    const lz = Math.sin(a) * (rz - 9);
    const pole = new THREE.Mesh(poleG, poleM);
    pole.position.set(lx, 4.5, lz);
    grp.add(pole);
    const head = new THREE.Mesh(headG, headM);
    head.position.set(lx, 9.1, lz);
    head.rotation.y = -a;
    grp.add(head);
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({
      map: glowT, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0.45,
    }));
    sp.scale.set(16, 16, 1);
    sp.position.set(lx, 8.4, lz);
    grp.add(sp);
  }

  grp.add(buildTrees(venue));

  // Le parking reste un simple terre-plein : les voitures en boites
  // faisaient plus de mal que de bien. On garde juste le marquage au sol.
  const paint = new THREE.MeshStandardMaterial({ color: 0xbdb49c, roughness: 1 });
  const bayG = new THREE.BoxGeometry(0.16, 0.02, 4.6);
  const bays = new THREE.InstancedMesh(bayG, paint, 4 * 23);
  const d = new THREE.Object3D();
  let k = 0;
  for (let row = 0; row < 4; row++) {
    for (let i = 0; i < 23; i++) {
      d.position.set(-64 + i * 5.6, 0.02, rz - 14 - row * 7.5);
      d.updateMatrix();
      bays.setMatrixAt(k++, d.matrix);
    }
  }
  bays.count = k;
  grp.add(bays);

  return grp;
}

/* ------------------------------------------------------------------ */
/* Loges vitrees au fond de la tribune d'honneur                        */
/* ------------------------------------------------------------------ */

export function buildLounge(venue, stand) {
  const grp = new THREE.Group();
  if (!stand.lounge) return grp;
  const hx = venue.bowl.spineHalfLength;
  const { innerRadius, rowDepth, rowRise } = venue.bowl;
  const r = innerRadius + stand.lounge.fromRow * rowDepth;
  const y = stand.firstRowHeight + stand.lounge.fromRow * rowRise;

  const span = stand.t1 - stand.t0;
  const s = stand.lounge.section - 1;
  const t0 = stand.t0 + (span * s) / stand.sections;
  const t1 = stand.t0 + (span * (s + 1)) / stand.sections;

  const white = new THREE.MeshStandardMaterial({ color: 0xf1efe9, roughness: 0.8 });
  const glass = new THREE.MeshStandardMaterial({
    color: 0xbcd6e0, roughness: 0.08, metalness: 0.25,
    transparent: true, opacity: 0.4, depthWrite: false,
  });
  const warm = new THREE.MeshBasicMaterial({ color: 0xffe9bd });
  warm.userData.dayColor = 0x8c9aa2;

  const p = {};
  const n = 7;
  for (let i = 0; i < n; i++) {
    const t = t0 + ((t1 - t0) * (i + 0.5)) / n;
    pathPoint(t, r + 2.4, hx, p);
    const yaw = Math.atan2(-p.nx, -p.nz);

    const box = new THREE.Mesh(new THREE.BoxGeometry(5.2, 3.2, 4.4), white);
    box.position.set(p.x, y + 1.6, p.z);
    box.rotation.y = yaw;
    grp.add(box);

    // baie vitree cote terrain
    const win = new THREE.Mesh(new THREE.PlaneGeometry(4.6, 2.1), glass);
    win.position.set(p.x - p.nx * 2.25, y + 1.9, p.z - p.nz * 2.25);
    win.rotation.y = yaw;
    grp.add(win);

    // lumiere chaude a l'interieur
    const lamp = new THREE.Mesh(new THREE.PlaneGeometry(4.2, 1.5), warm);
    lamp.position.set(p.x - p.nx * 2.1, y + 1.9, p.z - p.nz * 2.1);
    lamp.rotation.y = yaw;
    grp.add(lamp);
  }
  return grp;
}

/* ------------------------------------------------------------------ */
/* Enveloppe exterieure du bol                                          */
/* ------------------------------------------------------------------ */
/* Releve sur la vue satellite et la photo aerienne Google :            */
/*  - les sieges ne montent PAS jusqu'au bord : au-dessus du dernier    */
/*    rang il y a une large coursive en beton (promenade)               */
/*  - la face exterieure n'est pas lisse : contreforts verticaux        */
/*    reguliers, et des cages d'escalier plus epaisses                  */
/*  - un acrotere borde la coursive                                     */

export const PROMENADE = 11;

export function buildStandShell(venue, stand, groundY, pitR) {
  const grp = new THREE.Group();
  const hx = venue.bowl.spineHalfLength;
  const { innerRadius, rowDepth, rowRise } = venue.bowl;

  const brk = stand.tierBreak ? stand.tierBreak.gapM : 0;
  const brkY = stand.tierBreak ? stand.tierBreak.riseM : 0;
  const topR = innerRadius + stand.rows * rowDepth + brk;
  // la coursive de toutes les tribunes arrive au meme bord : le sol
  const outR = pitR ?? topR + PROMENADE;
  const topY = stand.firstRowHeight + stand.rows * rowRise + brkY;

  // DoubleSide : le ruban de la coursive est oriente vers le bas, sans quoi
  // la lumiere hemispherique lui donne la couleur du sol et il parait noir
  const deck = new THREE.MeshStandardMaterial({
    color: 0xb6ab96, roughness: 0.97, side: THREE.DoubleSide,
  });
  const face = new THREE.MeshStandardMaterial({
    color: 0xc3b9a4, roughness: 0.96, side: THREE.DoubleSide,
  });
  const fin = new THREE.MeshStandardMaterial({
    color: 0xd3cab6, roughness: 0.95, side: THREE.DoubleSide,
  });
  const rail = new THREE.MeshStandardMaterial({
    color: 0xe6e2d8, roughness: 0.7, side: THREE.DoubleSide,
  });

  // coursive au-dessus du dernier rang : c'est le niveau du sol
  grp.add(new THREE.Mesh(trimRibbon(hx, topR, outR, topY + 0.35, stand.t0, stand.t1), deck));

  // garde-corps au bord de la fosse
  grp.add(new THREE.Mesh(trimWall(hx, topR - 0.15, topY + 0.35, topY + 1.3, stand.t0, stand.t1), rail));

  // la tribune ne depasse du sol que si elle est plus haute que les virages
  if (topY + 0.35 > groundY + 0.4) {
    grp.add(new THREE.Mesh(trimWall(hx, outR, groundY, topY + 0.35, stand.t0, stand.t1), face));
    grp.add(new THREE.Mesh(trimRibbon(hx, outR - 0.4, outR, topY + 0.35, stand.t0, stand.t1), fin));

    const p = {};
    const spanM = metresPerT(stand.t0, outR, hx) * (stand.t1 - stand.t0);
    const n = Math.max(6, Math.round(spanM / 7));
    const h = topY + 0.35 - groundY;
    const finG = new THREE.BoxGeometry(1.0, h, 0.5);
    for (let i = 0; i <= n; i++) {
      const t = stand.t0 + ((stand.t1 - stand.t0) * i) / n;
      pathPoint(t, outR + 0.3, hx, p);
      const m = new THREE.Mesh(finG, fin);
      m.position.set(p.x, groundY + h / 2, p.z);
      m.rotation.y = Math.atan2(-p.nx, -p.nz);
      grp.add(m);
    }
  }

  // coursive intermediaire quand la tribune est coupee en deux
  if (stand.tierBreak) {
    const r = innerRadius + stand.tierBreak.afterRow * rowDepth;
    const y = stand.firstRowHeight + stand.tierBreak.afterRow * rowRise;
    grp.add(new THREE.Mesh(
      trimRibbon(hx, r, r + stand.tierBreak.gapM, y + 0.25, stand.t0, stand.t1), deck));
    grp.add(new THREE.Mesh(
      trimWall(hx, r - 0.1, y - 0.1, y + 0.25, stand.t0, stand.t1), face));
    grp.add(new THREE.Mesh(
      trimWall(hx, r + stand.tierBreak.gapM, y + 0.25,
        y + stand.tierBreak.riseM + 0.25, stand.t0, stand.t1), face));
  }

  return grp;
}


/* ------------------------------------------------------------------ */
/* Tunnel des joueurs, au centre de la tribune d'honneur                */
/* ------------------------------------------------------------------ */

export function buildTunnel(venue, stand) {
  const grp = new THREE.Group();
  const t = stand.tunnel;
  if (!t) return grp;
  const hx = venue.bowl.spineHalfLength;
  const { innerRadius, rowDepth, rowRise } = venue.bowl;

  const tc = (stand.t0 + stand.t1) / 2;
  const depth = t.rows * rowDepth;
  const p = pathPoint(tc, innerRadius + depth / 2, hx, {});
  const yaw = Math.atan2(-p.nx, -p.nz);
  const h = stand.firstRowHeight + t.rows * rowRise - 0.2;

  // gaine sombre creusee sous les premiers rangs
  const dark = new THREE.MeshStandardMaterial({ color: 0x0d0f11, roughness: 1 });
  const box = new THREE.Mesh(new THREE.BoxGeometry(t.widthM, h, depth + 1.5), dark);
  box.position.set(p.x, h / 2 - 0.1, p.z);
  box.rotation.y = yaw;
  grp.add(box);

  // encadrement clair de la bouche
  const frameMat = new THREE.MeshStandardMaterial({
    color: 0xd6cfbd, roughness: 0.9, side: THREE.DoubleSide,
  });
  const f = pathPoint(tc, innerRadius - 0.3, hx, {});
  const jamb = new THREE.BoxGeometry(0.7, h + 0.5, 1.2);
  for (const sx of [-1, 1]) {
    const m = new THREE.Mesh(jamb, frameMat);
    m.position.set(
      f.x + sx * (t.widthM / 2) * Math.cos(yaw),
      (h + 0.5) / 2 - 0.1,
      f.z - sx * (t.widthM / 2) * Math.sin(yaw)
    );
    m.rotation.y = yaw;
    grp.add(m);
  }
  const lintel = new THREE.Mesh(new THREE.BoxGeometry(t.widthM + 1.4, 0.8, 1.2), frameMat);
  lintel.position.set(f.x, h + 0.4, f.z);
  lintel.rotation.y = yaw;
  grp.add(lintel);

  // bache bleue tendue au-dessus de la sortie, comme sur la video
  const canopy = new THREE.Mesh(
    new THREE.BoxGeometry(t.widthM - 0.6, 0.25, 4.5),
    new THREE.MeshStandardMaterial({ color: 0x1d4f8c, roughness: 0.75 })
  );
  canopy.position.set(f.x - f.nx * 2.2, h - 0.5, f.z - f.nz * 2.2);
  canopy.rotation.y = yaw;
  grp.add(canopy);

  return grp;
}

/* ------------------------------------------------------------------ */
/* Escaliers des allees — de vraies marches                             */
/* ------------------------------------------------------------------ */
/* L'ancienne version posait une rampe lisse a 8 cm au-dessus de la      */
/* dalle : les deux plans se croisaient en cours de montee et l'allee    */
/* changeait de couleur d'un coup (le "bug" signale). Ici on construit   */
/* la marche et la contremarche de chaque demi-rang, bien au-dessus de   */
/* la dalle, ce qui supprime le probleme et donne de vrais escaliers.    */

export function buildStairs(venue, stand, aisles) {
  const hx = venue.bowl.spineHalfLength;
  const { innerRadius: IR, rowDepth: RD, rowRise: RR } = venue.bowl;
  const brk = stand.tierBreak;

  const pos = [];
  const idx = [];
  const p = {};
  const SEG = 4; // segments en largeur : les virages restent courbes

  const quad = (t0, t1, r0, y0, r1, y1) => {
    const base = pos.length / 3;
    for (let i = 0; i <= SEG; i++) {
      const t = t0 + ((t1 - t0) * i) / SEG;
      pathPoint(t, r0, hx, p);
      pos.push(p.x, y0, p.z);
      pathPoint(t, r1, hx, p);
      pos.push(p.x, y1, p.z);
    }
    for (let i = 0; i < SEG; i++) {
      const a = base + i * 2;
      idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
  };

  const LIFT = 0.1; // au-dessus du niveau des pieds du rang
  const HD = RD / 2; // deux marches par rang
  const HR = RR / 2;

  for (const [a0, a1] of aisles) {
    if (a1 - a0 < 1e-5) continue;

    // marche d'amorce, depuis la coursive du bas
    quad(a0, a1, IR - 1.0, stand.firstRowHeight - RR + LIFT, IR, stand.firstRowHeight - RR + LIFT);
    quad(a0, a1, IR, stand.firstRowHeight - RR + LIFT, IR, stand.firstRowHeight + LIFT);

    for (let row = 0; row < stand.rows; row++) {
      const up = !!(brk && row + 1 > brk.afterRow);
      const r = IR + row * RD + (up ? brk.gapM : 0);
      const y = stand.firstRowHeight + row * RR + (up ? brk.riseM : 0) + LIFT;

      // premiere demi-marche
      quad(a0, a1, r, y, r + HD, y);
      quad(a0, a1, r + HD, y, r + HD, y + HR);
      // seconde demi-marche
      quad(a0, a1, r + HD, y + HR, r + RD, y + HR);
      if (row < stand.rows - 1) {
        const nextUp = !!(brk && row + 2 > brk.afterRow);
        const jump = nextUp && !up ? brk.riseM : 0;
        const run = nextUp && !up ? brk.gapM : 0;
        if (run > 0) {
          // palier de la coursive, puis la volee repart plus haut
          quad(a0, a1, r + RD, y + HR, r + RD + run, y + HR);
          quad(a0, a1, r + RD + run, y + HR, r + RD + run, y + HR + jump + HR);
        } else {
          quad(a0, a1, r + RD, y + HR, r + RD, y + RR);
        }
      }
    }
  }

  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}


/* ------------------------------------------------------------------ */
/* Bloc central de la tribune d'honneur : protocole, VIP, cabine presse */
/* ------------------------------------------------------------------ */
/* Sur la photo aerienne, le centre de la tribune est un volume a part :  */
/* deux joues blanches, une balustrade vitree en facade, et sur le toit  */
/* une cabine de regie.                                                  */

/** green fascia carrying the club crest, "MCO" and a caption, in gold */
function vipFasciaTexture(caption, tileW = 1024) {
  const H = 128;
  const cv = document.createElement('canvas');
  cv.width = tileW;
  cv.height = H;
  const g = cv.getContext('2d');
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  const draw = () => {
    const bg = g.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, '#0f6a2c');
    bg.addColorStop(1, '#063d18');
    g.fillStyle = bg;
    g.fillRect(0, 0, tileW, H);
    g.fillStyle = '#d9b45a';
    g.fillRect(0, 6, tileW, 4);
    g.fillRect(0, H - 10, tileW, 4);
    const lh = 92;
    const lw = lh * MCO_ASPECT;
    g.font = '900 64px Inter, Arial Black, Arial, sans-serif';
    const mco = 'MCO';
    const mw = g.measureText(mco).width;
    g.font = '700 30px Inter, Arial, sans-serif';
    const cw = caption ? g.measureText(caption).width + 34 : 0;
    const total = lw + 20 + mw + cw;
    let x = (tileW - total) / 2;
    g.fillStyle = '#ffffff';
    g.beginPath();
    g.arc(x + lw / 2, H / 2, lh / 2 + 3, 0, Math.PI * 2);
    g.fill();
    if (logoReady()) g.drawImage(MCO_LOGO, x, (H - lh) / 2, lw, lh);
    x += lw + 20;
    g.textBaseline = 'middle';
    g.fillStyle = '#ffffff';
    g.font = '900 64px Inter, Arial Black, Arial, sans-serif';
    g.fillText(mco, x, H / 2 + 3);
    x += mw + 34;
    if (caption) {
      g.fillStyle = '#e8c76c';
      g.font = '700 30px Inter, Arial, sans-serif';
      g.fillText(caption, x, H / 2 + 2);
    }
  };
  withLogo(tex, draw);
  return tex;
}

/* Bloc VIP / tribune presidentielle, au-dessus du tunnel :
   - balustrade vitree sur bandeau vert au logo devant tout le VIP,
   - au centre, un auvent blanc a fronton « TRIBUNE PRÉSIDENTIELLE »
     porte par deux poteaux, avec des parois vitrees sur les cotes. */
function buildVipBox(grp, venue, stand, { white, glass }) {
  const vipZones = stand.zones.filter((z) => z.id === 'vip' || z.id === 'presidentielle');
  if (!vipZones.length) return;
  const pres = vipZones.find((z) => z.id === 'presidentielle') || vipZones[0];
  const vip = {
    from: Math.min(...vipZones.map((z) => z.from)),
    to: Math.max(...vipZones.map((z) => z.to)),
    sections: vipZones.reduce((a, z) => a.concat(z.sections), []),
  };
  const hx = venue.bowl.spineHalfLength;
  const { innerRadius: IR, rowDepth: RD, rowRise: RR } = venue.bowl;
  const span = stand.t1 - stand.t0;
  const secT = (k) => stand.t0 + (span * k) / stand.sections;
  const rowR = (row) => IR + (row - 1) * RD; // row is 1-based
  const rowY = (row) => stand.firstRowHeight + (row - 1) * RR;

  const steel = new THREE.MeshStandardMaterial({ color: 0xc9ced2, metalness: 0.7, roughness: 0.35 });
  const gold = new THREE.MeshStandardMaterial({ color: 0xd2ab52, metalness: 0.8, roughness: 0.3 });
  const tc = (stand.t0 + stand.t1) / 2;
  const centre = pathPoint(tc, IR, hx, {});
  const yaw = Math.atan2(-centre.nx, -centre.nz);
  // unit vector along the stand (the honneur is on a straight)
  const along = new THREE.Vector3(Math.cos(yaw), 0, -Math.sin(yaw));
  const at = (t, r) => pathPoint(t, r, hx, {});
  const place = (m, t, r, y) => {
    const p = at(t, r);
    m.position.set(p.x, y, p.z);
    m.rotation.y = yaw;
    grp.add(m);
    return m;
  };

  /* --- balustrade devant le VIP, de bout en bout du bloc central --- */
  const vs = Math.min(...vip.sections) - 1;
  const ve = Math.max(...vip.sections);
  const tA = secT(vs);
  const tB = secT(ve);
  const len = at(tA, IR).x - at(tB, IR).x;
  const width = Math.abs(len);
  const rF = rowR(vip.from) - 0.42;
  // raised so it clears the press seats in front of it
  const y0 = rowY(vip.from - 1) + 0.4;
  const bandH = 0.6;
  const band = vipFasciaTexture('TRIBUNE VIP', 1024);
  band.wrapS = THREE.RepeatWrapping;
  band.repeat.set(Math.max(1, Math.round(width / 9)), 1);
  place(new THREE.Mesh(new THREE.BoxGeometry(width, bandH, 0.12), [
    white, white, white, white,
    new THREE.MeshStandardMaterial({ map: band, roughness: 0.6 }), white,
  ]), tc, rF, y0 + bandH / 2);
  // white plinth under the band, down to the tread
  place(new THREE.Mesh(new THREE.BoxGeometry(width, 0.4, 0.12), white), tc, rF, y0 - 0.2);
  place(new THREE.Mesh(new THREE.BoxGeometry(width, 0.4, 0.04), glass), tc, rF, y0 + bandH + 0.2);
  place(new THREE.Mesh(new THREE.BoxGeometry(width, 0.07, 0.14), steel), tc, rF, y0 + bandH + 0.42);
  place(new THREE.Mesh(new THREE.BoxGeometry(width, 0.04, 0.13), gold), tc, rF, y0 + bandH + 0.02);
  for (let i = 0; i <= Math.round(width / 2.4); i++) {
    const t = tA + ((tB - tA) * i) / Math.round(width / 2.4);
    place(new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.42, 0.06), steel), t, rF, y0 + bandH + 0.21);
  }

  /* --- tribune presidentielle : section du milieu, sous un auvent --- */
  const midSec = Math.min(...pres.sections) - 1; // 0-based
  const pA = secT(midSec);
  const pB = secT(midSec + 1);
  const pw = Math.abs(at(pA, IR).x - at(pB, IR).x) - 1.6;
  const rFront = rowR(vip.from) - 0.2;
  const rBack = rowR(vip.to) + 0.9;
  const depth = rBack - rFront;
  const capY = rowY(vip.to) + 3.0;

  const canopy = new THREE.Mesh(new THREE.BoxGeometry(pw, 0.28, depth), white);
  place(canopy, tc, rFront + depth / 2, capY);
  // warm light strip under the front edge
  const strip = new THREE.Mesh(
    new THREE.BoxGeometry(pw - 0.6, 0.05, 0.25),
    new THREE.MeshBasicMaterial({ color: 0xfff1cf })
  );
  place(strip, tc, rFront + 0.5, capY - 0.17);

  // fronton : bandeau vert « TRIBUNE PRÉSIDENTIELLE » encadre d'or
  const fH = 1.5;
  const front = vipFasciaTexture('TRIBUNE PRÉSIDENTIELLE', 1536);
  place(new THREE.Mesh(new THREE.BoxGeometry(pw + 0.4, fH, 0.3), [
    white, white, white, white,
    new THREE.MeshStandardMaterial({ map: front, roughness: 0.55 }), white,
  ]), tc, rFront - 0.05, capY + 0.1);
  place(new THREE.Mesh(new THREE.BoxGeometry(pw + 0.6, 0.09, 0.36), gold), tc, rFront - 0.05, capY + 0.1 + fH / 2);
  place(new THREE.Mesh(new THREE.BoxGeometry(pw + 0.6, 0.09, 0.36), gold), tc, rFront - 0.05, capY + 0.1 - fH / 2);

  // poteaux fins aux quatre coins
  const half = pw / 2 - 0.25;
  for (const s of [-1, 1]) {
    for (const [r, row] of [[rFront + 0.3, vip.from], [rBack - 0.3, vip.to]]) {
      const base = rowY(row);
      const h = capY - base;
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.11, h, 12), steel);
      const p = at(tc, r);
      post.position.set(p.x + along.x * half * s, base + h / 2, p.z + along.z * half * s);
      grp.add(post);
    }
  }

  // parois vitrees laterales, le long du gradin, qui isolent la loge
  for (const s of [-1, 1]) {
    const pts = [];
    const n = 8;
    for (let i = 0; i <= n; i++) {
      const row = vip.from + ((vip.to - vip.from) * i) / n;
      const r = rowR(row);
      const p = at(tc, r);
      const x = p.x + along.x * (pw / 2) * s;
      const z = p.z + along.z * (pw / 2) * s;
      const y = rowY(row);
      pts.push([x, y, z]);
    }
    const pos = [];
    for (let i = 0; i < n; i++) {
      const [ax, ay, az] = pts[i];
      const [bx, by, bz] = pts[i + 1];
      pos.push(ax, ay, az, bx, by, bz, bx, by + 1.25, bz, ax, ay, az, bx, by + 1.25, bz, ax, ay + 1.25, az);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.computeVertexNormals();
    grp.add(new THREE.Mesh(g, glass));
    // main courante inox au sommet de la paroi
    const a = pts[0];
    const b = pts[n];
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const dz = b[2] - a[2];
    const L = Math.hypot(dx, dy, dz);
    const rail = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, L, 8), steel);
    rail.position.set((a[0] + b[0]) / 2, (a[1] + b[1]) / 2 + 1.25, (a[2] + b[2]) / 2);
    rail.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(dx, dy, dz).normalize());
    grp.add(rail);
  }
}

export function buildTribune(venue, stand) {
  const grp = new THREE.Group();
  const zone = stand.zones && stand.zones.find((z) => z.sections);
  if (!zone) return grp;

  const hx = venue.bowl.spineHalfLength;
  const { innerRadius: IR, rowDepth: RD, rowRise: RR } = venue.bowl;
  const span = stand.t1 - stand.t0;
  const secs = stand.zones
    .filter((z) => z.sections)
    .reduce((a, z) => a.concat(z.sections), []);
  const sMin = Math.min(...secs) - 1;
  const sMax = Math.max(...secs);
  const tA = stand.t0 + (span * sMin) / stand.sections;
  const tB = stand.t0 + (span * sMax) / stand.sections;

  const lastRow = Math.max(...stand.zones.filter((z) => z.sections).map((z) => z.to));
  const rBack = IR + lastRow * RD;
  const yBack = stand.firstRowHeight + lastRow * RR;

  const white = new THREE.MeshStandardMaterial({
    color: 0xeceae3, roughness: 0.82, side: THREE.DoubleSide,
  });
  const glass = new THREE.MeshStandardMaterial({
    color: 0x9fc6d8, roughness: 0.12, metalness: 0.2,
    transparent: true, opacity: 0.36, side: THREE.DoubleSide,
  });
  const dark = new THREE.MeshStandardMaterial({ color: 0x23272b, roughness: 0.85 });

  // joues blanches de part et d'autre du bloc central
  const cheek = (t) => {
    const p0 = pathPoint(t, IR - 0.4, hx, {});
    const p1 = pathPoint(t, rBack, hx, {});
    const y0 = stand.firstRowHeight - 0.4;
    const h = 1.7;
    const g = new THREE.BufferGeometry();
    g.setAttribute(
      'position',
      new THREE.Float32BufferAttribute(
        [
          p0.x, y0, p0.z,
          p1.x, yBack, p1.z,
          p1.x, yBack + h, p1.z,
          p0.x, y0, p0.z,
          p1.x, yBack + h, p1.z,
          p0.x, y0 + h, p0.z,
        ],
        3
      )
    );
    g.computeVertexNormals();
    return new THREE.Mesh(g, white);
  };
  grp.add(cheek(tA));
  grp.add(cheek(tB));

  // balustrade vitree en facade, sur socle blanc
  grp.add(new THREE.Mesh(trimWall(hx, IR - 0.45, stand.firstRowHeight - 0.5,
    stand.firstRowHeight + 0.35, tA, tB), white));
  grp.add(new THREE.Mesh(trimWall(hx, IR - 0.45, stand.firstRowHeight + 0.35,
    stand.firstRowHeight + 1.35, tA, tB), glass));
  grp.add(new THREE.Mesh(trimRibbon(hx, IR - 0.6, IR - 0.3,
    stand.firstRowHeight + 1.35, tA, tB), white));

  buildVipBox(grp, venue, stand, { white, glass });

  // cabine de regie sur le toit
  const brkR = stand.tierBreak ? stand.tierBreak.gapM : 0;
  const brkY = stand.tierBreak ? stand.tierBreak.riseM : 0;
  const roofY = stand.firstRowHeight + stand.rows * RR + brkY + 7.5;
  const rMid = IR + (stand.rows * RD + brkR) * 0.62;
  const tc = (stand.t0 + stand.t1) / 2;
  const c = pathPoint(tc, rMid, hx, {});
  const yaw = Math.atan2(-c.nx, -c.nz);

  const cabin = new THREE.Mesh(new THREE.BoxGeometry(17, 2.8, 5.2), white);
  cabin.position.set(c.x, roofY + 1.5, c.z);
  cabin.rotation.y = yaw;
  grp.add(cabin);
  const win = new THREE.Mesh(new THREE.BoxGeometry(14.5, 1.5, 0.3), dark);
  win.position.set(c.x - c.nx * 2.6, roofY + 1.7, c.z - c.nz * 2.6);
  win.rotation.y = yaw;
  grp.add(win);

  return grp;
}

/* ------------------------------------------------------------------ */
/* Le vrai quartier autour du stade                                     */
/* ------------------------------------------------------------------ */
/* Empreintes de batiments et trace des rues issues d'OpenStreetMap     */
/* (licence ODbL — attribution obligatoire, affichee dans l'interface). */
/* Les donnees sont deja projetees en metres dans le repere de la scene */
/* par scripts/ : voir src/data/oujda-osm.json.                         */

/* ------------------------------------------------------------------ */
/* Facades and ground textures (procedural, drawn once)                 */
/* ------------------------------------------------------------------ */
let FACADE = null;
/** One tile = 2 window bays (6.4 m) x 1 storey (3 m) of an Oujda apartment
 *  block: rendered plaster, a floor band, framed windows with grilles,
 *  some shutters half down, a balcony slab on one bay. */
function facadeTexture() {
  if (FACADE) return FACADE;
  const W = 256;
  const H = 128;
  const cv = document.createElement('canvas');
  cv.width = W;
  cv.height = H;
  const g = cv.getContext('2d');
  // plaster with fine grain
  g.fillStyle = '#e9e2d4';
  g.fillRect(0, 0, W, H);
  const img = g.getImageData(0, 0, W, H);
  let s = 77;
  const r = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
  for (let i = 0; i < img.data.length; i += 4) {
    const n = (r() - 0.5) * 18;
    img.data[i] += n; img.data[i + 1] += n; img.data[i + 2] += n;
  }
  g.putImageData(img, 0, 0);
  // floor band and slab shadow
  g.fillStyle = 'rgba(120,105,85,.28)';
  g.fillRect(0, H - 10, W, 10);
  g.fillStyle = 'rgba(255,255,255,.35)';
  g.fillRect(0, H - 12, W, 2);
  for (let b = 0; b < 2; b++) {
    const x0 = b * 128 + 34;
    const y0 = 26;
    const ww = 60;
    const wh = 66;
    // reveal / frame
    g.fillStyle = '#cfc6b4';
    g.fillRect(x0 - 5, y0 - 5, ww + 10, wh + 12);
    // glass with sky reflection
    const gl = g.createLinearGradient(x0, y0, x0 + ww, y0 + wh);
    gl.addColorStop(0, '#5d7286');
    gl.addColorStop(0.55, '#2b3641');
    gl.addColorStop(1, '#1b2128');
    g.fillStyle = gl;
    g.fillRect(x0, y0, ww, wh);
    // shutter half / fully down on some bays
    const sh = b === 0 ? 0.45 : 0.15;
    g.fillStyle = '#b9ab92';
    g.fillRect(x0, y0, ww, wh * sh);
    g.fillStyle = 'rgba(0,0,0,.12)';
    for (let y = y0; y < y0 + wh * sh; y += 4) g.fillRect(x0, y, ww, 1);
    // mullion + wrought-iron grille
    g.fillStyle = '#e9e2d4';
    g.fillRect(x0 + ww / 2 - 1.5, y0, 3, wh);
    g.strokeStyle = 'rgba(30,30,30,.65)';
    g.lineWidth = 1.5;
    for (let x = x0 + 6; x < x0 + ww; x += 9) {
      g.beginPath(); g.moveTo(x, y0 + wh * sh); g.lineTo(x, y0 + wh); g.stroke();
    }
    // sill
    g.fillStyle = '#f6f2ea';
    g.fillRect(x0 - 7, y0 + wh + 4, ww + 14, 5);
    g.fillStyle = 'rgba(0,0,0,.18)';
    g.fillRect(x0 - 7, y0 + wh + 9, ww + 14, 3);
  }
  // balcony on the 2nd bay: slab + railing
  g.fillStyle = '#d8d0c0';
  g.fillRect(150, 96, 92, 8);
  g.strokeStyle = 'rgba(25,25,25,.7)';
  g.lineWidth = 2;
  g.strokeRect(152, 72, 88, 24);
  for (let x = 158; x < 240; x += 7) {
    g.beginPath(); g.moveTo(x, 72); g.lineTo(x, 96); g.stroke();
  }
  // weathering streaks
  for (let i = 0; i < 14; i++) {
    g.fillStyle = `rgba(90,75,55,${0.03 + r() * 0.05})`;
    g.fillRect(r() * W, 0, 2 + r() * 4, H);
  }
  const t = new THREE.CanvasTexture(cv);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  FACADE = t;
  return t;
}

/** Roof terraces: concrete with water tanks / dish dots and parapet edge. */
function roofTexture() {
  const N = 256;
  const cv = document.createElement('canvas');
  cv.width = cv.height = N;
  const g = cv.getContext('2d');
  g.fillStyle = '#cbc3b3';
  g.fillRect(0, 0, N, N);
  let s = 311;
  const r = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
  for (let i = 0; i < 900; i++) {
    g.fillStyle = `rgba(${r() < 0.5 ? '80,70,55' : '255,255,255'},${0.04 + r() * 0.06})`;
    g.fillRect(r() * N, r() * N, 2 + r() * 10, 2 + r() * 10);
  }
  for (let i = 0; i < 5; i++) {
    const x = r() * N;
    const y = r() * N;
    g.fillStyle = 'rgba(0,0,0,.25)';
    g.beginPath(); g.arc(x + 3, y + 3, 7, 0, Math.PI * 2); g.fill();
    g.fillStyle = i % 2 ? '#f2f2f2' : '#3d6fa8';
    g.beginPath(); g.arc(x, y, 7, 0, Math.PI * 2); g.fill();
  }
  const t = new THREE.CanvasTexture(cv);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

/** Dusty ground: soft blotches of earth, gravel and dry grass. */
function groundTexture() {
  const N = 512;
  const cv = document.createElement('canvas');
  cv.width = cv.height = N;
  const g = cv.getContext('2d');
  g.fillStyle = '#b3a487';
  g.fillRect(0, 0, N, N);
  let s = 4242;
  const r = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
  const blot = (count, rad, colours) => {
    for (let i = 0; i < count; i++) {
      const x = r() * N;
      const y = r() * N;
      const rr = rad * (0.4 + r());
      const c = colours[Math.floor(r() * colours.length)];
      // draw wrapped so the tile repeats seamlessly
      for (const ox of [-N, 0, N]) {
        for (const oy of [-N, 0, N]) {
          const gr = g.createRadialGradient(x + ox, y + oy, 0, x + ox, y + oy, rr);
          gr.addColorStop(0, c);
          gr.addColorStop(1, 'rgba(0,0,0,0)');
          g.fillStyle = gr;
          g.fillRect(x + ox - rr, y + oy - rr, rr * 2, rr * 2);
        }
      }
    }
  };
  blot(40, 90, ['rgba(140,120,90,.35)', 'rgba(200,188,160,.35)', 'rgba(120,118,80,.28)']);
  blot(160, 22, ['rgba(110,96,72,.3)', 'rgba(215,205,180,.3)', 'rgba(105,110,70,.25)']);
  const img = g.getImageData(0, 0, N, N);
  for (let i = 0; i < img.data.length; i += 4) {
    const n = (r() - 0.5) * 22;
    img.data[i] += n; img.data[i + 1] += n; img.data[i + 2] += n;
  }
  g.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(cv);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

/* ------------------------------------------------------------------ */
/* Oujda details: house colours, roof life, palms, minarets, mountains  */
/* ------------------------------------------------------------------ */

/** plaster tones seen across Oujda's neighbourhoods (sRGB) */
const OUJDA_TONES = [
  0xf1ece2, 0xefe6d6, 0xeadbc0, 0xe4cfa9, 0xdcc097, 0xe2c2a4,
  0xe8d2c4, 0xf3efe8, 0xd9c7a8, 0xcfc3ae, 0xe9d9b6,
];

function pointInPoly(x, z, P) {
  let inside = false;
  for (let i = 0, j = P.length - 1; i < P.length; j = i++) {
    const a = P[i];
    const b = P[j];
    if ((a.y > z) !== (b.y > z) && x < ((b.x - a.x) * (z - a.y)) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
}

/** Roof terraces: the stair room ("douira" access), water tanks and
 *  satellite dishes that crown nearly every house in Oujda. */
function buildRoofProps(spots, rand) {
  const grp = new THREE.Group();
  const rooms = [];
  const tanks = [];
  const dishes = [];
  for (const s of spots) {
    if (s.area < 35) continue;
    const pick = (r) => {
      for (let k = 0; k < 6; k++) {
        const x = s.x + (rand() - 0.5) * r;
        const z = s.z + (rand() - 0.5) * r;
        if (pointInPoly(x, z, s.P)) return [x, z];
      }
      return pointInPoly(s.x, s.z, s.P) ? [s.x, s.z] : null;
    };
    const span = Math.sqrt(s.area) * 0.55;
    if (rand() < 0.8) {
      const p = pick(span * 0.6);
      if (p) rooms.push([p[0], s.h, p[1], rand() * Math.PI]);
    }
    const nt = s.area > 120 ? 2 : 1;
    for (let k = 0; k < nt; k++) {
      const p = pick(span);
      if (p) tanks.push([p[0], s.h, p[1], rand()]);
    }
    if (rand() < 0.75) {
      const p = pick(span);
      if (p) dishes.push([p[0], s.h, p[1], rand()]);
    }
  }
  const d = new THREE.Object3D();
  const col = new THREE.Color();

  const roomG = new THREE.BoxGeometry(2.6, 2.5, 2.8);
  roomG.translate(0, 1.25, 0);
  const roomM = new THREE.InstancedMesh(roomG, new THREE.MeshLambertMaterial({ color: 0xffffff }), rooms.length);
  rooms.forEach(([x, y, z, a], i) => {
    d.position.set(x, y, z);
    d.rotation.set(0, a, 0);
    d.scale.set(1, 1, 1);
    d.updateMatrix();
    roomM.setMatrixAt(i, d.matrix);
    roomM.setColorAt(i, col.set(OUJDA_TONES[i % OUJDA_TONES.length]));
  });

  const tankG = new THREE.CylinderGeometry(0.55, 0.55, 1.15, 10);
  tankG.translate(0, 0.9, 0);
  const tankM = new THREE.InstancedMesh(tankG, new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.6 }), tanks.length);
  const tankCols = [0x1c1e21, 0x1c1e21, 0xe9e9e6, 0x2f62a0];
  tanks.forEach(([x, y, z, r], i) => {
    d.position.set(x, y, z);
    d.rotation.set(0, 0, 0);
    d.updateMatrix();
    tankM.setMatrixAt(i, d.matrix);
    tankM.setColorAt(i, col.set(tankCols[Math.floor(r * tankCols.length)]));
  });

  // dishes face south-east, tilted up, on a short mast
  const dishG = new THREE.CylinderGeometry(0.45, 0.3, 0.12, 12);
  dishG.rotateX(Math.PI / 2 - 0.6);
  dishG.translate(0, 1.2, 0);
  const mastG = new THREE.CylinderGeometry(0.03, 0.03, 1.2, 5);
  mastG.translate(0, 0.6, 0);
  const dishM = new THREE.InstancedMesh(mergeGeometries([dishG.toNonIndexed(), mastG.toNonIndexed()]),
    new THREE.MeshStandardMaterial({ color: 0xe6e6e2, roughness: 0.5 }), dishes.length);
  dishes.forEach(([x, y, z, r], i) => {
    d.position.set(x, y, z);
    d.rotation.set(0, 2.3 + (r - 0.5) * 0.4, 0);
    d.updateMatrix();
    dishM.setMatrixAt(i, d.matrix);
  });

  for (const m of [roomM, tankM, dishM]) {
    m.instanceMatrix.needsUpdate = true;
    if (m.instanceColor) m.instanceColor.needsUpdate = true;
    grp.add(m);
  }
  return grp;
}

/** Square Maghrebi minarets: white shaft, arched openings, tiled band,
 *  gallery, lantern, green tiled cap and the brass jamour finial. */
function buildMinarets(spots, rand) {
  const big = spots.filter((s) => s.area > 450 && Math.hypot(s.x, s.z) > 170);
  const chosen = [];
  for (const s of big.sort(() => rand() - 0.5)) {
    if (chosen.length >= 9) break;
    if (chosen.some((c) => Math.hypot(c.x - s.x, c.z - s.z) < 160)) continue;
    chosen.push(s);
  }
  const parts = { white: [], green: [], dark: [], gold: [] };
  const box = (k, w, h, dpt, x, y, z) => {
    const g = new THREE.BoxGeometry(w, h, dpt);
    g.translate(x, y, z);
    parts[k].push(g.toNonIndexed());
  };
  for (const s of chosen) {
    // corner of the mosque, just inside its outline
    const v = s.P[0];
    const x = v.x + (s.x - v.x) * 0.15;
    const z = v.y + (s.z - v.y) * 0.15;
    const H = 20 + rand() * 7;
    const W = 3.6;
    box('white', W, H, W, x, H / 2, z);
    // two rows of arched openings on each face
    for (const yy of [H * 0.45, H * 0.7]) {
      for (const [dx, dz, w, dd] of [[0, W / 2, 0.7, 0.08], [0, -W / 2, 0.7, 0.08], [W / 2, 0, 0.08, 0.7], [-W / 2, 0, 0.08, 0.7]]) {
        box('dark', w, 1.6, dd, x + dx, yy, z + dz);
      }
    }
    box('green', W + 0.12, 0.9, W + 0.12, x, H - 1.6, z); // zellige band
    box('white', W + 0.9, 0.35, W + 0.9, x, H + 0.15, z); // gallery slab
    box('white', W + 0.9, 0.7, 0.15, x, H + 0.65, z + (W + 0.9) / 2); // parapet
    box('white', W + 0.9, 0.7, 0.15, x, H + 0.65, z - (W + 0.9) / 2);
    box('white', 0.15, 0.7, W + 0.9, x + (W + 0.9) / 2, H + 0.65, z);
    box('white', 0.15, 0.7, W + 0.9, x - (W + 0.9) / 2, H + 0.65, z);
    box('white', 1.8, 2.8, 1.8, x, H + 1.75, z); // lantern
    const cap = new THREE.ConeGeometry(1.45, 1.5, 4);
    cap.rotateY(Math.PI / 4);
    cap.translate(x, H + 3.9, z);
    parts.green.push(cap.toNonIndexed());
    const rod = new THREE.CylinderGeometry(0.05, 0.05, 1.6, 6);
    rod.translate(x, H + 5.2, z);
    parts.gold.push(rod.toNonIndexed());
    for (const [r, yy] of [[0.32, H + 4.9], [0.24, H + 5.45], [0.16, H + 5.9]]) {
      const b = new THREE.SphereGeometry(r, 10, 8);
      b.translate(x, yy, z);
      parts.gold.push(b.toNonIndexed());
    }
  }
  const grp = new THREE.Group();
  if (!chosen.length) return grp;
  const mats = {
    white: new THREE.MeshLambertMaterial({ color: 0xf4f0e8 }),
    green: new THREE.MeshStandardMaterial({ color: 0x1d6a44, roughness: 0.45, metalness: 0.1 }),
    dark: new THREE.MeshLambertMaterial({ color: 0x24282c }),
    gold: new THREE.MeshStandardMaterial({ color: 0xd1a64c, roughness: 0.3, metalness: 0.85 }),
  };
  for (const k of Object.keys(parts)) {
    const g = mergeGeometries(parts[k]);
    g.computeVertexNormals();
    grp.add(new THREE.Mesh(g, mats[k]));
  }
  return grp;
}

/** Washingtonia palms along the boulevards (wide OSM streets), both sides. */
function buildPalms(roads, inPlaza, spots, rand) {
  // coarse grid of building outlines, so palms never stand inside a house
  const CELL = 25;
  const grid = new Map();
  for (const s of spots) {
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    for (const p of s.P) { x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); z0 = Math.min(z0, p.y); z1 = Math.max(z1, p.y); }
    for (let gx = Math.floor(x0 / CELL); gx <= Math.floor(x1 / CELL); gx++) {
      for (let gz = Math.floor(z0 / CELL); gz <= Math.floor(z1 / CELL); gz++) {
        const k = `${gx},${gz}`;
        if (!grid.has(k)) grid.set(k, []);
        grid.get(k).push(s.P);
      }
    }
  }
  const blocked = (x, z) => {
    const list = grid.get(`${Math.floor(x / CELL)},${Math.floor(z / CELL)}`);
    return list ? list.some((P) => pointInPoly(x, z, P)) : false;
  };

  const spotsOut = [];
  for (const r of roads) {
    const w = r[0] / 2;
    if (r[0] < 9) continue; // boulevards only
    const n = (r.length - 1) / 2;
    let carry = rand() * 10;
    for (let i = 0; i < n - 1; i++) {
      const ax = r[1 + i * 2];
      const az = r[2 + i * 2];
      const dx = r[3 + i * 2] - ax;
      const dz = r[4 + i * 2] - az;
      const L = Math.hypot(dx, dz);
      if (L < 0.5) continue;
      const nx = -dz / L;
      const nz = dx / L;
      for (let t = carry; t < L; t += 13) {
        const px = ax + (dx / L) * t;
        const pz = az + (dz / L) * t;
        for (const side of [-1, 1]) {
          const x = px + nx * (w + 1.6) * side;
          const z = pz + nz * (w + 1.6) * side;
          if (Math.hypot(x, z) > 900 || inPlaza(x, z) || blocked(x, z)) continue;
          spotsOut.push([x, z]);
        }
        carry = t + 13 - L;
      }
    }
  }
  const count = Math.min(spotsOut.length, 1800);

  const trunkG = new THREE.CylinderGeometry(0.2, 0.3, 1, 7);
  trunkG.translate(0, 0.5, 0);
  // fronds: 12 drooping leaves with a raised midrib
  const leaves = [];
  for (let k = 0; k < 12; k++) {
    const pos = [];
    const STEPS = 6;
    const Lf = 3.4 + (k % 3) * 0.3;
    const pts = [];
    for (let j = 0; j <= STEPS; j++) {
      const t = j / STEPS;
      const x = Lf * t;
      const y = 1.3 * t - 2.4 * t * t + (k % 2) * 0.25;
      const wdt = 0.55 * Math.sin(Math.PI * Math.min(1, t * 1.1));
      pts.push([x, y, wdt]);
    }
    for (let j = 0; j < STEPS; j++) {
      const [x0, y0, w0] = pts[j];
      const [x1, y1, w1] = pts[j + 1];
      // two halves folded up along the rib
      pos.push(x0, y0, 0, x1, y1, 0, x1, y1 - w1 * 0.25, w1);
      pos.push(x0, y0, 0, x1, y1 - w1 * 0.25, w1, x0, y0 - w0 * 0.25, w0);
      pos.push(x0, y0, 0, x1, y1 - w1 * 0.25, -w1, x1, y1, 0);
      pos.push(x0, y0, 0, x0, y0 - w0 * 0.25, -w0, x1, y1 - w1 * 0.25, -w1);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.rotateY((k / 12) * Math.PI * 2 + (k % 2) * 0.2);
    leaves.push(g);
  }
  const crownG = mergeGeometries(leaves);
  crownG.computeVertexNormals();
  const trunks = new THREE.InstancedMesh(trunkG,
    new THREE.MeshStandardMaterial({ color: 0x7a6a55, roughness: 0.95 }), count);
  const crowns = new THREE.InstancedMesh(crownG,
    new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.8, side: THREE.DoubleSide }), count);
  const d = new THREE.Object3D();
  const col = new THREE.Color();
  for (let i = 0; i < count; i++) {
    const [x, z] = spotsOut[i];
    const H = 7 + rand() * 5;
    const s = 0.85 + rand() * 0.3;
    d.position.set(x, 0, z);
    d.rotation.set((rand() - 0.5) * 0.05, rand() * Math.PI * 2, (rand() - 0.5) * 0.05);
    d.scale.set(s, H, s);
    d.updateMatrix();
    trunks.setMatrixAt(i, d.matrix);
    d.position.set(x, H, z);
    d.scale.set(s, s, s);
    d.updateMatrix();
    crowns.setMatrixAt(i, d.matrix);
    col.setHSL(0.22 + rand() * 0.06, 0.38 + rand() * 0.15, 0.2 + rand() * 0.08);
    crowns.setColorAt(i, col);
  }
  trunks.instanceMatrix.needsUpdate = true;
  crowns.instanceMatrix.needsUpdate = true;
  crowns.instanceColor.needsUpdate = true;
  const grp = new THREE.Group();
  grp.add(trunks, crowns);
  return grp;
}

/** Hills on the horizon: the Beni Snassen massif rises to the north and
 *  north-west of Oujda, lower ridges (Jbel Hamra) close the south. */
function buildMountains() {
  let s = 2027;
  const r = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  const ph = Array.from({ length: 6 }, () => r() * Math.PI * 2);
  const SEG = 260;
  const pos = [];
  // gentle slopes and low on the horizon (2–4 degrees seen from the stadium),
  // the way 1,500 m peaks look from 30 km away
  const R0 = 1120;
  const R1 = 1390;
  const R2 = 1480;
  const height = (a) => {
    // main massif centred on -X/-Z, lower hills elsewhere
    const massif = Math.max(0, Math.cos(a - 3.75)) ** 1.6;
    const n = 0.55 * Math.sin(a * 7 + ph[0]) + 0.3 * Math.sin(a * 17 + ph[1]) +
      0.15 * Math.sin(a * 41 + ph[2]);
    return 10 + massif * 52 + (n + 1) * (5 + massif * 16);
  };
  for (let i = 0; i < SEG; i++) {
    const a0 = (i / SEG) * Math.PI * 2;
    const a1 = ((i + 1) / SEG) * Math.PI * 2;
    const h0 = height(a0);
    const h1 = height(a1);
    const P = (a, R, y) => [Math.cos(a) * R, y, Math.sin(a) * R];
    const f0 = P(a0, R0, -2);
    const f1 = P(a1, R0, -2);
    const t0 = P(a0, R1, h0);
    const t1 = P(a1, R1, h1);
    const b0 = P(a0, R2, h0 * 0.35);
    const b1 = P(a1, R2, h1 * 0.35);
    pos.push(...f0, ...t0, ...f1, ...f1, ...t0, ...t1);
    pos.push(...t0, ...b0, ...t1, ...t1, ...b0, ...b1);
  }
  // merge the shared edges so the shading runs smooth across the ridges
  const g = mergeVertices(new THREE.BufferGeometry().setAttribute(
    'position', new THREE.Float32BufferAttribute(pos, 3)
  ));
  g.computeVertexNormals();
  const mat = new THREE.MeshLambertMaterial({ color: 0x0b0e12, side: THREE.DoubleSide });
  mat.userData.dayColor = 0xa39a8a; // dry limestone, hazed by distance
  return new THREE.Mesh(g, mat);
}

export function buildNeighbourhood(data, plaza = null, skip = null) {
  const grp = new THREE.Group();

  // Emprise de l'esplanade du stade (rectangle a coins arrondis). Les rues
  // d'OpenStreetMap passent par-dessus le parvis parce qu'OSM ne connait que
  // leur axe : on les coupe ici, sinon une route traverse le stade.
  const inPlaza = (x, z) => {
    if (!plaza) return false;
    const { hx, hz, r } = plaza;
    const ax = Math.abs(x) - (hx - r);
    const az = Math.abs(z) - (hz - r);
    if (ax <= 0 || az <= 0) return Math.abs(x) <= hx && Math.abs(z) <= hz;
    return Math.hypot(ax, az) <= r;
  };

  /* --- batiments : tout fusionne en une seule geometrie --- */
  // walls and roofs are kept apart so each gets its own texture (two groups)
  const wall = { pos: [], col: [], uv: [] };
  const roof = { pos: [], col: [], uv: [] };
  const c = new THREE.Color();
  let seed = 9173;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };

  const push = (buf, x, y, z, r, g, b, u, v) => {
    buf.pos.push(x, y, z);
    buf.col.push(r, g, b);
    buf.uv.push(u, v);
  };
  const BAY = 6.4; // facade tile width (2 windows)
  const STOREY = 3.0;
  /** roof centre, height, area and outline of every block (roof props, minarets) */
  const roofSpots = [];

  for (let bi = 0; bi < data.buildings.length; bi++) {
    // replaced by a detailed Blender block (public/models/apartments.glb)
    if (skip && skip.has(bi)) continue;
    const b = data.buildings[bi];
    const h = b[0];
    const n = (b.length - 1) / 2;
    if (n < 3) continue;

    let cx = 0;
    let cz = 0;
    for (let i = 0; i < n; i++) { cx += b[1 + i * 2]; cz += b[2 + i * 2]; }
    if (inPlaza(cx / n, cz / n)) continue;

    // teinte de jour d'une maison d'Oujda (crepi blanc, creme, sable, ocre,
    // rose pale). La nuit, le materiau multiplie le tout vers le sombre.
    c.set(OUJDA_TONES[Math.floor(rand() * OUJDA_TONES.length)]);
    c.multiplyScalar(0.92 + rand() * 0.12);
    // pied de facade un peu plus sombre (poussiere, ombre portee de la rue)
    const wr = c.r * 0.78;
    const wg = c.g * 0.76;
    const wb = c.b * 0.74;

    const P = [];
    for (let i = 0; i < n; i++) P.push(new THREE.Vector2(b[1 + i * 2], b[2 + i * 2]));
    let area = 0;
    for (let i = 0; i < n; i++) {
      const a = P[i];
      const d = P[(i + 1) % n];
      area += a.x * d.y - d.x * a.y;
    }
    area = Math.abs(area) / 2;
    roofSpots.push({ x: cx / n, z: cz / n, h, area, P });

    // murs : u runs along the perimeter in window bays, v counts storeys
    // (snapped so the roofline falls at the top of a storey)
    const vTop = Math.max(1, Math.round(h / STOREY));
    let along = rand() * 4;
    for (let i = 0; i < n; i++) {
      const a = P[i];
      const d = P[(i + 1) % n];
      const u0 = along / BAY;
      along += a.distanceTo(d);
      const u1 = along / BAY;
      push(wall, a.x, 0, a.y, wr, wg, wb, u0, 0);
      push(wall, d.x, 0, d.y, wr, wg, wb, u1, 0);
      push(wall, d.x, h, d.y, c.r, c.g, c.b, u1, vTop);
      push(wall, a.x, 0, a.y, wr, wg, wb, u0, 0);
      push(wall, d.x, h, d.y, c.r, c.g, c.b, u1, vTop);
      push(wall, a.x, h, a.y, c.r, c.g, c.b, u0, vTop);
      // acrotere : muret de 0,9 m autour de la terrasse, crepi uni
      const pc = 0.95;
      const PH = 0.9;
      push(roof, a.x, h, a.y, c.r * pc, c.g * pc, c.b * pc, u0 * 0.6, 0);
      push(roof, d.x, h, d.y, c.r * pc, c.g * pc, c.b * pc, u1 * 0.6, 0);
      push(roof, d.x, h + PH, d.y, c.r, c.g, c.b, u1 * 0.6, 0.15);
      push(roof, a.x, h, a.y, c.r * pc, c.g * pc, c.b * pc, u0 * 0.6, 0);
      push(roof, d.x, h + PH, d.y, c.r, c.g, c.b, u1 * 0.6, 0.15);
      push(roof, a.x, h + PH, a.y, c.r, c.g, c.b, u0 * 0.6, 0.15);
    }

    // terrasse
    let tris = [];
    try {
      tris = THREE.ShapeUtils.triangulateShape(P, []);
    } catch (e) {
      tris = [];
    }
    const rr = c.r * 0.92;
    const rg = c.g * 0.92;
    const rb = c.b * 0.92;
    for (const t of tris) {
      for (const k of t) push(roof, P[k].x, h, P[k].y, rr, rg, rb, P[k].x / 14, P[k].y / 14);
    }
  }

  const g = new THREE.BufferGeometry();
  const nWall = wall.pos.length / 3;
  g.setAttribute('position', new THREE.Float32BufferAttribute(wall.pos.concat(roof.pos), 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(wall.col.concat(roof.col), 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(wall.uv.concat(roof.uv), 2));
  g.addGroup(0, nWall, 0);
  g.addGroup(nWall, roof.pos.length / 3, 1);
  g.computeVertexNormals();
  const facade = facadeTexture();
  const roofTex = roofTexture();
  const blocks = new THREE.Mesh(
    g,
    // non eclaire : les projecteurs du stade ne doivent pas illuminer un
    // quartier a 500 m. Les facades gardent exactement la teinte de nuit
    // calculee ci-dessus (murs sombres, terrasses un peu plus claires).
    // vertex colours are the DAY plaster tones: by night they are scaled down
    [
      new THREE.MeshBasicMaterial({
        vertexColors: true, side: THREE.DoubleSide, map: facade, color: new THREE.Color(0.07, 0.066, 0.064),
      }),
      new THREE.MeshBasicMaterial({
        vertexColors: true, side: THREE.DoubleSide, map: roofTex, color: new THREE.Color(0.08, 0.076, 0.072),
      }),
    ]
  );
  // de jour : eclaire par le soleil, facades crepies avec fenetres et balcons
  blocks.userData.dayMaterial = [
    new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide, map: facade }),
    new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide, map: roofTex }),
  ];
  grp.add(blocks);
  grp.add(buildRoofProps(roofSpots, rand));
  grp.add(buildMinarets(roofSpots, rand));

  /* --- rues --- */
  const rp = [];
  for (const r of data.roads) {
    const w = r[0] / 2;
    const n = (r.length - 1) / 2;
    for (let i = 0; i < n - 1; i++) {
      const ax = r[1 + i * 2];
      const az = r[2 + i * 2];
      const bx = r[3 + i * 2];
      const bz = r[4 + i * 2];
      const dx = bx - ax;
      const dz = bz - az;
      const L = Math.hypot(dx, dz);
      if (L < 0.5) continue;
      const nx = (-dz / L) * w;
      const nz = (dx / L) * w;

      // on avance le long du segment par pas de 3 m et on n'emet que les
      // portions qui restent en dehors de l'esplanade
      const steps = Math.max(1, Math.ceil(L / 3));
      let runStart = null;
      const emit = (u0, u1) => {
        if (u1 - u0 < 1e-3) return;
        const px = ax + dx * u0;
        const pz = az + dz * u0;
        const qx = ax + dx * u1;
        const qz = az + dz * u1;
        rp.push(px + nx, 0, pz + nz, qx + nx, 0, qz + nz, qx - nx, 0, qz - nz);
        rp.push(px + nx, 0, pz + nz, qx - nx, 0, qz - nz, px - nx, 0, pz - nz);
      };
      for (let k = 0; k < steps; k++) {
        const u0 = k / steps;
        const u1 = (k + 1) / steps;
        const mid = (u0 + u1) / 2;
        const out = !inPlaza(ax + dx * mid, az + dz * mid);
        if (out && runStart === null) runStart = u0;
        if (!out && runStart !== null) { emit(runStart, u0); runStart = null; }
      }
      if (runStart !== null) emit(runStart, 1);
    }
  }
  const rg2 = new THREE.BufferGeometry();
  rg2.setAttribute('position', new THREE.Float32BufferAttribute(rp, 3));
  rg2.computeVertexNormals();
  const roads = new THREE.Mesh(
    rg2,
    new THREE.MeshBasicMaterial({
      color: 0x202227, side: THREE.DoubleSide,
    })
  );
  roads.material.userData.dayColor = 0x5f5d58;
  roads.position.y = 0.05;
  grp.add(roads);
  grp.add(buildPalms(data.roads, inPlaza, roofSpots, rand));

  return grp;
}
