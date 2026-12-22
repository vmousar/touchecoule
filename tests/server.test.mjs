// Test de bout en bout du serveur de jeu : npm run test:server (émulateurs auth, firestore et functions)
// De vrais clients Firebase jouent des parties entières, avec les vraies règles Firestore.
import assert from "node:assert/strict";
import { initializeApp } from "firebase/app";
import { getAuth, connectAuthEmulator, signInAnonymously } from "firebase/auth";
import * as F from "firebase/firestore";
import { getFunctions, connectFunctionsEmulator, httpsCallable } from "firebase/functions";
import { initializeApp as adminApp } from "../functions/node_modules/firebase-admin/lib/esm/app/index.js";
import { getFirestore as adminDb, Timestamp } from "../functions/node_modules/firebase-admin/lib/esm/firestore/index.js";
import { REGION } from "../functions/config.js";
import { randomFleet, encodeFleet } from "../src/game/rules.js";

adminApp({ projectId: "demo-tc" });
const root = adminDb();
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

async function player(name) {
  const app = initializeApp({ apiKey: "x", projectId: "demo-tc" }, name);
  const auth = getAuth(app); connectAuthEmulator(auth, "http://127.0.0.1:9099", { disableWarnings: true });
  const db = F.getFirestore(app); F.connectFirestoreEmulator(db, "127.0.0.1", 8080);
  const fn = getFunctions(app, REGION); connectFunctionsEmulator(fn, "127.0.0.1", 5001);
  const { uid } = (await signInAnonymously(auth)).user;
  const call = httpsCallable(fn, "jeu");
  const fleet = encodeFleet(randomFleet());
  return { name, uid, db, fleet, play: async (op, d = {}) => (await call({ api: 1, op, name, nation: "fr", ...d })).data, raw: call,
    game: async (id) => (await F.getDoc(F.doc(db, "games", id))).data(), shots: async (id) => (await F.getDocs(F.query(F.collection(db, "games", id, "shots"), F.orderBy("createdAt")))).docs.map((d) => d.data()),
    async profile(code) { const b = F.writeBatch(db); b.set(F.doc(db, "codes", code), { uid }); b.set(F.doc(db, "players", uid), { name, elo: 1000, wins: 0, losses: 0, games: 0, lastGame: null, code, createdAt: F.serverTimestamp() }); await b.commit(); } };
}
const refused = async (p, re) => { await assert.rejects(p, (e) => { assert.match(`${e.code} ${e.message}`, re); return true; }); };
const step = (m) => console.log("OK", m);
const xy = (n) => ({ x: Math.floor(n / 10), y: n % 10 });
const water = (fleet, skip = 0) => { const used = new Set(fleet.flatMap((s) => s.cells)); return [...Array(100).keys()].filter((n) => !used.has(n))[skip]; };
const ship = (p, id) => p.fleet.find((s) => s.id === id).cells;

const A = await player("Alice"), B = await player("Bruno"), C = await player("Chloe");
await A.profile("AAAAAA"); await B.profile("BBBBBB");

// ---------- Partie amicale ----------
await refused(A.raw({ op: "create" }), /nouvelle version/i);
await refused(A.play("constructor"), /inconnue/);
const { code: id } = await A.play("create", { special: true });
assert.match(id, /^[A-Z0-9]{5}$/);
await A.play("place", { id, ships: A.fleet });
await B.play("join", { id });
await refused(C.play("join", { id }), /complète/);
await refused(B.play("place", { id, ships: B.fleet.map((s) => ({ ...s, cells: s.cells.map(() => 0) })) }), /invalide/);
await B.play("place", { id, ships: B.fleet });
let g = await A.game(id);
assert.equal(g.status, "playing"); assert.deepEqual(Object.values(g.names).sort(), ["Alice", "Bruno"]);
await refused(F.getDoc(F.doc(A.db, "games", id, "boards", B.uid)), /permission/);
await refused(F.getDoc(F.doc(A.db, "games", id, "priv", "state")), /permission/);
await refused(F.updateDoc(F.doc(A.db, "games", id), { turn: A.uid }), /permission/);
await refused(C.play("fire", { id, x: 0, y: 0 }), /ne joues pas/);
const me = g.turn === A.uid ? A : B, opp = me === A ? B : A;
await refused(opp.play("fire", { id, x: 0, y: 0 }), /pas ton tour/);
step("création, arrivée, placement, triches refusées");

await me.play("fire", { id, ...xy(ship(opp, "torpilleur")[0]) });
// deux appuis en même temps sur deux cases à l'eau : un seul tir compte
const twice = await Promise.allSettled([0, 1].map((k) => me.play("fire", { id, ...xy(water(opp.fleet, k)) })));
assert.equal(twice.filter((r) => r.status === "fulfilled").length, 1);
assert.equal((await me.game(id)).turn, opp.uid);
await opp.play("fire", { id, ...xy(water(me.fleet)) });
for (const s of opp.fleet) for (const n of s.cells) if (n !== ship(opp, "torpilleur")[0]) await me.play("fire", { id, ...xy(n) });
g = await A.game(id);
assert.equal(g.status, "finished"); assert.equal(g.winner, me.uid);
assert.equal((await A.shots(id)).filter((s) => s.sunk).length, 5);
assert.deepEqual((await F.getDoc(F.doc(me.db, "games", id, "boards", opp.uid))).data().ships, opp.fleet, "flotte adverse révélée à la fin");
step("partie entière");

const [r1, r2] = await Promise.all([A.play("rematch", { id }), B.play("rematch", { id })]);
assert.equal(r1.code, r2.code);
await A.play("join", { id: r1.code }); await B.play("join", { id: r1.code });
assert.equal((await A.game(r1.code)).status, "placing");
await A.play("abandon", { id: r1.code });
assert.equal((await A.game(r1.code)).winner, B.uid);
await refused(B.play("remove", { id }), /créateur/);
await A.play("remove", { id });
assert.equal(await A.game(id), undefined);
assert.equal((await root.collection(`games/${id}/shots`).get()).size, 0, "tirs effacés avec la partie");
step("revanche, abandon, suppression");

const inv = []; for (let i = 0; i < 10; i++) inv.push((await C.play("create")).code);
await refused(C.play("create"), /Trop d'invitations/);
for (const c of inv) await C.play("abandon", { id: c });
await C.play("create");
step("limite d'invitations");

// ---------- Partie classée ----------
await refused(C.play("search"), /pseudo/);
const ranked = async () => {
  assert.equal((await A.play("search")).code, null);
  const { code } = await B.play("search");
  assert.ok(code); assert.equal((await A.play("search")).code, code);
  return code;
};
const elo = async (p) => { const d = (await root.doc("players/" + p.uid).get()).data(); return [d.elo, d.wins, d.losses, d.games]; };
const back = (id, s) => root.doc("games/" + id).update({ turnAt: Timestamp.fromMillis(Date.now() - s * 1000) });
let r = await ranked();
g = await A.game(r);
assert.ok(g.ranked); assert.equal(g.elo[A.uid], 1000);
await refused(F.updateDoc(F.doc(A.db, "players", A.uid), { elo: 2000 }), /permission/);
await A.play("place", { id: r, ships: A.fleet }); await B.play("place", { id: r, ships: B.fleet });
await A.play("claim", { id: r });
assert.equal((await A.game(r)).status, "playing", "réclamation trop tôt : ignorée");
g = await A.game(r);
const slow = g.turn === A.uid ? A : B, fast = slow === A ? B : A;
await back(r, 60);
assert.equal((await slow.play("fire", { id: r, x: 0, y: 0 })).status, "finished"); // coup joué trop tard
g = await A.game(r); assert.equal(g.winner, fast.uid); assert.equal(g.reason, "temps");
assert.deepEqual(await elo(fast), [1016, 1, 0, 1]); assert.deepEqual(await elo(slow), [984, 0, 1, 1]);
await fast.play("claim", { id: r }); await slow.play("abandon", { id: r });
assert.deepEqual(await elo(fast), [1016, 1, 0, 1], "points comptés une seule fois");
step("classée : appariement, chrono, points");

r = await ranked();
await A.play("place", { id: r, ships: A.fleet }); await B.play("place", { id: r, ships: B.fleet });
await root.doc(`games/${r}/priv/state`).update({ [`acted.${B.uid}`]: Date.now() - 70e3 });
await F.setDoc(F.doc(A.db, "games", r, "alive", A.uid), { at: F.serverTimestamp() });
await A.play("claim", { id: r });
g = await A.game(r); assert.equal(g.winner, A.uid); assert.equal(g.reason, "deconnexion");
step("classée : déconnexion");

assert.equal((await A.play("search")).code, null);
assert.equal((await A.play("cancelSearch")).code, null);
assert.equal((await B.play("search")).code, null, "A n'est plus dans la file");
r = (await A.play("search")).code;
assert.ok(r);
assert.equal((await B.play("cancelSearch")).code, r, "annulation trop tardive : la partie est rendue");
await B.play("abandon", { id: r });
step("classée : annulation de la recherche");

// ---------- Ancienne partie, écrite directement par deux apps v47 ----------
const old = "ZLD47", oldGame = (p) => ({ players: [p.uid], names: { [p.uid]: p.name }, nations: { [p.uid]: "fr" }, photos: { [p.uid]: "" }, status: "waiting", ready: {}, turn: null, winner: null,
  special: false, weapons: {}, jam: null, bonus: null, createdAt: F.serverTimestamp(), updatedAt: F.serverTimestamp() });
await F.setDoc(F.doc(A.db, "games", old), oldGame(A));
await F.updateDoc(F.doc(B.db, "games", old), { players: [A.uid, B.uid], [`names.${B.uid}`]: "B", [`nations.${B.uid}`]: "ru", [`photos.${B.uid}`]: "", status: "placing", updatedAt: F.serverTimestamp() });
for (const p of [A, B]) await F.setDoc(F.doc(p.db, "games", old, "boards", p.uid), { ships: p.fleet });
await F.updateDoc(F.doc(A.db, "games", old), { [`ready.${A.uid}`]: true });
await F.updateDoc(F.doc(B.db, "games", old), { [`ready.${B.uid}`]: true, status: "playing", turn: A.uid });
const [hit1, hit2] = ship(B, "torpilleur").map(xy);
const oldShot = (c) => ({ by: A.uid, target: B.uid, kind: "shot", ...c, group: "g" + c.x + c.y, result: null, sunk: null, createdAt: F.serverTimestamp() });
await F.setDoc(F.doc(A.db, "games", old, "shots", "s1"), oldShot(hit1));
await F.updateDoc(F.doc(B.db, "games", old, "shots", "s1"), { result: "hit", sunk: null });
await F.setDoc(F.doc(A.db, "games", old, "shots", "s2"), oldShot(hit2)); // resté sans réponse
await refused(C.play("adopt", { id: old }), /introuvable/);
await B.play("adopt", { id: old });
g = await A.game(old);
assert.ok(g.srv); assert.equal(g.turn, A.uid);
assert.deepEqual((await A.shots(old)).map((s) => s.result), ["hit", "sunk"]);
await refused(F.updateDoc(F.doc(A.db, "games", old), { turn: B.uid }), /permission/);
await A.play("fire", { id: old, ...xy(water(B.fleet)) });
assert.equal((await A.game(old)).turn, B.uid);
// invitation d'une ancienne app rejointe par une nouvelle
await F.setDoc(F.doc(A.db, "games", "ZLD48"), oldGame(A));
await F.setDoc(F.doc(A.db, "games", "ZLD48", "boards", A.uid), { ships: A.fleet });
await F.updateDoc(F.doc(A.db, "games", "ZLD48"), { [`ready.${A.uid}`]: true });
await B.play("join", { id: "ZLD48" }); await B.play("place", { id: "ZLD48", ships: B.fleet });
assert.equal((await A.game("ZLD48")).status, "playing");
step("anciennes parties reprises par le serveur");

// ---------- Ménage automatique ----------
const { makeStore } = await import("../functions/store.js");
r = await ranked();
await A.play("place", { id: r, ships: A.fleet }); await B.play("place", { id: r, ships: B.fleet });
await back(r, 300); await root.doc("games/" + r).update({ deadline: Timestamp.fromMillis(Date.now() - 1000) });
const loser = (await A.game(r)).turn;
await makeStore(root).sweep();
g = await A.game(r); assert.equal(g.status, "finished"); assert.notEqual(g.winner, loser);
step("ménage : partie abandonnée par les deux joueurs");
await wait(200);
console.log("Tout est bon"); process.exit(0);
