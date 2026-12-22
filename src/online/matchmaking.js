// Partie en ligne classée : file d'attente Firestore, adversaire de niveau proche.
// Chacun dépose dans la file sa partie en attente ; on rejoint de préférence quelqu'un d'arrivé
// avant soi (jamais deux joueurs qui s'attendent mutuellement). L'écart de points accepté
// s'élargit avec l'attente ; après 60 s, on propose de jouer contre l'IA.
import { ctx, serverNow, syncClock } from "./context.js?v=48";
import { ensureProfile, getProfile } from "./profile.js?v=48";
import { $, toast } from "../ui/dom.js?v=48";
import { matchWindow } from "../game/index.js?v=48";
import { sounds } from "../audio/sounds.js?v=48";

const STEP_MS = 4000, FRESH_MS = 25e3, AI_AFTER = 60;
let s = null; // recherche en cours

export const isSearching = (gameId) => !!s && (gameId == null || s.game === gameId);

export async function startSearch() {
  if (s) { $("mm-overlay").hidden = false; return; }
  const p = await ensureProfile("Choisis ton pseudo public pour la partie classée.");
  if (!p) return;
  s = { since: Date.now(), game: null, unsub: null, busy: false, timer: null, step: null, aiShown: false };
  $("mm-ai").hidden = true;
  $("mm-overlay").hidden = false;
  render();
  s.timer = setInterval(render, 1000);
  s.step = setInterval(step, STEP_MS);
  step();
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
  const me = ctx.me(), p = getProfile();
  if (!me || me.guest || !p) { stopSearch(); return; }
  if (!navigator.onLine) return;
  s.busy = true;
  const run = s;
  const { getDocs, collection, doc, db, setDoc, getDoc, updateDoc, onSnapshot, serverTimestamp, query, orderBy, limit } = ctx.FB;
  try {
    const waited = (Date.now() - run.since) / 1000, win = matchWindow(waited), now = serverNow();
    const snap = await getDocs(query(collection(db, "queue"), orderBy("at", "desc"), limit(50))); // les plus récents seulement (quota de lectures)
    const cands = snap.docs.map((d) => ({ uid: d.id, ...d.data() }))
      .filter((c) => c.uid !== me.uid && c.game && c.at?.toMillis && now - c.at.toMillis() < FRESH_MS
        && Math.abs(c.elo - p.elo) <= win
        && (!run.game || c.since < run.since || (c.since === run.since && c.uid < me.uid)))
      .sort((a, b) => Math.abs(a.elo - p.elo) - Math.abs(b.elo - p.elo) || a.since - b.since);
    for (const c of cands) {
      if (s !== run) return;
      if (await ctx.joinGame(c.game, true)) { matched(c.game, c, true); return; }
    }
    if (s !== run) return;
    if (!run.game) {
      run.game = await ctx.createGame({ ranked: true });
      if (!run.game) throw new Error("création impossible");
      run.unsub = onSnapshot(doc(db, "games", run.game), (gs) => {
        const g = gs.data();
        if (s === run && g && g.status !== "waiting" && g.players.length === 2) {
          const opp = g.players.find((x) => x !== me.uid);
          matched(run.game, { name: g.names?.[opp], elo: g.elo?.[opp] }, false);
        }
      });
    }
    const t0 = Date.now();
    await setDoc(doc(db, "queue", me.uid), { name: p.name, elo: p.elo, game: run.game, since: run.since, at: serverTimestamp() });
    if (!run.synced) { run.synced = true; syncClock((await getDoc(doc(db, "queue", me.uid))).data()?.at, t0); }
    await updateDoc(doc(db, "games", run.game), { [`seen.${me.uid}`]: serverTimestamp() }).catch(() => {});
  } catch (e) {
    console.warn("appariement", e);
    if (e.code === "permission-denied") { toast("Recherche impossible : règles Firestore à republier (voir le message de Claude).", 6000); stopSearch(); }
  } finally { if (run === s) run.busy = false; }
}

function matched(code, opp, joined) {
  const run = s; if (!run) return;
  cleanup(run, joined);
  sounds.join(); navigator.vibrate?.([60, 40, 60]);
  toast(`⚔️ Adversaire trouvé : ${(opp?.name || "joueur").split(" ")[0]}${opp?.elo ? ` (${opp.elo} pts)` : ""}`, 4000);
  ctx.openGame(code);
}

function cleanup(run, dropOwnGame) {
  s = null;
  clearInterval(run.timer); clearInterval(run.step); run.unsub?.();
  $("mm-overlay").hidden = true;
  const { deleteDoc, doc, db, runTransaction } = ctx.FB, me = ctx.me();
  if (me && !me.guest) deleteDoc(doc(db, "queue", me.uid)).catch(() => {});
  // ma partie en attente n'a servi à personne : on la supprime (sauf si quelqu'un vient de la rejoindre)
  if (dropOwnGame && run.game) {
    const ref = doc(db, "games", run.game);
    runTransaction(db, async (tx) => { const g = (await tx.get(ref)).data(); if (g?.status === "waiting") tx.delete(ref); }).catch(() => {});
  }
}

export function stopSearch() {
  const run = s; if (!run) return;
  const code = run.game;
  cleanup(run, false);
  if (!code) return;
  const { doc, db, runTransaction } = ctx.FB, ref = doc(db, "games", code);
  // annulation : si quelqu'un a rejoint entre-temps, on y va quand même
  runTransaction(db, async (tx) => { const g = (await tx.get(ref)).data(); if (!g) return null; if (g.status === "waiting") { tx.delete(ref); return null; } return code; })
    .then((c) => { if (c) { toast("Un adversaire venait d'arriver : la partie commence !"); ctx.openGame(c); } }).catch(() => {});
}

$("mm-cancel").onclick = () => stopSearch();
$("mm-keep").onclick = () => { $("mm-ai").hidden = true; };
$("mm-play-ai").onclick = () => { stopSearch(); ctx.quickSolo(); };
