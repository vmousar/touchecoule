import assert from "node:assert/strict";
import * as G from "../src/game/index.js";

for (let i = 0; i < 500; i++) assert.ok(G.validateFleet(G.randomFleet()));
const fleet = [
  { id: "porte-avions", cells: G.shipCells(0, 0, 5, true) },
  { id: "croiseur", cells: G.shipCells(0, 2, 4, true) },
  { id: "contre-torpilleur", cells: G.shipCells(0, 4, 3, true) },
  { id: "sous-marin", cells: G.shipCells(0, 6, 3, true) },
  { id: "torpilleur", cells: G.shipCells(0, 8, 2, true) },
];
assert.ok(G.validateFleet(fleet));
assert.ok(!G.validateFleet([...fleet.slice(0, 4), { id: "torpilleur", cells: G.shipCells(0, 1, 2, true) }]), "adjacent refusé");
assert.ok(!G.validateFleet(fleet.slice(0, 4)));
assert.deepEqual(G.decodeFleet(G.encodeFleet(fleet)), fleet);
assert.equal(G.resolveShot(fleet, new Set(), 9, 9).result, "miss");
assert.equal(G.resolveShot(fleet, new Set(), 0, 8).result, "hit");
assert.equal(G.resolveShot(fleet, new Set(["0,8"]), 1, 8).result, "sunk");
const all = new Set(fleet.flatMap((s) => s.cells.map(([x, y]) => G.key(x, y))));
all.delete("1,8");
const last = G.resolveShot(fleet, all, 1, 8);
assert.ok(last.result === "sunk" && last.allSunk);

const cases = {
  "B7": [1, 6], "b 7": [1, 6], "bé sept": [1, 6], "J10": [9, 9], "j dix": [9, 9],
  "A1": [0, 0], "a un": [0, 0], "c'est 5": [2, 4], "Ache 3": [7, 2], "F neuf": [5, 8],
  "je tire en D4": [3, 3], "E 10": [4, 9], "g2": [6, 1], "I8": [8, 7],
};
for (const [t, [x, y]] of Object.entries(cases)) assert.deepEqual(G.parseCoordinate(t), { x, y }, t);
for (const t of ["bonjour", "K5", "B11", ""]) assert.equal(G.parseCoordinate(t), null, t);
console.log("OK tous les tests passent");

// IA : termine toujours, ne tire jamais deux fois au même endroit, et « difficile » bat « facile »
function playCpu(level) {
  const fleet = G.randomFleet();
  const shots = [], seen = new Set();
  while (true) {
    const remaining = fleet.filter((s) => !s.cells.every(([x, y]) => seen.has(G.key(x, y)))).map((s) => s.cells.length);
    const { x, y } = G.cpuPickShot(shots, level, remaining);
    assert.ok(!seen.has(G.key(x, y)), "jamais deux fois la même case");
    const r = G.resolveShot(fleet, seen, x, y);
    seen.add(G.key(x, y));
    shots.push({ x, y, result: r.result, sunkCells: r.ship?.cells });
    if (r.allSunk) return shots.length;
    assert.ok(shots.length <= 100);
  }
}
const avg = (lvl, n = 150) => { let t = 0; for (let i = 0; i < n; i++) t += playCpu(lvl); return t / n; };
const res = { facile: avg("facile"), normal: avg("normal"), difficile: avg("difficile") };
console.log("Coups moyens pour gagner :", res);
assert.ok(res.difficile < res.normal && res.normal < res.facile);
console.log("OK IA");

// Mode spécial
{
  const fleet = [
    { id: "porte-avions", cells: G.shipCells(0, 0, 5, true) },
    { id: "croiseur", cells: G.shipCells(0, 2, 4, true) },
    { id: "contre-torpilleur", cells: G.shipCells(5, 4, 3, true) },
    { id: "sous-marin", cells: G.shipCells(0, 6, 3, true) },
    { id: "torpilleur", cells: G.shipCells(0, 8, 2, true) },
  ];
  assert.deepEqual(G.salvoCells(0, 0).length, 3);
  assert.equal(G.zone3(5, 5).length, 9);
  assert.equal(G.sonarCount(fleet, 1, 1), 6);
  const line = G.resolveGroup(fleet, new Set(), [{ kind: "line", x: 0, y: 4 }]);
  assert.equal(line.results[0].x, 5); assert.equal(line.results[0].result, "hit");
  const line2 = G.resolveGroup(fleet, new Set(["5,4"]), [{ kind: "line", x: 0, y: 4 }]);
  assert.equal(line2.results[0].x, 6);
  const lineMiss = G.resolveGroup(fleet, new Set(), [{ kind: "line", x: 0, y: 9 }]);
  assert.equal(lineMiss.results[0].result, "miss");
  const salvo = G.resolveGroup(fleet, new Set(), G.salvoCells(1, 8).map(([x, y]) => ({ kind: "shot", x, y })));
  assert.ok(salvo.anyHit && salvo.results.some((r) => r.result === "sunk"));
  const sonar = G.resolveGroup(fleet, new Set(), [{ kind: "sonar", x: 8, y: 8 }]);
  assert.equal(sonar.results[0].count, 0); assert.ok(!sonar.anyHit);
  assert.deepEqual(G.turnAfter({}, "a", "b", { anyHit: false }), { turn: "b", turns: { b: 1 } });
  assert.deepEqual(G.turnAfter({ bonus: "a" }, "a", "b", { anyHit: false }), { turn: "a", bonus: null });
  assert.deepEqual(G.turnAfter({ jam: "b" }, "a", "b", { anyHit: false }), { turn: "a", jam: null, turns: { a: 1 } });
  assert.deepEqual(G.turnAfter({ jam: "b" }, "a", "b", { anyHit: true }), { turn: "a" });
  assert.ok(G.weaponReady("sonar", { sonar: 2 }, new Set()) && !G.weaponReady("sonar", { sonar: 2 }, new Set(["sous-marin"])));
  console.log("OK mode spécial");
}

// Rechargement de 3 tours
{
  const w = { ...G.initialWeapons(), cd: 2 };
  const none = new Set();
  assert.ok(G.cooldownLeft(w, 2) === 3 && !G.weaponReady("sonar", w, none, 2), "même tour bloqué");
  assert.ok(G.cooldownLeft(w, 3) === 3 && G.cooldownLeft(w, 5) === 1 && !G.weaponReady("sonar", w, none, 5), "tours suivants bloqués");
  assert.ok(G.cooldownLeft(w, 6) === 0 && G.weaponReady("sonar", w, none, 6), "prêt au 4e tour");
  const t = G.turnAfter({ turns: { a: 4 } }, "a", "b", { anyHit: false });
  assert.ok(t.turn === "b" && t.turns.b === 1 && t.turns.a === 4, "compteur de tours");
  assert.ok(!G.turnAfter({ turns: { a: 4 } }, "a", "b", { anyHit: true }).turns, "touché : même tour");
  console.log("OK rechargement");
}

// Classement
assert.equal(G.lossPoints(1000, 1000), 16);
assert.equal(G.gainPoints(1000, 1000), 16);
assert.equal(G.lossPoints(1400, 1000), 29);
assert.equal(G.gainPoints(1000, 1400), 29);
assert.ok(G.matchWindow(0) < G.matchWindow(60));
console.log("classement OK");
