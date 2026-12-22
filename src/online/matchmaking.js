// Partie en ligne classée : recherche d'un adversaire de niveau proche.
// C'est le serveur de jeu qui tient la file d'attente et forme les paires ; l'app lui redemande toutes
// les 5 s tant que la recherche est ouverte. L'écart de points accepté s'élargit avec l'attente ;
// après 60 s, on propose de jouer contre l'IA.
import { ctx } from "./context.js?v=49";
import { play } from "./server.js?v=49";
import { ensureProfile, getProfile } from "./profile.js?v=49";
import { $, toast } from "../ui/dom.js?v=49";
import { matchWindow } from "../game/index.js?v=49";
import { sounds } from "../audio/sounds.js?v=49";

const STEP_MS = 5000, AI_AFTER = 60;
let s = null; // recherche en cours

export async function startSearch() {
  if (s) { $("mm-overlay").hidden = false; return; }
  const p = await ensureProfile("Choisis ton pseudo public pour la partie classée.");
  if (!p || s) return;
  const run = s = { since: Date.now(), busy: false, failed: 0, timer: null, step: null, unsub: null, aiShown: false };
  $("mm-ai").hidden = true;
  $("mm-overlay").hidden = false;
  render();
  s.timer = setInterval(render, 1000);
  s.step = setInterval(step, STEP_MS);
  await step();
  if (s !== run) return;
  // l'autre joueur peut être celui qui déclenche la paire : le serveur l'inscrit dans ma fiche d'attente
  const { onSnapshot, doc, db } = ctx.FB;
  run.unsub = onSnapshot(doc(db, "queue", p.uid), (q) => { if (s === run && q.data()?.game) step(); }, () => {});
}

function render() {
  if (!s) return;
  const p = getProfile(), waited = Math.floor((Date.now() - s.since) / 1000);
  $("mm-time").textContent = `${Math.floor(waited / 60)}:${String(waited % 60).padStart(2, "0")}`;
  $("mm-sub").textContent = p ? `${p.name} · ${p.elo} pts · adversaire entre ${p.elo - matchWindow(waited)} et ${p.elo + matchWindow(waited)}` : "";
  if (waited >= AI_AFTER && !s.aiShown) { s.aiShown = true; $("mm-ai").hidden = false; }
}

async function step() {
  if (!s || s.busy) return;
  const me = ctx.me(), run = s;
  if (!me || me.guest) { stopSearch(); return; }
  if (!navigator.onLine) return;
  run.busy = true;
  try {
    const { code } = await play("search", { nation: ctx.nation() });
    run.failed = 0;
    if (code && s === run) found(code);
  } catch (e) {
    console.warn("appariement", e);
    if (s === run && ++run.failed >= 3) { close(); toast("Recherche impossible : " + e.message, 6000); }
  } finally { run.busy = false; }
}

function found(code) {
  close();
  sounds.join(); navigator.vibrate?.([60, 40, 60]);
  toast("⚔️ Adversaire trouvé !", 4000);
  ctx.openGame(code);
}
function close() {
  clearInterval(s.timer); clearInterval(s.step); s.unsub?.();
  s = null;
  $("mm-overlay").hidden = true;
}

export function stopSearch() {
  if (!s) return;
  close();
  if (!ctx.me() || ctx.me().guest) return;
  // annulation : si quelqu'un vient d'être trouvé, on y va quand même (sinon il gagnerait par forfait)
  play("cancelSearch").then(({ code }) => {
    if (code && !s) { toast("Un adversaire venait d'arriver : la partie commence !"); ctx.openGame(code); }
  }).catch(() => {});
}

$("mm-cancel").onclick = () => stopSearch();
$("mm-keep").onclick = () => { $("mm-ai").hidden = true; };
$("mm-play-ai").onclick = () => { stopSearch(); ctx.quickSolo(); };
