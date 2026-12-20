// Bruitages synthétisés avec Web Audio : aucun fichier son à télécharger.
let ctx = null, master = null;
let volume = Number(localStorage.getItem("tc-volume") ?? 0.8);
let muted = localStorage.getItem("tc-muted") === "1";

function audio() {
  if (!ctx) {
    ctx = new (window.AudioContext || window.webkitAudioContext)();
    // compresseur en sortie : plus de punch et de volume (haut-parleur d'iPhone) sans saturer
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -18; comp.knee.value = 12; comp.ratio.value = 6; comp.attack.value = 0.002; comp.release.value = 0.25;
    const out = ctx.createGain(); out.gain.value = 1.25;
    master = ctx.createGain(); master.gain.value = volume; master.connect(comp).connect(out).connect(ctx.destination);
  }
  if (ctx.state === "suspended") ctx.resume();
  return ctx;
}

export const isMuted = () => muted;
export const getVolume = () => volume;
export function setVolume(v) {
  volume = v; localStorage.setItem("tc-volume", String(v));
  if (master) master.gain.value = v;
}
export function setMuted(m) { muted = m; localStorage.setItem("tc-muted", m ? "1" : "0"); }
export function toggleMute() {
  muted = !muted;
  localStorage.setItem("tc-muted", muted ? "1" : "0");
  return muted;
}
/** À appeler sur un premier clic pour débloquer l'audio sur mobile. */
export function unlock() { try { audio(); } catch {} }

function noise(duration, { filter = "lowpass", freq = 1000, freqEnd = freq, gain = 0.5, delay = 0 } = {}) {
  const a = audio(), t = a.currentTime + delay;
  const buf = a.createBuffer(1, Math.ceil(a.sampleRate * duration), a.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  const src = a.createBufferSource(); src.buffer = buf;
  const f = a.createBiquadFilter(); f.type = filter;
  f.frequency.setValueAtTime(freq, t);
  f.frequency.exponentialRampToValueAtTime(Math.max(freqEnd, 20), t + duration);
  const g = a.createGain();
  g.gain.setValueAtTime(gain, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + duration);
  src.connect(f).connect(g).connect(master);
  src.start(t); src.stop(t + duration);
}

function tone(freq, duration, { type = "sine", freqEnd = freq, gain = 0.3, delay = 0 } = {}) {
  const a = audio(), t = a.currentTime + delay;
  const o = a.createOscillator(); o.type = type;
  o.frequency.setValueAtTime(freq, t);
  o.frequency.exponentialRampToValueAtTime(Math.max(freqEnd, 20), t + duration);
  const g = a.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(gain, t + 0.01);
  g.gain.exponentialRampToValueAtTime(0.001, t + duration);
  o.connect(g).connect(master);
  o.start(t); o.stop(t + duration + 0.05);
}

// ---------- Explosion réaliste ----------
let brownBuf = null, whiteBuf = null;
function buffers(a) {
  if (!brownBuf) {
    const n = a.sampleRate * 3;
    brownBuf = a.createBuffer(1, n, a.sampleRate); whiteBuf = a.createBuffer(1, n, a.sampleRate);
    const b = brownBuf.getChannelData(0), w = whiteBuf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < n; i++) { const r = Math.random() * 2 - 1; w[i] = r; last = (last + 0.02 * r) / 1.02; b[i] = last * 3.5; }
  }
  return { brown: brownBuf, white: whiteBuf };
}
/** Couche de bruit : attaque brève, longue décroissance, filtre qui se ferme. */
function burst(buf, t, { type = "lowpass", f0, f1, q = 0.7, peak, attack = 0.004, decay, offset = Math.random() * 1.5 }) {
  const a = ctx;
  const src = a.createBufferSource(); src.buffer = buf;
  const f = a.createBiquadFilter(); f.type = type; f.Q.value = q;
  f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(f1, t + decay);
  const g = a.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(peak, t + attack);
  g.gain.setTargetAtTime(0.0001, t + attack, decay / 4);
  src.connect(f).connect(g).connect(master);
  src.start(t, offset, decay + 0.3);
}
/** Le « boum » grave : sinus qui chute de ~150 à 40 Hz, légèrement saturé. */
function thump(t, { from = 150, to = 40, dur = 0.7, peak = 1 }) {
  const a = ctx;
  const o = a.createOscillator(); o.type = "sine";
  o.frequency.setValueAtTime(from, t); o.frequency.exponentialRampToValueAtTime(to, t + dur * 0.6);
  const sh = a.createWaveShaper(); const c = new Float32Array(256);
  for (let i = 0; i < 256; i++) { const x = i / 128 - 1; c[i] = Math.tanh(2.5 * x); }
  sh.curve = c;
  const g = a.createGain();
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(peak, t + 0.008);
  g.gain.setTargetAtTime(0.0001, t + 0.02, dur / 4);
  o.connect(sh).connect(g).connect(master);
  o.start(t); o.stop(t + dur + 0.5);
}
function explosion(size = 1) {
  const a = audio(), t = a.currentTime + 0.01;
  const { brown, white } = buffers(a);
  // claquement initial
  burst(white, t, { type: "highpass", f0: 2500, f1: 800, peak: 0.6 * size, attack: 0.002, decay: 0.09 });
  // souffle de l'explosion
  burst(white, t, { f0: 4000, f1: 180, peak: 0.9, attack: 0.005, decay: 0.9 * size });
  // grondement grave qui traîne
  burst(brown, t, { f0: 700, f1: 60, peak: 1.2, attack: 0.01, decay: 1.6 * size });
  thump(t, { from: 160, to: 38, dur: 0.8 * size, peak: 1.1 });
  // craquements / débris
  const n = Math.round(5 * size);
  for (let i = 0; i < n; i++) {
    const d = 0.08 + Math.random() * 0.7 * size;
    burst(white, t + d, { type: "bandpass", f0: 1500 + Math.random() * 3000, f1: 600, q: 2, peak: 0.25 + Math.random() * 0.3, attack: 0.001, decay: 0.04 + Math.random() * 0.06 });
  }
}

/** Petite bulle : « bloup » qui monte en fréquence. */
function bloop(t, { from = 260, to = 900, dur = 0.12, peak = 0.45 }) {
  const o = ctx.createOscillator(); o.type = "sine";
  o.frequency.setValueAtTime(from, t); o.frequency.exponentialRampToValueAtTime(to, t + dur);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(peak, t + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(master); o.start(t); o.stop(t + dur + 0.05);
}
/** Plouf : impact dans l'eau, bulles, puis éclaboussures qui retombent. */
function splash() {
  const a = audio(), t = a.currentTime + 0.01;
  const { brown, white } = buffers(a);
  burst(white, t, { type: "bandpass", f0: 1200, f1: 350, q: 1.2, peak: 1.0, attack: 0.003, decay: 0.28 });
  burst(brown, t, { f0: 500, f1: 90, peak: 0.6, attack: 0.004, decay: 0.3 });
  thump(t, { from: 110, to: 50, dur: 0.22, peak: 0.35 });
  bloop(t + 0.05, { from: 220, to: 850, dur: 0.14, peak: 0.5 });
  bloop(t + 0.16 + Math.random() * 0.05, { from: 380, to: 1300, dur: 0.09, peak: 0.25 });
  bloop(t + 0.27 + Math.random() * 0.08, { from: 520, to: 1600, dur: 0.07, peak: 0.15 });
  // gouttes qui retombent
  burst(white, t + 0.06, { type: "highpass", f0: 3500, f1: 1800, peak: 0.35, attack: 0.03, decay: 0.7 });
  for (let i = 0; i < 6; i++) burst(white, t + 0.25 + Math.random() * 0.5, { type: "bandpass", f0: 2500 + Math.random() * 3000, f1: 1500, q: 4, peak: 0.12 + Math.random() * 0.12, attack: 0.001, decay: 0.03 });
}

/** Missile : allumage « fsshh », propulsion, sifflement qui descend pendant le vol (~0,6 s). */
function missile(dur = 0.62) {
  const a = audio(), t = a.currentTime + 0.005;
  const { brown, white } = buffers(a);
  // allumage : souffle dont la fréquence monte
  const ign = a.createBufferSource(); ign.buffer = white;
  const bf = a.createBiquadFilter(); bf.type = "bandpass"; bf.Q.value = 0.9;
  bf.frequency.setValueAtTime(600, t); bf.frequency.exponentialRampToValueAtTime(3500, t + 0.18);
  const ig = a.createGain(); ig.gain.setValueAtTime(0.0001, t); ig.gain.exponentialRampToValueAtTime(0.9, t + 0.03); ig.gain.exponentialRampToValueAtTime(0.25, t + 0.25); ig.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  ign.connect(bf).connect(ig).connect(master); ign.start(t, Math.random()); ign.stop(t + dur + 0.05);
  // propulsion : grondement qui tremble
  const roar = a.createBufferSource(); roar.buffer = brown;
  const lp = a.createBiquadFilter(); lp.type = "lowpass"; lp.frequency.value = 900;
  const rg = a.createGain(); rg.gain.setValueAtTime(0.0001, t); rg.gain.exponentialRampToValueAtTime(0.8, t + 0.05); rg.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  const lfo = a.createOscillator(); lfo.frequency.value = 23; const lg = a.createGain(); lg.gain.value = 0.25; lfo.connect(lg).connect(rg.gain);
  roar.connect(lp).connect(rg).connect(master); roar.start(t, Math.random()); roar.stop(t + dur + 0.05); lfo.start(t); lfo.stop(t + dur + 0.05);
  // sifflement de vol (effet Doppler : il descend)
  const o = a.createOscillator(); o.type = "triangle";
  o.frequency.setValueAtTime(2100, t + 0.08); o.frequency.exponentialRampToValueAtTime(650, t + dur);
  const og = a.createGain(); og.gain.setValueAtTime(0.0001, t); og.gain.exponentialRampToValueAtTime(0.14, t + 0.15); og.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(og).connect(master); o.start(t); o.stop(t + dur + 0.05);
}
/** Torpille sous-marine : « clonk » de lancement, souffle sourd et bulles (~0,85 s). */
function torpedoRun(dur = 0.9) {
  const a = audio(), t = a.currentTime + 0.005;
  const { brown, white } = buffers(a);
  thump(t, { from: 120, to: 55, dur: 0.25, peak: 0.6 });
  burst(white, t, { type: "lowpass", f0: 900, f1: 200, peak: 0.35, attack: 0.004, decay: 0.2 });
  const src = a.createBufferSource(); src.buffer = brown;
  const lp = a.createBiquadFilter(); lp.type = "lowpass"; lp.frequency.setValueAtTime(350, t); lp.frequency.linearRampToValueAtTime(600, t + dur);
  const g = a.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.9, t + 0.12); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  src.connect(lp).connect(g).connect(master); src.start(t, Math.random()); src.stop(t + dur + 0.05);
  // hélice : bourdonnement grave
  const o = a.createOscillator(); o.type = "sawtooth"; o.frequency.setValueAtTime(70, t); o.frequency.linearRampToValueAtTime(95, t + dur);
  const of = a.createBiquadFilter(); of.type = "lowpass"; of.frequency.value = 250;
  const og = a.createGain(); og.gain.setValueAtTime(0.0001, t); og.gain.exponentialRampToValueAtTime(0.2, t + 0.15); og.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(of).connect(og).connect(master); o.start(t); o.stop(t + dur + 0.05);
  for (let i = 0; i < 7; i++) bloop(t + 0.1 + Math.random() * (dur - 0.2), { from: 180 + Math.random() * 200, to: 600 + Math.random() * 600, dur: 0.05 + Math.random() * 0.06, peak: 0.12 + Math.random() * 0.15 });
}

const play = (fn) => () => { if (muted) return; try { fn(); } catch {} };

export const sounds = {
  // Départ du tir : sifflement descendant
  fire: play(() => missile()),
  torpedo: play(() => torpedoRun()),
  // Dans l'eau : plouf
  miss: play(() => splash()),
  // Touché : explosion
  hit: play(() => explosion(1)),
  // Coulé : grosse explosion + navire qui sombre
  sunk: play(() => {
    explosion(1.8);
    setTimeout(() => { if (!muted) explosion(0.8); }, 380); // explosion secondaire (soute)
    tone(400, 1.2, { type: "triangle", freqEnd: 60, gain: 0.15, delay: 0.4 });
    noise(1.0, { freq: 900, freqEnd: 150, gain: 0.3, delay: 0.6 });
  }),
  // Sonar : ping qui résonne
  sonar: play(() => { tone(1250, 0.5, { gain: 0.2 }); tone(1250, 0.6, { gain: 0.08, delay: 0.35 }); tone(1250, 0.7, { gain: 0.04, delay: 0.7 }); }),
  // Placement / rotation d'un navire
  place: play(() => tone(660, 0.08, { type: "square", gain: 0.06 })),
  invalid: play(() => tone(160, 0.15, { type: "square", gain: 0.08 })),
  // C'est à toi de jouer
  yourTurn: play(() => { tone(880, 0.15, { gain: 0.15 }); tone(1320, 0.25, { gain: 0.15, delay: 0.12 }); }),
  // Réaction rapide reçue : petit « pop »
  reaction: play(() => { tone(990, 0.07, { type: "triangle", gain: 0.1 }); tone(1480, 0.1, { type: "triangle", gain: 0.08, delay: 0.06 }); }),
  // L'adversaire a rejoint la partie
  join: play(() => [523, 659, 784].forEach((f, i) => tone(f, 0.2, { type: "triangle", gain: 0.15, delay: i * 0.1 }))),
  win: play(() => [523, 659, 784, 1047, 784, 1047].forEach((f, i) => tone(f, 0.3, { type: "triangle", gain: 0.2, delay: i * 0.15 }))),
  lose: play(() => [392, 349, 311, 262].forEach((f, i) => tone(f, 0.45, { type: "sawtooth", gain: 0.08, delay: i * 0.3 }))),
};
