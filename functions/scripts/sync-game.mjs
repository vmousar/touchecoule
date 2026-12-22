// Copie les règles du jeu (src/game/) dans functions/game/ : l'app et le serveur partagent le même code,
// mais Firebase n'envoie que le dossier functions/. Lancé automatiquement avant les tests et le déploiement.
// Ne jamais modifier functions/game/ à la main : changer src/game/.
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";

const FILES = ["rules.js", "weapons.js", "marks.js", "elo.js"];
const from = new URL("../../src/game/", import.meta.url), to = new URL("../game/", import.meta.url);

rmSync(to, { recursive: true, force: true });
mkdirSync(to, { recursive: true });
for (const f of FILES) {
  const code = readFileSync(new URL(f, from), "utf8").replace(/\.js\?v=\d+/g, ".js"); // « ?v=49 » ne sert qu'au navigateur
  writeFileSync(new URL(f, to), "// Copie de src/game/" + f + " : ne pas modifier ici.\n" + code);
}
console.log(`functions/game/ : ${FILES.length} fichiers copiés depuis src/game/`);
