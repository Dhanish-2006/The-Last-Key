import * as THREE from 'three';
import { World, FLOOR_Y, UPPER_Y, SPAWN, EXIT, PLAY_BOUNDS } from './world.js';
import { GrannyAI, DIFFICULTIES } from './granny.js';
import { AudioEngine } from './audio.js';
import { LEVELS, KEY_SPOTS } from './levels.js';

const $ = (id) => document.getElementById(id);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const damp = (cur, target, lambda, dt) => cur + (target - cur) * (1 - Math.exp(-lambda * dt));

// ------------------------------- DOM handles --------------------------------
const canvas = $('game');
const hud = $('hud'), menu = $('menu'), howto = $('howto'), pauseEl = $('pause'), deathEl = $('death'), winEl = $('win');
const jumpscare = $('jumpscare'), introCaption = $('intro-caption'), fade = $('fade'), flash = $('flash'), danger = $('danger'), hurt = $('hurt');
const promptEl = $('prompt'), promptText = $('prompt-text'), subtitleEl = $('subtitle'), threatEl = $('threat');
const crosshair = $('crosshair'), pauseHint = $('pause-hint');
const startBtn = $('start-btn'), startLabel = $('start-label'), loadText = $('load-text'), loadFill = $('load-fill'), loadLine = document.querySelector('.load-line');

// ------------------------------- Renderer -----------------------------------
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x05070c);
scene.fog = new THREE.FogExp2(0x080b12, 0.017);

const camera = new THREE.PerspectiveCamera(72, window.innerWidth / window.innerHeight, 0.045, 170);
camera.rotation.order = 'YXZ';
scene.add(camera);
const BASE_FOV = 72;

// Base lighting: thin moonlight and cold fill. The flashlight does most of the work.
const hemi = new THREE.HemisphereLight(0x4c5c7d, 0x1c140f, 0.52); scene.add(hemi);
const moon = new THREE.DirectionalLight(0x8ea4d4, 0.32); moon.position.set(-14, 22, 8); scene.add(moon);
const ambient = new THREE.AmbientLight(0x333844, 0.22); scene.add(ambient);

// Flashlight attached to the camera.
const flashlight = new THREE.SpotLight(0xffe6bd, 60, 30, 0.56, 0.72, 1.4);
flashlight.position.set(0.16, -0.14, 0.06);
flashlight.target.position.set(0, -0.06, -5.5);
camera.add(flashlight); camera.add(flashlight.target);
const nearFill = new THREE.PointLight(0xffdfb6, 1.8, 5.2, 2); nearFill.position.set(0.1, -0.05, 0.05); camera.add(nearFill);

// A soft light used only for the title screen (points at the front door from the hall).
const menuLight = new THREE.SpotLight(0xffc78a, 95, 15, 0.85, 0.85, 1.35);
menuLight.position.set(2.4, FLOOR_Y + 2.0, -0.4); menuLight.target.position.set(EXIT.x, FLOOR_Y + 1.3, EXIT.z); scene.add(menuLight, menuLight.target);

// ------------------------------- Globals ------------------------------------
const audio = new AudioEngine();
const world = new World(scene, renderer);
let granny = null;
let state = 'loading';
let difficulty = 'normal';
let gameTime = 0;
let keysFound = 0;
let winning = false;
let introShown = false;
let keys = new Set();
const texLoader = new THREE.TextureLoader();

const player = {
  pos: SPAWN.clone(), footY: FLOOR_Y, viewY: FLOOR_Y, fallVel: 0, falling: false, yaw: Math.PI, pitch: -0.035, vel: new THREE.Vector3(),
  crouching: false, sprinting: false, stamina: 1, staminaDelay: 0, eyeHeight: 1.62, bobPhase: 0, stepDist: 0,
  flashlightOn: true, radius: 0.3, hidden: false, moving: false, shake: 0,
};
const STEP_UP = 0.62; // highest stair tread the player can climb in one move
let promptTarget = null; // {type:'key', key} | {type:'door'}
let lastPromptText = '';
let toastTimers = [];
let subtitleTimer = null;
let startedWithLock = false;
let ignoreUnlock = false;
let pointerLocked = false;
let deathTimer = null;
let winTimer = null;
let senseLevel = -1;
let lastTime = performance.now();
let wallTime = 0;
let aiFrozen = false;

// ------------------------------- Levels --------------------------------------
let levelIndex = 0;
const level = () => LEVELS[levelIndex];
function updateMetaLabel() {
  const text = `${level().label} · ${DIFFICULTIES[difficulty].label}`;
  $('difficulty-label').textContent = text;
  $('pause-diff').textContent = text;
}
function setLevel(i) {
  levelIndex = clamp(Number(i) || 0, 0, LEVELS.length - 1);
  document.querySelectorAll('.level-btn').forEach((b) => b.classList.toggle('active', Number(b.dataset.level) === levelIndex));
  $('level-blurb').textContent = level().blurb;
  updateMetaLabel();
}

// ------------------------------- Boot ---------------------------------------
async function boot() {
  updateLoad(0.03, 'Waking the old house…');
  try {
    const [faceTex, hairTex, bodyTex, eyesTex] = await Promise.all([
      texLoader.loadAsync('/textures/granny_face_mask.png'),
      texLoader.loadAsync('/textures/granny_hair.png'),
      texLoader.loadAsync('/textures/granny_body.png'),
      texLoader.loadAsync('/textures/granny_eyes.png'),
    ]);
    faceTex.colorSpace = THREE.SRGBColorSpace; bodyTex.colorSpace = THREE.SRGBColorSpace; eyesTex.colorSpace = THREE.SRGBColorSpace;
    updateLoad(0.08, 'Opening the front door…');
    await world.load((p) => updateLoad(0.08 + p * 0.82, p < 0.45 ? 'Dusting off the rooms…' : p < 0.86 ? 'Hanging the wallpaper…' : 'Waking Granny…'));
    updateLoad(0.94, 'Waking Granny…');
    granny = new GrannyAI(scene, world, { faceTex, hairTex, bodyTex, eyesTex });
    updateLoad(1, 'Ready.');
    finishLoading();
  } catch (err) {
    console.error(err);
    loadText.textContent = 'The house could not be loaded. Check your connection and refresh.';
    loadText.style.color = '#e56a60';
  }
}

function updateLoad(p, text) {
  loadFill.style.width = `${Math.round(clamp(p, 0, 1) * 100)}%`;
  loadText.textContent = text;
  loadLine.classList.add('loading');
}

function finishLoading() {
  state = 'menu';
  loadLine.classList.remove('loading');
  loadText.textContent = '';
  startBtn.disabled = false;
  startLabel.textContent = 'Enter the house';
  window.__ready = true;
  exposeDebug();
}

// ------------------------------ UI helpers ----------------------------------
function showScreen(el) { el.classList.remove('hidden', 'closing'); }
function hideScreen(el) { el.classList.add('hidden'); }

function setKeyUI() {
  $('key-count').textContent = String(keysFound);
  document.querySelectorAll('.key-slot').forEach((el, i) => el.classList.toggle('found', i < keysFound));
  $('objective-text').textContent = keysFound >= 3 ? 'Escape through the front door' : 'Unlock the front door';
}

function showSubtitle(text, duration = 3600) {
  subtitleEl.textContent = text; subtitleEl.classList.add('show');
  clearTimeout(subtitleTimer); subtitleTimer = setTimeout(() => subtitleEl.classList.remove('show'), duration);
}

function toast(text, type = '') {
  const el = document.createElement('div'); el.className = `toast ${type}`; el.textContent = text;
  $('toast-stack').appendChild(el);
  setTimeout(() => { el.classList.add('out'); setTimeout(() => el.remove(), 450); }, 3200);
}

function fmtTime(t) { const s = Math.max(0, Math.floor(t)); return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`; }

function setDifficulty(key) {
  difficulty = key;
  document.querySelectorAll('.diff-btn').forEach((b) => b.classList.toggle('active', b.dataset.diff === key));
  updateMetaLabel();
  audio.click();
}

// ------------------------------ Round control -------------------------------
function resetPlayer() {
  player.pos.copy(SPAWN); player.footY = FLOOR_Y; player.viewY = FLOOR_Y; player.fallVel = 0; player.falling = false; player.yaw = Math.PI; player.pitch = -0.035; player.vel.set(0, 0, 0);
  player.crouching = false; player.sprinting = false; player.stamina = 1; player.staminaDelay = 0; player.eyeHeight = 1.62;
  player.bobPhase = 0; player.stepDist = 0; player.flashlightOn = true; player.hidden = false; player.moving = false; player.shake = 0;
  keys.clear();
}

function resetRound(withIntro = true) {
  if (deathTimer) { clearTimeout(deathTimer); deathTimer = null; }
  if (winTimer) { clearTimeout(winTimer); winTimer = null; }
  keysFound = 0; gameTime = 0; winning = false;
  world.exitOpen = false;
  const d = world.exitDoor;
  d.progress = 0; d.opening = false; d.unlockedAll = false; d.hinge.rotation.y = 0; d.outsideLight.intensity = 0; d.lightCardMat.opacity = 0; d.setKeyCount(0);
  for (const key of world.keys) { key.collected = false; key.group.visible = true; }
  const lv = level();
  world.setKeyPlacements(lv.keys.map((id) => KEY_SPOTS[id]));
  resetPlayer();
  granny.reset({ x: lv.grannyStart[0], z: lv.grannyStart[1] }, lv.waypoints.map(([x, z, fl]) => ({ x, z, y: fl === 'upper' ? UPPER_Y : FLOOR_Y })), difficulty, lv.enemy);
  granny.group.visible = true;
  setKeyUI();
  danger.classList.remove('chasing', 'close'); threatEl.classList.remove('show'); hurt.style.opacity = '0';
  promptEl.classList.add('hidden'); promptTarget = null; lastPromptText = '';
  subtitleEl.classList.remove('show'); $('toast-stack').innerHTML = '';
  jumpscare.classList.add('hidden'); fade.classList.remove('on', 'white'); flash.classList.remove('fire');
  senseLevel = -1;
  introCaption.classList.add('hidden'); introCaption.classList.remove('out');
  if (withIntro) { introCaption.classList.remove('hidden'); }
}

function startGame(diff = difficulty, lvl = levelIndex) {
  if (!granny || !['menu', 'dead', 'won', 'paused'].includes(state)) return;
  difficulty = diff;
  setLevel(lvl);
  audio.init(); audio.resume(); audio.playMusic(); audio.click();
  menu.classList.add('closing'); howto.classList.add('hidden'); pauseEl.classList.add('hidden'); deathEl.classList.add('hidden'); winEl.classList.add('hidden');
  resetRound(true);
  hud.classList.remove('hidden');
  menuLight.visible = false; flashlight.visible = true; hemi.intensity = 0.42; ambient.intensity = 0.17;
  state = 'playing';
  requestLock();
  // intro caption fade timing
  if (withIntroTimer) clearTimeout(withIntroTimer);
  withIntroTimer = setTimeout(() => { introCaption.classList.add('out'); setTimeout(() => introCaption.classList.add('hidden'), 1500); }, 5200);
  lastTime = performance.now();
}
let withIntroTimer = null;

function pauseGame() {
  if (state !== 'playing' || winning) return;
  state = 'paused'; keys.clear();
  $('pause-time').textContent = fmtTime(gameTime); $('pause-keys').textContent = `${keysFound} / 3`; updateMetaLabel();
  pauseEl.classList.remove('hidden'); audio.click(); audio.setChase(0); audio.pauseMusic();
  releaseLock();
}

function resumeGame() {
  if (state !== 'paused') return;
  pauseEl.classList.add('hidden'); audio.resume(); audio.playMusic(); audio.click(); state = 'playing'; keys.clear(); lastTime = performance.now(); requestLock();
}

function quitToMenu() {
  state = 'menu'; keys.clear(); releaseLock();
  pauseEl.classList.add('hidden'); deathEl.classList.add('hidden'); winEl.classList.add('hidden'); hud.classList.add('hidden'); howto.classList.add('hidden'); jumpscare.classList.add('hidden');
  fade.classList.remove('on', 'white'); won = false; winning = false;
  menu.classList.remove('closing'); resetRound(false); menuLight.visible = true; flashlight.visible = false; hemi.intensity = 0.52; ambient.intensity = 0.22;
  granny.group.visible = false; danger.classList.remove('chasing', 'close'); threatEl.classList.remove('show');
  startBtn.disabled = false; startLabel.textContent = 'Enter the house'; audio.setChase(0); audio.pauseMusic(true);
}
let won = false;

function onCaught() {
  if (state !== 'playing' || winning) return;
  state = 'dying'; keys.clear(); player.vel.set(0, 0, 0); winning = true;
  audio.setChase(0); danger.classList.remove('chasing', 'close'); threatEl.classList.remove('show'); hurt.style.opacity = '1';
  audio.jumpscare();
  jumpscare.classList.remove('hidden');
  flash.classList.remove('fire'); void flash.offsetWidth; flash.classList.add('fire');
  if (promptEl) promptEl.classList.add('hidden');
  releaseLock();
  deathTimer = setTimeout(() => {
    jumpscare.classList.add('hidden'); hurt.style.opacity = '0';
    state = 'dead';
    $('death-copy').textContent = keysFound >= 3 ? 'So close. The locks were almost yours.' : keysFound > 0 ? `You found ${keysFound} of 3 keys. The house keeps the rest.` : 'The house keeps what it catches.';
    $('death-stats').innerHTML = `<div><span>Survived</span><b>${fmtTime(gameTime)}</b></div><div><span>Keys found</span><b>${keysFound} / 3</b></div><div><span>Level</span><b>${level().label}</b></div>`;
    deathEl.classList.remove('hidden'); hud.classList.add('hidden');
  }, 1550);
}

function onEscape() {
  if (state !== 'playing' || winning) return;
  winning = true; state = 'escaping'; keys.clear(); player.vel.set(0, 0, 0);
  audio.unlock(); audio.setChase(0); world.exitDoor.open(); world.exitOpen = true;
  danger.classList.remove('chasing', 'close'); threatEl.classList.remove('show'); promptEl.classList.add('hidden');
  releaseLock();
  winTimer = setTimeout(() => { fade.classList.add('white'); fade.classList.add('on'); }, 1000);
  winTimer = setTimeout(() => {
    state = 'won'; won = true; hud.classList.add('hidden');
    const lv = level(), next = LEVELS[levelIndex + 1] || null;
    $('win-copy').textContent = next
      ? `You escaped ${lv.name}. But she has hidden the keys again.`
      : 'The cold air tastes like freedom. Behind you, something strikes the door.';
    $('win-stats').innerHTML = `<div><span>Escape time</span><b>${fmtTime(gameTime)}</b></div><div><span>Level</span><b>${lv.label}</b></div><div><span>Mode</span><b>${DIFFICULTIES[difficulty].label}</b></div>`;
    const nextBtn = $('next-btn');
    if (next) { nextBtn.textContent = `Next level: ${next.name}`; nextBtn.classList.remove('hidden'); } else nextBtn.classList.add('hidden');
    winEl.classList.remove('hidden');
    setTimeout(() => fade.classList.remove('on'), 60);
    setTimeout(() => fade.classList.remove('white'), 800);
  }, 2100);
}

// --------------------------- Pointer lock / input ---------------------------
function requestLock() {
  try {
    const p = canvas.requestPointerLock && canvas.requestPointerLock();
    if (p && p.then) p.then(() => { startedWithLock = true; }).catch(() => { pauseHint.classList.remove('hidden'); });
  } catch (e) { /* pointer lock unavailable: keyboard still works */ }
}
function releaseLock() {
  ignoreUnlock = true;
  if (document.pointerLockElement) { try { document.exitPointerLock(); } catch (e) {} }
  setTimeout(() => { ignoreUnlock = false; }, 80);
  pointerLocked = false; pauseHint.classList.add('hidden');
}
document.addEventListener('pointerlockchange', () => {
  pointerLocked = document.pointerLockElement === canvas;
  if (pointerLocked) { startedWithLock = true; pauseHint.classList.add('hidden'); }
  else if (state === 'playing' && !ignoreUnlock && startedWithLock) pauseGame();
});
canvas.addEventListener('click', () => { if (state === 'playing' && !pointerLocked) requestLock(); });
document.addEventListener('mousemove', (e) => {
  if (state !== 'playing' || winning) return;
  if (!pointerLocked && !window.__forceMouseLook) return;
  const sens = 0.00205;
  player.yaw -= (e.movementX || 0) * sens;
  player.pitch = clamp(player.pitch - (e.movementY || 0) * sens, -1.38, 1.38);
});

window.addEventListener('keydown', (e) => {
  if (e.code === 'Escape') {
    if (state === 'playing' && !pointerLocked) { e.preventDefault(); pauseGame(); }
    else if (state === 'paused') { e.preventDefault(); resumeGame(); }
    return;
  }
  if (state !== 'playing') return;
  if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault();
  if (e.repeat) return;
  keys.add(e.code);
  if (e.code === 'KeyF') toggleFlashlight();
  else if (e.code === 'KeyE') interact();
});
window.addEventListener('keyup', (e) => keys.delete(e.code));
window.addEventListener('blur', () => keys.clear());
document.addEventListener('visibilitychange', () => { if (document.hidden && state === 'playing') pauseGame(); });

function toggleFlashlight() {
  player.flashlightOn = !player.flashlightOn;
  audio.click();
  toast(player.flashlightOn ? 'Flashlight on' : 'Flashlight off');
}

// ------------------------------- Interaction --------------------------------
function findInteraction() {
  const fx = -Math.sin(player.yaw), fz = -Math.cos(player.yaw);
  let best = null, bestDist = 2.35;
  // keys
  let nearestKey = null, nearestDist = 1e9;
  for (const key of world.keys) {
    if (key.collected) continue;
    const gx = key.group.position.x, gz = key.group.position.z; const dx = gx - player.pos.x, dz = gz - player.pos.z; const d = Math.hypot(dx, dz);
    const dy = (key.floorY ?? FLOOR_Y) - player.footY;
    const d3 = Math.hypot(d, dy);
    if (d3 < nearestDist) { nearestDist = d3; nearestKey = key; }
    if (Math.abs(dy) > 1.3) continue; // the key is on another floor: you cannot reach it from here
    const facing = (dx * fx + dz * fz) / Math.max(0.001, d);
    if (d < bestDist && facing > 0.05) { best = { type: 'key', key }; bestDist = d; }
  }
  // exit door
  const ddx = EXIT.x - player.pos.x, ddz = EXIT.z - player.pos.z; const dd = Math.hypot(ddx, ddz);
  const doorFacing = (ddx * fx + ddz * fz) / Math.max(0.001, dd);
  if (player.pos.z < 4.05 && dd < 3.6 && doorFacing > 0.35 && (!best || dd < bestDist + 0.5)) best = { type: 'door' };
  return { best, nearestKey, nearestDist };
}

function interact() {
  if (state !== 'playing' || winning) return;
  const { best } = findInteraction();
  if (!best) return;
  if (best.type === 'key') collectKey(best.key);
  else if (best.type === 'door') tryDoor();
}

function collectKey(key) {
  if (key.collected) return;
  key.collected = true; key.group.visible = false; keysFound++;
  world.exitDoor.setKeyCount(keysFound); setKeyUI();
  audio.keyPickup(keysFound - 1);
  granny.hear(player.pos, 5.8, player.footY);
  flash.style.background = 'radial-gradient(circle at center, rgba(255,220,140,0.55), rgba(0,0,0,0) 65%)';
  flash.classList.remove('fire'); void flash.offsetWidth; flash.classList.add('fire');
  const lines = { 1: `“${key.name}.” One lock down — two to go.`, 2: `“${key.name}.” One more.` };
  showSubtitle(lines[keysFound] || `“${key.name}.” That is all three. Get to the front door.`, keysFound === 3 ? 4300 : 3200);
  toast(`${key.where}: key found (${keysFound}/3)`);
  if (keysFound === 3) { $('objective-text').textContent = 'Escape through the front door'; toast('All three padlocks can be opened', 'blood'); }
}

function tryDoor() {
  if (keysFound >= 3) { onEscape(); return; }
  audio.rattle(); granny.hear(player.pos, 8.5, player.footY);
  const lines = [
    'The front door will not move. Three padlocks hold it shut.',
    'Three padlocks. Three keys. None of them are in your pocket yet.',
    'It rattles loud enough to wake the dead. Find the keys first.',
  ];
  showSubtitle(lines[Math.floor(Math.random() * lines.length)], 3200);
  toast('The door rattles — she heard that', 'blood');
  flash.style.background = 'radial-gradient(circle at center, rgba(200,30,20,0.45), rgba(0,0,0,0) 65%)';
  flash.classList.remove('fire'); void flash.offsetWidth; flash.classList.add('fire');
  player.shake = 0.45;
}

// ------------------------------- Player update ------------------------------
// Can the player stand at (nx, nz)? Returns the foot height to use, or null when a wall blocks the body.
// A blocked move is retried as a stair step: probe the floor a little ahead, at the target itself,
// and just to either side of the target, and lift the body onto any tread within the step limit.
function stepHeight(nx, nz, ux, uz) {
  const fy = player.footY;
  if (!world.bodyCollides(nx, nz, fy, player.radius, ux, uz)) return fy;
  // The body can already be brushing an obstacle at the current spot (sliding along a wall, a stair riser,
  // a door frame). Then any move that keeps the same clearance is fine and must not stop the player.
  const here = world.bodyClearance(player.pos.x, player.pos.z, fy, player.radius, ux, uz);
  // A small slack (3 cm) lets the body slide along furniture and door frames and never wedge in a corner.
  const need = Math.max(0.01, Math.min(here, player.radius) - 0.03);
  if (here < player.radius && world.bodyClearance(nx, nz, fy, player.radius, ux, uz) >= need) return fy;
  const px = nx + ux * 0.32, pz = nz + uz * 0.32;
  const limit = world.stepLimitAt(px, pz) || STEP_UP;
  const sx = -uz * 0.24, sz = ux * 0.24; // sideways from the move direction
  const probes = [[px, pz], [nx, nz], [nx + sx, nz + sz], [nx - sx, nz - sz]];
  for (const [cx, cz] of probes) {
    const probe = world.floorAt(cx, cz, fy + limit + 0.05, fy + 0.03);
    if (probe === null || probe <= fy + 0.03 || probe > fy + limit) continue;
    if (world.bodyClearance(nx, nz, probe, player.radius, ux, uz) >= need) return probe;
  }
  return null;
}
const keyDir = { f: 0, r: 0 };
function updatePlayer(dt, time) {
  const wantCrouch = keys.has('KeyC') || keys.has('ControlLeft');
  player.crouching = wantCrouch;
  keyDir.f = (keys.has('KeyW') || keys.has('ArrowUp') ? 1 : 0) - (keys.has('KeyS') || keys.has('ArrowDown') ? 1 : 0);
  keyDir.r = (keys.has('KeyD') || keys.has('ArrowRight') ? 1 : 0) - (keys.has('KeyA') || keys.has('ArrowLeft') ? 1 : 0);
  const len = Math.hypot(keyDir.f, keyDir.r) || 1; keyDir.f /= len; keyDir.r /= len;
  const hasInput = Math.hypot(keyDir.f, keyDir.r) > 0.01 && (keys.has('KeyW') || keys.has('KeyS') || keys.has('KeyA') || keys.has('KeyD') || keys.has('ArrowUp') || keys.has('ArrowDown') || keys.has('ArrowLeft') || keys.has('ArrowRight'));
  const shift = keys.has('ShiftLeft') || keys.has('ShiftRight');
  const wantSprint = shift && hasInput && keyDir.f > 0 && !player.crouching && player.stamina > 0.02 && !player.sprintingLock;
  player.sprinting = wantSprint;
  // stamina
  if (player.sprinting) {
    player.stamina = Math.max(0, player.stamina - dt * 0.2); player.staminaDelay = 0.7;
    if (player.stamina <= 0) { player.sprinting = false; player.sprintingLock = true; toast('Out of breath', 'blood'); }
  } else {
    player.staminaDelay = Math.max(0, player.staminaDelay - dt);
    if (player.staminaDelay <= 0) player.stamina = Math.min(1, player.stamina + dt * 0.16);
  }
  if (player.stamina > 0.3) player.sprintingLock = false;

  const speed = player.crouching ? 1.22 : player.sprinting ? 4.55 : keyDir.f < 0 ? 2.0 : 2.55;
  const fx = -Math.sin(player.yaw), fz = -Math.cos(player.yaw); const rx = Math.cos(player.yaw), rz = -Math.sin(player.yaw);
  const targetVx = (fx * keyDir.f + rx * keyDir.r) * speed, targetVz = (fz * keyDir.f + rz * keyDir.r) * speed;
  const accel = hasInput ? 13 : 16;
  player.vel.x = damp(player.vel.x, targetVx, accel, dt); player.vel.z = damp(player.vel.z, targetVz, accel, dt);
  // Move with collision, in two sub-steps to avoid tunnelling when sprinting.
  const steps = dt > 0.034 ? 2 : 1; const prevX = player.pos.x, prevZ = player.pos.z;
  for (let s = 0; s < steps; s++) {
    const dx = player.vel.x * dt / steps, dz = player.vel.z * dt / steps;
    const dl = Math.hypot(dx, dz); if (dl < 1e-6) continue;
    const ux = dx / dl, uz = dz / dl;
    const ny = stepHeight(player.pos.x + dx, player.pos.z, ux, 0);
    if (ny !== null) { player.pos.x += dx; if (ny > player.footY) player.footY = ny; } else player.vel.x = 0;
    const nz = stepHeight(player.pos.x, player.pos.z + dz, 0, uz);
    if (nz !== null) { player.pos.z += dz; if (nz > player.footY) player.footY = nz; } else player.vel.z = 0;
  }
  player.pos.x = clamp(player.pos.x, PLAY_BOUNDS.minX + 0.3, PLAY_BOUNDS.maxX - 0.3);
  player.pos.z = clamp(player.pos.z, PLAY_BOUNDS.minZ + 0.3, PLAY_BOUNDS.maxZ - 0.3);
  // Ground follow: walk down small drops, and fall to the floor below when there is nothing under the feet.
  const fy = world.floorAt(player.pos.x, player.pos.z, player.footY + 0.62, player.footY - 0.85);
  if (fy !== null && fy <= player.footY + 0.56 && fy >= player.footY - 0.8) {
    player.footY = damp(player.footY, fy, 16, dt); player.falling = false; player.fallVel = 0;
  } else if (fy === null && player.footY > FLOOR_Y + 0.5) {
    const land = world.floorAt(player.pos.x, player.pos.z, player.footY - 0.86, FLOOR_Y - 0.5);
    if (land !== null && land >= FLOOR_Y - 0.45) {
      player.falling = true; player.fallVel = Math.max(-18, player.fallVel - 22 * dt);
      player.footY = Math.max(land, player.footY + player.fallVel * dt);
    }
  }
  // Safety net: never leave the player under the ground floor.
  if (player.footY < FLOOR_Y - 0.9) { player.pos.copy(SPAWN); player.footY = FLOOR_Y; player.viewY = FLOOR_Y; player.vel.set(0, 0, 0); player.fallVel = 0; player.falling = false; }
  const moved = Math.hypot(player.pos.x - prevX, player.pos.z - prevZ);
  player.moving = moved > 0.001;
  // Footsteps / noise
  if (player.moving) {
    player.bobPhase += dt * (player.sprinting ? 11.5 : player.crouching ? 5.4 : 8.2);
    player.stepDist += moved;
    const stride = player.crouching ? 0.62 : player.sprinting ? 1.25 : 0.86;
    if (player.stepDist >= stride) {
      player.stepDist = 0;
      audio.footstep(player.crouching ? 0.38 : player.sprinting ? 1.0 : 0.68, player.crouching);
      const noise = player.crouching ? 1.25 : player.sprinting ? 9.5 : 3.8;
      granny.hear(player.pos, noise, player.footY);
    }
  } else { player.bobPhase += dt * 1.2; player.stepDist = Math.max(0, player.stepDist - dt * 0.3); }
  // Eye height and camera
  const targetEye = player.crouching ? 0.96 : 1.62;
  player.eyeHeight = damp(player.eyeHeight, targetEye, 10, dt);
  const bob = Math.sin(player.bobPhase) * (player.sprinting ? 0.036 : player.crouching ? 0.015 : 0.022) * (player.moving ? 1 : 0.18);
  const idle = Math.sin(time * 1.35) * 0.006;
  if (Math.abs(player.viewY - player.footY) > 1.4) player.viewY = player.footY;
  else player.viewY = damp(player.viewY, player.footY, 18, dt);
  camera.position.set(player.pos.x, player.viewY + player.eyeHeight + bob + idle, player.pos.z);
  // shake decays quickly; danger adds a subtle tremble
  player.shake = Math.max(0, player.shake - dt * 1.2);
  const gd = Math.hypot(granny.pos.x - player.pos.x, granny.pos.z - player.pos.z);
  const chaseShake = granny.chaseAmount * clamp(1 - gd / 9, 0, 1) * 0.014;
  const sh = chaseShake * 30 + player.shake * 0.045;
  const shakeX = (Math.sin(time * 37.1) + Math.sin(time * 23.7)) * 0.5 * sh;
  const shakeY = (Math.sin(time * 41.3) + Math.sin(time * 17.9)) * 0.5 * sh;
  camera.rotation.set(player.pitch + shakeY, player.yaw + shakeX, Math.sin(player.bobPhase) * 0.008 * (player.moving ? 1 : 0) + shakeX * 0.4);
  // FOV kick when sprinting
  const targetFov = BASE_FOV + (player.sprinting ? 4.5 : 0);
  camera.fov = damp(camera.fov, targetFov, 5, dt); camera.updateProjectionMatrix();
  // flashlight
  const flickerBase = 0.93 + Math.sin(time * 31) * 0.035 + Math.sin(time * 13.3) * 0.03;
  const dangerFlicker = granny.chaseAmount * clamp(1 - gd / 8, 0, 1) * (Math.random() < 0.08 ? 0.45 : 0.12);
  flashlight.intensity = player.flashlightOn ? 60 * Math.max(0.35, flickerBase - dangerFlicker) : 0;
  nearFill.intensity = player.flashlightOn ? 1.8 : 0.3;
}

// ------------------------------- HUD update ---------------------------------
function updateHUD(dt, time) {
  $('timer').textContent = fmtTime(gameTime);
  const sf = $('stamina-fill'); sf.style.width = `${Math.round(player.stamina * 100)}%`; sf.classList.toggle('low', player.stamina < 0.28);

  const { best, nearestKey, nearestDist } = findInteraction();
  promptTarget = best;
  if (best) {
    let text = '';
    if (best.type === 'key') text = `Take the ${best.key.name.toLowerCase()}`;
    else if (keysFound >= 3) text = 'Unlock the front door';
    else text = `Front door — locked (${keysFound}/3 keys)`;
    if (text !== lastPromptText) { promptText.textContent = text; lastPromptText = text; }
    promptEl.classList.remove('hidden'); crosshair.classList.add('active');
  } else { promptEl.classList.add('hidden'); crosshair.classList.remove('active'); }

  // key sense (hot / cold guidance)
  let lvl = 0, senseText = 'The keys are hidden in the house.';
  if (keysFound >= 3) { lvl = 3; senseText = 'All three keys found. Run for the front door.'; }
  else if (nearestKey) {
    const d = nearestDist;
    if (d < 2.6) { lvl = 3; senseText = 'Burning — it is right in front of you.'; }
    else if (d < 7) { lvl = 2; senseText = `Hot — a key is close. (${Math.round(d)} m)`; }
    else if (d < 12.5) { lvl = 1; senseText = `Warm — a key is near. (${Math.round(d)} m)`; }
    else { lvl = 0; senseText = `Cold — nearest key is ${Math.round(d)} m away.`; }
  }
  if (lvl !== senseLevel) {
    senseLevel = lvl; const el = $('key-sense'); el.classList.remove('warm', 'hot', 'burning'); if (lvl === 1) el.classList.add('warm'); if (lvl === 2) el.classList.add('hot'); if (lvl === 3) el.classList.add('burning');
  }
  $('key-sense-text').textContent = senseText;

  // danger + audio feedback (3D distance: she may be right above or below you)
  const dx = granny.pos.x - player.pos.x, dz = granny.pos.z - player.pos.z; const gd = Math.hypot(dx, dz, granny.pos.y - player.footY);
  const chasing = granny.state === 'chase';
  danger.classList.toggle('chasing', chasing);
  danger.classList.toggle('close', chasing && gd < 3.4);
  threatEl.classList.toggle('show', chasing);
  threatEl.textContent = granny.state === 'search' ? 'SHE IS CLOSE' : granny.state === 'investigate' ? 'SHE HEARD YOU' : 'SHE SEES YOU';
  if (granny.state === 'search' || granny.state === 'investigate') { threatEl.classList.toggle('show', gd < 7.5); }
  const prox = clamp(1 - gd / 10, 0, 1) * (0.35 + granny.chaseAmount * 0.65);
  audio.proximity = prox;
  audio.setChase(chasing ? 1 : granny.state === 'investigate' || granny.state === 'search' ? 0.35 + prox * 0.25 : Math.max(0, 0.35 - gd / 18));
}

// ------------------------------- Main loop ----------------------------------
function tick(dt) {
  wallTime += dt; const time = wallTime;

  if (state === 'playing') {
    gameTime += dt;
    updatePlayer(dt, time);
    if (!aiFrozen) granny.update(dt, time, player, {
      onCaught,
      onChaseStart: () => { player.shake = 0.8; toast('She has seen you. Break line of sight.', 'blood'); },
      onLost: () => { toast('She lost you — for now'); },
      onStep: (gpos, gd, los, isChase) => {
        const dx = gpos.x - camera.position.x, dz = gpos.z - camera.position.z;
        const rx = Math.cos(player.yaw), rz = -Math.sin(player.yaw); const pan = clamp((dx * rx + dz * rz) / Math.max(1.5, gd), -0.85, 0.85);
        let vol = clamp(1 - gd / (isChase ? 18 : 13), 0, 1) ** 1.6 * (isChase ? 0.62 : 0.38);
        if (!los) vol *= 0.55;
        audio.grannyStep(vol, pan);
      },
    });
    updateHUD(dt, time);
    if (state === 'playing') world.update(dt, time); else world.update(dt * 0.35, time);
  } else if (state === 'escaping') {
    gameTime += dt;
    granny.group.visible = false;
    world.update(dt, time);
    camera.position.set(player.pos.x, player.footY + player.eyeHeight, player.pos.z);
    const targetYaw = Math.atan2(-(EXIT.x - player.pos.x), -(EXIT.z - player.pos.z));
    player.yaw = damp(player.yaw, targetYaw, 3, dt); player.pitch = damp(player.pitch, -0.02, 3, dt);
    camera.rotation.set(player.pitch, player.yaw, 0);
    flashlight.intensity = 60;
  } else if (state === 'dying') {
    world.update(dt * 0.2, time);
    camera.rotation.z = Math.sin(time * 54) * 0.03; camera.position.x += Math.sin(time * 47) * 0.018; camera.position.y += Math.cos(time * 43) * 0.014;
  } else if (state === 'menu' || state === 'loading') {
    world.update(dt, time);
    const t = time * 0.12;
    camera.position.set(1.75 + Math.sin(t) * 0.75, FLOOR_Y + 1.62 + Math.sin(t * 1.7) * 0.04, 0.15 + Math.cos(t * 0.8) * 0.55);
    camera.lookAt(EXIT.x - 0.15 + Math.sin(t * 0.6) * 0.25, FLOOR_Y + 1.36, EXIT.z);
    camera.fov = 58; camera.updateProjectionMatrix();
    flashlight.visible = false; menuLight.visible = true; hemi.intensity = 0.55; ambient.intensity = 0.24;
  } else if (state === 'paused' || state === 'dead' || state === 'won') {
    world.update(dt * 0.25, time);
    if (state === 'dead' || state === 'won') { camera.rotation.z = Math.sin(time * 0.45) * 0.006; }
  }

  audio.update(dt, state === 'playing' || state === 'escaping');
}

function animate(now) {
  requestAnimationFrame(animate);
  const dtRaw = (now - lastTime) / 1000; lastTime = now;
  const dt = clamp(dtRaw, 0.0001, 0.05);
  tick(dt);
  renderer.render(scene, camera);
}

// Headless step helper for automated checks: advances the simulation without drawing.
function simulate(seconds, step = 1 / 60) {
  const n = Math.max(1, Math.round(seconds / step));
  for (let i = 0; i < n; i++) tick(step);
}

// ------------------------------- Events -------------------------------------
document.querySelectorAll('.diff-btn').forEach((b) => b.addEventListener('click', () => setDifficulty(b.dataset.diff)));
document.querySelectorAll('.level-btn').forEach((b) => b.addEventListener('click', () => { setLevel(Number(b.dataset.level)); audio.click(); }));
startBtn.addEventListener('click', () => startGame(difficulty));
$('howto-btn').addEventListener('click', () => { audio.init(); audio.click(); howto.classList.remove('hidden'); });
$('howto-close').addEventListener('click', () => { audio.click(); howto.classList.add('hidden'); });
$('howto-ok').addEventListener('click', () => { audio.click(); howto.classList.add('hidden'); });
howto.addEventListener('click', (e) => { if (e.target === howto) howto.classList.add('hidden'); });
$('pause-btn').addEventListener('click', () => { if (state === 'playing') pauseGame(); });
$('resume-btn').addEventListener('click', resumeGame);
$('restart-btn').addEventListener('click', () => { if (state === 'paused') { state = 'menu'; startGame(difficulty); } });
$('quit-btn').addEventListener('click', quitToMenu);
$('retry-btn').addEventListener('click', () => { if (state === 'dead') { deathEl.classList.add('hidden'); state = 'menu'; startGame(difficulty); } });
$('death-menu-btn').addEventListener('click', quitToMenu);
$('next-btn').addEventListener('click', () => { if (state === 'won') { winEl.classList.add('hidden'); state = 'menu'; startGame(difficulty, levelIndex + 1); } });
$('again-btn').addEventListener('click', () => { if (state === 'won') { winEl.classList.add('hidden'); state = 'menu'; startGame(difficulty); } });
$('win-menu-btn').addEventListener('click', quitToMenu);

// Music volume sliders (main menu + pause menu)
const volSliders = [$('music-vol'), $('pause-music-vol')].filter(Boolean);
const volLabels = [$('music-vol-val'), $('pause-music-vol-val')];
function syncVolumeUI() {
  const pct = Math.round(audio.musicVol * 100);
  for (const s of volSliders) s.value = String(pct);
  for (const l of volLabels) if (l) l.textContent = `${pct}%`;
}
for (const s of volSliders) {
  s.addEventListener('input', () => { audio.setMusicVolume(Number(s.value) / 100); syncVolumeUI(); });
  s.addEventListener('change', () => { audio.click(); });
  // do not let slider clicks reach the game camera / keyboard handlers
  s.addEventListener('keydown', (e) => e.stopPropagation());
}
syncVolumeUI();

window.addEventListener('resize', () => {
  renderer.setSize(window.innerWidth, window.innerHeight);
  camera.aspect = window.innerWidth / window.innerHeight; camera.updateProjectionMatrix();
});

// --------------------------------- Debug API --------------------------------
function exposeDebug() {
  window.__game = {
    get state() { return state; }, get keysFound() { return keysFound; }, get gameTime() { return gameTime; }, get difficulty() { return difficulty; },
    get level() { return level().id; }, get levelIndex() { return levelIndex; }, levels: LEVELS, setLevel,
    world, player, granny: () => granny, camera, scene, renderer, audio,
    navInfo: () => world.nav.info, navReach: () => world.nav.reachablePoints(),
    start: (d, lvl) => { if (state === 'menu') startGame(d || difficulty, lvl === undefined ? levelIndex : lvl); },
    teleport: (x, z, yaw = player.yaw, pitch = 0) => { player.pos.set(x, player.footY, z); player.yaw = yaw; player.pitch = pitch; player.vel.set(0, 0, 0); },
    setPlayer: (x, z, yaw, pitch = 0) => { player.pos.set(x, FLOOR_Y, z); player.footY = FLOOR_Y; player.yaw = yaw; player.pitch = pitch; player.vel.set(0, 0, 0); },
    setGranny: (x, z, st = 'patrol', y = FLOOR_Y) => { granny.pos.set(x, y, z); granny.state = st; granny.path = []; granny.group.position.copy(granny.pos); },
    navStairs: () => world.nav.stairs,
    collectAll: () => { for (const k of world.keys) if (!k.collected) collectKey(k); },
    interact, pause: pauseGame, resume: resumeGame, quit: quitToMenu,
    keyPositions: () => world.keys.map((k) => ({ id: k.id, name: k.name, where: k.where, x: k.group.position.x, y: k.baseY, z: k.group.position.z, floorY: k.floorY, floor: k.floor, collected: k.collected })),
    grannyState: () => ({ state: granny.state, seen: granny.seen, x: granny.pos.x, y: granny.pos.y, z: granny.pos.z, path: granny.path.length, target: granny.target && [granny.target.x, granny.target.y, granny.target.z], wait: granny.wait, wpIndex: granny.wpIndex }),
    freezeAI: (v) => { aiFrozen = !!v; }, simulate, lowQuality: () => { renderer.setPixelRatio(0.55); renderer.setSize(window.innerWidth, window.innerHeight); },
    forceSeen: () => { granny.hear(player.pos, 50, player.footY); },
    exitDoor: () => ({ progress: world.exitDoor.progress, opening: world.exitDoor.opening, unlockedAll: world.exitDoor.unlockedAll }),
  };
}

// ------------------------------- Start --------------------------------------
requestAnimationFrame((t) => { lastTime = t; animate(t); });
boot();
