import * as THREE from 'three';
import { FLOOR_Y, UPPER_Y } from './world.js';

function canvasTexture(w, h, draw) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'); draw(g, w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; return t;
}

function makeGownTexture() {
  return canvasTexture(512, 512, (g, w, h) => {
    const base = g.createLinearGradient(0, 0, 0, h);
    base.addColorStop(0, '#cfc8b9'); base.addColorStop(0.45, '#dcd6c8'); base.addColorStop(0.8, '#b8b0a0'); base.addColorStop(1, '#6e665a');
    g.fillStyle = base; g.fillRect(0, 0, w, h);
    // vertical folds and grime
    for (let x = 0; x < w; x += 18) {
      const a = 0.05 + Math.random() * 0.11;
      const gr = g.createLinearGradient(x, 0, x + 18, 0);
      gr.addColorStop(0, 'rgba(30,26,22,0)'); gr.addColorStop(0.45, `rgba(35,30,25,${a})`); gr.addColorStop(1, 'rgba(30,26,22,0)');
      g.fillStyle = gr; g.fillRect(x, 0, 18, h);
    }
    for (let i = 0; i < 90; i++) {
      g.fillStyle = `rgba(${40 + Math.random() * 30 | 0},${30 + Math.random() * 24 | 0},${20 + Math.random() * 16 | 0},${0.04 + Math.random() * 0.12})`;
      const x = Math.random() * w, y = h * 0.45 + Math.random() * h * 0.55, r = 8 + Math.random() * 38;
      g.beginPath(); g.ellipse(x, y, r * 0.55, r, Math.random(), 0, Math.PI * 2); g.fill();
    }
    // old dark stains / blood near the hem
    for (let i = 0; i < 12; i++) {
      const x = 30 + Math.random() * (w - 60), y = h - 20 - Math.random() * 120, r = 10 + Math.random() * 26;
      const rg = g.createRadialGradient(x, y, 0, x, y, r); rg.addColorStop(0, 'rgba(68,16,12,0.5)'); rg.addColorStop(0.55, 'rgba(54,14,11,0.3)'); rg.addColorStop(1, 'rgba(40,20,16,0)');
      g.fillStyle = rg; g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill();
    }
    // frayed hem
    for (let i = 0; i < 60; i++) { g.fillStyle = 'rgba(22,18,15,0.25)'; g.fillRect(Math.random() * w, h - Math.random() * 16, 1 + Math.random() * 3, 4 + Math.random() * 16); }
  });
}

function buildGrannyModel(gownTex, faceTex, hairTex) {
  const root = new THREE.Group(); root.name = 'GrannyCharacter';
  const body = new THREE.Group(); body.name = 'GrannyBody'; root.add(body);

  const gownMat = new THREE.MeshStandardMaterial({ map: gownTex, color: 0x7f786c, roughness: 0.96, metalness: 0 });
  const sleeveMat = new THREE.MeshStandardMaterial({ map: gownTex, color: 0x756e63, roughness: 0.97 });
  gownTex.repeat.set(2, 1);
  const skinMat = new THREE.MeshStandardMaterial({ color: 0x9c8975, roughness: 0.9, metalness: 0 });
  const skinDarkMat = new THREE.MeshStandardMaterial({ color: 0x756555, roughness: 0.93 });
  const hairMat = new THREE.MeshStandardMaterial({ color: 0x77726b, roughness: 0.97 });
  const strandMat = new THREE.MeshStandardMaterial({ color: 0x8f8980, roughness: 0.95, side: THREE.DoubleSide });
  const batMat = new THREE.MeshStandardMaterial({ color: 0x4b2d17, roughness: 0.74, metalness: 0.02 });
  const bloodMat = new THREE.MeshStandardMaterial({ color: 0x3b0b09, roughness: 0.55, metalness: 0.05 });
  const blackMat = new THREE.MeshStandardMaterial({ color: 0x050505, roughness: 0.9 });

  // ---------------------------- gown / body ---------------------------------
  const profile = [
    new THREE.Vector2(0.005, 0.02), new THREE.Vector2(0.32, 0.015), new THREE.Vector2(0.395, 0.08), new THREE.Vector2(0.385, 0.28),
    new THREE.Vector2(0.345, 0.58), new THREE.Vector2(0.30, 0.86), new THREE.Vector2(0.265, 1.06), new THREE.Vector2(0.285, 1.22),
    new THREE.Vector2(0.245, 1.31), new THREE.Vector2(0.13, 1.375), new THREE.Vector2(0.085, 1.43),
  ];
  const gownGeo = new THREE.LatheGeometry(profile, 40);
  gownGeo.scale(1, 1, 0.72);
  const gp = gownGeo.attributes.position;
  for (let i = 0; i < gp.count; i++) {
    const x = gp.getX(i), y = gp.getY(i), z = gp.getZ(i); const ang = Math.atan2(z, x); const r = Math.hypot(x, z);
    const fold = 1 + 0.052 * Math.sin(ang * 9 + y * 2.6) + 0.026 * Math.sin(ang * 17 - y * 3.1) + 0.016 * Math.sin(ang * 4 + y * 4.2);
    // flattened, ragged hem
    const scale = y < 0.12 ? fold + 0.02 * Math.sin(ang * 13) : fold;
    gp.setX(i, Math.cos(ang) * r * scale); gp.setZ(i, Math.sin(ang) * r * scale * 1.0);
    if (y > 0.2 && y < 1.2) gp.setX(i, x * 1.0);
  }
  gownGeo.computeVertexNormals();
  const gown = new THREE.Mesh(gownGeo, gownMat); gown.name = 'Gown'; body.add(gown);

  // tattered hem strips
  for (let i = 0; i < 14; i++) {
    const a = (i / 14) * Math.PI * 2 + 0.2; const len = 0.12 + (i % 3) * 0.05;
    const strip = new THREE.Mesh(new THREE.ConeGeometry(0.045, len, 4), new THREE.MeshStandardMaterial({ color: 0x8e8779, roughness: 0.98 }));
    strip.position.set(Math.sin(a) * 0.385, 0.025, Math.cos(a) * 0.28); strip.rotation.x = Math.PI + Math.sin(i) * 0.15; strip.rotation.z = Math.cos(a) * 0.2; body.add(strip);
  }

  // neck
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.08, 0.16, 12), skinDarkMat); neck.position.set(0, 1.43, 0.01); body.add(neck);

  // dark ragged collar
  const collar = new THREE.Mesh(new THREE.TorusGeometry(0.115, 0.026, 8, 22), new THREE.MeshStandardMaterial({ color: 0x4e4941, roughness: 0.96 })); collar.rotation.x = Math.PI / 2; collar.position.set(0, 1.36, 0.015); collar.scale.set(1, 0.82, 1); body.add(collar);

  // ------------------------------- head -------------------------------------
  const head = new THREE.Group(); head.position.set(0, 1.565, 0.045); body.add(head);
  const skull = new THREE.Mesh(new THREE.SphereGeometry(0.13, 26, 20), skinMat); skull.scale.set(0.89, 1.07, 0.9); head.add(skull);
  // face decal from the supplied character texture, lifted just off the skull
  const faceMat = new THREE.MeshStandardMaterial({ map: faceTex, transparent: true, alphaTest: 0.08, roughness: 0.9, metalness: 0, color: 0xd8c8b4, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4, depthWrite: false });
  const face = new THREE.Mesh(new THREE.PlaneGeometry(0.225, 0.285), faceMat); face.position.set(0, -0.005, 0.134); face.renderOrder = 3; head.add(face);
  // glowing pin-prick eyes in the sockets
  const eyeMat = new THREE.MeshBasicMaterial({ color: 0xffe9c2, toneMapped: false });
  const eyeL = new THREE.Mesh(new THREE.SphereGeometry(0.008, 8, 6), eyeMat); eyeL.position.set(-0.037, 0.018, 0.143); head.add(eyeL);
  const eyeR = new THREE.Mesh(new THREE.SphereGeometry(0.008, 8, 6), eyeMat); eyeR.position.set(0.037, 0.018, 0.143); head.add(eyeR);

  // hair: grey cap, low bun, and lank strands hanging down at the sides and back
  const cap = new THREE.Mesh(new THREE.SphereGeometry(0.139, 20, 16), hairMat); cap.position.set(0, 0.035, -0.038); cap.scale.set(0.98, 1.02, 0.92); head.add(cap);
  const bun = new THREE.Mesh(new THREE.SphereGeometry(0.074, 12, 10), hairMat); bun.position.set(0.02, 0.11, -0.115); bun.scale.set(1.15, 0.9, 0.95); head.add(bun);
  // side and back locks hang toward the shoulders (tips down, never across the face)
  const lockGeo = new THREE.ConeGeometry(0.022, 1, 5);
  for (let i = 0; i < 13; i++) {
    const a = (i / 13) * Math.PI * 2;
    const sx = Math.sin(a), cz = Math.cos(a);
    if (cz > 0.2 && Math.abs(sx) < 0.72) continue; // keep the face clear
    const h = 0.2 + (i % 3) * 0.05;
    const lock = new THREE.Mesh(lockGeo, strandMat);
    lock.scale.set(1, h, 0.7);
    lock.position.set(sx * 0.126, -h * 0.42 + 0.06, cz * 0.108 - 0.02);
    lock.rotation.x = Math.PI + cz * 0.16; lock.rotation.z = -sx * 0.16;
    head.add(lock);
  }
  // two wispy locks at the temples
  for (const sx of [-1, 1]) {
    const lock = new THREE.Mesh(lockGeo, strandMat); lock.scale.set(0.8, 0.2, 0.6);
    lock.position.set(sx * 0.122, -0.005, 0.062); lock.rotation.x = Math.PI + 0.1; lock.rotation.z = -sx * 0.12; head.add(lock);
  }
  // ear nubs
  for (const sx of [-1, 1]) { const ear = new THREE.Mesh(new THREE.SphereGeometry(0.032, 8, 6), skinDarkMat); ear.scale.set(0.55, 1, 0.8); ear.position.set(sx * 0.12, 0.0, 0.01); head.add(ear); }

  // -------------------------------- arms ------------------------------------
  const makeArm = (side) => {
    const arm = new THREE.Group(); arm.name = side < 0 ? 'ArmL' : 'ArmR';
    arm.position.set(side * 0.255, 1.265, 0.005);
    const upper = new THREE.Mesh(new THREE.CapsuleGeometry(0.052, 0.25, 6, 10), sleeveMat); upper.position.y = -0.155; arm.add(upper);
    // torn sleeve cuff
    const cuff = new THREE.Mesh(new THREE.CylinderGeometry(0.072, 0.058, 0.07, 10), sleeveMat); cuff.position.y = -0.29; arm.add(cuff);
    const fore = new THREE.Group(); fore.position.y = -0.305; arm.add(fore);
    const foreMesh = new THREE.Mesh(new THREE.CapsuleGeometry(0.035, 0.25, 6, 10), skinMat); foreMesh.position.y = -0.14; fore.add(foreMesh);
    const hand = new THREE.Group(); hand.position.y = -0.3; fore.add(hand);
    const palm = new THREE.Mesh(new THREE.SphereGeometry(0.05, 12, 10), skinMat); palm.scale.set(0.72, 1.02, 0.52); hand.add(palm);
    for (let f = 0; f < 4; f++) {
      const finger = new THREE.Mesh(new THREE.CapsuleGeometry(0.012, 0.085 + (f === 1 || f === 2 ? 0.02 : 0), 4, 6), skinMat);
      finger.position.set(-0.031 + f * 0.021, -0.075, 0.004 + (f - 1.5) * 0.004); finger.rotation.x = -0.22 - (f % 2) * 0.08; finger.rotation.z = (f - 1.5) * 0.1; hand.add(finger);
      const nail = new THREE.Mesh(new THREE.ConeGeometry(0.009, 0.035, 5), new THREE.MeshStandardMaterial({ color: 0x3a3129, roughness: 0.8 })); nail.position.set(0, -0.07, 0.013); nail.rotation.x = Math.PI; finger.add(nail);
    }
    // thumb
    const thumb = new THREE.Mesh(new THREE.CapsuleGeometry(0.014, 0.06, 4, 6), skinMat); thumb.position.set(side * -0.045, -0.035, 0.02); thumb.rotation.z = side * 0.8; hand.add(thumb);
    body.add(arm);
    return { arm, fore, hand };
  };
  const left = makeArm(-1); const right = makeArm(1);

  // bat in her right hand, resting toward the floor
  const bat = new THREE.Group(); bat.name = 'Bat'; bat.position.set(0.0, -0.065, 0.035); bat.rotation.x = 0.08; bat.rotation.z = 0.08; right.hand.add(bat);
  const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.056, 0.72, 14, 1), batMat); barrel.position.y = -0.37; bat.add(barrel);
  const gripWrap = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.027, 0.17, 10), new THREE.MeshStandardMaterial({ color: 0x1d130c, roughness: 0.95 })); gripWrap.position.y = -0.085; bat.add(gripWrap);
  const knob = new THREE.Mesh(new THREE.SphereGeometry(0.034, 10, 8), batMat); knob.position.y = -0.005; bat.add(knob);
  for (const [sy, r] of [[-0.62, 0.05], [-0.48, 0.043], [-0.34, 0.035]]) {
    const smear = new THREE.Mesh(new THREE.SphereGeometry(r, 10, 8), bloodMat); smear.scale.set(0.95, 0.38, 0.95); smear.position.set(0.012, sy, 0.012); bat.add(smear);
  }

  // default pose
  left.arm.rotation.set(-0.16, 0, -0.14); left.fore.rotation.set(-0.3, 0.05, 0.0);
  right.arm.rotation.set(-0.38, 0, 0.16); right.fore.rotation.set(-0.62, -0.05, 0.0);
  head.rotation.set(0.12, 0, 0.02);
  body.rotation.x = 0.055;

  // faint red aura light, only when hunting
  const aura = new THREE.PointLight(0xff3b2a, 0, 5.5, 2); aura.position.set(0, 1.45, 0.25); root.add(aura);

  return { root, body, gown, head, armL: left.arm, foreL: left.fore, armR: right.arm, foreR: right.fore, handR: right.hand, bat, eyeMat, aura };
}

function lerpAngle(a, b, t) {
  let d = ((b - a + Math.PI) % (Math.PI * 2)) - Math.PI; if (d < -Math.PI) d += Math.PI * 2;
  return a + d * t;
}

export const DIFFICULTIES = {
  easy: { label: 'Easy', patrol: 1.65, investigate: 2.05, chase: 2.65, sight: 8.6, hearing: 0.72, search: 5.0, lost: 3.2 },
  normal: { label: 'Normal', patrol: 2.05, investigate: 2.5, chase: 3.05, sight: 10.6, hearing: 1.0, search: 6.5, lost: 4.0 },
  nightmare: { label: 'Nightmare', patrol: 2.4, investigate: 2.9, chase: 3.5, sight: 12.8, hearing: 1.3, search: 8.5, lost: 5.0 },
};

export class GrannyAI {
  constructor(scene, world, textures) {
    this.world = world; this.nav = world.nav;
    this.gownTex = makeGownTexture();
    this.m = buildGrannyModel(this.gownTex, textures.faceTex, textures.hairTex);
    this.group = this.m.root; this.group.visible = false; scene.add(this.group);
    this.pos = new THREE.Vector3(); this.angle = 0;
    this.state = 'patrol'; this.path = []; this.target = null; this.waypoints = []; this.wpIndex = 0;
    this.wait = 0; this.stateTimer = 0; this.lostTimer = 0; this.repathTimer = 0; this.searchTimer = 0; this.stuckTimer = 0; this.lastStuckPos = new THREE.Vector3();
    this.walkPhase = 0; this.moving = false; this.seen = false; this.wasSeen = false; this.stepDist = 0; this.attackCooldown = 0; this.chaseAmount = 0;
    this.armRRest = { x: -0.38, z: 0.16 }; this.headTwitch = 0; this.nextTwitch = 3;
    this.diff = DIFFICULTIES.normal;
  }

  reset(spawn, waypoints, difficultyKey, enemy = {}) {
    // Enemy multipliers come from the level: faster feet, sharper ears, farther sight.
    const base = DIFFICULTIES[difficultyKey] || DIFFICULTIES.normal;
    const sp = enemy.speed ?? 1, hr = enemy.hearing ?? 1, sg = enemy.sight ?? 1;
    this.diff = {
      ...base,
      patrol: base.patrol * sp, investigate: base.investigate * sp, chase: base.chase * sp,
      hearing: base.hearing * hr, sight: base.sight * sg,
    };
    // Waypoints carry their floor in .y (ground floor by default); Granny walks between floors on the stairs.
    this.waypoints = waypoints.map((w) => this.nav.nearest(w.x, w.z, w.y ?? FLOOR_Y));
    this.pos.copy(this.nav.nearest(spawn.x, spawn.z, FLOOR_Y)); this.pos.y = FLOOR_Y;
    this.angle = 0; this.path = []; this.target = null; this.state = 'patrol'; this.wpIndex = 0; this.wait = 0.8 + Math.random() * 0.8;
    this.stateTimer = 0; this.lostTimer = 0; this.repathTimer = 0; this.searchTimer = 0; this.stuckTimer = 0; this.attackCooldown = 0;
    this.seen = false; this.wasSeen = false; this.moving = false; this.chaseAmount = 0; this.chaseStart = false; this.stepDist = 0;
    this.group.visible = true; this.group.position.copy(this.pos); this.m.aura.intensity = 0;
    this.m.body.rotation.set(0.055, 0, 0); this.m.bat.rotation.set(0.08, 0, 0.08);
    this._pathTo(this.waypoints[this.wpIndex]);
  }

  _pathTo(target) {
    if (!target) { this.path = []; return; }
    this.path = this.nav.findPath(this.pos, target);
    this.target = target.clone(); this.repathTimer = 0;
  }

  // `footY` is the foot height of the sound (the player's floor). Distance is measured in 3D,
  // so a sound on the upper floor is fainter from below and the other way round.
  hear(position, radius, footY = FLOOR_Y) {
    if (this.state === 'chase') return;
    const d = Math.hypot(position.x - this.pos.x, footY - this.pos.y, position.z - this.pos.z);
    if (d > radius * this.diff.hearing) return;
    this.lastKnown = this.lastKnown || new THREE.Vector3(); this.lastKnown.set(position.x, footY, position.z);
    if (this.state !== 'investigate') { this.state = 'investigate'; this.path = []; this._pathTo(this.lastKnown); }
    else if (this.repathTimer <= 0) this._pathTo(this.lastKnown);
  }

  _forward() { return { x: Math.sin(this.angle), z: Math.cos(this.angle) }; }

  update(dt, time, player, cb) {
    if (!this.group.visible) return;
    const diff = this.diff, pos = this.pos;
    // ---------------- perception ----------------
    // She hunts on every floor now. Sight and reach use the real 3D distance between her
    // eyes and the player, so the floor and walls between them matter.
    const eye = _v1.set(pos.x, pos.y + 1.64, pos.z);
    const chest = _v2.set(player.pos.x, player.footY + 1.05, player.pos.z);
    const dx = player.pos.x - pos.x, dz = player.pos.z - pos.z; const hdist = Math.hypot(dx, dz);
    const dist = Math.hypot(hdist, player.footY - pos.y);
    let los = false;
    if (dist < 24) los = this.world.los(eye, chest, 0.25) || (player.crouching ? false : this.world.los(eye, _v3.set(player.pos.x, player.footY + 1.55, player.pos.z), 0.25));
    const fwd = this._forward(); const ndx = hdist > 0.001 ? dx / hdist : 0, ndz = hdist > 0.001 ? dz / hdist : 1;
    const dot = fwd.x * ndx + fwd.z * ndz;
    const sightRange = diff.sight * (player.crouching ? 0.6 : 1) * (player.flashlightOn ? 1.24 : 1) * (this.state === 'chase' ? 1.4 : 1);
    const fovDot = this.state === 'chase' ? -0.35 : this.state === 'patrol' ? 0.28 : 0.08;
    const seenNow = dist < sightRange && los && (hdist < 1.2 || dot > fovDot) && !player.hidden;
    this.seen = seenNow; this.chaseStart = false;
    if (seenNow) {
      this.lastKnown = this.lastKnown || new THREE.Vector3(); this.lastKnown.set(player.pos.x, player.footY, player.pos.z);
      this.lostTimer = 0;
      if (this.state !== 'chase') {
        this.state = 'chase'; this.path = []; this.repathTimer = 0; this.chaseStart = true; this.wait = 0;
        cb.onChaseStart && cb.onChaseStart(dist);
      }
    } else if (this.state === 'chase') {
      this.lostTimer += dt;
      if (this.lostTimer > diff.lost) { this.state = 'search'; this.stateTimer = diff.search; this.searchTimer = 0; this._pathTo(this.lastKnown || pos.clone()); cb.onLost && cb.onLost(); }
    }

    // ---------------- state logic ----------------
    let desiredSpeed = 0; let movingTarget = null;
    if (this.state === 'chase') {
      this.repathTimer -= dt;
      if (this.repathTimer <= 0) { this._pathTo(this.lastKnown || player.pos); this.repathTimer = 0.28; }
      desiredSpeed = diff.chase;
    } else if (this.state === 'investigate') {
      this.stateTimer += dt;
      if (!this.path.length) { this.state = 'search'; this.stateTimer = diff.search; this.searchTimer = 0; this.wait = 0; }
      desiredSpeed = diff.investigate;
    } else if (this.state === 'search') {
      this.stateTimer -= dt; this.searchTimer -= dt;
      if (this.stateTimer <= 0) { this.state = 'patrol'; this.wait = 0.5; this.wpIndex = (this.wpIndex + 1) % this.waypoints.length; this._pathTo(this.waypoints[this.wpIndex]); }
      else if (!this.path.length && this.searchTimer <= 0) {
        const base = this.lastKnown || pos; let pt = base;
        for (let i = 0; i < 4; i++) { const a = Math.random() * Math.PI * 2, r = 1.8 + Math.random() * 3.8; const cand = this.nav.nearest(base.x + Math.cos(a) * r, base.z + Math.sin(a) * r, base.y); if (Math.hypot(cand.x - pos.x, cand.z - pos.z, cand.y - pos.y) > 1.2) { pt = cand; break; } }
        this._pathTo(pt); this.searchTimer = 1.4; this.wait = 0;
      }
      desiredSpeed = diff.investigate * 0.88;
    } else {
      // patrol
      if (this.wait > 0) { this.wait -= dt; desiredSpeed = 0; }
      else {
        if (!this.path.length) {
          if (this.target && Math.hypot(this.target.x - pos.x, this.target.z - pos.z) < 0.55 && Math.abs(this.target.y - pos.y) < 1.2) {
            this.wpIndex = (this.wpIndex + 1) % this.waypoints.length; this.wait = 1.1 + Math.random() * 1.7;
            this._pathTo(this.waypoints[this.wpIndex]);
          } else if (!this.target) this._pathTo(this.waypoints[this.wpIndex]);
          else { this.wpIndex = (this.wpIndex + 1) % this.waypoints.length; this._pathTo(this.waypoints[this.wpIndex]); }
        }
        desiredSpeed = diff.patrol;
      }
    }

    // ---------------- follow path ----------------
    this.moving = false; let speed = 0;
    if (this.path.length && desiredSpeed > 0) {
      let wp = this.path[0]; let wx = wp.x - pos.x, wz = wp.z - pos.z; let wd = Math.hypot(wx, wz);
      // On the stairs a node counts as reached only when she is also at its height.
      const near = () => Math.hypot(wx, wz) < 0.22 && Math.abs(wp.y - pos.y) < 0.8;
      while (near() && this.path.length > 1) { this.path.shift(); wp = this.path[0]; wx = wp.x - pos.x; wz = wp.z - pos.z; wd = Math.hypot(wx, wz); }
      if (wd < 0.2 && Math.abs(wp.y - pos.y) < 0.8) { this.path.shift(); if (!this.path.length && (this.state === 'patrol' || this.state === 'investigate')) { /* arrival handled next tick */ } }
      if (this.path.length) {
        wp = this.path[0]; wx = wp.x - pos.x; wz = wp.z - pos.z; wd = Math.hypot(wx, wz);
        if (wd < 0.001) wd = 1;
        const step = Math.min(desiredSpeed * dt, wd);
        pos.x += (wx / wd) * step; pos.z += (wz / wd) * step; speed = desiredSpeed; this.moving = true;
        const desiredAngle = Math.atan2(wx, wz); this.angle = lerpAngle(this.angle, desiredAngle, 1 - Math.exp(-dt * (this.state === 'chase' ? 9 : 5.5)));
        this.stepDist += step;
      }
      // Follow the floor under her feet (this is what carries her up and down the stair treads).
      const targetY = wp.y ?? FLOOR_Y;
      const lo = Math.min(pos.y, targetY) - 0.9, hi = Math.max(pos.y, targetY) + 0.62;
      const fy = this.world.floorAt(pos.x, pos.z, hi, lo);
      if (fy !== null) pos.y += (fy - pos.y) * Math.min(1, dt * 14);
      else pos.y += (targetY - pos.y) * Math.min(1, dt * 8);
    }
    // keep her out of walls as a safety net
    if (this.world.isBlocked(pos.x, pos.z, 0.16, pos.y)) { const back = this.nav.nearest(pos.x, pos.z, pos.y); pos.x += (back.x - pos.x) * Math.min(1, dt * 6); pos.z += (back.z - pos.z) * Math.min(1, dt * 6); }

    // stuck detection
    this.stuckTimer += dt;
    if (this.stuckTimer > 1.05) {
      const moved = Math.hypot(pos.x - this.lastStuckPos.x, pos.z - this.lastStuckPos.z);
      if (this.moving && moved < 0.1 && this.state !== 'chase') { this._pathTo(this.state === 'patrol' ? this.waypoints[(this.wpIndex = (this.wpIndex + 1) % this.waypoints.length)] : (this.lastKnown || pos)); this.wait = 0; }
      this.lastStuckPos.copy(pos); this.stuckTimer = 0;
    }

    // footsteps callback
    const stride = this.state === 'chase' ? 0.8 : 0.68;
    if (this.stepDist > stride) { this.stepDist = 0; cb.onStep && cb.onStep(pos, dist, los, this.state === 'chase'); }

    // catch the player
    this.attackCooldown -= dt;
    if ((this.state === 'chase' || this.state === 'investigate') && dist < 1.28 && this.attackCooldown <= 0 && (los || dist < 0.95)) {
      this.attackCooldown = 2; cb.onCaught && cb.onCaught();
    }

    // ---------------- pose & apply ----------------
    this.group.position.set(pos.x, pos.y, pos.z);
    this.group.rotation.y = this.angle;
    this._pose(dt, time, speed, dist, pos.y);
    this.chaseAmount += ((this.state === 'chase' ? 1 : 0) - this.chaseAmount) * Math.min(1, dt * 3);
    this.m.aura.intensity = this.chaseAmount * 2.6;
    this.m.aura.position.set(Math.sin(this.angle) * 0.35, 1.5, Math.cos(this.angle) * 0.35);
  }

  _pose(dt, time, speed, dist, baseY = FLOOR_Y) {
    const m = this.m; const chase = this.chaseAmount; const walking = this.moving;
    if (walking) this.walkPhase += dt * (this.state === 'chase' ? 10.2 : 6.4) * Math.max(0.55, speed / 2.3);
    const ph = this.walkPhase; const sw = Math.sin(ph); const bob = walking ? Math.abs(Math.sin(ph)) * 0.042 * Math.min(1, speed / 2) : 0;
    this.group.position.y = baseY + bob;

    const waitLook = (!walking && this.state !== 'chase') ? Math.sin(time * 0.95 + this.wpIndex) * 0.55 : 0;
    this.nextTwitch -= dt; if (this.nextTwitch <= 0) { this.nextTwitch = 2.2 + Math.random() * 5.5; this.headTwitch = (Math.random() - 0.5) * 0.75; }
    this.headTwitch *= Math.exp(-dt * 4);
    const headY = waitLook + this.headTwitch + (chase ? Math.sin(time * 7.3) * 0.09 : 0);
    m.head.rotation.y += (headY - m.head.rotation.y) * Math.min(1, dt * 5);
    m.head.rotation.x += ((chase ? -0.08 : 0.12 + Math.sin(ph * 2) * 0.025 * (walking ? 1 : 0)) - m.head.rotation.x) * Math.min(1, dt * 4);
    m.head.rotation.z += (((chase ? 0.16 : 0.03) + (walking ? Math.sin(ph) * 0.025 : 0)) - m.head.rotation.z) * Math.min(1, dt * 4);

    // body sway and hunch
    m.body.rotation.z += ((walking ? sw * 0.055 : Math.sin(time * 0.75) * 0.02) - m.body.rotation.z) * Math.min(1, dt * 6);
    m.body.rotation.x += ((0.06 + chase * 0.14 + (walking ? 0.03 : 0)) - m.body.rotation.x) * Math.min(1, dt * 4);

    // left arm: drags when patrolling, reaches out when hunting
    const lTargetX = (chase ? -1.05 + Math.sin(time * 3.1) * 0.1 : -0.16 + (walking ? sw * 0.5 : Math.sin(time * 0.9) * 0.05));
    const lTargetZ = chase ? -0.5 : -0.14;
    m.armL.rotation.x += (lTargetX - m.armL.rotation.x) * Math.min(1, dt * 5);
    m.armL.rotation.z += (lTargetZ - m.armL.rotation.z) * Math.min(1, dt * 5);
    m.foreL.rotation.x += ((chase ? -0.35 + Math.sin(time * 3.4) * 0.14 : -0.3 + (walking ? Math.max(0, -sw) * 0.22 : 0)) - m.foreL.rotation.x) * Math.min(1, dt * 5);

    // right arm + bat: rest at side, raise overhead during the chase
    const rTargetX = chase ? -2.52 + Math.sin(time * 5.2) * 0.12 : this.armRRest.x + (walking ? Math.sin(ph + Math.PI) * 0.22 : 0);
    const rTargetZ = chase ? 0.42 : this.armRRest.z;
    m.armR.rotation.x += (rTargetX - m.armR.rotation.x) * Math.min(1, dt * (chase ? 7 : 4));
    m.armR.rotation.z += (rTargetZ - m.armR.rotation.z) * Math.min(1, dt * 5);
    m.foreR.rotation.x += ((chase ? -0.5 : -0.62 + (walking ? Math.max(0, sw) * 0.18 : 0)) - m.foreR.rotation.x) * Math.min(1, dt * 5);
    m.bat.rotation.x += ((chase ? 0.15 : 0.08) - m.bat.rotation.x) * Math.min(1, dt * 4);
    m.bat.rotation.z += ((chase ? -0.22 : 0.08) - m.bat.rotation.z) * Math.min(1, dt * 4);
    m.eyeMat.color.setHex(chase > 0.4 ? 0xffdfa0 : 0xfff0cd);
  }
}

const _v1 = new THREE.Vector3(), _v2 = new THREE.Vector3(), _v3 = new THREE.Vector3();
