// Procedural sound plus two audio files: the background music and the catch scream.
const AUDIO_BASE = (import.meta.env && import.meta.env.BASE_URL) || '/';
const MUSIC_URL = AUDIO_BASE + 'audio/bgm.mp3';
const CATCH_URL = AUDIO_BASE + 'audio/catch.mp3';
const MUSIC_VOL_KEY = 'granny.music.volume';
const MUSIC_VOL_DEFAULT = 0.6;

export class AudioEngine {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.ready = false;
    this.creakTimer = 5;
    this.heartTimer = 0;
    this.chaseTarget = 0;
    this.chaseValue = 0;
    this.proximity = 0;
    this.noiseBuffer = null;
    this.music = null;
    this.musicWanted = false;
    this.musicVol = MUSIC_VOL_DEFAULT;
    this.catchBuffer = null;
    try { const v = parseFloat(window.localStorage.getItem(MUSIC_VOL_KEY)); if (Number.isFinite(v)) this.musicVol = Math.max(0, Math.min(1, v)); } catch (e) { /* storage blocked */ }
  }

  init() {
    if (this.ctx) { this.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    try {
      const ctx = this.ctx = new AC();
      this.master = ctx.createGain();
      this.master.gain.value = 0.85;
      const comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -16; comp.knee.value = 20; comp.ratio.value = 5; comp.attack.value = 0.005; comp.release.value = 0.25;
      this.master.connect(comp); comp.connect(ctx.destination);

      // reusable noise buffer
      const len = ctx.sampleRate * 3;
      const buf = ctx.createBuffer(1, len, ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
      this.noiseBuffer = buf;

      // ---- low drone bed ----
      this.droneGain = ctx.createGain(); this.droneGain.gain.value = 0;
      const droneFilter = ctx.createBiquadFilter(); droneFilter.type = 'lowpass'; droneFilter.frequency.value = 170; droneFilter.Q.value = 1.2;
      this.droneGain.connect(droneFilter); droneFilter.connect(this.master);
      for (const [freq, type, vol] of [[41, 'sawtooth', 0.2], [61.5, 'triangle', 0.16], [82.4, 'sine', 0.08]]) {
        const o = ctx.createOscillator(); o.type = type; o.frequency.value = freq;
        const g = ctx.createGain(); g.gain.value = vol; o.connect(g); g.connect(this.droneGain); o.start();
        const lfo = ctx.createOscillator(); lfo.frequency.value = 0.07 + Math.random() * 0.05; const lg = ctx.createGain(); lg.gain.value = freq * 0.012;
        lfo.connect(lg); lg.connect(o.frequency); lfo.start();
      }
      // ---- wind bed ----
      this.windGain = ctx.createGain(); this.windGain.gain.value = 0;
      const windSrc = ctx.createBufferSource(); windSrc.buffer = buf; windSrc.loop = true;
      const windFilter = ctx.createBiquadFilter(); windFilter.type = 'bandpass'; windFilter.frequency.value = 280; windFilter.Q.value = 0.55;
      windSrc.connect(windFilter); windFilter.connect(this.windGain); this.windGain.connect(this.master); windSrc.start();
      const windLfo = ctx.createOscillator(); windLfo.frequency.value = 0.09; const wlg = ctx.createGain(); wlg.gain.value = 0.035;
      windLfo.connect(wlg); wlg.connect(this.windGain.gain); windLfo.start();

      // ---- chase / tension layer ----
      this.tensionGain = ctx.createGain(); this.tensionGain.gain.value = 0;
      const tf = ctx.createBiquadFilter(); tf.type = 'lowpass'; tf.frequency.value = 520; tf.Q.value = 2;
      this.tensionGain.connect(tf); tf.connect(this.master);
      for (const [f, v] of [[55, 0.22], [58.27, 0.2], [110.6, 0.08]]) {
        const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = f; const g = ctx.createGain(); g.gain.value = v; o.connect(g); g.connect(this.tensionGain); o.start();
        const lfo = ctx.createOscillator(); lfo.frequency.value = 5.1 + Math.random(); const lg = ctx.createGain(); lg.gain.value = 0.9; lfo.connect(lg); lg.connect(o.frequency); lfo.start();
      }
      this.ready = true;
      // fade in beds
      const t = ctx.currentTime;
      this.droneGain.gain.setTargetAtTime(0.15, t, 2.2);
      this.windGain.gain.setTargetAtTime(0.042, t, 2.8);
      // background music (looped MP3 file)
      this.music = new Audio(MUSIC_URL);
      this.music.loop = true; this.music.preload = 'auto'; this.music.volume = this.musicVol;
      if (this.musicWanted) this.playMusic();
      // catch scream (MP3 decoded into WebAudio so it plays through the master gain)
      fetch(CATCH_URL).then((r) => r.arrayBuffer()).then((b) => new Promise((res, rej) => ctx.decodeAudioData(b, res, rej)))
        .then((buf) => { this.catchBuffer = buf; }).catch(() => { /* fall back to synth */ });
    } catch (e) { console.warn('Audio unavailable', e); this.ctx = null; this.ready = false; }
  }

  resume() { if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume().catch(() => {}); }

  // ------------------------------- Music --------------------------------------
  setMusicVolume(v, save = true) {
    this.musicVol = Math.max(0, Math.min(1, Number(v) || 0));
    if (this.music) this.music.volume = this.musicVol;
    if (save) { try { window.localStorage.setItem(MUSIC_VOL_KEY, String(this.musicVol)); } catch (e) { /* storage blocked */ } }
  }

  playMusic() {
    this.musicWanted = true;
    if (!this.music) return;
    this.music.volume = this.musicVol;
    if (this.music.paused) { const p = this.music.play(); if (p && p.catch) p.catch(() => {}); }
  }

  pauseMusic(rewind = false) {
    this.musicWanted = false;
    if (!this.music) return;
    if (!this.music.paused) this.music.pause();
    if (rewind) { try { this.music.currentTime = 0; } catch (e) { /* not loaded yet */ } }
  }

  tone(freq, dur, { type = 'sine', gain = 0.1, slideTo = null, delay = 0, attack = 0.005 } = {}) {
    if (!this.ready) return;
    const ctx = this.ctx, t = ctx.currentTime + delay;
    const o = ctx.createOscillator(); const g = ctx.createGain();
    o.type = type; o.frequency.setValueAtTime(freq, t);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), t + dur);
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(gain, t + attack); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(this.master); o.start(t); o.stop(t + dur + 0.05);
  }

  noise(dur, { type = 'bandpass', freq = 800, q = 0.8, gain = 0.15, delay = 0, freqTo = null, attack = 0.004 } = {}) {
    if (!this.ready) return;
    const ctx = this.ctx, t = ctx.currentTime + delay;
    const src = ctx.createBufferSource(); src.buffer = this.noiseBuffer; src.loop = true;
    const f = ctx.createBiquadFilter(); f.type = type; f.frequency.setValueAtTime(freq, t); f.Q.value = q;
    if (freqTo) f.frequency.exponentialRampToValueAtTime(Math.max(20, freqTo), t + dur);
    const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(gain, t + attack); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f); f.connect(g); g.connect(this.master); src.start(t, Math.random() * 2); src.stop(t + dur + 0.05);
  }

  click() { this.tone(180, 0.08, { type: 'triangle', gain: 0.06, slideTo: 90 }); this.noise(0.06, { freq: 1400, gain: 0.04 }); }

  footstep(loud = 1, crouch = false) {
    this.noise(0.11, { type: 'lowpass', freq: crouch ? 190 : 340, q: 0.6, gain: 0.11 * loud });
    this.noise(0.06, { type: 'bandpass', freq: crouch ? 500 : 900, q: 1.2, gain: 0.035 * loud, delay: 0.02 });
    this.tone(crouch ? 52 : 68, 0.09, { gain: 0.07 * loud, slideTo: 38 });
  }

  grannyStep(vol, pan = 0) {
    if (!this.ready || vol <= 0.01) return;
    const ctx = this.ctx, t = ctx.currentTime;
    const p = ctx.createStereoPanner ? ctx.createStereoPanner() : null; if (p) p.pan.value = Math.max(-1, Math.min(1, pan));
    const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(Math.min(0.5, vol), t + 0.008); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.22);
    const o = ctx.createOscillator(); o.type = 'sine'; o.frequency.setValueAtTime(96, t); o.frequency.exponentialRampToValueAtTime(42, t + 0.18);
    const n = ctx.createBufferSource(); n.buffer = this.noiseBuffer; n.loop = true;
    const nf = ctx.createBiquadFilter(); nf.type = 'lowpass'; nf.frequency.value = 260;
    const ng = ctx.createGain(); ng.gain.value = 0.55;
    n.connect(nf); nf.connect(ng); ng.connect(g); o.connect(g);
    if (p) { g.connect(p); p.connect(this.master); } else g.connect(this.master);
    o.start(t); o.stop(t + 0.25); n.start(t, Math.random()); n.stop(t + 0.25);
  }

  keyPickup(index = 0) {
    const base = 700 + index * 90;
    this.tone(base, 0.45, { type: 'sine', gain: 0.12 }); this.tone(base * 1.5, 0.6, { gain: 0.07, delay: 0.06 });
    this.tone(base * 2.01, 0.7, { gain: 0.035, delay: 0.12 });
    this.noise(0.08, { freq: 4200, q: 2, gain: 0.06 });
    this.tone(120, 0.3, { type: 'triangle', gain: 0.07, slideTo: 70, delay: 0.02 });
  }

  rattle() {
    for (let i = 0; i < 4; i++) { this.noise(0.07, { freq: 900 + Math.random() * 800, q: 2.4, gain: 0.15, delay: i * 0.085 }); this.tone(110 + Math.random() * 45, 0.09, { type: 'square', gain: 0.035, delay: i * 0.085 }); }
    this.tone(55, 0.5, { gain: 0.12, slideTo: 36, delay: 0.05 });
  }

  unlock() {
    this.tone(65, 0.9, { type: 'triangle', gain: 0.16, slideTo: 40 });
    for (let i = 0; i < 3; i++) { this.tone(520 + i * 70, 0.22, { type: 'triangle', gain: 0.12, slideTo: 310, delay: 0.12 + i * 0.22 }); this.noise(0.07, { freq: 2600, q: 3, gain: 0.1, delay: 0.12 + i * 0.22 }); }
    this.noise(1.3, { type: 'bandpass', freq: 480, freqTo: 160, q: 1.1, gain: 0.1, delay: 0.8, attack: 0.15 });
    this.tone(220, 2.4, { type: 'sine', gain: 0.05, delay: 0.9, attack: 0.4 });
    this.tone(330, 2.6, { type: 'sine', gain: 0.04, delay: 1.0, attack: 0.5 });
  }

  jumpscare() {
    if (!this.ready) return;
    if (this.catchBuffer) {
      const ctx = this.ctx;
      const src = ctx.createBufferSource(); src.buffer = this.catchBuffer;
      const g = ctx.createGain(); g.gain.value = 1;
      src.connect(g); g.connect(this.master); src.start();
      return;
    }
    // Fallback synth until the scream file is decoded.
    this.noise(1.1, { type: 'highpass', freq: 600, gain: 0.5, attack: 0.002 });
    this.noise(1.4, { type: 'lowpass', freq: 500, gain: 0.55, attack: 0.002 });
    for (const [f, v] of [[1480, 0.2], [1175, 0.18], [740, 0.2], [392, 0.22]]) this.tone(f, 1.3, { type: 'sawtooth', gain: v, slideTo: f * 0.55, attack: 0.003 });
    this.tone(74, 1.7, { type: 'sine', gain: 0.5, slideTo: 27, attack: 0.004 });
    for (let i = 0; i < 5; i++) this.noise(0.09, { freq: 3200, q: 2, gain: 0.22, delay: 0.12 + i * 0.13 });
  }

  heartbeat(level = 1) {
    if (!this.ready) return;
    this.tone(58, 0.16, { gain: 0.22 * level, slideTo: 38, attack: 0.012 });
    this.tone(48, 0.2, { gain: 0.17 * level, slideTo: 32, attack: 0.012, delay: 0.17 });
  }

  creak() {
    if (!this.ready) return;
    const f = 320 + Math.random() * 520;
    this.noise(0.5 + Math.random() * 0.7, { freq: f, freqTo: f * (Math.random() > 0.5 ? 1.6 : 0.55), q: 7, gain: 0.055, attack: 0.08 });
    this.tone(f * 0.22, 0.45, { type: 'triangle', gain: 0.02, slideTo: f * 0.18, attack: 0.06 });
  }

  setChase(v) { this.chaseTarget = Math.max(0, Math.min(1, v)); }

  update(dt, playing) {
    if (!this.ready) return;
    this.chaseValue += (this.chaseTarget - this.chaseValue) * Math.min(1, dt * 2.2);
    this.tensionGain.gain.setTargetAtTime(this.chaseValue * 0.2, this.ctx.currentTime, 0.25);
    if (!playing) { this.heartTimer = 0; return; }
    // random creaks in the house
    this.creakTimer -= dt;
    if (this.creakTimer <= 0) { this.creakTimer = 7 + Math.random() * 13; this.creak(); }
    // heartbeat accelerates with danger
    const tension = Math.max(this.chaseTarget * 0.85, this.proximity * 0.9);
    if (tension > 0.08) {
      this.heartTimer -= dt;
      if (this.heartTimer <= 0) {
        const interval = 1.05 - 0.58 * tension;
        this.heartTimer = interval;
        this.heartbeat(0.55 + tension * 0.55);
      }
    } else this.heartTimer = 0;
  }
}
