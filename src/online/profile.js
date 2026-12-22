// Profil public du joueur : pseudo choisi, points, victoires / défaites, code ami.
// Seul ce profil est visible des autres joueurs (pas le nom Google, pas la photo, pas l'e-mail).
import { ctx, syncClock } from "./context.js?v=49";
import { $, toast } from "../ui/dom.js?v=49";
import { START_ELO } from "../game/index.js?v=49";

let profile = null, loaded = false, unsub = null, presenceTimer = null;
const listeners = new Set();
const emit = () => listeners.forEach((fn) => fn(profile));

export const getProfile = () => profile;
export const profileLoaded = () => loaded;
/** fn(profile) à chaque changement (null si pas encore de profil). */
export function onProfile(fn) { listeners.add(fn); fn(profile); }

/** Suit le profil du joueur connecté (uid null : déconnecté). */
export function watchProfile(uid) {
  unsub?.(); unsub = null; profile = null; loaded = false;
  clearInterval(presenceTimer); presenceTimer = null;
  emit();
  if (!uid) return;
  const { onSnapshot, doc, db } = ctx.FB;
  unsub = onSnapshot(doc(db, "players", uid), (s) => {
    profile = s.exists() ? { uid, ...s.data() } : null;
    loaded = true;
    if (profile && !presenceTimer) startPresence();
    emit();
  }, () => { loaded = true; emit(); });
}

// « En ligne » pour les amis : un petit signe de vie par minute tant que l'appli est ouverte
async function beat() {
  const { setDoc, doc, db, serverTimestamp, getDoc } = ctx.FB;
  if (!profile || document.hidden || !navigator.onLine) return;
  const t0 = Date.now();
  try {
    await setDoc(doc(db, "presence", profile.uid), { at: serverTimestamp() });
    const s = await getDoc(doc(db, "presence", profile.uid));
    syncClock(s.data()?.at, t0);
  } catch {}
}
function startPresence() {
  clearInterval(presenceTimer);
  beat();
  presenceTimer = setInterval(beat, 60e3);
}
document.addEventListener("visibilitychange", () => { if (!document.hidden) beat(); });

const CODE_CHARS = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
const newCode = () => Array.from(crypto.getRandomValues(new Uint8Array(6)), (b) => CODE_CHARS[b % CODE_CHARS.length]).join("");
const cleanName = (v) => v.trim().replace(/\s+/g, " ").slice(0, 20);

let pending = null;
/** Profil prêt à l'emploi : le demande (pseudo public) s'il n'existe pas encore. null si annulé. */
export async function ensureProfile(why = "") {
  const me = ctx.me();
  if (!me || me.guest) { ctx.askPseudo("Pour jouer en ligne et apparaître au classement, connecte-toi (Google ou pseudo)."); return null; }
  if (ctx.needsNetwork("jouer en ligne")) return null;
  if (!loaded) await new Promise((r) => { const t = setInterval(() => { if (loaded) { clearInterval(t); r(); } }, 100); setTimeout(() => { clearInterval(t); r(); }, 5000); });
  if (profile) return profile;
  return openDialog(why);
}
/** Changer de pseudo public. */
export const renameProfile = () => openDialog("", true);

function openDialog(why, rename = false) {
  const me = ctx.me();
  const dlg = $("profile-dialog");
  $("profile-why").textContent = why || (rename ? "Ton nouveau pseudo public :" : "Choisis le pseudo que verront tes adversaires et le classement.");
  $("profile-name").value = rename ? profile?.name || "" : (me.isAnonymous ? me.displayName || "" : localStorage.getItem("tc-public-name") || "");
  $("profile-ok").textContent = rename ? "Changer" : "C'est parti";
  dlg.hidden = false;
  setTimeout(() => $("profile-name").focus(), 100);
  return new Promise((resolve) => {
    pending = resolve;
    $("profile-cancel").onclick = () => { dlg.hidden = true; pending = null; resolve(null); };
    $("profile-form").onsubmit = async (e) => {
      e.preventDefault();
      const name = cleanName($("profile-name").value);
      if (name.length < 2) { toast("Au moins 2 lettres"); return; }
      $("profile-ok").disabled = true;
      try {
        if (rename) await renameTo(name); else await create(name);
        localStorage.setItem("tc-public-name", name);
        dlg.hidden = true; pending = null;
        await new Promise((r) => setTimeout(r, 300));
        resolve(profile || { uid: me.uid, name, elo: START_ELO, wins: 0, losses: 0, games: 0 });
      } catch (err) { toast("Impossible : " + (err.code || err.message), 4000); }
      finally { $("profile-ok").disabled = false; }
    };
  });
}
async function create(name) {
  const { writeBatch, doc, db, serverTimestamp } = ctx.FB;
  const uid = ctx.me().uid;
  for (let i = 0; ; i++) {
    const code = newCode();
    const b = writeBatch(db);
    b.set(doc(db, "codes", code), { uid });
    b.set(doc(db, "players", uid), { name, elo: START_ELO, wins: 0, losses: 0, games: 0, lastGame: null, code, createdAt: serverTimestamp() });
    try { await b.commit(); return; } catch (e) { if (i >= 3) throw e; } // code déjà pris : on en tire un autre
  }
}
async function renameTo(name) {
  const { updateDoc, doc, db } = ctx.FB;
  await updateDoc(doc(db, "players", ctx.me().uid), { name });
}
