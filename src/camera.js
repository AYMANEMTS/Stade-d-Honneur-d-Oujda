/**
 * VIEW CONTROLLER
 * Three states — overview, section, seat — and interruptible flights between
 * them. The flight path is a raised quadratic curve so the camera arcs over the
 * roof and the floodlight masts instead of cutting through them.
 *
 * Rule carried over from the brief: the lens never changes. Every seat view is
 * rendered at the same field of view, so two seats can be compared honestly.
 */
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';

export const FOV = 52;
const DEG = Math.PI / 180;

const easeInOut = (x) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);

export class ViewController {
  constructor(camera, dom) {
    this.camera = camera;
    this.dom = dom;
    this.mode = 'overview';

    this.orbit = new OrbitControls(camera, dom);
    this.orbit.enableDamping = true;
    this.orbit.dampingFactor = 0.07;
    this.orbit.minDistance = 40;
    this.orbit.maxDistance = 420;
    this.orbit.maxPolarAngle = 88 * DEG;
    this.orbit.minPolarAngle = 8 * DEG;
    this.orbit.autoRotate = false;
    this.orbit.autoRotateSpeed = 0.22;
    this.orbit.addEventListener('start', () => {
      this.orbit.autoRotate = false;
      this.sway = null;
    });
    this.sway = null;

    this.tween = null;
    this._tmpA = new THREE.Vector3();
    this._tmpB = new THREE.Vector3();

    // seat look state
    this.seat = null;
    this.baseYaw = 0;
    this.yaw = 0;
    this.pitch = 0;
    this.targetYaw = 0;
    this.targetPitch = 0;
    this._dragging = false;
    this._lastX = 0;
    this._lastY = 0;

    this._bindSeatLook();
  }

  _bindSeatLook() {
    const down = (e) => {
      if (this.mode !== 'seat') return;
      this._dragging = true;
      this._lastX = e.clientX;
      this._lastY = e.clientY;
      this.dom.setPointerCapture?.(e.pointerId);
      this.dom.style.cursor = 'grabbing';
    };
    const move = (e) => {
      if (!this._dragging || this.mode !== 'seat') return;
      const dx = e.clientX - this._lastX;
      const dy = e.clientY - this._lastY;
      this._lastX = e.clientX;
      this._lastY = e.clientY;
      this.targetYaw = THREE.MathUtils.clamp(this.targetYaw - dx * 0.22 * DEG * 1.6, -80 * DEG, 80 * DEG);
      this.targetPitch = THREE.MathUtils.clamp(this.targetPitch - dy * 0.22 * DEG * 1.6, -38 * DEG, 26 * DEG);
    };
    const up = (e) => {
      this._dragging = false;
      this.dom.releasePointerCapture?.(e.pointerId);
      this.dom.style.cursor = '';
    };
    this.dom.addEventListener('pointerdown', down);
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);

    window.addEventListener('keydown', (e) => {
      if (this.mode !== 'seat') return;
      const step = 6 * DEG;
      if (e.key === 'ArrowLeft') this.targetYaw = THREE.MathUtils.clamp(this.targetYaw + step, -80 * DEG, 80 * DEG);
      if (e.key === 'ArrowRight') this.targetYaw = THREE.MathUtils.clamp(this.targetYaw - step, -80 * DEG, 80 * DEG);
      if (e.key === 'ArrowUp') this.targetPitch = THREE.MathUtils.clamp(this.targetPitch + step, -38 * DEG, 26 * DEG);
      if (e.key === 'ArrowDown') this.targetPitch = THREE.MathUtils.clamp(this.targetPitch - step, -38 * DEG, 26 * DEG);
    });
  }

  get orbitTarget() {
    return this.orbit.target;
  }

  /** Interruptible flight. Starts from wherever the camera is right now. */
  flyTo(position, target, duration = 1.5, lift = 0.35, onDone = null) {
    const from = this.camera.position.clone();
    const fromT = this.orbit.target.clone();
    const mid = from.clone().add(position).multiplyScalar(0.5);
    const span = from.distanceTo(position);
    mid.y = Math.max(from.y, position.y) + span * lift;

    this.orbit.enabled = false;
    this.orbit.autoRotate = false;
    this.tween = { from, fromT, to: position.clone(), toT: target.clone(), mid, t: 0, duration, onDone };
  }

  skipFlight() {
    if (!this.tween) return;
    this.tween.t = this.tween.duration;
  }

  /** the drone angle of the club's aerial photo: over the corner of the
   *  Laterale and Virage Sud, the covered Tribune d'Honneur on the left */
  overviewPose(radius) {
    return {
      pos: new THREE.Vector3(radius * 1.05, radius * 0.92, -radius * 1.15),
      target: new THREE.Vector3(-4, 0, 6),
    };
  }

  _overviewDone() {
    this.orbit.enabled = true;
    this.orbit.minDistance = 90;
    this.orbit.maxDistance = 520;
    // no idle spin: a still camera gets the supersampled sharp frame
    this.orbit.autoRotate = false;
  }

  toOverview(radius) {
    this.mode = 'overview';
    this.seat = null;
    this.sway = null;
    const { pos, target } = this.overviewPose(radius);
    this.flyTo(pos, target, 2.1, 0.25, () => this._overviewDone());
  }

  /**
   * Opening shot, like a broadcast drone: start far out and high over the
   * city, spiral down around the bowl and settle on the overview angle.
   * Any click, drag or the space bar ends it straight away.
   */
  intro(radius, duration = 7.5) {
    this.mode = 'overview';
    this.seat = null;
    const { pos, target } = this.overviewPose(radius);
    const endA = Math.atan2(pos.z - target.z, pos.x - target.x);
    const endR = Math.hypot(pos.x - target.x, pos.z - target.z);
    this.orbit.enabled = false;
    this.orbit.autoRotate = false;
    const stop = () => { if (this.tween && this.tween.spiral) this.skipFlight(); };
    this.tween = {
      spiral: true, t: 0, duration, target: target.clone(),
      a0: endA + 200 * DEG, a1: endA,
      r0: endR * 3.4, r1: endR,
      h0: pos.y * 3.1, h1: pos.y,
      onDone: () => {
        this.dom.removeEventListener('pointerdown', stop);
        this._overviewDone();
      },
    };
    this.dom.addEventListener('pointerdown', stop);
  }

  /** Look at one section from outside and above it. */
  toSection(section) {
    this.mode = 'section';
    this.seat = null;
    const n = section.normal;
    const c = section.centre;
    // pull back far enough for the whole block to fit the fixed lens
    const extent = Math.max(section.widthM / this.camera.aspect, section.depthM * 1.15, 16);
    const dist = (extent * 0.62) / Math.tan((FOV * DEG) / 2) + 5;
    const a = 26 * DEG;
    // stand inside the bowl, over the track, and look back at the seats:
    // the same framing the reference uses, and the mosaic reads the right way
    const pos = new THREE.Vector3(
      c.x - n.x * dist * Math.cos(a),
      c.y + dist * Math.sin(a),
      c.z - n.z * dist * Math.cos(a)
    );
    const look = c.clone();
    this.sway = null;
    this.flyTo(pos, look, 2.0, 0.3, () => {
      this.orbit.enabled = true;
      this.orbit.minDistance = 18;
      this.orbit.maxDistance = 140;
      this.orbit.autoRotate = false;
      // a slow left-right drift around the block, like the video's camera,
      // until the user grabs the view
      this.sway = { t: 0, last: 0 };
    });
  }

  /** Sit down in a seat: eye height, facing the pitch, fixed lens. */
  toSeat(seat) {
    this.mode = 'seat';
    this.seat = seat;
    const eye = new THREE.Vector3(seat.x, seat.eyeY, seat.z);
    // face the centre of the pitch
    const dir = new THREE.Vector3(-seat.x, 0, -seat.z).normalize();
    this.baseYaw = Math.atan2(dir.x, dir.z);
    this.targetYaw = 0;
    this.targetPitch = -6 * DEG;
    this.yaw = 0;
    this.pitch = -6 * DEG;

    const look = eye.clone().add(dir.clone().multiplyScalar(30));
    look.y = seat.eyeY - 3;
    this.sway = null;
    this.flyTo(eye, look, 2.0, 0.22, () => {
      this.orbit.enabled = false;
    });
  }

  update(dt) {
    if (this.tween && this.tween.spiral) {
      const tw = this.tween;
      tw.t = Math.min(tw.duration, tw.t + dt);
      const u = tw.t / tw.duration;
      // fast start, long gentle landing
      const k = 1 - Math.pow(1 - u, 3);
      const a = tw.a0 + (tw.a1 - tw.a0) * k;
      const r = tw.r0 + (tw.r1 - tw.r0) * k;
      const h = tw.h0 + (tw.h1 - tw.h0) * easeInOut(u);
      this.camera.position.set(tw.target.x + Math.cos(a) * r, h, tw.target.z + Math.sin(a) * r);
      this.orbit.target.copy(tw.target);
      this.camera.lookAt(tw.target);
      if (tw.t >= tw.duration) {
        const done = tw.onDone;
        this.tween = null;
        done && done();
      }
      return;
    }
    if (this.tween) {
      const tw = this.tween;
      tw.t = Math.min(tw.duration, tw.t + dt);
      const k = easeInOut(tw.t / tw.duration);
      // quadratic bezier through the raised midpoint
      const a = this._tmpA.copy(tw.from).lerp(tw.mid, k);
      const b = this._tmpB.copy(tw.mid).lerp(tw.to, k);
      this.camera.position.copy(a.lerp(b, k));
      this.orbit.target.copy(tw.fromT).lerp(tw.toT, k);
      this.camera.lookAt(this.orbit.target);
      if (tw.t >= tw.duration) {
        const done = tw.onDone;
        this.tween = null;
        done && done();
      }
      return;
    }

    if (this.mode === 'seat' && this.seat) {
      this.yaw += (this.targetYaw - this.yaw) * Math.min(1, dt * 9);
      this.pitch += (this.targetPitch - this.pitch) * Math.min(1, dt * 9);
      const y = this.baseYaw + this.yaw;
      const dir = new THREE.Vector3(
        Math.sin(y) * Math.cos(this.pitch),
        Math.sin(this.pitch),
        Math.cos(y) * Math.cos(this.pitch)
      );
      this.camera.position.set(this.seat.x, this.seat.eyeY, this.seat.z);
      this.camera.lookAt(this.camera.position.clone().add(dir));
      return;
    }

    if (this.sway && this.mode === 'section') {
      // +-10 degrees around the section, one swing every ~25 s
      const s = this.sway;
      s.t += dt;
      const ang = 10 * DEG * Math.sin(s.t * 0.25) * Math.min(1, s.t / 3);
      const d = ang - s.last;
      s.last = ang;
      const off = this._tmpA.copy(this.camera.position).sub(this.orbit.target);
      off.applyAxisAngle(THREE.Object3D.DEFAULT_UP, d);
      this.camera.position.copy(this.orbit.target).add(off);
    }

    if (this.orbit.enabled) this.orbit.update();
  }
}
