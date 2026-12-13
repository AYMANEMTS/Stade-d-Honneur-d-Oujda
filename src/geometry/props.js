/**
 * PROPS — pitch, athletics track, roof, floodlight masts, scoreboard, city.
 * All procedural. Nothing is imported from a modelling package.
 */
import * as THREE from 'three';
import { pathPoint, capsuleRibbon, capsuleWall, capsuleShape, metresPerT } from './bowl.js';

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

export function buildTrack(venue) {
  const grp = new THREE.Group();
  const hx = venue.bowl.spineHalfLength;
  const { innerRadius: trackInner, lanes, laneWidth } = venue.track;
  const bowlR = venue.bowl.innerRadius;

  // blue apron: everything from the pitch edge out to the foot of the stands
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
    new THREE.MeshStandardMaterial({ color: 0x2f6fa8, roughness: 0.85 })
  );
  apron.position.y = 0.01;
  grp.add(apron);

  // lane lines
  const lineMat = new THREE.MeshStandardMaterial({ color: 0xe8eeec, roughness: 0.8 });
  for (let i = 0; i <= lanes; i++) {
    const r = trackInner + i * laneWidth;
    const rib = capsuleRibbon(hx, r - 0.03, r + 0.03, 0.03);
    grp.add(new THREE.Mesh(rib, lineMat));
  }

  // pale concrete walkway at the foot of the stands
  const walk = capsuleRibbon(hx, bowlR - 2.6, bowlR, 0.04);
  grp.add(
    new THREE.Mesh(walk, new THREE.MeshStandardMaterial({ color: 0xcfc6b2, roughness: 0.95 }))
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
  const lampG = new THREE.BoxGeometry(1.0, 0.75, 0.3);
  const rackMat = DARK_STEEL;

  for (const m of venue.props.masts) {
    const { x, z } = m;
    const H = m.height;
    latticeTower(H, 2.0, grp, x, z);

    // passerelle + rack de projecteurs, 4 rangees de 4
    const rackW = 9, rackH = 5.2;
    const rackY = H - rackH / 2 - 1;
    const frame = new THREE.Mesh(new THREE.BoxGeometry(rackW, 0.2, 0.5), rackMat);
    frame.position.set(x, rackY - rackH / 2, z);
    grp.add(frame);
    const top = new THREE.Mesh(new THREE.BoxGeometry(rackW, 0.2, 0.5), rackMat);
    top.position.set(x, rackY + rackH / 2, z);
    grp.add(top);

    // le rack regarde le centre du terrain
    const yaw = Math.atan2(-x, -z);
    for (let r = 0; r < 4; r++) {
      for (let c = 0; c < 4; c++) {
        const lx = (c - 1.5) * (rackW / 4.2);
        const ly = rackY + (r - 1.5) * (rackH / 4.3);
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
    halo.scale.set(rackW * 2.1, rackH * 2.4, 1);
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
    new THREE.MeshBasicMaterial({ color: 0x0a0c0e })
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

export function buildSky() {
  const cv = document.createElement('canvas');
  cv.width = 8;
  cv.height = 256;
  const c = cv.getContext('2d');
  const g = c.createLinearGradient(0, 0, 0, 256);
  g.addColorStop(0, '#03060f');
  g.addColorStop(0.55, '#0a1424');
  g.addColorStop(0.82, '#1b2a3d');
  g.addColorStop(1, '#2d3240');
  c.fillStyle = g;
  c.fillRect(0, 0, 8, 256);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  const sphere = new THREE.Mesh(
    new THREE.SphereGeometry(1600, 32, 24),
    new THREE.MeshBasicMaterial({ map: tex, side: THREE.BackSide, depthWrite: false })
  );
  return sphere;
}

export function buildCity(innerKeepOut = 130, hx = 0, holeR = 0) {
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
  const ground = new THREE.Mesh(
    groundGeo,
    new THREE.MeshStandardMaterial({ color: 0x14161a, roughness: 1 })
  );
  ground.rotateX(-Math.PI / 2);
  ground.position.y = -0.4;
  grp.add(ground);

  // low-rise blocks, the way Oujda surrounds the ground in the drone photos
  const COUNT = 2600;
  const geo = new THREE.BoxGeometry(1, 1, 1);
  // non eclaire, comme le quartier OSM : les projecteurs du stade ne
  // portent pas jusqu'a l'horizon
  const mat = new THREE.MeshBasicMaterial({ color: 0x24262c });
  const inst = new THREE.InstancedMesh(geo, mat, COUNT);
  const d = new THREE.Object3D();
  const col = new THREE.Color();
  let rnd = 1337;
  const rand = () => {
    rnd = (rnd * 16807) % 2147483647;
    return rnd / 2147483647;
  };
  for (let i = 0; i < COUNT; i++) {
    const a = rand() * Math.PI * 2;
    const r = innerKeepOut + Math.pow(rand(), 0.6) * 700;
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

function adTexture(names, repeats = 6) {
  const cv = document.createElement('canvas');
  cv.width = 2048;
  cv.height = 128;
  const g = cv.getContext('2d');
  const n = repeats;
  const w = cv.width / n;
  for (let i = 0; i < n; i++) {
    const name = names[i % names.length];
    g.fillStyle = i % 2 ? '#0f3b28' : '#13243f';
    g.fillRect(i * w, 0, w, cv.height);
    g.fillStyle = i % 2 ? '#64d49a' : '#7fc4f0';
    g.fillRect(i * w + 6, 6, w - 12, 4);
    g.fillStyle = '#ffffff';
    g.font = 'bold 54px Inter, Arial, sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(name, i * w + w / 2, cv.height / 2 + 6);
  }
  const tex = new THREE.CanvasTexture(cv);
  tex.anisotropy = 8;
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
/* Bancs de touche rouges couverts  +  drapeaux de corner               */
/* ------------------------------------------------------------------ */

export function buildDugouts(venue) {
  const grp = new THREE.Group();
  const z = venue.pitch.width / 2 + 6.5; // cote tribune d'honneur (+Z)
  const red = new THREE.MeshStandardMaterial({ color: 0xc8332c, roughness: 0.5, metalness: 0.1 });
  // pas de `transmission` : three.js re-rend toute la scene a chaque image
  const glass = new THREE.MeshStandardMaterial({
    color: 0xcfe3ea, roughness: 0.15, metalness: 0.1,
    transparent: true, opacity: 0.3, depthWrite: false,
  });
  const seatMat = new THREE.MeshStandardMaterial({ color: 0xd9897f, roughness: 0.6 });
  const turf = new THREE.MeshStandardMaterial({ color: 0x2f7d3f, roughness: 0.95 });

  for (const sx of [-13, 13]) {
    const d = new THREE.Group();
    const len = 8.6;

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
    for (let i = 0; i <= 6; i++) {
      const a = new THREE.Mesh(arc, red);
      a.position.set(-len / 2 + (len * i) / 6, 1.3, 0);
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
    for (let i = 0; i < 11; i++) {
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
    new THREE.MeshStandardMaterial({ color: 0x8e8166, roughness: 1, side: THREE.DoubleSide })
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
/* une cabine de regie avec le drapeau.                                  */

function flagTexture() {
  const c = document.createElement('canvas');
  c.width = 192;
  c.height = 128;
  const x = c.getContext('2d');
  x.fillStyle = '#c1272d';
  x.fillRect(0, 0, 192, 128);
  // l'etoile a cinq branches, entrelacee, dessinee en trait vert
  x.strokeStyle = '#006233';
  x.lineWidth = 7;
  x.beginPath();
  const cx = 96;
  const cy = 64;
  const R = 38;
  const pts = [];
  for (let i = 0; i < 5; i++) {
    const a = -Math.PI / 2 + (i * 2 * Math.PI) / 5;
    pts.push([cx + Math.cos(a) * R, cy + Math.sin(a) * R]);
  }
  for (let i = 0; i < 5; i++) {
    const a = pts[i];
    const b = pts[(i + 2) % 5];
    if (i === 0) x.moveTo(a[0], a[1]);
    else x.lineTo(a[0], a[1]);
    x.lineTo(b[0], b[1]);
  }
  x.closePath();
  x.stroke();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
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

  // cabine de regie sur le toit, et le drapeau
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

  const mast = new THREE.Mesh(
    new THREE.CylinderGeometry(0.1, 0.12, 7, 6),
    new THREE.MeshStandardMaterial({ color: 0xd8d6cf, roughness: 0.6 })
  );
  mast.position.set(c.x, roofY + 6.4, c.z);
  grp.add(mast);
  const flag = new THREE.Mesh(
    new THREE.PlaneGeometry(3.6, 2.4),
    new THREE.MeshStandardMaterial({
      map: flagTexture(), roughness: 0.9, side: THREE.DoubleSide,
    })
  );
  flag.position.set(c.x + Math.cos(yaw) * 1.9, roofY + 8.5, c.z - Math.sin(yaw) * 1.9);
  flag.rotation.y = yaw;
  grp.add(flag);

  return grp;
}

/* ------------------------------------------------------------------ */
/* Le vrai quartier autour du stade                                     */
/* ------------------------------------------------------------------ */
/* Empreintes de batiments et trace des rues issues d'OpenStreetMap     */
/* (licence ODbL — attribution obligatoire, affichee dans l'interface). */
/* Les donnees sont deja projetees en metres dans le repere de la scene */
/* par scripts/ : voir src/data/oujda-osm.json.                         */

export function buildNeighbourhood(data, plaza = null) {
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
  const pos = [];
  const col = [];
  const c = new THREE.Color();
  let seed = 9173;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };

  const push = (x, y, z, r, g, b) => {
    pos.push(x, y, z);
    col.push(r, g, b);
  };

  for (const b of data.buildings) {
    const h = b[0];
    const n = (b.length - 1) / 2;
    if (n < 3) continue;

    let cx = 0;
    let cz = 0;
    for (let i = 0; i < n; i++) { cx += b[1 + i * 2]; cz += b[2 + i * 2]; }
    if (inPlaza(cx / n, cz / n)) continue;

    // teinte : beton du Maroc oriental, vu de nuit — sombre et un peu chaud.
    // Les couleurs par sommet sont lues en espace LINEAIRE par three.js, alors
    // que la valeur voulue est une couleur d'ecran (sRGB) : sans la conversion
    // ci-dessous, un gris 0,20 ressort a ~0,48 et le quartier parait blanc.
    const tone = 0.13 + rand() * 0.11;
    const warm = 0.06 + rand() * 0.09;
    c.setRGB(tone * (1 + warm), tone, tone * (1 - warm * 0.6), THREE.SRGBColorSpace);
    const wr = c.r * 0.6;
    const wg = c.g * 0.6;
    const wb = c.b * 0.66;

    const P = [];
    for (let i = 0; i < n; i++) P.push(new THREE.Vector2(b[1 + i * 2], b[2 + i * 2]));

    // murs
    for (let i = 0; i < n; i++) {
      const a = P[i];
      const d = P[(i + 1) % n];
      push(a.x, 0, a.y, wr, wg, wb);
      push(d.x, 0, d.y, wr, wg, wb);
      push(d.x, h, d.y, c.r, c.g, c.b);
      push(a.x, 0, a.y, wr, wg, wb);
      push(d.x, h, d.y, c.r, c.g, c.b);
      push(a.x, h, a.y, c.r, c.g, c.b);
    }

    // terrasse
    let tris = [];
    try {
      tris = THREE.ShapeUtils.triangulateShape(P, []);
    } catch (e) {
      tris = [];
    }
    const rr = c.r * 1.25;
    const rg = c.g * 1.25;
    const rb = c.b * 1.3;
    for (const t of tris) {
      for (const k of t) push(P[k].x, h, P[k].y, rr, rg, rb);
    }
  }

  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.computeVertexNormals();
  grp.add(
    new THREE.Mesh(
      g,
      // non eclaire : les projecteurs du stade ne doivent pas illuminer un
      // quartier a 500 m. Les facades gardent exactement la teinte de nuit
      // calculee ci-dessus (murs sombres, terrasses un peu plus claires).
      new THREE.MeshBasicMaterial({
        vertexColors: true, side: THREE.DoubleSide,
      })
    )
  );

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
  roads.position.y = 0.05;
  grp.add(roads);

  return grp;
}
