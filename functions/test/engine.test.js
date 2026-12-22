// Tests de l'arbitre (sans Firebase) : npm --prefix functions test
import test from "node:test";
import assert from "node:assert/strict";
import * as E from "../engine.js";
import { encodeFleet, randomFleet } from "../game/rules.js";

const SHIPS = [["porte-avions", 5], ["croiseur", 4], ["contre-torpilleur", 3], ["sous-marin", 3], ["torpilleur", 2]]
  .map(([id, n], i) => ({ id, cells: Array.from({ length: n }, (_, j) => j * 10 + i * 2) })); // lignes 1, 3, 5, 7, 9 depuis la colonne A
let clock = 1e12, ids = 0;
const env = (after = 0) => ({ now: (clock += after * 1000), ts: (ms) => ({ toMillis: () => ms }), rand: () => 0, id: () => "id" + ids++ });
const who = (uid) => ({ uid, name: uid, photo: "p", nation: "fr" });
const refused = (fn, re) => assert.throws(fn, (e) => e instanceof E.GameError && re.test(e.message));

function started({ special = false, ranked = false } = {}) {
  const s = ranked ? E.newRanked({ ...who("A"), elo: 1000 }, { ...who("B"), elo: 1000 }, env()) : E.newGame(who("A"), { special }, env());
  if (!ranked) E.join(s, who("B"), env());
  E.place(s, "A", { ships: SHIPS, nation: "fr" }, env());
  E.place(s, "B", { ships: SHIPS, nation: "ru" }, env());
  return s;
}
const last = (s) => s.shots.at(-1);

test("création, arrivée, placement, départ", () => {
  const s = E.newGame(who("A"), {}, env());
  assert.equal(s.g.status, "waiting"); assert.equal(s.g.waitingBy, "A");
  refused(() => E.place(s, "C", { ships: SHIPS }, env()), /ne joues pas/);
  E.place(s, "A", { ships: SHIPS, nation: "fr" }, env()); // avant l'arrivée de l'adversaire
  E.join(s, who("B"), env());
  assert.equal(s.g.status, "placing"); assert.ok(!("waitingBy" in s.g));
  refused(() => E.join(s, who("C"), env()), /complète/);
  refused(() => E.place(s, "A", { ships: SHIPS }, env()), /déjà validée/);
  E.place(s, "B", { ships: SHIPS, nation: "ru" }, env());
  assert.equal(s.g.status, "playing"); assert.equal(s.g.turn, "A");
  assert.ok(!JSON.stringify(s.g).includes("cells"), "la position des navires ne doit pas être publique");
});

test("flottes truquées refusées", () => {
  const change = (i, cells) => SHIPS.map((s, k) => (k === i ? { ...s, cells } : s));
  const bad = { vide: [], texte: "x", "case hors grille": change(4, [8, 100]), "cases en double": change(0, [0, 0, 0, 0, 0]), trou: change(4, [8, 28]),
    "navires collés": change(1, [1, 11, 21, 31]), "bord traversé": change(4, [9, 10]), "navire en double": [...SHIPS.slice(0, 4), SHIPS[0]], "6 navires": [...SHIPS, SHIPS[0]], "pas un nombre": change(4, ["8", "18"]) };
  for (const [m, ships] of Object.entries(bad)) assert.equal(E.readFleet(ships), null, m);
  for (let i = 0; i < 300; i++) assert.ok(E.readFleet(encodeFleet(randomFleet())), "flotte normale refusée");
});

test("tirs : tour, case déjà visée, touché rejoue, raté passe la main", () => {
  const s = started();
  refused(() => E.fire(s, "B", { x: 9, y: 9 }, env()), /pas ton tour/);
  refused(() => E.fire(s, "A", { x: 10, y: 0 }, env()), /Case invalide/);
  refused(() => E.fire(s, "A", { x: 0.5, y: 0 }, env()), /Case invalide/);
  E.fire(s, "A", { x: 0, y: 8 }, env());
  assert.equal(last(s).result, "hit"); assert.equal(s.g.turn, "A");
  refused(() => E.fire(s, "A", { x: 0, y: 8 }, env()), /déjà tiré/);
  E.fire(s, "A", { x: 1, y: 8 }, env());
  assert.equal(last(s).result, "sunk"); assert.equal(last(s).sunk.id, "torpilleur");
  E.fire(s, "A", { x: 9, y: 9 }, env());
  assert.equal(last(s).result, "miss"); assert.equal(s.g.turn, "B");
});

test("couler toute la flotte termine la partie", () => {
  const s = started();
  for (const sh of SHIPS) for (const n of sh.cells) E.fire(s, "A", { x: Math.floor(n / 10), y: n % 10 }, env());
  assert.equal(s.g.status, "finished"); assert.equal(s.g.winner, "A"); assert.ok(s.over);
  refused(() => E.fire(s, "A", { x: 9, y: 9 }, env()), /pas en cours/);
});

test("armes : munitions, rechargement, navire coulé, brouillage", () => {
  const s = started({ special: true });
  refused(() => E.fire(started(), "A", { weapon: "salvo", x: 5, y: 5 }, env()), /Pas d'armes/);
  refused(() => E.fire(s, "A", { weapon: "nuke", x: 5, y: 5 }, env()), /inconnue/);
  E.fire(s, "A", { weapon: "sonar", x: 1, y: 1 }, env());
  assert.equal(last(s).count, 6); assert.equal(s.g.turn, "A");
  assert.equal(s.priv.marks.B?.length ?? 0, 0, "le sonar ne marque pas de case");
  refused(() => E.fire(s, "A", { weapon: "salvo", x: 5, y: 5 }, env()), /rechargement/);
  E.fire(s, "A", { x: 9, y: 9 }, env());
  E.fire(s, "B", { weapon: "jam" }, env());
  assert.equal(s.g.jam, "A"); assert.equal(s.g.turn, "B", "le brouillage ne coûte pas le tour");
  E.fire(s, "B", { x: 9, y: 9 }, env());
  assert.equal(s.g.turn, "B", "A est brouillé, B rejoue"); assert.equal(s.g.jam, null);
  const t = started({ special: true });
  E.fire(t, "A", { weapon: "line", x: 3, y: 8 }, env());
  assert.deepEqual([last(t).x, last(t).y, last(t).result], [0, 8, "hit"]);
  E.fire(t, "A", { x: 1, y: 8 }, env()); E.fire(t, "A", { x: 9, y: 9 }, env()); // torpilleur de B coulé
  refused(() => E.fire(t, "B", { weapon: "precision" }, env()), /coulé/);
  E.fire(t, "B", { weapon: "line", dir: "col", x: 9, y: 0 }, env());
  assert.deepEqual([last(t).x, last(t).y, last(t).result], [9, 9, "miss"]);
  assert.equal(t.priv.marks.A.length, 10, "la torpille marque l'eau traversée");
});

test("délais des parties classées", () => {
  const alive = () => ({ A: clock, B: clock });
  let s = started({ ranked: true });
  assert.equal(E.applyTimeouts(s, alive(), env(44)), false);
  assert.equal(E.applyTimeouts(s, null, env(2)), true);
  assert.deepEqual([s.g.winner, s.g.reason], ["B", "temps"]);
  s = started({ ranked: true });
  E.fire(s, "A", { x: 0, y: 0 }, env(40)); // le chrono repart à chaque tir
  assert.equal(E.applyTimeouts(s, { A: clock, B: 0 }, env(20)), false);
  assert.equal(E.applyTimeouts(s, { A: clock, B: 0 }, env(6)), true);
  assert.deepEqual([s.g.winner, s.g.reason], ["A", "deconnexion"]);
  s = E.newRanked({ ...who("A"), elo: 1000 }, { ...who("B"), elo: 1000 }, env());
  E.place(s, "B", { ships: SHIPS, nation: "fr" }, env());
  E.applyTimeouts(s, null, env(96)); assert.equal(s.g.winner, "B");
  s = E.newRanked({ ...who("A"), elo: 1000 }, { ...who("B"), elo: 1000 }, env());
  E.applyTimeouts(s, {}, env(96)); assert.ok(s.cancel, "personne n'a placé sa flotte : annulée");
  s = started(); assert.equal(E.applyTimeouts(s, {}, env(9999)), false, "pas de délai en partie amicale");
});

test("abandon et points", () => {
  const s = started({ ranked: true });
  E.abandon(s, "A", env());
  assert.equal(s.g.winner, "B"); assert.ok(!("deadline" in s.g));
  const p = { elo: 1000, wins: 0, losses: 0, games: 0 };
  assert.deepEqual(E.rate(s.g, "B", p), { elo: 1016, wins: 1, losses: 0, games: 1 });
  assert.deepEqual(E.rate(s.g, "A", p), { elo: 984, wins: 0, losses: 1, games: 1 });
  assert.deepEqual(E.rate(s.g, "B", { elo: 984, wins: 0, losses: 1, games: 1 }, true), { elo: 1016, wins: 1, losses: 0, games: 1 });
  const w = E.newGame(who("A"), {}, env()); E.abandon(w, "A", env()); assert.ok(w.cancel);
});

test("reprise d'une ancienne partie", () => {
  const old = () => ({ g: { players: ["A", "B"], names: { A: "A", B: "B" }, status: "playing", turn: "A", ready: { A: true, B: true }, special: true,
    weapons: { A: { jam: 99, salvo: 0, line: 1, sonar: 2, precision: 1, cd: 0 }, B: { jam: 1 } } } });
  const boards = { A: { ships: SHIPS }, B: { ships: SHIPS } };
  const shot = (id, by, x, y, result, group = id) => ({ id, by, target: by === "A" ? "B" : "A", kind: "shot", x, y, group, result, sunk: null });
  const s = old();
  E.adopt(s, "B", boards, [shot("s1", "A", 0, 8, "hit"), shot("s2", "A", 1, 8, null)], env());
  assert.deepEqual(s.shots.map((x) => [x.id, x.result]), [["s2", "sunk"]], "le tir en attente est résolu sur place");
  assert.equal(s.g.weapons.A.jam, 1); assert.equal(s.g.weapons.A.salvo, 0);
  assert.ok(s.g.srv && s.g.reaction.auto);
  refused(() => E.fire(s, "A", { x: 0, y: 8 }, env()), /déjà tiré/);
  const cheat = old();
  E.adopt(cheat, "A", { A: { ships: SHIPS }, B: { ships: SHIPS.map((x) => ({ ...x, cells: x.cells.map(() => 99) })) } }, [], env());
  assert.equal(cheat.g.winner, "A", "une flotte impossible perd");
});
