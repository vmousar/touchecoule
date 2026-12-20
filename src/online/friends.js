// Amis : demandes (par code ami ou pseudo), acceptation, présence « en ligne », défis.
// Chaque joueur a sa liste players/{uid}/friends ; une demande s'écrit des deux côtés.
import { ctx } from "./context.js?v=47";
import { getProfile, ensureProfile } from "./profile.js?v=47";
import { toast } from "../ui/dom.js?v=47";
import { sounds } from "../audio/sounds.js?v=47";

let list = [], unsub = null, firstLoad = true;
const listeners = new Set();
const emit = () => listeners.forEach((fn) => fn(list));
export const friends = () => list;
export function onFriends(fn) { listeners.add(fn); fn(list); }
const CHALLENGE_TTL = 30 * 60e3;
export const liveChallenge = (f) => f.state === "friends" && f.challenge?.game && Date.now() - (f.challenge.at || 0) < CHALLENGE_TTL;
/** Nombre de choses qui attendent une réponse (demandes reçues + défis). */
export const pendingCount = () => list.filter((f) => f.state === "received" || liveChallenge(f)).length;

export function watchFriends(uid) {
  unsub?.(); unsub = null; list = []; firstLoad = true; emit();
  if (!uid) return;
  const { onSnapshot, collection, db } = ctx.FB;
  unsub = onSnapshot(collection(db, "players", uid, "friends"), (snap) => {
    const before = new Map(list.map((f) => [f.uid, f]));
    list = snap.docs.map((d) => ({ uid: d.id, ...d.data() }));
    if (!firstLoad) for (const f of list) {
      const old = before.get(f.uid);
      if (f.state === "received" && !old) { sounds.join(); toast(`👋 ${f.name} veut être ton ami`, 5000, () => ctx.openLeague("amis")); }
      if (f.state === "friends" && old?.state === "sent") toast(`🤝 ${f.name} a accepté ta demande d'ami`, 4000);
      if (liveChallenge(f) && f.challenge.game !== old?.challenge?.game) {
        sounds.yourTurn(); navigator.vibrate?.([60, 40, 60]);
        toast(`⚔️ ${f.name} te défie ! Touche ici pour accepter`, 8000, () => acceptChallenge(f));
      }
    }
    firstLoad = false;
    emit();
  }, () => {});
}

const ref = (owner, other) => ctx.FB.doc(ctx.FB.db, "players", owner, "friends", other);
const normCode = (v) => v.toUpperCase().replace(/[\s-]/g, "");

/** Cherche un joueur par code ami (6 caractères) ou par pseudo exact. Renvoie une liste de profils. */
export async function findPlayers(input) {
  const { getDoc, getDocs, doc, db, query, collection, where, limit } = ctx.FB;
  const v = input.trim();
  const code = normCode(v);
  const out = [];
  if (/^[A-Z0-9]{6}$/.test(code)) {
    const c = await getDoc(doc(db, "codes", code)).catch(() => null);
    if (c?.exists()) { const p = await getDoc(doc(db, "players", c.data().uid)); if (p.exists()) out.push({ uid: p.id, ...p.data() }); }
  }
  if (!out.length) {
    const q = await getDocs(query(collection(db, "players"), where("name", "==", v), limit(10)));
    q.forEach((d) => out.push({ uid: d.id, ...d.data() }));
  }
  return out.filter((p) => p.uid !== ctx.me()?.uid);
}

export async function requestFriend(p) {
  const me = await ensureProfile(); if (!me) return;
  const existing = list.find((f) => f.uid === p.uid);
  if (existing?.state === "friends") { toast(`${p.name} est déjà ton ami`); return; }
  if (existing?.state === "sent") { toast("Demande déjà envoyée"); return; }
  if (existing?.state === "received") return acceptFriend(existing);
  const { writeBatch, db } = ctx.FB, at = Date.now(), b = writeBatch(db);
  b.set(ref(me.uid, p.uid), { state: "sent", name: p.name, at });
  b.set(ref(p.uid, me.uid), { state: "received", name: me.name, at });
  await b.commit();
  toast(`Demande envoyée à ${p.name}`);
}
export async function acceptFriend(f) {
  const me = getProfile(); if (!me) return;
  const { writeBatch, db } = ctx.FB, at = Date.now(), b = writeBatch(db);
  b.update(ref(me.uid, f.uid), { state: "friends", at });
  b.update(ref(f.uid, me.uid), { state: "friends", at });
  await b.commit();
  sounds.place();
}
/** Refuser une demande, l'annuler ou retirer un ami : on efface des deux côtés. */
export async function removeFriend(f) {
  const me = getProfile(); if (!me) return;
  const { writeBatch, db } = ctx.FB, b = writeBatch(db);
  b.delete(ref(me.uid, f.uid)); b.delete(ref(f.uid, me.uid));
  await b.commit().catch(() => ctx.FB.deleteDoc(ref(me.uid, f.uid)));
}

/** Défier un ami : partie amicale (non classée) ; il reçoit une notification dans l'appli. */
export async function challengeFriend(f) {
  const me = getProfile(); if (!me || ctx.needsNetwork("défier un ami")) return;
  const code = await ctx.createGame({ friendly: true });
  if (!code) return;
  try { await ctx.FB.updateDoc(ref(f.uid, me.uid), { challenge: { game: code, at: Date.now() } }); }
  catch { toast("Défi non envoyé (vous n'êtes peut-être plus amis)"); }
  toast(`Défi envoyé à ${f.name} : la partie commence dès qu'il accepte`, 4000);
  ctx.openGame(code);
}
export async function acceptChallenge(f) {
  const me = getProfile(); if (!me) return;
  const code = f.challenge?.game; if (!code) return;
  ctx.FB.updateDoc(ref(me.uid, f.uid), { challenge: null }).catch(() => {});
  ctx.openGame(code);
}
export async function declineChallenge(f) {
  const me = getProfile(); if (!me) return;
  await ctx.FB.updateDoc(ref(me.uid, f.uid), { challenge: null }).catch(() => {});
}

/** Dernier signe de vie de chaque ami (ms), lisible seulement entre amis. */
export async function presenceOf(uids) {
  const { getDoc, doc, db } = ctx.FB;
  const out = new Map();
  await Promise.all(uids.map(async (u) => {
    const s = await getDoc(doc(db, "presence", u)).catch(() => null);
    out.set(u, s?.data()?.at?.toMillis?.() ?? 0);
  }));
  return out;
}
/** Profils publics (points) d'une liste de joueurs. */
export async function profilesOf(uids) {
  const { getDoc, doc, db } = ctx.FB;
  const out = new Map();
  await Promise.all(uids.map(async (u) => { const s = await getDoc(doc(db, "players", u)).catch(() => null); if (s?.exists()) out.set(u, { uid: u, ...s.data() }); }));
  return out;
}
