/**
 * BOWL GEOMETRY — procedural, no imported 3D model.
 *
 * The stadium outline is a capsule ("oblong"): two straights joined by two
 * semicircles, exactly like the 400 m athletics track it is built around.
 *
 * Everything is driven by a single row-independent parameter t in [0,4):
 *   t in [0,1)  +Z straight, x goes +hx -> -hx
 *   t in [1,2)  arc about (-hx, 0), angle 90deg -> 270deg
 *   t in [2,3)  -Z straight, x goes -hx -> +hx
 *   t in [3,4)  arc about (+hx, 0), angle 270deg -> 450deg
 *
 * Because t does not depend on the row radius, a section defined by a t-range
 * is a true radial wedge through every row. That is what keeps seat IDs stable.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const HALF_PI = Math.PI / 2;

/** Point and outward normal on the capsule of radius R at parameter t. */
export function pathPoint(t, R, hx, out = {}) {
  t = ((t % 4) + 4) % 4;
  if (t < 1) {
    out.x = hx - 2 * hx * t;
    out.z = R;
    out.nx = 0;
    out.nz = 1;
  } else if (t < 2) {
    const a = HALF_PI + Math.PI * (t - 1);
    out.nx = Math.cos(a);
    out.nz = Math.sin(a);
    out.x = -hx + R * out.nx;
    out.z = R * out.nz;
  } else if (t < 3) {
    out.x = -hx + 2 * hx * (t - 2);
    out.z = -R;
    out.nx = 0;
    out.nz = -1;
  } else {
    const a = 3 * HALF_PI + Math.PI * (t - 3);
    out.nx = Math.cos(a);
    out.nz = Math.sin(a);
    out.x = hx + R * out.nx;
    out.z = R * out.nz;
  }
  return out;
}

/** Is this stretch of t a straight (true) or an arc (false)? */
export function isStraight(t) {
  const u = ((t % 4) + 4) % 4;
  return u < 1 || (u >= 2 && u < 3);
}

/** Length in metres of one unit of t at radius R. */
export function metresPerT(t, R, hx) {
  return isStraight(t) ? 2 * hx : Math.PI * R;
}

/* ------------------------------------------------------------------ */
/* Seat geometry                                                       */
/* ------------------------------------------------------------------ */

/** One stadium seat: a pad and a backrest. Faces +Z. ~24 triangles. */
export function makeSeatGeometry() {
  const pad = new THREE.BoxGeometry(0.44, 0.07, 0.4);
  pad.translate(0, 0.42, 0.04);
  const back = new THREE.BoxGeometry(0.44, 0.42, 0.06);
  back.translate(0, 0.63, -0.17);
  const g = mergeGeometries([pad, back], false);
  pad.dispose();
  back.dispose();
  return g;
}

/* ------------------------------------------------------------------ */
/* Mosaic — letters spelled out with white seats, like the real stands  */
/* ------------------------------------------------------------------ */

function makeMosaicMask(text) {
  const h = 256;
  const cv = document.createElement('canvas');
  const probe = cv.getContext('2d', { willReadFrequently: true });
  const size = h * 0.86;
  probe.font = `900 ${size}px Arial Black, Arial, sans-serif`;
  // largeur naturelle du mot : c'est elle qui donne la proportion reelle
  const natural = Math.ceil(probe.measureText(text).width) + 16;

  cv.width = natural;
  cv.height = h;
  const ctx = cv.getContext('2d', { willReadFrequently: true });
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, natural, h);
  ctx.fillStyle = '#fff';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `900 ${size}px Arial Black, Arial, sans-serif`;
  ctx.fillText(text, natural / 2, h / 2 + size * 0.03);

  const data = ctx.getImageData(0, 0, natural, h).data;
  return { data, w: natural, h, aspect: natural / h };
}

function sampleMask(mask, u, v) {
  if (!mask) return false;
  if (u < 0 || u > 1) return false;
  const x = Math.min(mask.w - 1, Math.max(0, Math.round(u * (mask.w - 1))));
  // v = 0 au premier rang (bas de la tribune) -> bas du canvas
  const y = Math.min(mask.h - 1, Math.max(0, Math.round((1 - v) * (mask.h - 1))));
  return mask.data[(y * mask.w + x) * 4] > 127;
}

/* ------------------------------------------------------------------ */
/* Deterministic demo inventory                                        */
/* ------------------------------------------------------------------ */

function hash01(n) {
  n = n | 0;
  n = (n ^ 61) ^ (n >>> 16);
  n = (n + (n << 3)) | 0;
  n = n ^ (n >>> 4);
  n = Math.imul(n, 0x27d4eb2d);
  n = n ^ (n >>> 15);
  return (n >>> 0) / 4294967296;
}

/* ------------------------------------------------------------------ */
/* Seat registry                                                       */
/* ------------------------------------------------------------------ */

/**
 * Build every seat in the venue.
 * Returns { seats, sections, bounds } where a seat is a plain data record —
 * the same record the ticketing backend would store.
 */
export function buildSeatRegistry(venue) {
  const { spineHalfLength: hx, innerRadius, seatWidth, rowDepth, rowRise } = venue.bowl;
  const aisleWidth = venue.bowl.aisleWidth ?? 1.5;

  const seats = [];
  const sections = [];
  const p = {};
  let maxRadius = 0;

  for (const stand of venue.stands) {
    const mask = stand.mosaic ? makeMosaicMask(stand.mosaic.text) : null;
    const standSpan = stand.t1 - stand.t0;
    const standTopRadius =
      innerRadius + (stand.rows - 1) * rowDepth + (stand.tierBreak ? stand.tierBreak.gapM : 0);
    maxRadius = Math.max(maxRadius, standTopRadius);

    /* Les lettres doivent garder leur proportion : on calcule la fenetre
       horizontale qu'elles occupent sur la tribune, au lieu de les etirer
       sur toute sa largeur. */
    const aisleRadius = innerRadius + ((stand.rows - 1) * rowDepth) / 2;
    let uLo = 0, uHi = 1;
    if (mask) {
      const midR = innerRadius + ((stand.rows - 1) * rowDepth) / 2;
      const standWidthM = metresPerT(stand.t0, midR, hx) * standSpan;
      const rake = Math.hypot(rowDepth, rowRise);
      const bandM =
        (stand.mosaic.rowTo - stand.mosaic.rowFrom) * (stand.rows - 1) * rake;
      const wantM = bandM * mask.aspect;
      const half = Math.min(0.46, wantM / standWidthM / 2);
      uLo = 0.5 - half;
      uHi = 0.5 + half;
    }

    for (let s = 0; s < stand.sections; s++) {
      const number = stand.sectionPrefix * 100 + (s + 1);
      const rawT0 = stand.t0 + (standSpan * s) / stand.sections;
      const rawT1 = stand.t0 + (standSpan * (s + 1)) / stand.sections;
      // l'allee a une largeur FIXE (un escalier) et non une fraction du
      // secteur : les gradins restent colles les uns aux autres
      const gap = aisleWidth / 2 / metresPerT(rawT0, aisleRadius, hx);
      const st0 = rawT0 + gap;
      const st1 = rawT1 - gap;

      const isCentre = s === (stand.sections - 1) / 2;
      const price = isCentre && stand.centerPrice ? stand.centerPrice : stand.price;

      /** bandes de rangs (presse / VIP / premium) — voir venues/oujda.js */
      const zoneFor = (row1) =>
        stand.zones
          ? stand.zones.find(
              (z) =>
                row1 >= z.from &&
                row1 <= z.to &&
                (!z.sections || z.sections.includes(s + 1))
            )
          : null;

      const section = {
        id: `${stand.id}-${number}`,
        number,
        standId: stand.id,
        standName: stand.name,
        standNameAr: stand.nameAr,
        covered: stand.covered,
        price,
        t0: st0,
        t1: st1,
        tMid: (st0 + st1) / 2,
        rows: stand.rows,
        firstRowHeight: stand.firstRowHeight,
        innerRadius,
        topRadius: standTopRadius,
        seatCount: 0,
        availableCount: 0,
        priceMin: Infinity,
        priceMax: 0,
        zones: stand.zones ? stand.zones.map((z) => z.name) : null,
        firstSeatIndex: seats.length,
        anchor: new THREE.Vector3(),
      };

      /** coursive horizontale : les rangs du haut reculent et montent */
      const brk = stand.tierBreak;

      for (let row = 0; row < stand.rows; row++) {
        const up = !!(brk && row + 1 > brk.afterRow);
        const radius = innerRadius + row * rowDepth + (up ? brk.gapM : 0);
        const y = stand.firstRowHeight + row * rowRise + (up ? brk.riseM : 0);
        const metres = metresPerT(st0, radius, hx) * (st1 - st0);
        const count = Math.max(1, Math.floor(metres / seatWidth));
        const vNorm = stand.rows > 1 ? row / (stand.rows - 1) : 0;
        const zone = zoneFor(row + 1);
        const rowPrice = zone && zone.price != null ? zone.price : price;
        const rowColor = zone && zone.color != null ? zone.color : stand.color;

        for (let i = 0; i < count; i++) {
          const t = st0 + ((st1 - st0) * (i + 0.5)) / count;

          // trouee du tunnel des joueurs, au centre de la tribune
          if (stand.tunnel && row < stand.tunnel.rows) {
            const halfT = stand.tunnel.widthM / 2 / metresPerT(t, radius, hx);
            const tc = (stand.t0 + stand.t1) / 2;
            if (Math.abs(t - tc) < halfT) continue;
          }

          pathPoint(t, radius, hx, p);

          // mosaic lookup uses coordinates across the whole stand, not the section
          let white = false;
          if (mask) {
            const { rowFrom, rowTo } = stand.mosaic;
            if (vNorm >= rowFrom && vNorm <= rowTo) {
              const uStand = (t - stand.t0) / standSpan;
              const vIn = (vNorm - rowFrom) / (rowTo - rowFrom);
              white = sampleMask(mask, (uStand - uLo) / (uHi - uLo), vIn);
            }
          }

          const roofFront = venue.roof ? venue.roof.frontOffset : 0;
          const covered = !!stand.covered && radius >= innerRadius + roofFront;

          const index = seats.length;
          const sold = hash01(index) < venue.soldRatio;

          seats.push({
            index,
            sectionId: section.id,
            sectionNumber: number,
            standId: stand.id,
            standName: stand.name,
            row: row + 1,
            seat: i + 1,
            price: rowPrice,
            zone: zone ? zone.id : null,
            zoneName: zone ? zone.name : null,
            padded: !!(zone && zone.padded),
            desk: !!(zone && zone.desk),
            sold,
            covered,
            white,
            /** couleur finale du siège : lettre « OUJDA » en noir, sinon la zone */
            tint: white ? (stand.mosaic.color ?? 0x16191c) : rowColor,
            x: p.x,
            y,
            z: p.z,
            nx: p.nx,
            nz: p.nz,
            // seated eye level above the step surface
            eyeY: y + 1.15,
          });

          section.seatCount++;
          if (!sold) section.availableCount++;
          if (rowPrice < section.priceMin) section.priceMin = rowPrice;
          if (rowPrice > section.priceMax) section.priceMax = rowPrice;
        }
      }

      // a point just behind and above the top row, used for the section camera
      const midRadius = innerRadius + (stand.rows - 1) * rowDepth;
      pathPoint(section.tMid, midRadius, hx, p);
      section.anchor.set(p.x, stand.firstRowHeight + (stand.rows - 1) * rowRise, p.z);
      section.normal = new THREE.Vector3(p.nx, 0, p.nz);

      // geometric centre of the block of seats, used to frame the section shot
      const halfRadius = innerRadius + ((stand.rows - 1) * rowDepth) / 2;
      pathPoint(section.tMid, halfRadius, hx, p);
      section.centre = new THREE.Vector3(
        p.x,
        stand.firstRowHeight + ((stand.rows - 1) * rowRise) / 2,
        p.z
      );
      // how wide and deep the block is, so the camera can frame it
      section.widthM = metresPerT(st0, halfRadius, hx) * (st1 - st0);
      section.depthM =
        (stand.rows - 1) * rowDepth + (stand.tierBreak ? stand.tierBreak.gapM : 0);
      // le prix affiché pour un secteur est le moins cher qu'on y trouve
      if (Number.isFinite(section.priceMin)) section.price = section.priceMin;

      sections.push(section);
    }
  }

  return { seats, sections, maxRadius, hx };
}

/* ------------------------------------------------------------------ */
/* Ribbons and shapes built on the same capsule path                    */
/* ------------------------------------------------------------------ */

/** A flat closed ring following the capsule, from radius r0 to r1, at height y. */
export function capsuleRibbon(hx, r0, r1, y, steps = 420) {
  const pos = [];
  const idx = [];
  const uv = [];
  const a = {};
  const b = {};
  for (let i = 0; i <= steps; i++) {
    const t = (i / steps) * 4;
    pathPoint(t, r0, hx, a);
    pathPoint(t, r1, hx, b);
    pos.push(a.x, y, a.z, b.x, y, b.z);
    uv.push(i / steps, 0, i / steps, 1);
    if (i < steps) {
      const k = i * 2;
      idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** A vertical wall following the capsule at radius r, from y0 to y1. */
export function capsuleWall(hx, r, y0, y1, steps = 420) {
  const pos = [];
  const idx = [];
  const p = {};
  for (let i = 0; i <= steps; i++) {
    const t = (i / steps) * 4;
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

/** The raked concrete slab a stand's seats sit on. */
export function standSlab(hx, t0, t1, r0, r1, y0, y1, steps = 80) {
  const pos = [];
  const idx = [];
  const a = {};
  const b = {};
  for (let i = 0; i <= steps; i++) {
    const t = t0 + ((t1 - t0) * i) / steps;
    pathPoint(t, r0, hx, a);
    pathPoint(t, r1, hx, b);
    pos.push(a.x, y0, a.z, b.x, y1, b.z);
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

/** THREE.Shape of the capsule outline, for the track surface. */
export function capsuleShape(hx, r) {
  const s = new THREE.Shape();
  s.moveTo(hx, r);
  s.lineTo(-hx, r);
  s.absarc(-hx, 0, r, HALF_PI, 3 * HALF_PI, false);
  s.lineTo(hx, -r);
  s.absarc(hx, 0, r, 3 * HALF_PI, 5 * HALF_PI, false);
  return s;
}
