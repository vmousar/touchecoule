// Tests des règles Firestore : npm run test:rules (émulateur, Java nécessaire)
import { initializeTestEnvironment, assertSucceeds, assertFails } from "@firebase/rules-unit-testing";
import { readFileSync } from "node:fs";
import { doc, setDoc, getDoc, updateDoc, deleteDoc, writeBatch, serverTimestamp, Timestamp, collection, query, orderBy, limit, getDocs, where, getCountFromServer } from "firebase/firestore";
const rules = readFileSync(new URL("../firestore.rules", import.meta.url), "utf8");
const conf = { projectId: "demo-tc", firestore: { rules, host: "127.0.0.1", port: 8080 } };
const env = await initializeTestEnvironment(conf);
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

// file d'attente : tenue par le serveur
await ko(setDoc(doc(A, "queue", "A"), { elo: 1000, since: 1, at: serverTimestamp() }), "file écrite par un joueur");
await admin((d) => setDoc(doc(d, "queue", "A"), { elo: 1000, nation: "fr", since: 1, at: serverTimestamp(), game: null }));
await ok(getDoc(doc(A, "queue", "A")));
await ko(getDoc(doc(B, "queue", "A")), "recherche d'un autre");
await ko(getDocs(collection(B, "queue")), "lister la file");
await ko(deleteDoc(doc(A, "queue", "A")), "effacer la file");

// ---------- Partie arbitrée par le serveur : lecture seule ----------
const srv = { srv: true, players: ["A", "B"], names: { A: "A", B: "B" }, status: "playing", ready: { A: true, B: true }, turn: "A", winner: null, special: false, weapons: {},
  ranked: true, elo: { A: 1000, B: 1000 }, createdAt: serverTimestamp(), updatedAt: serverTimestamp(), turnAt: serverTimestamp() };
await admin(async (d) => {
  await setDoc(doc(d, "games", "SERV2"), srv);
  await setDoc(doc(d, "games", "SERV2", "priv", "state"), { fleets: {} });
  for (const u of ["A", "B"]) await setDoc(doc(d, "games", "SERV2", "boards", u), { ships: [] });
  await setDoc(doc(d, "games", "SERV2", "shots", "s1"), { by: "A", target: "B", kind: "shot", x: 1, y: 1, group: "g", result: null, sunk: null });
  await setDoc(doc(d, "games", "SERV3"), { ...srv, players: ["A"], status: "waiting" });
});
const G2 = (db) => doc(db, "games", "SERV2");
for (const [m, e] of Object.entries({ "jouer à la place": { turn: "B" }, "se déclarer vainqueur": { status: "finished", winner: "A", turn: null }, "abandon direct": { status: "finished", winner: "B", turn: null, abandoned: "A" },
  "armes": { "weapons.A": { jam: 1 } }, "points": { "elo.A": 2000 }, "quitter le serveur": { srv: false }, "nom": { "names.A": "x" }, "revanche": { rematch: "ABCDE", rematchBy: "A" },
  "réaction + tour": { reaction: { by: "A", t: "x", at: 1 }, turn: "B" }, "date": { updatedAt: serverTimestamp() } })) await ko(updateDoc(G2(A), e), "partie serveur : " + m);
await ko(deleteDoc(G2(A)), "supprimer une partie serveur");
await ko(updateDoc(doc(B, "games", "SERV3"), { players: ["A", "B"], status: "placing", "names.B": "B" }), "rejoindre sans le serveur");
await ko(setDoc(doc(A, "games", "SERV2", "boards", "A"), { ships: [] }), "flotte sans le serveur");
await ko(getDoc(doc(A, "games", "SERV2", "boards", "B")), "flotte ennemie");
await ok(getDoc(doc(A, "games", "SERV2", "boards", "A")));
for (const [n2, db] of [["A", A], ["B", B], ["C", C]]) await ko(getDoc(doc(db, "games", "SERV2", "priv", "state")), "état secret lu par " + n2);
await ko(getDocs(collection(A, "games", "SERV2", "priv")), "lister l'état secret");
await ko(setDoc(doc(A, "games", "SERV2", "priv", "state"), {}), "écrire l'état secret");
await ko(setDoc(doc(A, "games", "SERV2", "shots", "s2"), { by: "A", target: "B", kind: "shot", x: 2, y: 2, group: "g", result: null, sunk: null, createdAt: serverTimestamp() }), "tir sans le serveur");
await ko(updateDoc(doc(B, "games", "SERV2", "shots", "s1"), { result: "miss", sunk: null }), "résultat écrit par la cible");
await ok(getDocs(collection(A, "games", "SERV2", "shots")));
await ok(updateDoc(G2(A), { reaction: { by: "A", t: "👍", at: 1 } }));
await ko(updateDoc(G2(A), { reaction: { by: "B", t: "👍", at: 1 } }), "réaction au nom de l'autre (serveur)");
await ko(updateDoc(G2(C), { reaction: { by: "C", t: "👍", at: 1 } }), "réaction d'un inconnu");
// signes de vie
const alive = (db, u) => doc(db, "games", "SERV2", "alive", u);
await ok(setDoc(alive(A, "A"), { at: serverTimestamp() }));
await ok(getDocs(collection(B, "games", "SERV2", "alive")));
await ko(setDoc(alive(A, "B"), { at: serverTimestamp() }), "signe de vie d'un autre");
await ko(setDoc(alive(A, "A"), { at: ago(100) }), "signe de vie à une autre heure");
await ko(setDoc(alive(C, "C"), { at: serverTimestamp() }), "signe de vie d'un inconnu");
// fin de partie : la flotte adverse devient visible
await admin((d) => updateDoc(doc(d, "games", "SERV2"), { status: "finished", winner: "A" }));
await ok(getDoc(doc(A, "games", "SERV2", "boards", "B")));
await ko(updateDoc(G2(B), { winner: "B" }), "vainqueur changé (serveur)");
// points et bilan : écrits par le serveur seulement
await ko(updateDoc(doc(A, "players", "A"), { elo: 1016, wins: 1, games: 1, lastGame: "SERV2" }), "points écrits par un joueur");
await ko(setDoc(doc(A, "players", "A", "results", "SERV2"), { state: "won" }), "résultat écrit par un joueur");

// ---------- Parties des anciennes apps (jusqu'à la v48), tolérées pendant la transition ----------
const base = { players: ["A"], names: { A: "Nouveau" }, status: "waiting", ready: {}, turn: null, winner: null, createdAt: serverTimestamp(), updatedAt: serverTimestamp() };
await ko(setDoc(doc(A, "games", "RANK2"), { ...base, ranked: true, elo: { A: 1000 } }), "classée sans le serveur");
await ko(setDoc(doc(A, "games", "RANK2"), { ...base, srv: true }), "fausse partie serveur");
// partie amicale : pas d'auto-victoire, abandon OK, défenseur OK
await ok(setDoc(doc(A, "games", "FRND1"), base));
await ok(updateDoc(doc(B, "games", "FRND1"), { players: ["A", "B"], status: "placing" }));
await ko(updateDoc(doc(A, "games", "FRND1"), { "ready.A": true, status: "playing", turn: "A" }), "lancer sans l'adversaire");
await ok(updateDoc(doc(B, "games", "FRND1"), { "ready.B": true }));
await ok(updateDoc(doc(A, "games", "FRND1"), { "ready.A": true, status: "playing", turn: "A" }));
await ko(updateDoc(doc(A, "games", "FRND1"), { status: "finished", winner: "A" }), "amical auto-victoire");
await ok(updateDoc(doc(B, "games", "FRND1"), { status: "finished", winner: "A", abandoned: "B" }));
// ancienne partie sans champs nouveaux
await admin((d) => setDoc(doc(d, "games", "OLD"), { players: ["A", "B"], status: "playing", turn: "A", ready: { A: true, B: true }, winner: null }));
await ok(updateDoc(doc(A, "games", "OLD"), { reaction: { by: "A", t: "👍", at: 1 }, updatedAt: serverTimestamp() }));
await ok(updateDoc(doc(B, "games", "OLD"), { turn: "B", turnAt: serverTimestamp() }));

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
await ok(updateDoc(fr(A, "B", "A"), { challenge: { game: "FRND1", at: 3 } }));
await ko(updateDoc(fr(A, "B", "A"), { name: "Autre" }), "renommer chez l'autre");
await ok(deleteDoc(fr(A, "B", "A")));
await ok(getDoc(doc(C, "codes", "AAAAAA")));

// ---------- Protection contre le remplissage et les abus ----------
const big = "x".repeat(200000), X = env.unauthenticatedContext().firestore();
const col = (db, ...p) => collection(db, ...p);
// sans compte : rien
await ko(getDoc(doc(X, "games", "FRND1")), "lecture sans compte");
await ko(setDoc(doc(X, "queue", "X"), { a: 1 }), "écriture sans compte");
// collections inconnues ou documents en trop
await ko(setDoc(doc(A, "nimporte", "quoi"), { a: 1 }), "collection inconnue");
await ko(setDoc(doc(A, "users", "A", "junk", "1"), { a: 1 }), "sous-collection libre");
await ko(setDoc(doc(A, "users", "A", "solo", "2"), { data: "{}", savedAt: 1 }), "2e sauvegarde");
await ok(setDoc(doc(A, "users", "A", "solo", "current"), { data: "{}", savedAt: 1 }));
await ko(setDoc(doc(A, "users", "A", "solo", "current"), { data: big, savedAt: 1 }), "sauvegarde énorme");
await ko(setDoc(doc(A, "users", "A", "solo", "current"), { data: "{}", savedAt: 1, extra: 1 }), "sauvegarde champ en plus");
await ko(getDoc(doc(B, "users", "A", "solo", "current")), "sauvegarde d'un autre");
await ok(deleteDoc(doc(A, "users", "A", "solo", "current")));
// lecture : ses parties seulement, pas de liste des codes
await ko(getDocs(col(C, "games")), "lister toutes les parties");
await ko(getDocs(query(col(C, "games"), where("players", "array-contains", "A"))), "lister les parties d'un autre");
await ok(getDocs(query(col(A, "games"), where("players", "array-contains", "A"))));
await ko(getDocs(col(A, "codes")), "lister les codes");

// création de partie, comme l'app
const W = { jam: 1, salvo: 1, line: 1, sonar: 2, precision: 1 };
const fresh = (u, extra = {}) => ({ players: [u], names: { [u]: "Joueur" }, nations: { [u]: "fr" }, photos: { [u]: "" }, status: "waiting", ready: {}, turn: null, winner: null,
  special: true, weapons: { [u]: W }, jam: null, bonus: null, createdAt: serverTimestamp(), updatedAt: serverTimestamp(), ...extra });
const photo = "https://lh3.googleusercontent.com/a/ACg8ocK_x-1=s96-c";
await ok(setDoc(doc(A, "games", "SPEC2"), fresh("A", { photos: { A: photo } })));
const bad = {
  "champ inconnu": { junk: 1 }, "nom énorme": { names: { A: big } }, "nom d'un autre": { names: { A: "a", B: "b" } }, "nom non texte": { names: { A: 5 } },
  "photo ailleurs": { photos: { A: "https://pirate.example/x.png" } }, "photo injectée": { photos: { A: photo + '"onerror=1' } }, "nation": { nations: { A: big } },
  "armes inconnues": { weapons: { A: { nuke: 1 } } }, "armes texte": { weapons: { A: { jam: big } } }, "special texte": { special: big }, "ready texte": { ready: { A: big } },
  "tour": { turn: big }, "brouillage": { jam: big }, "date libre": { createdAt: ago(9) }, "date texte": { updatedAt: big }, "turnAt texte": { turnAt: big },
  "turns": { turns: { A: big } }, "elo non classée": { elo: { A: big } }, "seen": { seen: { A: big } }, "revanche": { rematch: big, rematchBy: "A" }, "rematchOf": { rematchOf: big },
  "raison": { reason: big }, "réaction": { reaction: { by: "A", t: big, at: 1 } }, "pub": { pub: big }, "gagnant": { winner: big },
};
for (const [m, e] of Object.entries(bad)) await ko(setDoc(doc(A, "games", "BAD22"), fresh("A", e)), "création : " + m);
await ko(setDoc(doc(A, "games", "identifiant-libre"), fresh("A")), "identifiant libre");
await ko(updateDoc(doc(A, "games", "SPEC2"), { turns: { A: big } }), "turns avant l'adversaire");
await ko(updateDoc(doc(A, "games", "SPEC2"), { junk: big }), "champ ajouté");
// rejoindre
const join = { players: ["A", "B"], "names.B": "B", "nations.B": "ru", "photos.B": "", "weapons.B": W, status: "placing", updatedAt: serverTimestamp() };
await ko(updateDoc(doc(B, "games", "SPEC2"), { ...join, "names.A": "Moche" }), "rejoindre en renommant l'autre");
await ko(updateDoc(doc(B, "games", "SPEC2"), { ...join, junk: 1 }), "rejoindre avec un champ en plus");
await ko(updateDoc(doc(B, "games", "SPEC2"), { ...join, "elo.B": big }), "rejoindre avec elo");
await ok(updateDoc(doc(B, "games", "SPEC2"), join));
await ko(updateDoc(doc(C, "games", "SPEC2"), { reaction: { by: "C", t: "x", at: 1 } }), "inconnu dans la partie");
await ko(updateDoc(doc(A, "games", "SPEC2"), { "ready.B": true }), "valider pour l'autre");
await ko(updateDoc(doc(A, "games", "SPEC2"), { special: false }), "changer le mode");

// flottes
const ships = [["porte-avions", 5], ["croiseur", 4], ["contre-torpilleur", 3], ["sous-marin", 3], ["torpilleur", 2]].map(([id, k], i) => ({ id, cells: Array.from({ length: k }, (_, j) => i * 20 + j) }));
const board = (db, u, s) => setDoc(doc(db, "games", "SPEC2", "boards", u), s);
await ok(board(A, "A", { ships })); await ok(board(B, "B", { ships: [...ships].reverse() }));
await ko(board(A, "A", { ships, junk: 1 }), "flotte champ en plus");
await ko(board(A, "A", { ships: [...ships, ships[0]] }), "6 navires");
await ko(board(A, "A", { ships: ships.map(() => ships[4]) }), "navires en double");
await ko(board(A, "A", { ships: ships.map((s, i) => (i ? s : { ...s, cells: [0, 1, 2, 3, big] })) }), "case texte");
await ko(board(A, "A", { ships: ships.map((s, i) => (i ? s : { ...s, cells: [0, 1, 2, 3, 100] })) }), "case hors grille");
await ko(getDoc(doc(A, "games", "SPEC2", "boards", "B")), "espionner la flotte");
await ok(updateDoc(doc(A, "games", "SPEC2"), { "ready.A": true, "nations.A": "us", updatedAt: serverTimestamp() }));
await ok(updateDoc(doc(B, "games", "SPEC2"), { "ready.B": true, "nations.B": "ru", status: "playing", turn: "A", turnAt: serverTimestamp(), updatedAt: serverTimestamp() }));

// tirs
const shot = (e = {}) => ({ by: "A", target: "B", kind: "shot", x: 1, y: 1, group: "g1", result: null, sunk: null, createdAt: serverTimestamp(), ...e });
const shots = (db) => col(db, "games", "SPEC2", "shots"), sd = (db, id) => doc(db, "games", "SPEC2", "shots", id);
b = writeBatch(A); // salve en croix : 5 tirs + l'arme utilisée
[[1, 1], [0, 1], [2, 1], [1, 0], [1, 2]].forEach(([x, y], i) => b.set(sd(A, "s" + i), shot({ x, y })));
b.update(doc(A, "games", "SPEC2"), { "weapons.A": { ...W, salvo: 0, cd: 0 }, updatedAt: serverTimestamp() });
await ok(b.commit());
await ok(setDoc(sd(A, "sonar"), shot({ kind: "sonar" }))); await ok(setDoc(sd(A, "line"), shot({ kind: "line", x: 0 })));
await ko(setDoc(doc(shots(A)), shot({ junk: 1 })), "tir champ en plus");
await ko(setDoc(doc(shots(A)), shot({ group: big })), "tir groupe énorme");
await ko(setDoc(doc(shots(A)), shot({ kind: big })), "tir type inconnu");
await ko(setDoc(doc(shots(A)), shot({ sunk: big })), "tir sunk rempli");
await ko(setDoc(doc(shots(A)), shot({ x: 10 })), "tir hors grille");
await ko(setDoc(doc(shots(B)), shot({ by: "B", target: "A" })), "tir hors de son tour");
await ko(updateDoc(sd(B, "s0"), { result: big, sunk: null }), "résultat énorme");
await ko(updateDoc(sd(B, "s0"), { result: "sunk", sunk: { id: "torpilleur", cells: [1, big] } }), "navire coulé truqué");
await ko(updateDoc(sd(B, "s0"), { result: "miss", sunk: null, x: 5 }), "tir déplacé");
await ko(updateDoc(sd(B, "sonar"), { result: "sonar", sunk: null, count: "<img src=x onerror=alert(1)>" }), "sonar piégé (HTML)");
await ko(updateDoc(sd(A, "s0"), { result: "sunk", sunk: null }), "l'attaquant remplit le résultat");
await ok(updateDoc(sd(B, "sonar"), { result: "sonar", sunk: null, count: 3 }));
await ok(updateDoc(sd(B, "line"), { result: "hit", sunk: null, x: 4 }));
b = writeBatch(B);
for (let i = 0; i < 5; i++) b.update(sd(B, "s" + i), i ? { result: "miss", sunk: null } : { result: "sunk", sunk: ships[4] });
b.update(doc(B, "games", "SPEC2"), { turn: "B", turns: { B: 1 }, turnAt: serverTimestamp(), updatedAt: serverTimestamp() });
await ok(b.commit());
await ko(updateDoc(doc(A, "games", "SPEC2"), { turns: { A: big } }), "compteur énorme");
await ko(updateDoc(doc(A, "games", "SPEC2"), { turns: { A: 1, C: 1 } }), "compteur d'un inconnu");
await ok(updateDoc(doc(A, "games", "SPEC2"), { reaction: { by: "A", t: "Je t'aurai !", at: Date.now() } }));
await ko(updateDoc(doc(A, "games", "SPEC2"), { reaction: { by: "A", t: big, at: 1 } }), "réaction énorme");
await ko(updateDoc(doc(A, "games", "SPEC2"), { reaction: { by: "B", t: "x", at: 1 } }), "réaction au nom de l'autre");
await ok(updateDoc(doc(B, "games", "SPEC2"), { "weapons.B": { ...W, jam: 0, cd: 1 }, jam: "A", updatedAt: serverTimestamp() }));
await ok(updateDoc(doc(B, "games", "SPEC2"), { status: "finished", winner: "A", turn: null, abandoned: "B", updatedAt: serverTimestamp() }));
b = writeBatch(B); b.set(doc(B, "games", "REV33"), fresh("B", { rematchOf: "SPEC2" })); b.update(doc(B, "games", "SPEC2"), { rematch: "REV33", rematchBy: "B", updatedAt: serverTimestamp() });
await ok(b.commit());

// profils, codes, file d'attente, amis : une seule entrée par compte, rien de libre
await ko(setDoc(doc(A, "codes", "ZZZZZZ"), { uid: "A" }), "réserver des codes en série");
await ko(updateDoc(doc(A, "players", "A"), { junk: big }), "profil champ en plus");
await ko(updateDoc(doc(A, "players", "A"), { name: big }), "pseudo énorme");
const D = env.authenticatedContext("D").firestore();
await ko(setDoc(fr(A, "A", "C"), { state: "sent", name: "C", at: 1, junk: big }), "ami champ en plus");
await ko(setDoc(fr(A, "A", "inexistant"), { state: "sent", name: "C", at: 1 }), "demande à un joueur inexistant");
await ko(setDoc(fr(D, "C", "D"), { state: "received", name: "Spam", at: 1 }), "demande sans profil");
await ko(setDoc(fr(C, "A", "C"), { state: "received", name: "Faux nom", at: 1 }), "demande sous un faux nom");
await ok(setDoc(fr(C, "A", "C"), { state: "received", name: "JoueurC", at: 1 }));
await ok(updateDoc(fr(A, "A", "C"), { state: "friends", at: 2 }));
await ko(updateDoc(fr(C, "A", "C"), { challenge: { game: big, at: 1 } }), "défi énorme");
await ok(updateDoc(fr(C, "A", "C"), { challenge: { game: "FRND1", at: 1 } }));
await ok(updateDoc(fr(A, "A", "C"), { challenge: null }));
await ko(setDoc(doc(A, "presence", "A"), { at: serverTimestamp(), junk: 1 }), "présence champ en plus");

// ---------- Après la date limite : les anciennes apps ne peuvent plus rien écrire ----------
await env.cleanup();
const closed = rules.replace(/timestamp\.date\(\d+, \d+, \d+\)/, "timestamp.date(2020, 1, 1)");
if (closed === rules) throw new Error("date limite introuvable dans firestore.rules");
const env2 = await initializeTestEnvironment({ ...conf, firestore: { ...conf.firestore, rules: closed } });
const A2 = env2.authenticatedContext("A").firestore();
await ko(setDoc(doc(A2, "games", "LATE2"), base), "ancienne app après la date limite");
await ko(updateDoc(doc(A2, "games", "OLD"), { turn: "A", turnAt: serverTimestamp() }), "ancienne partie après la date limite");
await ko(setDoc(doc(A2, "games", "OLD", "boards", "A"), { ships }), "ancienne flotte après la date limite");
await ok(getDoc(doc(A2, "games", "OLD")));
await env2.cleanup();
console.log("OK", n, "vérifications");
