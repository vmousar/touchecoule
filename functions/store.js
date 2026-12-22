// Lecture et enregistrement des parties dans Firestore. La logique du jeu est dans engine.js.
import { randomInt } from "node:crypto";
import { Timestamp } from "firebase-admin/firestore";
import * as E from "./engine.js";
import { matchWindow } from "./game/elo.js";
import { MAX_WAITING } from "./config.js";

const { GameError } = E;
const CODE_CHARS = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"; // sans 0/O, 1/I/L
const newCode = () => Array.from({ length: 5 }, () => CODE_CHARS[randomInt(CODE_CHARS.length)]).join("");
const FRESH = 25e3; // un joueur qui cherche un adversaire se manifeste toutes les 5 s

export function makeStore(db) {
  const games = db.collection("games"), players = db.collection("players"), queue = db.collection("queue");
  const env = () => ({ now: Date.now(), ts: (ms) => Timestamp.fromMillis(ms), rand: randomInt, id: () => db.collection("x").doc().id });
  const priv = (id) => games.doc(id).collection("priv").doc("state");
  const missing = () => { throw new GameError("not-found", "Partie introuvable."); };

  /** Charge une partie ; une partie d'une ancienne version passe au passage sous l'arbitrage du serveur. */
  async function load(tx, id, uid, e) {
    const ref = games.doc(id);
    const [gs, ps] = await tx.getAll(ref, priv(id));
    if (!gs.exists) missing();
    const s = { g: gs.data(), priv: ps.data(), shots: [] };
    if (s.g.srv || s.g.status === "finished") return s;
    const [boards, shots] = await Promise.all([tx.get(ref.collection("boards")), tx.get(ref.collection("shots").orderBy("createdAt"))]);
    E.adopt(s, uid, Object.fromEntries(boards.docs.map((d) => [d.id, d.data()])), shots.docs.map((d) => ({ id: d.id, ...d.data() })), e);
    return s;
  }
  /** Enregistre la partie et, si une partie classée vient de finir, les points des deux joueurs. */
  async function save(tx, id, s) {
    const ref = games.doc(id);
    if (s.cancel) { tx.delete(ref); return; }
    if (s.over && s.g.ranked) {
      const refs = s.g.players.flatMap((p) => [players.doc(p), players.doc(p).collection("results").doc(id)]);
      const docs = await tx.getAll(...refs);
      s.g.players.forEach((p, i) => {
        const [prof, res] = [docs[2 * i], docs[2 * i + 1]];
        const state = res.data()?.state;
        if (!prof.exists || (state && state !== "pending")) return; // déjà compté
        tx.update(prof.ref, { ...E.rate(s.g, p, prof.data(), state === "pending"), lastGame: id });
        tx.set(res.ref, { state: s.g.winner === p ? "won" : "lost" });
      });
    }
    tx.set(ref, s.g);
    tx.set(priv(id), s.priv);
    if (s.board) tx.set(ref.collection("boards").doc(s.board.uid), { ships: s.board.ships });
    for (const { id: sid, ...shot } of s.shots) tx.set(ref.collection("shots").doc(sid), shot);
  }
  const erase = (id) => db.recursiveDelete(games.doc(id));

  /** Une action sur une partie : lecture, décision de l'arbitre, enregistrement, d'un seul bloc. */
  async function act(id, uid, fn) {
    const s = await db.runTransaction(async (tx) => {
      const e = env(), s = await load(tx, id, uid, e);
      if (s.g.srv && !s.cancel) await fn(s, e, tx);
      if (s.g.srv) await save(tx, id, s); // une ancienne partie déjà finie reste telle quelle
      return s;
    });
    if (s.cancel) await erase(id);
    return { status: s.cancel ? "cancelled" : s.g.status };
  }
  /** Réservé aux joueurs de la partie, chrono vérifié d'abord : un coup joué trop tard est perdu. */
  const move = (id, uid, fn) => act(id, uid, (s, e) => {
    if (s.g.players.includes(uid) && (s.adopted ? s.g.status === "finished" : E.applyTimeouts(s, null, e))) return;
    fn(s, e);
  });
  const aliveOf = async (tx, id) => Object.fromEntries((await tx.get(games.doc(id).collection("alive"))).docs.map((d) => [d.id, d.data().at?.toMillis?.() ?? 0]));

  async function create(who, opts) {
    const { count } = (await games.where("waitingBy", "==", who.uid).count().get()).data();
    if (count >= MAX_WAITING) throw new GameError("resource-exhausted", "Trop d'invitations en attente : annules-en une dans ☰ Mes parties.");
    for (let i = 0; ; i++) {
      const code = newCode(), s = E.newGame(who, opts, env());
      try {
        const b = db.batch();
        b.create(games.doc(code), s.g); b.create(priv(code), s.priv);
        await b.commit();
        return { code };
      } catch (err) { if (err.code !== 6 || i >= 5) throw err; } // 6 : code déjà pris, on en tire un autre
    }
  }

  return {
    profile: async (uid) => (await players.doc(uid).get()).data() ?? null,
    isPub: async (id) => !!(await games.doc(id).get()).data()?.pub,
    create,
    join: (id, who) => act(id, who.uid, (s, e) => {
      if (s.g.ranked && !s.g.players.includes(who.uid)) throw new GameError("failed-precondition", "Cette partie est déjà complète.");
      E.join(s, who, e);
    }),
    place: (id, uid, data) => move(id, uid, (s, e) => E.place(s, uid, data, e)),
    fire: (id, uid, data) => move(id, uid, (s, e) => E.fire(s, uid, data, e)),
    abandon: (id, uid) => act(id, uid, (s, e) => E.abandon(s, uid, e)),
    /** Passe une ancienne partie sous l'arbitrage du serveur (load s'en charge). */
    adopt: (id, uid) => act(id, uid, (s) => { if (!s.g.players.includes(uid)) missing(); }),
    /** Un joueur signale un délai dépassé : c'est le serveur qui vérifie et qui décide. */
    claim: (id, uid) => act(id, uid, async (s, e, tx) => {
      if (!s.g.players.includes(uid)) missing();
      E.applyTimeouts(s, await aliveOf(tx, id), e);
    }),
    /** Supprime une partie finie (ou une invitation) de la liste ; réservé à celui qui l'a créée. */
    async remove(id, uid) {
      const g = (await games.doc(id).get()).data();
      if (!g) return {};
      if (g.players[0] !== uid) throw new GameError("permission-denied", "Seul le créateur de la partie peut la supprimer.");
      if (["placing", "playing"].includes(g.status)) throw new GameError("failed-precondition", "La partie est en cours : abandonne-la d'abord.");
      if (g.status === "waiting") return act(id, uid, (s, e) => { if (s.g.status === "waiting") E.abandon(s, uid, e); });
      await erase(id);
      return {};
    },
    /** Revanche : même partie pour les deux, même s'ils la demandent en même temps. */
    async rematch(id, who) {
      for (let i = 0; i < 6; i++) {
        const code = newCode();
        const out = await db.runTransaction(async (tx) => {
          const [old, taken] = await tx.getAll(games.doc(id), games.doc(code));
          if (!old.exists) missing();
          const g = old.data();
          if (!g.players.includes(who.uid)) missing();
          if (g.status !== "finished") throw new GameError("failed-precondition", "La partie n'est pas finie.");
          if (g.rematch) {
            const r = (await tx.get(games.doc(g.rematch))).data();
            if (r && (r.players.includes(who.uid) || r.status === "waiting")) return g.rematch;
          }
          if (taken.exists) return null;
          const s = E.newGame(who, { special: !!g.special, pub: !!g.pub, rematchOf: id }, env());
          tx.set(games.doc(code), s.g); tx.set(priv(code), s.priv);
          tx.update(old.ref, { rematch: code, rematchBy: who.uid, updatedAt: s.g.updatedAt });
          return code;
        });
        if (out) return { code: out };
      }
      throw new GameError("unavailable", "Réessaie dans un instant.");
    },

    // ---------- Partie classée : file d'attente ----------
    /** Appelé toutes les 5 s pendant la recherche. Renvoie { code } dès qu'un adversaire est trouvé. */
    async search(uid, nation) {
      const recent = await queue.orderBy("at", "desc").limit(50).get(); // les plus récents seulement (quota de lectures)
      return db.runTransaction(async (tx) => {
        const e = env();
        const [mineSnap, profSnap] = await tx.getAll(queue.doc(uid), players.doc(uid));
        const p = profSnap.data(), mine = mineSnap.data();
        if (!p) throw new GameError("failed-precondition", "Choisis d'abord un pseudo public.");
        if (mine?.game) {
          const g = (await tx.get(games.doc(mine.game))).data();
          if (g && ["placing", "playing"].includes(g.status)) return { code: mine.game }; // trouvé par l'autre joueur
        }
        const fresh = (q) => q && !q.game && e.now - q.at.toMillis() < FRESH;
        const since = fresh(mine) ? mine.since : e.now;
        const reach = (q) => Math.max(matchWindow((e.now - since) / 1000), matchWindow((e.now - q.since) / 1000));
        const near = recent.docs.filter((d) => d.id !== uid && fresh(d.data()) && Math.abs(d.data().elo - p.elo) <= reach(d.data()))
          .sort((a, b) => Math.abs(a.data().elo - p.elo) - Math.abs(b.data().elo - p.elo) || a.data().since - b.data().since)
          .slice(0, 5);
        for (const c of near) {
          const [q, prof] = await tx.getAll(queue.doc(c.id), players.doc(c.id)); // relu : il a pu être pris entre-temps
          if (!fresh(q.data()) || !prof.exists) continue;
          const code = newCode();
          if ((await tx.get(games.doc(code))).exists) continue;
          const seat = (id, pr, n) => ({ uid: id, name: pr.name, elo: pr.elo, nation: n, photo: "" });
          const s = E.newRanked(seat(c.id, prof.data(), q.data().nation), seat(uid, p, nation), e);
          tx.set(games.doc(code), s.g); tx.set(priv(code), s.priv);
          tx.update(q.ref, { game: code });
          tx.set(mineSnap.ref, { elo: p.elo, nation, since, at: e.ts(e.now), game: code });
          return { code };
        }
        tx.set(mineSnap.ref, { elo: p.elo, nation, since, at: e.ts(e.now), game: null });
        return { code: null, waited: Math.round((e.now - since) / 1000) };
      });
    },
    /** Arrête la recherche ; si un adversaire venait d'être trouvé, renvoie quand même la partie. */
    cancelSearch: (uid) => db.runTransaction(async (tx) => {
      const ref = queue.doc(uid), q = (await tx.get(ref)).data();
      const g = q?.game ? (await tx.get(games.doc(q.game))).data() : null;
      tx.delete(ref);
      return { code: g && ["placing", "playing"].includes(g.status) ? q.game : null };
    }),

    // ---------- Ménage automatique ----------
    /** Termine les parties classées que les deux joueurs ont quittées et vide la file d'attente. */
    async sweep() {
      const now = Date.now();
      const late = await games.where("deadline", "<", Timestamp.fromMillis(now)).limit(200).get();
      for (const d of late.docs) {
        await act(d.id, d.data().players[0], async (s, e, tx) => { E.applyTimeouts(s, await aliveOf(tx, d.id), e); })
          .catch((err) => console.error("ménage", d.id, err));
      }
      const old = await queue.where("at", "<", Timestamp.fromMillis(now - 3600e3)).limit(200).get();
      const b = db.batch();
      old.docs.forEach((d) => b.delete(d.ref));
      await b.commit();
      return { games: late.size, queue: old.size };
    },
  };
}
