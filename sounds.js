// Bruitages synthétisés avec Web Audio : aucun fichier son à télécharger.
let ctx = null, master = null;
let volume = Number(localStorage.getItem("tc-volume") ?? 0.8);
let muted = localStorage.getItem("tc-muted") === "1";

function audio() {
  if (!ctx) {
    ctx = new (window.AudioContext || window.webkitAudioContext)();
    master = ctx.createGain(); master.gain.value = volume; master.connect(ctx.destination);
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

const play = (fn) => () => { if (muted) return; try { fn(); } catch {} };

export const sounds = {
  // Départ du tir : sifflement descendant
  fire: play(() => { tone(1400, 0.45, { type: "sawtooth", freqEnd: 300, gain: 0.08 }); noise(0.3, { filter: "highpass", freq: 3000, gain: 0.1 }); }),
  // Dans l'eau : plouf
  miss: play(() => { noise(0.6, { freq: 1800, freqEnd: 200, gain: 0.5 }); tone(500, 0.25, { freqEnd: 120, gain: 0.15 }); }),
  // Touché : explosion
  hit: play(() => { noise(0.8, { freq: 2500, freqEnd: 80, gain: 0.9 }); tone(120, 0.5, { freqEnd: 40, gain: 0.5 }); }),
  // Coulé : grosse explosion + navire qui sombre
  sunk: play(() => {
    noise(1.4, { freq: 3000, freqEnd: 60, gain: 1 });
    tone(90, 1.0, { freqEnd: 30, gain: 0.6 });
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
  // L'adversaire a rejoint la partie
  join: play(() => [523, 659, 784].forEach((f, i) => tone(f, 0.2, { type: "triangle", gain: 0.15, delay: i * 0.1 }))),
  win: play(() => [523, 659, 784, 1047, 784, 1047].forEach((f, i) => tone(f, 0.3, { type: "triangle", gain: 0.2, delay: i * 0.15 }))),
  lose: play(() => [392, 349, 311, 262].forEach((f, i) => tone(f, 0.45, { type: "sawtooth", gain: 0.08, delay: i * 0.3 }))),
};
