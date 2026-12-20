// Tests des règles Firestore (émulateur requis) :
// npm i firebase-tools@13 @firebase/rules-unit-testing firebase && npx firebase emulators:exec --only firestore "node tests/rules.test.mjs"
import { initializeTestEnvironment, assertSucceeds, assertFails } from "@firebase/rules-unit-testing";
import { readFileSync } from "node:fs";
import { doc, setDoc, getDoc, updateDoc, deleteDoc, writeBatch, runTransaction, serverTimestamp, Timestamp, collection, query, orderBy, limit, getDocs, where, getCountFromServer } from "firebase/firestore";
const env = await initializeTestEnvironment({ projectId: "demo-tc", firestore: { rules: readFileSync(new URL("../firestore.rules", import.meta.url), "utf8"), host: "127.0.0.1", port: 8080 } });
const A = env.authenticatedContext("A").firestore(), B = env.authenticatedContext("B").firestore(), C = env.authenticatedContext("C").firestore();
const admin = async (fn) => env.withSecurityRulesDisabled((c) => fn(c.firestore()));
let n = 0; const ok = async (p, m) => { await assertSucceeds(p); n++; }, ko = async (p, m) => { try { await assertFails(p); n++; } catch (e) { console.error("SHOULD FAIL:", m); throw e; } };
const ago = (s) => Timestamp.fromMillis(Date.now() - s * 1000);

async function profile(db, uid, code) {
  const b = writeBatch(db);
  b.set(doc(db, "codes", code), { uid });
  b.set(doc(db, "players", uid), { name: "Joueur" + uid, elo: 1000, wins: 0, losses: 0, games: 0, lastGame: null, code, createdAt: serverTimestamp() });
  return b.commit();
}
await ko(setDoc(doc(A, "players", "A"), { name: "Joueur", elo: 1500, wins: 0, losses: 0, games: 0, lastGame: null, code: "AAAAAA" }), "elo init");
await ok(profile(A, "A", "AAAAAA"));
await ok(profile(B, "B", "BBBBBB"));
await ko(profile(C, "C", "AAAAAA"), "code pris");
await ok(profile(C, "C", "CCCCCC"));
await ok(updateDoc(doc(A, "players", "A"), { name: "Nouveau" }));
await ko(updateDoc(doc(A, "players", "A"), { elo: 2000 }), "elo libre");
await ko(updateDoc(doc(A, "players", "B"), { name: "Pirate" }), "profil autre");
await ok(getDocs(query(collection(C, "players"), orderBy("elo", "desc"), limit(50))));
await ok(getCountFromServer(query(collection(C, "players"), where("elo", ">", 1000))));

// file d'attente
await ok(setDoc(doc(A, "queue", "A"), { name: "Nouveau", elo: 1000, game: "G1", since: 1, at: serverTimestamp() }));
await ko(setDoc(doc(A, "queue", "A"), { name: "Nouveau", elo: 1400, game: "G1", since: 1, at: serverTimestamp() }), "faux elo");
await ko(setDoc(doc(B, "queue", "A"), { name: "Nouveau", elo: 1000, game: "G1", since: 1, at: serverTimestamp() }), "queue autre");

// partie classée
const base = { players: ["A"], names: { A: "Nouveau" }, status: "waiting", ready: {}, turn: null, winner: null, ranked: true, createdAt: serverTimestamp(), updatedAt: serverTimestamp() };
await ko(setDoc(doc(A, "games", "G1"), { ...base, elo: { A: 1700 } }), "faux elo partie");
await ok(setDoc(doc(A, "games", "G1"), { ...base, elo: { A: 1000 }, seen: { A: serverTimestamp() } }));
await ko(updateDoc(doc(B, "games", "G1"), { players: ["A", "B"], status: "placing", "elo.B": 1300 }), "join faux elo");
await ok(updateDoc(doc(B, "games", "G1"), { players: ["A", "B"], status: "placing", "elo.B": 1000, "seen.B": serverTimestamp(), turnAt: serverTimestamp() }));
await ko(updateDoc(doc(A, "games", "G1"), { "seen.B": serverTimestamp() }), "seen autre");
await ko(updateDoc(doc(A, "games", "G1"), { "seen.A": ago(100) }), "seen passé");
await ko(updateDoc(doc(A, "games", "G1"), { "elo.A": 1500 }), "elo modifié");
await ko(updateDoc(doc(A, "games", "G1"), { ranked: false }), "ranked modifié");
await ok(updateDoc(doc(A, "games", "G1"), { "seen.A": serverTimestamp(), "ready.A": true }));
await ko(updateDoc(doc(A, "games", "G1"), { status: "finished", winner: "A" }), "auto-victoire placement");
await admin((d) => updateDoc(doc(d, "games", "G1"), { status: "playing", turn: "B", turnAt: ago(30), seen: { A: ago(1), B: ago(1) } }));
await ko(updateDoc(doc(A, "games", "G1"), { status: "finished", winner: "A" }), "auto-victoire tôt");
await admin((d) => updateDoc(doc(d, "games", "G1"), { turnAt: ago(50) }));
await ok(updateDoc(doc(A, "games", "G1"), { status: "finished", winner: "A", turn: null, reason: "temps" }));
await ko(updateDoc(doc(B, "games", "G1"), { winner: "B" }), "vainqueur changé");
await ko(updateDoc(doc(B, "games", "G1"), { status: "playing" }), "partie relancée");
await ok(updateDoc(doc(B, "games", "G1"), { rematch: "X", rematchBy: "B" }));

// déconnexion
await admin((d) => setDoc(doc(d, "games", "G2"), { ...base, players: ["A", "B"], status: "playing", turn: "A", turnAt: ago(1), elo: { A: 1000, B: 1000 }, seen: { A: ago(1), B: ago(30) } }));
await ko(updateDoc(doc(A, "games", "G2"), { status: "finished", winner: "A" }), "déco trop tôt");
await admin((d) => updateDoc(doc(d, "games", "G2"), { "seen.B": ago(70) }));
await ok(updateDoc(doc(A, "games", "G2"), { status: "finished", winner: "A" }));

// partie amicale : pas d'auto-victoire, abandon OK, défenseur OK
await ok(setDoc(doc(A, "games", "F1"), { ...base, ranked: false }));
await ok(updateDoc(doc(B, "games", "F1"), { players: ["A", "B"], status: "placing" }));
await ok(updateDoc(doc(A, "games", "F1"), { status: "playing", turn: "A" }));
await ko(updateDoc(doc(A, "games", "F1"), { status: "finished", winner: "A" }), "amical auto-victoire");
await ok(updateDoc(doc(B, "games", "F1"), { status: "finished", winner: "A", abandoned: "B" }));
// ancienne partie sans champs nouveaux
await admin((d) => setDoc(doc(d, "games", "OLD"), { players: ["A", "B"], status: "playing", turn: "A", ready: { A: true, B: true }, winner: null }));
await ok(updateDoc(doc(A, "games", "OLD"), { reaction: { by: "A", t: "👍", at: 1 }, updatedAt: serverTimestamp() }));
await ok(updateDoc(doc(B, "games", "OLD"), { turn: "B", turnAt: serverTimestamp() }));

// points : G1 gagnée par A, A 1000 vs B 1000 -> dépôt -16 puis +32
const dep = (db, uid, gid, eloDelta) => runTransaction(db, async (tx) => {
  const p = (await tx.get(doc(db, "players", uid))).data();
  tx.update(doc(db, "players", uid), { elo: p.elo + eloDelta, games: p.games + 1, losses: p.losses + 1, lastGame: gid });
  tx.set(doc(db, "players", uid, "results", gid), { state: "pending" });
});
const win = (db, uid, gid, d) => runTransaction(db, async (tx) => {
  const p = (await tx.get(doc(db, "players", uid))).data();
  tx.update(doc(db, "players", uid), { elo: p.elo + d, wins: p.wins + 1, losses: p.losses - 1, lastGame: gid });
  tx.update(doc(db, "players", uid, "results", gid), { state: "won" });
});
await ko(dep(A, "A", "G1", -2), "dépôt trop petit");
await ok(dep(A, "A", "G1", -16));
await ko(dep(A, "A", "G1", -16), "dépôt double");
await ko(win(A, "A", "G1", 40), "gain trop grand");
await ok(win(A, "A", "G1", 32));
await ko(win(A, "A", "G1", 32), "gain double");
await ok(dep(B, "B", "G1", -16));
await ko(win(B, "B", "G1", 32), "perdant gagne");
await ko(dep(C, "C", "G1", -16), "pas joueur");
await ko(dep(A, "A", "F1", -16), "amicale");
// écarts : B (984) vs A (1016) sur G2 ; elo snapshot 1000/1000 -> 16
await ok(dep(A, "A", "G2", -16));
await admin((d) => setDoc(doc(d, "games", "G3"), { ...base, players: ["A", "C"], status: "playing", turn: "A", elo: { A: 1400, C: 1000 } }));
await ok(dep(A, "A", "G3", -29)); // E = 0.909 -> 29
await ok(dep(C, "C", "G3", -3));
let pa; await admin(async (d) => { pa = (await getDoc(doc(d, "players", "A"))).data(); }); console.log("A:", pa.elo, pa.wins, pa.losses, pa.games);

// amis
const fr = (db, o, f) => doc(db, "players", o, "friends", f);
let b = writeBatch(A); b.set(fr(A, "A", "B"), { state: "sent", name: "JoueurB", at: 1 }); b.set(fr(A, "B", "A"), { state: "received", name: "Nouveau", at: 1 });
await ok(b.commit());
await ko(setDoc(fr(C, "B", "A"), { state: "friends", name: "x", at: 1 }), "usurpation");
await ko(setDoc(fr(A, "C", "A"), { state: "friends", name: "Nouveau", at: 1 }), "ami forcé");
await ko(getDoc(fr(C, "B", "A")), "lecture liste autre");
await ok(setDoc(doc(A, "presence", "A"), { at: serverTimestamp() }));
await ok(setDoc(doc(B, "presence", "B"), { at: serverTimestamp() }));
await ko(getDoc(doc(A, "presence", "B")), "présence non ami");
b = writeBatch(B); b.update(fr(B, "B", "A"), { state: "friends", at: 2 }); b.update(fr(B, "A", "B"), { state: "friends", at: 2 });
await ok(b.commit());
await ok(getDoc(doc(A, "presence", "B")));
await ko(getDoc(doc(C, "presence", "B")), "présence C");
await ok(updateDoc(fr(A, "B", "A"), { challenge: { game: "F1", at: 3 } }));
await ko(updateDoc(fr(A, "B", "A"), { name: "Autre" }), "renommer chez l'autre");
await ok(deleteDoc(fr(A, "B", "A")));
await ok(getDoc(doc(C, "codes", "AAAAAA")));
console.log("OK", n, "vérifications");
await env.cleanup();
