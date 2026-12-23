import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { acceleratedRaycast, MeshBVH } from 'three-mesh-bvh';

export const FLOOR_Y = -7.3;
export const UPPER_Y = FLOOR_Y + 6.16; // upper floor (PL2) height above the ground floor
export const SPAWN = new THREE.Vector3(1.15, FLOOR_Y, 2.15);
export const EXIT = { x: 0.15, z: 4.62, width: 2.25, height: 2.42 };
export const NAV_BOUNDS = { minX: -15.55, maxX: 20.0, minZ: -15.4, maxZ: 24.5 };
export const PLAY_BOUNDS = { minX: -15.9, maxX: 20.4, minZ: -15.9, maxZ: 24.7 };

const HIDE_GROUPS = new Set(['Subway', 'SubwayGateParent', 'Subway_Station', 'Subway_Station_1', 'SecurityCam', 'All_BreakBoxes', 'Tornet', 'TreesParent', 'Fire_Default_Material_0']);
const TMP_V = new THREE.Vector3();
const TMP_DIR = new THREE.Vector3();
const TMP_ORIGIN = new THREE.Vector3();

export function makeNoiseTexture(size = 256, draw) {
  const c = document.createElement('canvas'); c.width = c.height = size; const g = c.getContext('2d');
  draw(g, size);
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}

function softGlowTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d');
  const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.22, 'rgba(255,220,150,0.85)'); gr.addColorStop(0.55, 'rgba(255,170,60,0.25)'); gr.addColorStop(1, 'rgba(255,150,40,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

export class World {
  constructor(scene, renderer) {
    this.scene = scene; this.renderer = renderer;
    this.ray = new THREE.Raycaster();
    this.collision = null;
    this.nav = null;
    this.exitOpen = false;
    // The main stairwell has tall steps (about 0.5 m). Inside this box the player can climb them.
    this.stairZone = { minX: -2.8, maxX: 6.8, minZ: -15.3, maxZ: -6.2, step: 1.0 };
    this.blockers = [
      // The cellar stairwell has no lights and stays closed. The hole in the ground floor is covered; the upper floor above it is free.
      { minX: -3.5, maxX: 6.0, minZ: -14.45, maxZ: -11.9, minY: FLOOR_Y - 2, maxY: FLOOR_Y + 0.8, active: () => true },
      // The front wall stays solid until the front door is unlocked.
      { minX: -3.4, maxX: 8.95, minZ: 4.02, maxZ: 5.2, active: () => !this.exitOpen },
    ];
    this.exitDoor = null;
    this.keys = [];
    this.lights = [];
    this.clock = 0;
    this.glowTex = softGlowTexture();
  }

  async load(onProgress) {
    const loader = new GLTFLoader();
    const gltf = await loader.loadAsync('/models/house.glb', (e) => {
      if (onProgress) onProgress(e.total ? Math.min(1, e.loaded / e.total) : Math.min(0.95, e.loaded / 66142140));
    });
    const model = gltf.scene;
    model.name = 'HouseMap';
    this.model = model;
    this.scene.add(model);
    model.updateMatrixWorld(true);

    const maxAniso = Math.min(8, this.renderer.capabilities.getMaxAnisotropy());
    const colorMats = new Set();
    model.traverse((o) => {
      if (HIDE_GROUPS.has(o.name)) { o.visible = false; return; }
      if (o.isMesh) {
        o.castShadow = false; o.receiveShadow = false;
        const mats = Array.isArray(o.material) ? o.material : [o.material];
        for (const m of mats) {
          if (!m) continue;
          if (m.map) { m.map.anisotropy = maxAniso; if (m.map.colorSpace !== THREE.SRGBColorSpace) m.map.colorSpace = THREE.SRGBColorSpace; }
          if (m.isMeshStandardMaterial) { m.envMapIntensity = 0.5; if (m.roughness < 0.35) m.roughness = 0.35; }
          m.needsUpdate = true; colorMats.add(m);
        }
      }
    });
    // Freeze static world matrices (the map has no animations in this game).
    model.updateMatrixWorld(true);
    model.traverse((o) => { o.matrixAutoUpdate = false; });

    this._buildCollision();
    this.nav = new NavGrid(this);
    this._buildKeys();
    this._buildExitDoor();
    this._buildAmbientLights();
    this._buildDust();
    return model;
  }

  _buildCollision() {
    const meshes = [];
    this.model.traverse((o) => {
      if (!o.isMesh || !o.visible) return;
      let p = o, hidden = false;
      while (p) { if (p.visible === false) { hidden = true; break; } p = p.parent; }
      if (hidden) return;
      // Skip tiny decorative planes/particles that would produce false walls.
      if (/spiderweb/i.test(o.name)) return;
      // Skip fully invisible meshes (for example the old fire VFX planes): they must not block movement.
      const mats = Array.isArray(o.material) ? o.material : [o.material];
      if (mats.length && mats.every((m) => m && m.transparent && m.opacity < 0.05)) return;
      meshes.push(o);
    });
    let totalV = 0, totalI = 0;
    const sources = [];
    for (const m of meshes) {
      const g = m.geometry; if (!g || !g.attributes.position) continue;
      const vc = g.attributes.position.count; const ic = g.index ? g.index.count : vc;
      sources.push({ m, vc, ic, vOff: totalV, iOff: totalI });
      totalV += vc; totalI += ic;
    }
    const positions = new Float32Array(totalV * 3);
    const indices = new Uint32Array(totalI);
    for (const s of sources) {
      const pos = s.m.geometry.attributes.position; const mat = s.m.matrixWorld;
      for (let i = 0; i < s.vc; i++) {
        TMP_V.fromBufferAttribute(pos, i).applyMatrix4(mat);
        positions[(s.vOff + i) * 3] = TMP_V.x; positions[(s.vOff + i) * 3 + 1] = TMP_V.y; positions[(s.vOff + i) * 3 + 2] = TMP_V.z;
      }
      const idx = s.m.geometry.index;
      if (idx) for (let i = 0; i < s.ic; i++) indices[s.iOff + i] = idx.getX(i) + s.vOff;
      else for (let i = 0; i < s.ic; i++) indices[s.iOff + i] = i + s.vOff;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setIndex(new THREE.BufferAttribute(indices, 1));
    geo.boundsTree = new MeshBVH(geo);
    const mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, visible: false }));
    mesh.raycast = acceleratedRaycast;
    mesh.matrixAutoUpdate = false; mesh.updateMatrixWorld(true);
    this.collision = mesh;
    this.collisionTris = totalI / 3;
  }

  raycast(origin, dir, far = 100, near = 0) {
    this.ray.set(origin, dir); this.ray.near = near; this.ray.far = far;
    const hits = this.ray.intersectObject(this.collision, false);
    return hits.length ? hits[0] : null;
  }

  los(from, to, margin = 0.22) {
    TMP_DIR.copy(to).sub(from); const dist = TMP_DIR.length(); if (dist < 0.001) return true; TMP_DIR.divideScalar(dist);
    const hit = this.raycast(from, TMP_DIR, dist - margin);
    return !hit;
  }

  floorAt(x, z, fromY = FLOOR_Y + 2.3, toY = FLOOR_Y - 0.7) {
    const hit = this.raycast(TMP_V.set(x, fromY, z), new THREE.Vector3(0, -1, 0), fromY - toY);
    return hit ? hit.point.y : null;
  }

  surfaceAt(x, z, height = 2.7, baseY = FLOOR_Y) {
    const hit = this.raycast(TMP_V.set(x, baseY + height, z), new THREE.Vector3(0, -1, 0), height + 0.2);
    return hit ? hit.point.y : baseY;
  }

  stepLimitAt(x, z) {
    const s = this.stairZone;
    return x > s.minX && x < s.maxX && z > s.minZ && z < s.maxZ ? s.step : null;
  }

  isBlocked(x, z, r = 0, y = null) {
    if (x < PLAY_BOUNDS.minX + r || x > PLAY_BOUNDS.maxX - r || z < PLAY_BOUNDS.minZ + r || z > PLAY_BOUNDS.maxZ - r) return true;
    for (const b of this.blockers) {
      if (!b.active()) continue;
      // A blocker with a height range (minY/maxY) only applies to bodies whose feet are inside that range.
      if (y !== null && b.maxY !== undefined && (y < b.minY - 0.4 || y > b.maxY)) continue;
      if (x > b.minX - r && x < b.maxX + r && z > b.minZ - r && z < b.maxZ + r) return true;
    }
    return false;
  }

  // Capsule-like collision: horizontal rays at three heights around the body.
  // Returns the distance to the nearest obstacle (capped at `radius`), so a caller can tell how close the body is.
  // When a move direction is given, obstacles behind the body are ignored: they do not block that move
  // and they must never trap the player (for example a stair riser right behind the feet).
  bodyClearance(x, z, footY, radius, moveX = 0, moveZ = 0) {
    if (this.isBlocked(x, z, radius * 0.65, footY)) return 0;
    const dirs = World.COLLISION_DIRS;
    const heights = [footY + 0.34, footY + 0.92, footY + 1.42];
    const useDir = moveX !== 0 || moveZ !== 0;
    let clear = radius;
    for (let h = 0; h < heights.length; h++) {
      const y = heights[h];
      for (let i = 0; i < dirs.length; i++) {
        const d = dirs[i];
        if (useDir && d.x * moveX + d.z * moveZ < -0.15) continue;
        const hit = this.raycast(TMP_ORIGIN.set(x, y, z), TMP_OUT.set(d.x, 0, d.z), clear);
        if (hit && hit.distance < clear) clear = hit.distance;
      }
    }
    return clear;
  }

  bodyCollides(x, z, footY, radius, moveX = 0, moveZ = 0) {
    return this.bodyClearance(x, z, footY, radius, moveX, moveZ) < radius - 1e-4;
  }

  // -------------------------------- Keys ------------------------------------
  _buildKeys() {
    const gold = new THREE.MeshStandardMaterial({ color: 0xd9a441, metalness: 0.88, roughness: 0.28, emissive: 0xff8a1e, emissiveIntensity: 0.85 });
    for (let i = 0; i < 3; i++) {
      const g = new THREE.Group();
      // key shape: bow ring + shaft + teeth
      const bow = new THREE.Mesh(new THREE.TorusGeometry(0.075, 0.025, 10, 22), gold); bow.position.x = -0.14;
      const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.028, 0.34, 10), gold); shaft.rotation.z = -Math.PI / 2; shaft.position.x = 0.07;
      const t1 = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.095, 0.045), gold); t1.position.set(0.17, -0.055, 0);
      const t2 = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.07, 0.04), gold); t2.position.set(0.09, -0.045, 0);
      const t3 = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.055, 0.04), gold); t3.position.set(0.24, -0.035, 0);
      g.add(bow, shaft, t1, t2, t3);
      g.scale.setScalar(1.35);
      g.traverse((o) => { if (o.isMesh) o.frustumCulled = true; });
      // glow sprite
      const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.glowTex, color: 0xffb24a, transparent: true, opacity: 0.72, depthWrite: false, blending: THREE.AdditiveBlending }));
      sprite.scale.set(1.3, 1.3, 1); g.add(sprite);
      const light = new THREE.PointLight(0xffb24a, 5.5, 5.5, 2); light.position.set(0, 0.15, 0); g.add(light);
      this.scene.add(g);
      this.keys.push({ id: i, name: '', where: '', x: 0, z: 0, floor: 'ground', floorY: FLOOR_Y, baseY: FLOOR_Y + 0.38, color: 0xffb24a, group: g, sprite, light, collected: false, phase: i * 2.1 });
    }
    // Default placement (level 1). main.js moves the keys for each level.
    this.setKeyPlacements([
      { name: 'Hall key', where: 'Foot of the stairs', x: 5.5, z: -3.45, floor: 'ground' },
      { name: 'Red room key', where: 'Red room', x: 16.9, z: -7.6, floor: 'ground' },
      { name: 'Side room key', where: 'Side room', x: -5.3, z: 6.8, floor: 'ground' },
    ]);
  }

  // Move the three keys to the spots of the current level and show them again.
  // 'upper' keys sit on the upper floor (about 6.16 m above the ground floor).
  setKeyPlacements(specs) {
    for (let i = 0; i < this.keys.length; i++) {
      const key = this.keys[i], s = specs[i]; if (!s) continue;
      const upper = s.floor === 'upper';
      const guess = FLOOR_Y + (upper ? 6.16 : 0);
      const fy = this.floorAt(s.x, s.z, guess + 1.0, guess - 0.5);
      const floorTop = fy !== null && Math.abs(fy - guess) < 0.45 ? fy : guess;
      let y = this.surfaceAt(s.x, s.z, upper ? 2.2 : 2.8, floorTop);
      if (y > floorTop + 1.5 || y < floorTop - 0.3) y = floorTop;
      const baseY = Math.max(floorTop + 0.34, y + 0.36);
      key.name = s.name; key.where = s.where; key.x = s.x; key.z = s.z; key.floor = s.floor || 'ground';
      key.floorY = floorTop; key.baseY = baseY; key.collected = false;
      key.group.position.set(s.x, baseY, s.z); key.group.visible = true;
      key.sprite.material.color.setHex(key.color); key.light.color.setHex(key.color);
    }
  }

  // ------------------------------ Exit door ---------------------------------
  _buildExitDoor() {
    const F = FLOOR_Y, ex = EXIT.x, ez = EXIT.z, W = EXIT.width, H = EXIT.height;
    const group = new THREE.Group(); group.name = 'ExitDoorAssembly';
    const wallpaper = makeNoiseTexture(256, (g, s) => {
      g.fillStyle = '#262720'; g.fillRect(0, 0, s, s);
      for (let i = 0; i < 700; i++) { g.fillStyle = `rgba(${70 + Math.random() * 35 | 0},${64 + Math.random() * 30 | 0},${48 + Math.random() * 24 | 0},${0.05 + Math.random() * 0.1})`; g.fillRect(Math.random() * s, Math.random() * s, 1 + Math.random() * 3, 8 + Math.random() * 40); }
      for (let y = 0; y < s; y += 32) { g.fillStyle = 'rgba(0,0,0,0.13)'; g.fillRect(0, y, s, 2); }
    });
    wallpaper.repeat.set(5, 2.2);
    const wood = makeNoiseTexture(256, (g, s) => {
      g.fillStyle = '#3c2718'; g.fillRect(0, 0, s, s);
      for (let x = 0; x < s; x += 32) { g.fillStyle = x % 64 === 0 ? '#332013' : '#46301e'; g.fillRect(x, 0, 30, s); g.fillStyle = 'rgba(0,0,0,0.35)'; g.fillRect(x + 30, 0, 2, s); }
      for (let i = 0; i < 500; i++) { g.fillStyle = `rgba(${20 + Math.random() * 40 | 0},${12 + Math.random() * 22 | 0},6,${0.06 + Math.random() * 0.12})`; g.fillRect(Math.random() * s, Math.random() * s, 1 + Math.random() * 2, 10 + Math.random() * 60); }
    });
    wood.repeat.set(1.2, 1);
    const wallMat = new THREE.MeshStandardMaterial({ map: wallpaper, color: 0x9b9485, roughness: 0.96, metalness: 0 });
    const trimMat = new THREE.MeshStandardMaterial({ color: 0x21140c, roughness: 0.82 });
    const woodMat = new THREE.MeshStandardMaterial({ map: wood, color: 0xa58a71, roughness: 0.86 });
    const ironMat = new THREE.MeshStandardMaterial({ color: 0x25272c, roughness: 0.55, metalness: 0.82 });
    const brassMat = new THREE.MeshStandardMaterial({ color: 0xb78b3e, roughness: 0.34, metalness: 0.86, emissive: 0x5a3208, emissiveIntensity: 0.55 });

    const leftEdge = -3.3, rightEdge = 8.95, topY = F + 3.05;
    const addBox = (w, h, d, x, y, z, mat, parent = group) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat); m.position.set(x, y, z); parent.add(m); return m; };
    // wall panels either side of the door
    const dl = ex - W / 2, dr = ex + W / 2;
    addBox(dl - leftEdge, topY - F, 0.2, (leftEdge + dl) / 2, (F + topY) / 2, ez, wallMat);
    addBox(rightEdge - dr, topY - F, 0.2, (dr + rightEdge) / 2, (F + topY) / 2, ez, wallMat);
    addBox(W, topY - (F + H), 0.2, ex, (F + H + topY) / 2, ez, wallMat);
    // wainscot rails and skirting
    addBox(dl - leftEdge, 0.11, 0.08, (leftEdge + dl) / 2, F + 1.0, ez - 0.13, trimMat);
    addBox(rightEdge - dr, 0.11, 0.08, (dr + rightEdge) / 2, F + 1.0, ez - 0.13, trimMat);
    addBox(rightEdge - leftEdge, 0.18, 0.1, (leftEdge + rightEdge) / 2, F + 0.09, ez - 0.13, trimMat);
    addBox(rightEdge - leftEdge, 0.13, 0.14, (leftEdge + rightEdge) / 2, topY - 0.09, ez - 0.12, trimMat);
    // boarded-up sidelight windows (visual only)
    for (const cx of [-2.2, 4.3, 6.9]) {
      addBox(1.15, 1.3, 0.06, cx, F + 1.88, ez - 0.125, new THREE.MeshStandardMaterial({ color: 0x0e1116, roughness: 0.35, metalness: 0.2 }));
      for (let b = 0; b < 3; b++) { const plank = addBox(1.5, 0.15, 0.07, cx, F + 1.45 + b * 0.44, ez - 0.17, woodMat); plank.rotation.z = (b % 2 ? 1 : -1) * (0.1 + b * 0.035); }
      addBox(1.3, 0.13, 0.1, cx, F + 1.145, ez - 0.17, trimMat);
      addBox(1.3, 0.13, 0.1, cx, F + 2.61, ez - 0.17, trimMat);
    }
    // door frame
    addBox(0.17, H + 0.28, 0.32, dl - 0.02, F + (H + 0.28) / 2, ez - 0.03, trimMat);
    addBox(0.17, H + 0.28, 0.32, dr + 0.02, F + (H + 0.28) / 2, ez - 0.03, trimMat);
    addBox(W + 0.36, 0.2, 0.34, ex, F + H + 0.1, ez - 0.03, trimMat);

    // door pivot at left edge; slab extends to the right
    const hinge = new THREE.Group(); hinge.position.set(dl, F, ez - 0.02); group.add(hinge);
    const slab = addBox(W - 0.08, H - 0.05, 0.12, (W - 0.08) / 2 + 0.02, (H - 0.05) / 2, 0, woodMat, hinge);
    // raised panels on the door
    for (const [py, ph] of [[0.52, 0.62], [1.25, 0.6], [1.93, 0.52]]) {
      addBox(W - 0.62, ph, 0.035, W / 2, py, -0.075, new THREE.MeshStandardMaterial({ color: 0x2c1b10, roughness: 0.86 }), hinge);
      addBox(W - 0.5, 0.07, 0.05, W / 2, py + ph / 2, -0.08, trimMat, hinge);
      addBox(W - 0.5, 0.07, 0.05, W / 2, py - ph / 2, -0.08, trimMat, hinge);
    }
    // iron straps + rivets
    for (const sy of [0.42, 1.75, 2.25]) {
      addBox(W - 0.2, 0.1, 0.035, W / 2, sy, -0.1, ironMat, hinge);
      for (let r = 0; r < 6; r++) { const riv = new THREE.Mesh(new THREE.SphereGeometry(0.025, 8, 6), ironMat); riv.position.set(0.2 + r * 0.38, sy, -0.125); hinge.add(riv); }
    }
    // heavy chain + central iron bar
    const chain = addBox(W - 0.12, 0.075, 0.055, W / 2, 1.06, -0.13, ironMat, hinge);
    for (let i = 0; i < 11; i++) { const ring = new THREE.Mesh(new THREE.TorusGeometry(0.06, 0.022, 7, 14), ironMat); ring.position.set(0.16 + i * 0.193, 1.06, -0.145); ring.rotation.y = i % 2 ? Math.PI / 2 : 0; ring.scale.set(1, 1.25, 1); hinge.add(ring); }
    chain.visible = false;

    // three padlocks over the chain
    const locks = [];
    const lockYs = [1.82, 1.3, 0.72];
    for (let i = 0; i < 3; i++) {
      const lock = new THREE.Group(); lock.position.set(W / 2, lockYs[i], -0.16); hinge.add(lock);
      const body = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.3, 0.095), brassMat); body.position.y = -0.06; lock.add(body);
      const cap = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.055, 0.115), ironMat); cap.position.y = 0.075; lock.add(cap);
      const shackle = new THREE.Mesh(new THREE.TorusGeometry(0.095, 0.03, 9, 20, Math.PI), ironMat); shackle.position.y = 0.09; lock.add(shackle);
      const holeMat = new THREE.MeshStandardMaterial({ color: 0x0c0805, emissive: 0xff5a1e, emissiveIntensity: 1.2, roughness: 0.5 });
      const hole = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.02, 14), holeMat); hole.rotation.x = Math.PI / 2; hole.position.set(0, -0.055, -0.052); lock.add(hole);
      const slot = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.085, 0.018), holeMat); slot.position.set(0, -0.095, -0.052); lock.add(slot);
      locks.push({ group: lock, holeMat, unlocked: false });
    }
    // warm lamp over the door so the player can read the goal
    const lampMat = new THREE.MeshStandardMaterial({ color: 0x1a120a, emissive: 0xffb45e, emissiveIntensity: 2.6 });
    const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.09, 12, 10), lampMat); lamp.position.set(ex, F + H + 0.48, ez - 0.26); group.add(lamp);
    addBox(0.06, 0.28, 0.06, ex, F + H + 0.64, ez - 0.26, trimMat);
    const doorLight = new THREE.PointLight(0xffb45e, 9, 9, 2); doorLight.position.set(ex, F + H + 0.35, ez - 0.65); group.add(doorLight);

    // light that switches on when the door swings open
    const outsideLight = new THREE.PointLight(0xffe2ae, 0, 14, 1.6); outsideLight.position.set(ex, F + 1.8, ez + 1.1); group.add(outsideLight);
    // bright card just beyond the doorway, revealed as the door opens
    const cardMat = new THREE.MeshBasicMaterial({ color: 0xffe8c2, transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false });
    const lightCard = new THREE.Mesh(new THREE.PlaneGeometry(W + 1.4, H + 1.0), cardMat); lightCard.position.set(ex, F + H / 2, ez + 0.35); group.add(lightCard);

    this.scene.add(group);
    this.exitDoor = {
      group, hinge, locks, doorLight, outsideLight, lightCard, lightCardMat: cardMat, lampMat,
      progress: 0, opening: false, unlockedAll: false,
      setKeyCount(n) {
        for (let i = 0; i < 3; i++) {
          const unlocked = i < n;
          locks[i].holeMat.emissive.setHex(unlocked ? 0x54ff9a : 0xff5a1e);
          locks[i].holeMat.emissiveIntensity = unlocked ? 2.6 : 1.25;
          locks[i].group.position.z = unlocked ? -0.195 : -0.16;
        }
        this.unlockedAll = n >= 3;
      },
      open() { this.opening = true; },
      update(dt, time) {
        if (this.opening && this.progress < 1) {
          this.progress = Math.min(1, this.progress + dt * 0.8);
          const e = this.progress < 0.5 ? 2 * this.progress * this.progress : 1 - Math.pow(-2 * this.progress + 2, 2) / 2;
          hinge.rotation.y = e * 1.72;
          outsideLight.intensity = e * 34; this.lightCardMat.opacity = Math.min(0.95, e * 1.15);
        }
        // flickering lamp
        const flick = 0.82 + Math.sin(time * 13.7) * 0.06 + Math.sin(time * 5.3) * 0.08 + (Math.random() < 0.015 ? -0.35 : 0);
        doorLight.intensity = (this.unlockedAll ? 12 : 8.5) * flick;
        lampMat.emissiveIntensity = 2.4 * flick;
        // padlock pulses
        for (let i = 0; i < 3; i++) { const L = locks[i]; if (!L.unlocked) L.holeMat.emissiveIntensity = 1.05 + Math.sin(time * 3 + i * 1.4) * 0.55; }
      },
    };
    this.exitDoor.setKeyCount(0);
  }

  // ---------------------------- Atmospheric lights ---------------------------
  _buildAmbientLights() {
    const F = FLOOR_Y;
    const specs = [
      { x: -10.8, y: F + 2.35, z: -9.0, color: 0xffc07a, intensity: 6.5, dist: 10, flicker: 0.1 },
      { x: -11.8, y: F + 2.25, z: 6.4, color: 0xffb465, intensity: 7.5, dist: 11, flicker: 0.07 },
      { x: 1.2, y: F + 2.55, z: -1.6, color: 0x8fa8d8, intensity: 3.2, dist: 9, flicker: 0.16 },
      { x: -9.4, y: F + 2.15, z: 19.6, color: 0xff9b4e, intensity: 7.0, dist: 10, flicker: 0.12 },
      { x: 15.8, y: F + 2.3, z: -9.8, color: 0xff6b52, intensity: 6.0, dist: 10, flicker: 0.18 },
      // North room (in front of the staircase), now open to the player.
      { x: 5.6, y: F + 2.45, z: -8.2, color: 0xffb066, intensity: 5.2, dist: 9, flicker: 0.12 },
      // Upper floor (PL2): stair landing, main room and hall.
      { x: 9.2, y: -1.14 + 2.35, z: -13.0, color: 0xffb46a, intensity: 5.5, dist: 9, flicker: 0.1 },
      { x: 8.6, y: -1.14 + 2.4, z: -7.2, color: 0x9fb2e0, intensity: 4.4, dist: 11, flicker: 0.15 },
      { x: 2.6, y: -1.14 + 2.3, z: -1.6, color: 0xff9b4e, intensity: 5.0, dist: 10, flicker: 0.12 },
    ];
    for (const s of specs) {
      const light = new THREE.PointLight(s.color, s.intensity, s.dist, 2); light.position.set(s.x, s.y, s.z); this.scene.add(light);
      // a small visible bulb / fixture
      const mat = new THREE.MeshStandardMaterial({ color: 0x20160e, emissive: s.color, emissiveIntensity: 2.2 });
      const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.075, 10, 8), mat); bulb.position.copy(light.position); this.scene.add(bulb);
      const shade = new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.2, 16, 1, true), new THREE.MeshStandardMaterial({ color: 0x14110d, roughness: 0.8, metalness: 0.3, side: THREE.DoubleSide })); shade.position.set(s.x, s.y + 0.14, s.z); this.scene.add(shade);
      this.lights.push({ light, mat, base: s.intensity, flicker: s.flicker, phase: Math.random() * 10 });
    }
  }

  _buildDust() {
    const N = 700; const pos = new Float32Array(N * 3);
    for (let i = 0; i < N; i++) { pos[i * 3] = -16 + Math.random() * 37; pos[i * 3 + 1] = FLOOR_Y + Math.random() * 5.6; pos[i * 3 + 2] = -16 + Math.random() * 41; }
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const mat = new THREE.PointsMaterial({ color: 0xdccfae, size: 0.035, transparent: true, opacity: 0.35, depthWrite: false, blending: THREE.AdditiveBlending, sizeAttenuation: true });
    this.dust = new THREE.Points(geo, mat); this.dust.frustumCulled = false; this.scene.add(this.dust);
    this.dustBase = pos.slice();
  }

  update(dt, time) {
    this.clock = time;
    // flicker lights
    for (const l of this.lights) {
      const f = 1 - l.flicker * (0.5 + 0.5 * Math.sin(time * 11 + l.phase)) - l.flicker * 0.4 * Math.sin(time * 23.3 + l.phase * 2) + (Math.random() < 0.01 ? -0.25 : 0);
      l.light.intensity = l.base * Math.max(0.25, f);
      l.mat.emissiveIntensity = 2.0 * Math.max(0.3, f);
    }
    if (this.exitDoor) this.exitDoor.update(dt, time);
    // keys float + spin
    for (const k of this.keys) {
      if (k.collected) continue;
      k.group.rotation.y = time * 1.15 + k.phase;
      k.group.position.y = k.baseY + Math.sin(time * 2.2 + k.phase) * 0.055;
      k.light.intensity = 5.0 + Math.sin(time * 3.4 + k.phase) * 1.4;
      k.sprite.material.opacity = 0.6 + Math.sin(time * 2.6 + k.phase) * 0.14;
    }
    // dust drift
    if (this.dust) {
      const p = this.dust.geometry.attributes.position; const a = p.array; const t = time * 0.12;
      for (let i = 0; i < 160; i++) { const ix = (i * 37) % 700; a[ix * 3] = this.dustBase[ix * 3] + Math.sin(t + i) * 0.5; a[ix * 3 + 1] = this.dustBase[ix * 3 + 1] + Math.sin(t * 0.7 + i * 2.1) * 0.35; a[ix * 3 + 2] = this.dustBase[ix * 3 + 2] + Math.cos(t * 0.8 + i) * 0.4; }
      p.needsUpdate = true;
    }
  }
}

World.COLLISION_DIRS = Array.from({ length: 12 }, (_, i) => { const a = (i / 12) * Math.PI * 2; return { x: Math.cos(a), z: Math.sin(a) }; });
const TMP_OUT = new THREE.Vector3();

// ------------------------------- Navigation ---------------------------------
class MinHeap {
  constructor() { this.a = []; }
  push(node, f) { const a = this.a; a.push({ node, f }); let i = a.length - 1; while (i > 0) { const p = (i - 1) >> 1; if (a[p].f <= a[i].f) break; [a[p], a[i]] = [a[i], a[p]]; i = p; } }
  pop() { const a = this.a; const top = a[0]; const last = a.pop(); if (a.length) { a[0] = last; let i = 0; for (;;) { let l = i * 2 + 1, r = l + 1, m = i; if (l < a.length && a[l].f < a[m].f) m = l; if (r < a.length && a[r].f < a[m].f) m = r; if (m === i) break; [a[m], a[i]] = [a[i], a[m]]; i = m; } } return top; }
  get size() { return this.a.length; }
}

export class NavGrid {
  constructor(world) {
    this.world = world; this.res = 0.36;
    const B = NAV_BOUNDS; this.minX = B.minX; this.minZ = B.minZ; this.maxX = B.maxX; this.maxZ = B.maxZ;
    this.nx = Math.ceil((B.maxX - B.minX) / this.res); this.nz = Math.ceil((B.maxZ - B.minZ) / this.res);
    this.N = this.nx * this.nz;
    // Two floors share one (x, z) grid: layer 0 is the ground floor, layer 1 is the upper floor.
    // The staircase connects the two layers; it is stored as `stairs` (foot height chain from ground to upper).
    this.levelY = [FLOOR_Y, UPPER_Y];
    this.walk = new Uint8Array(this.N * 2); this.reach = new Uint8Array(this.N * 2);
    this._g = new Float32Array(this.N * 2); this._f = new Float32Array(this.N * 2); this._came = new Int32Array(this.N * 2);
    this.stairs = this._buildStairs();
    this._build();
    this._buildReach();
    this._finishInfo();
  }

  idx(ix, iz, lv = 0) { return lv * this.N + iz * this.nx + ix; }
  inGrid(ix, iz) { return ix >= 0 && iz >= 0 && ix < this.nx && iz < this.nz; }
  cx(ix) { return this.minX + (ix + 0.5) * this.res; }
  cz(iz) { return this.minZ + (iz + 0.5) * this.res; }
  cellOf(x, z) { return { ix: Math.floor((x - this.minX) / this.res), iz: Math.floor((z - this.minZ) / this.res) }; }
  isWalk(ix, iz, lv = 0) { return this.inGrid(ix, iz) && this.walk[this.idx(ix, iz, lv)] === 1; }
  isReach(ix, iz, lv = 0) { return this.inGrid(ix, iz) && this.reach[this.idx(ix, iz, lv)] === 1; }
  // Which floor does a foot height belong to? (heights in the middle of the stairs count as ground)
  layerOf(y) { return y !== undefined && y !== null && y > FLOOR_Y + 3.0 ? 1 : 0; }

  _build() {
    const w = this.world, dirs = World.COLLISION_DIRS; // all 12 directions around the cell
    // Keep a little more than the player's body radius (0.30) clear, so paths never brush a wall corner.
    const clearR = 0.38; const origin = new THREE.Vector3(); const dir = new THREE.Vector3();
    for (let lv = 0; lv < 2; lv++) {
      const F = this.levelY[lv];
      for (let iz = 0; iz < this.nz; iz++) {
        for (let ix = 0; ix < this.nx; ix++) {
          const x = this.cx(ix), z = this.cz(iz);
          if (w.isBlocked(x, z, 0, F)) continue;
          // Floor test: the cell must be on this floor, not on a table, a stair or the other floor.
          const fy = w.floorAt(x, z, F + 2.3, F - 0.6);
          if (fy === null || fy < F - 0.5 || fy > F + 0.36) continue;
          let ok = true;
          for (const h of [0.34, 0.55, 1.08]) {
            for (const d of dirs) {
              origin.set(x, F + h, z); dir.set(d.x, 0, d.z);
              if (w.raycast(origin, dir, clearR)) { ok = false; break; }
            }
            if (!ok) break;
          }
          if (ok) this.walk[this.idx(ix, iz, lv)] = 1;
        }
      }
    }
  }

  // The staircase as a chain of points with foot heights, from the ground floor foot to the top landing.
  // The route is walked with the same step logic as the player: step up onto a tread, or stay on / drop to the floor.
  _buildStairs() {
    const w = this.world, F = FLOOR_Y, U = UPPER_Y;
    const route = [
      [0.9, -4.5], [0.5, -5.4], [0.5, -6.3], [0.2, -7.2], [0.1, -8.1], [0.15, -9.0], [0.1, -9.9],
      [0.0, -10.7], [-0.1, -11.5], [-0.15, -12.2], [-0.1, -12.7], [0.4, -12.8], [0.8, -12.8],
      [1.5, -12.8], [2.5, -12.8], [3.5, -12.8], [4.5, -12.8], [5.5, -12.8], [6.4, -12.8],
      [7.2, -12.8], [8.5, -12.9], [10.5, -12.8],
    ];
    let y = w.floorAt(route[0][0], route[0][1], F + 0.7, F - 0.6);
    if (y === null) return [];
    const pts = [{ x: route[0][0], z: route[0][1], y: +y.toFixed(3) }];
    for (let i = 1; i < route.length; i++) {
      const ax = route[i - 1][0], az = route[i - 1][1], bx = route[i][0], bz = route[i][1];
      const seg = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.round(seg / 0.24));
      for (let k = 1; k <= n; k++) {
        const x = ax + (bx - ax) * k / n, z = az + (bz - az) * k / n;
        const up = w.floorAt(x, z, y + 0.67, y + 0.03);
        if (up !== null && up <= y + 0.6) y = up;
        else { const fl = w.floorAt(x, z, y + 0.62, y - 0.86); if (fl !== null) y = fl; }
        const last = pts[pts.length - 1];
        if (Math.hypot(x - last.x, z - last.z) >= 0.24 || k === n) pts.push({ x: +x.toFixed(3), z: +z.toFixed(3), y: +y.toFixed(3) });
      }
    }
    // Only accept the chain when it really arrives on the upper floor.
    return Math.abs(pts[pts.length - 1].y - U) < 0.3 ? pts : [];
  }

  _flood(lv, sx, sz) {
    const s = this.cellOf(sx, sz);
    const start = this._nearestWalkableCell(s.ix, s.iz, false, lv);
    if (!start) return null;
    const q = [this.idx(start.ix, start.iz, lv)]; this.reach[q[0]] = 1;
    for (let qi = 0; qi < q.length; qi++) {
      const c = q[qi], local = c % this.N, ix = local % this.nx, iz = (local / this.nx) | 0;
      for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
        if (!dx && !dz) continue;
        const nx = ix + dx, nz = iz + dz; if (!this.isWalk(nx, nz, lv)) continue;
        const n = this.idx(nx, nz, lv); if (this.reach[n]) continue;
        if (dx && dz && (!this.isWalk(ix + dx, iz, lv) || !this.isWalk(ix, iz + dz, lv))) continue;
        this.reach[n] = 1; q.push(n);
      }
    }
    return start;
  }

  _buildReach() {
    // Ground floor: reachable from the player's start room.
    this.startGround = this._flood(0, SPAWN.x, SPAWN.z);
    // Upper floor: reachable from the top of the stairs.
    if (this.stairs && this.stairs.length) {
      const top = this.stairs[this.stairs.length - 1];
      this._flood(1, top.x, top.z);
    }
  }

  _finishInfo() {
    const stat = (lv) => {
      let walkCount = 0, reachCount = 0, minX = 1e9, maxX = -1e9, minZ = 1e9, maxZ = -1e9;
      for (let iz = 0; iz < this.nz; iz++) for (let ix = 0; ix < this.nx; ix++) {
        const i = this.idx(ix, iz, lv); if (this.walk[i]) walkCount++;
        if (this.reach[i]) { reachCount++; const x = this.cx(ix), z = this.cz(iz); minX = Math.min(minX, x); maxX = Math.max(maxX, x); minZ = Math.min(minZ, z); maxZ = Math.max(maxZ, z); }
      }
      return { walkable: walkCount, reachable: reachCount, bounds: { minX, maxX, minZ, maxZ } };
    };
    const g = stat(0), u = stat(1);
    this.info = {
      cells: this.walk.length, walkable: g.walkable, reachable: g.reachable, start: this.startGround, bounds: g.bounds,
      ground: g, upper: u, stairPoints: this.stairs.length,
      stairs: this.stairs.length ? [this.stairs[0], this.stairs[this.stairs.length - 1]] : [],
    };
  }

  _nearestWalkableCell(ix, iz, needReach = true, lv = 0) {
    const test = needReach ? (x, z) => this.isReach(x, z, lv) : (x, z) => this.isWalk(x, z, lv);
    if (test(ix, iz)) return { ix, iz, lv };
    for (let r = 1; r < 40; r++) {
      let best = null, bestD = 1e9;
      for (let dz = -r; dz <= r; dz++) for (let dx = -r; dx <= r; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dz)) !== r) continue;
        const nx = ix + dx, nz = iz + dz; if (!test(nx, nz)) continue;
        const d = dx * dx + dz * dz; if (d < bestD) { bestD = d; best = { ix: nx, iz: nz, lv }; }
      }
      if (best) return best;
    }
    return null;
  }

  // Nearest reachable point on the floor that matches the foot height y (ground floor by default).
  nearest(x, z, y = FLOOR_Y) {
    const lv = this.layerOf(y); const c = this.cellOf(x, z);
    let n = this._nearestWalkableCell(c.ix, c.iz, true, lv);
    if (!n) n = this._nearestWalkableCell(c.ix, c.iz, true, 1 - lv);
    return n ? new THREE.Vector3(this.cx(n.ix), this.levelY[n.lv], this.cz(n.iz)) : SPAWN.clone();
  }

  reachablePoints(lv = 0) {
    const pts = [];
    for (let iz = 0; iz < this.nz; iz++) for (let ix = 0; ix < this.nx; ix++) if (this.reach[this.idx(ix, iz, lv)]) pts.push(new THREE.Vector3(this.cx(ix), this.levelY[lv], this.cz(iz)));
    return pts;
  }

  // Is a straight walk between two world points safe? Samples the nav grid and checks the real
  // body against the walls along the line, so pulled paths never cut a wall corner or a door frame.
  lineWalkable(ax, az, bx, bz, lv = 0) {
    const dx = bx - ax, dz = bz - az, dist = Math.hypot(dx, dz); if (dist < 0.01) return true;
    const ux = dx / dist, uz = dz / dist, baseY = this.levelY[lv];
    const steps = Math.ceil(dist / 0.24);
    for (let i = 0; i <= steps; i++) {
      const t = i / steps, x = ax + dx * t, z = az + dz * t;
      const c = this.cellOf(x, z);
      if (!this.isReach(c.ix, c.iz, lv)) return false;
      if (this.world.bodyClearance(x, z, baseY, 0.34, ux, uz) < 0.31) return false;
    }
    return true;
  }

  // A* on one floor. Returns points whose y is the foot height of that floor.
  _astarLayer(from, to, lv) {
    const Y = this.levelY[lv];
    const cf = this.cellOf(from.x, from.z), ct = this.cellOf(to.x, to.z);
    const a = this._nearestWalkableCell(cf.ix, cf.iz, true, lv);
    const b = this._nearestWalkableCell(ct.ix, ct.iz, true, lv);
    if (!a || !b) return [];
    const start = this.idx(a.ix, a.iz, lv), goal = this.idx(b.ix, b.iz, lv), N = this.N;
    const pt = (ix, iz) => new THREE.Vector3(this.cx(ix), Y, this.cz(iz));
    if (start === goal) return [pt(b.ix, b.iz)];
    if (this.lineWalkable(this.cx(a.ix), this.cz(a.iz), this.cx(b.ix), this.cz(b.iz), lv)) return [pt(b.ix, b.iz)];
    const g = this._g, f = this._f, came = this._came;
    g.fill(Infinity); f.fill(Infinity); came.fill(-1);
    const heap = new MinHeap(); g[start] = 0; f[start] = 0; heap.push(start, 0);
    const closed = new Uint8Array(N * 2);
    const gx = b.ix, gz = b.iz; let found = false, guard = 0;
    while (heap.size && guard++ < 40000) {
      const { node: cur } = heap.pop(); if (closed[cur]) continue; closed[cur] = 1;
      if (cur === goal) { found = true; break; }
      const local = cur % N, ix = local % this.nx, iz = (local / this.nx) | 0;
      for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
        if (!dx && !dz) continue;
        const nx = ix + dx, nz = iz + dz; if (!this.isReach(nx, nz, lv)) continue;
        if (dx && dz && (!this.isReach(ix + dx, iz, lv) || !this.isReach(ix, iz + dz, lv))) continue;
        const ni = this.idx(nx, nz, lv); if (closed[ni]) continue;
        const step = dx && dz ? 1.4142 : 1;
        const ng = g[cur] + step;
        if (ng < g[ni]) { g[ni] = ng; came[ni] = cur; const hx = Math.abs(nx - gx), hz = Math.abs(nz - gz); f[ni] = ng + (hx + hz) + (1.4142 - 2) * Math.min(hx, hz); heap.push(ni, f[ni]); }
      }
    }
    if (!found) return [];
    const cells = []; let c = goal; let guard2 = 0;
    while (c !== -1 && guard2++ < 20000) { cells.push(c); if (c === start) break; c = came[c]; }
    cells.reverse();
    const pts = cells.map((c) => pt((c % N) % this.nx, ((c % N) / this.nx) | 0));
    // Greedy string-pulling: skip waypoints while the straight line stays walkable.
    const out = []; let i = 0;
    while (i < pts.length - 1) {
      let j = pts.length - 1;
      while (j > i + 1 && !this.lineWalkable(pts[i].x, pts[i].z, pts[j].x, pts[j].z, lv)) j--;
      out.push(pts[j]); i = j;
    }
    if (!out.length) out.push(pts[pts.length - 1]);
    return out;
  }

  // Path between two points on one or two floors. `from` and `to` carry the foot height in .y.
  // The result follows: ground floor path -> staircase -> upper floor path (or the reverse).
  findPath(from, to) {
    if (!to) return [];
    const fy = from.y ?? FLOOR_Y, ty = to.y ?? FLOOR_Y;
    const fl = this.layerOf(fy), tl = this.layerOf(ty);
    const chain = this.stairs || [];
    if (!chain.length) { const p = this._astarLayer(from, to, 0); return p; }
    const mid = (fy > FLOOR_Y + 0.75 && fy < UPPER_Y - 0.75);
    const pv = (p) => new THREE.Vector3(p.x, p.y, p.z);
    if (mid) {
      // Start in the middle of the stairs: walk to the nearest stair point, then keep going
      // on the same flight toward the floor of the target.
      let ci = 0, best = Infinity;
      for (let i = 0; i < chain.length; i++) { const d = Math.hypot(chain[i].x - from.x, chain[i].y - fy, chain[i].z - from.z); if (d < best) { best = d; ci = i; } }
      const seq = tl === 0 ? chain.slice(0, ci + 1).reverse() : chain.slice(ci);
      const end = seq[seq.length - 1];
      const rest = this._astarLayer(end, to, tl);
      return seq.slice(1).map(pv).concat(rest);
    }
    if (fl === tl) return this._astarLayer(from, to, fl);
    if (fl === 0) {
      const foot = chain[0], top = chain[chain.length - 1];
      const p1 = this._astarLayer(from, foot, 0);
      const p3 = this._astarLayer(top, to, 1);
      const climb = chain.slice(1).map(pv);
      if (p3.length && climb.length && climb[climb.length - 1].distanceTo(p3[0]) < 0.3) p3.shift();
      return p1.concat(climb, p3);
    }
    const top = chain[chain.length - 1], foot = chain[0];
    const p1 = this._astarLayer(from, top, 1);
    const p3 = this._astarLayer(foot, to, 0);
    const descend = chain.slice(0, -1).reverse().map(pv);
    if (p3.length && descend.length && descend[descend.length - 1].distanceTo(p3[0]) < 0.3) p3.shift();
    return p1.concat(descend, p3);
  }
}
