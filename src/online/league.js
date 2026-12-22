// Écran « Classement & amis » : mon profil public, top 50 (mondial ou entre amis), ma position,
// liste d'amis avec présence, demandes et défis.
import { ctx } from "./context.js?v=49";
import { ensureProfile, getProfile, onProfile, renameProfile } from "./profile.js?v=49";
import { onFriends, friends, findPlayers, requestFriend, acceptFriend, removeFriend, challengeFriend, acceptChallenge, declineChallenge, liveChallenge, presenceOf, profilesOf, pendingCount } from "./friends.js?v=49";
import { startSearch } from "./matchmaking.js?v=49";
import { $, show, toast } from "../ui/dom.js?v=49";

let tab = "classement", scope = "world", open = false;
const ONLINE_MS = 3 * 60e3;
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const ratio = (p) => `${p.wins || 0} V · ${p.losses || 0} D`;

export async function openLeague(which = "classement") {
  const p = await ensureProfile("Choisis ton pseudo public pour le classement et les amis.");
  if (!p) return;
  tab = which; open = true;
  history.pushState({}, "", location.pathname + "#classement");
  show("screen-league");
  setTab(tab);
}
export const leagueOpen = () => open && !$("screen-league").hidden;
addEventListener("popstate", () => { open = false; });

function setTab(t) {
  tab = t;
  document.querySelectorAll("#screen-league .tab").forEach((b) => b.classList.toggle("on", b.dataset.tab === t));
  $("tab-classement").hidden = t !== "classement";
  $("tab-amis").hidden = t !== "amis";
  if (t === "classement") renderBoard(); else renderFriends();
}
document.querySelectorAll("#screen-league .tab").forEach((b) => (b.onclick = () => setTab(b.dataset.tab)));
document.querySelectorAll("#screen-league .seg button").forEach((b) => (b.onclick = () => {
  scope = b.dataset.scope;
  document.querySelectorAll("#screen-league .seg button").forEach((x) => x.classList.toggle("on", x === b));
  renderBoard();
}));

// ---------- Mon profil ----------
function renderMe(p) {
  if (!p) return;
  $("lg-name").textContent = p.name;
  $("lg-elo").textContent = p.elo;
  $("lg-stats").textContent = `${ratio(p)} · ${p.games || 0} partie${p.games > 1 ? "s" : ""} classée${p.games > 1 ? "s" : ""}`;
  $("lg-code").textContent = p.code || "";
}
onProfile((p) => { renderMe(p); if (p && leagueOpen()) myRank(p); });
async function myRank(p) {
  const { getCountFromServer, query, collection, where, db } = ctx.FB;
  try {
    const n = await getCountFromServer(query(collection(db, "players"), where("elo", ">", p.elo)));
    $("lg-rank").textContent = "#" + (n.data().count + 1);
  } catch { $("lg-rank").textContent = "–"; }
}
$("lg-rename").onclick = () => renameProfile();
$("lg-play").onclick = () => startSearch();
$("lg-share").onclick = async () => {
  const p = getProfile(); if (!p) return;
  const text = `Ajoute-moi en ami sur Touché Coulé : mon code est ${p.code}`;
  try { if (navigator.share) await navigator.share({ text, url: location.origin + location.pathname }); else { await navigator.clipboard.writeText(p.code); toast("Code copié"); } } catch {}
};

// ---------- Classement ----------
function row(rank, p, mine) {
  const li = document.createElement("li");
  li.className = "lg-row" + (mine ? " me" : "") + (rank <= 3 ? " top" + rank : "");
  li.innerHTML = `<span class="rk">${rank <= 3 ? ["🥇", "🥈", "🥉"][rank - 1] : rank}</span><span class="nm"><b></b><small></small></span><span class="pts">${p.elo}</span>`;
  li.querySelector("b").textContent = p.name;
  li.querySelector("small").textContent = ratio(p);
  return li;
}
async function renderBoard() {
  const p = getProfile(); if (!p) return;
  renderMe(p); myRank(p);
  const ol = $("lg-list");
  ol.innerHTML = '<li class="muted">Chargement…</li>';
  let players = [];
  try {
    if (scope === "world") {
      const { getDocs, query, collection, orderBy, limit, db } = ctx.FB;
      const snap = await getDocs(query(collection(db, "players"), orderBy("elo", "desc"), limit(80)));
      players = snap.docs.map((d) => ({ uid: d.id, ...d.data() })).filter((x) => x.games > 0 || x.uid === p.uid).slice(0, 50);
    } else {
      const ids = friends().filter((f) => f.state === "friends").map((f) => f.uid);
      players = [...(await profilesOf(ids)).values(), p].sort((a, b) => b.elo - a.elo);
    }
  } catch (e) { ol.innerHTML = `<li class="muted">Classement indisponible (${esc(e.code || e.message)}).</li>`; return; }
  ol.innerHTML = "";
  if (!players.length) ol.innerHTML = '<li class="muted">Personne au classement pour l\'instant : lance une partie classée !</li>';
  players.forEach((x, i) => ol.append(row(i + 1, x, x.uid === p.uid)));
  if (scope === "world" && !players.some((x) => x.uid === p.uid)) {
    const sep = document.createElement("li"); sep.className = "lg-sep"; sep.textContent = "…"; ol.append(sep);
    const li = row(0, p, true); li.querySelector(".rk").textContent = $("lg-rank").textContent.replace("#", "") || "–"; ol.append(li);
  }
}

// ---------- Amis ----------
let presence = new Map(), profiles = new Map(), presenceAt = 0;
function friendItem(f, buttons) {
  const li = document.createElement("li");
  const on = Date.now() - (presence.get(f.uid) || 0) < ONLINE_MS;
  const pr = profiles.get(f.uid);
  li.innerHTML = `<span class="fr-who"><span class="dot ${f.state === "friends" ? (on ? "on" : "off") : "none"}"></span><span><b></b><small></small></span></span><span class="fr-act"></span>`;
  li.querySelector("b").textContent = pr?.name || f.name;
  li.querySelector("small").textContent = f.state === "friends" ? `${pr ? pr.elo + " pts · " : ""}${on ? "en ligne" : "hors ligne"}` : pr ? `${pr.elo} pts` : "";
  for (const [label, cls, fn] of buttons) {
    const b = document.createElement("button"); b.className = cls; b.textContent = label;
    b.onclick = async (e) => { e.stopPropagation(); b.disabled = true; try { await fn(b); } catch (err) { toast("Impossible : " + (err.code || err.message)); } finally { b.disabled = false; } };
    li.querySelector(".fr-act").append(b);
  }
  return li;
}
/** Deux appuis pour retirer un ami (évite les erreurs). */
function twice(f) {
  return (b) => {
    if (b.dataset.armed) return removeFriend(f);
    b.dataset.armed = "1"; b.textContent = "Sûr ?";
    setTimeout(() => { delete b.dataset.armed; b.textContent = "✕"; }, 3000);
  };
}
async function renderFriends() {
  const all = friends();
  const req = all.filter((f) => f.state === "received"), sent = all.filter((f) => f.state === "sent"), mine = all.filter((f) => f.state === "friends");
  const ids = all.map((f) => f.uid);
  if (Date.now() - presenceAt > 20e3 || ids.some((u) => !profiles.has(u)) || mine.some((f) => !presence.has(f.uid))) {
    presenceAt = Date.now();
    [presence, profiles] = await Promise.all([presenceOf(mine.map((f) => f.uid)), profilesOf(ids)]);
  }
  $("fr-req-h").hidden = !req.length; $("fr-sent-h").hidden = !sent.length;
  const fill = (el, items) => { el.innerHTML = ""; items.forEach((x) => el.append(x)); };
  fill($("fr-req"), req.map((f) => friendItem(f, [["Accepter", "btn primary small", () => acceptFriend(f)], ["Refuser", "link-btn", () => removeFriend(f)]])));
  fill($("fr-sent"), sent.map((f) => friendItem(f, [["Annuler", "link-btn", () => removeFriend(f)]])));
  const online = (f) => Date.now() - (presence.get(f.uid) || 0) < ONLINE_MS;
  mine.sort((a, b) => liveChallenge(b) - liveChallenge(a) || online(b) - online(a) || (a.name || "").localeCompare(b.name || ""));
  fill($("fr-list"), mine.map((f) => liveChallenge(f)
    ? friendItem(f, [["Accepter le défi", "btn primary small pulse", () => acceptChallenge(f)], ["Non", "link-btn", () => declineChallenge(f)]])
    : friendItem(f, [["Défier", "btn small", () => challengeFriend(f)], ["✕", "link-btn", twice(f)]])));
  if (!mine.length) $("fr-list").innerHTML = '<li class="muted">Pas encore d\'amis : partage ton code ou ajoute quelqu\'un avec le sien.</li>';
}
onFriends(() => {
  const n = pendingCount();
  for (const id of ["lg-badge", "league-dot"]) { const el = $(id); if (el) { el.hidden = !n; el.textContent = n; } }
  if (leagueOpen() && tab === "amis") renderFriends();
});

$("fr-add").onsubmit = async (e) => {
  e.preventDefault();
  const v = $("fr-input").value.trim(); if (!v) return;
  const box = $("fr-found"); box.innerHTML = '<p class="muted">Recherche…</p>';
  try {
    const found = await findPlayers(v);
    box.innerHTML = "";
    if (!found.length) { box.innerHTML = '<p class="muted">Aucun joueur avec ce code ou ce pseudo.</p>'; return; }
    if (found.length === 1) { await requestFriend(found[0]); $("fr-input").value = ""; return; }
    const ul = document.createElement("ul"); ul.className = "game-list";
    for (const p of found) ul.append(friendItem({ uid: p.uid, name: p.name, state: "found" }, [["Ajouter", "btn small", async () => { await requestFriend(p); box.innerHTML = ""; }]]));
    profiles = new Map([...profiles, ...found.map((p) => [p.uid, p])]);
    box.append(ul);
  } catch (err) { box.innerHTML = ""; toast("Recherche impossible : " + (err.code || err.message)); }
};
