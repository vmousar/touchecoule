// Nations jouables : drapeau, couleur de coque et vrais noms de navires pour chaque emplacement de la flotte.
// kind = silhouette dessinée (voir ships.js) ; type = nom affiché du type de navire.
const SLOT_KIND = { "porte-avions": "carrier", croiseur: "cruiser", "contre-torpilleur": "frigate", "sous-marin": "sub", torpilleur: "patrol" };

const N = (id, name, flag, hull, ships) => ({ id, name, flag, hull, ships });
const S = (type, name, kind) => ({ type, name, kind });

export const NATIONS = [
  N("fr", "France", "🇫🇷", "#8e9bab", {
    "porte-avions": S("Porte-avions", "Charles de Gaulle"),
    croiseur: S("Frégate de défense aérienne", "Forbin"),
    "contre-torpilleur": S("Frégate", "Aquitaine"),
    "sous-marin": S("Sous-marin nucléaire", "Suffren"),
    torpilleur: S("Patrouilleur", "Flamant"),
  }),
  N("ru", "Russie", "🇷🇺", "#7f8b84", {
    "porte-avions": S("Porte-avions", "Amiral Kouznetsov"),
    croiseur: S("Croiseur", "Pierre le Grand"),
    "contre-torpilleur": S("Destroyer", "Amiral Tchabanenko"),
    "sous-marin": S("Sous-marin nucléaire", "Kazan"),
    torpilleur: S("Corvette", "Steregouchtchi"),
  }),
  N("us", "États-Unis", "🇺🇸", "#8b97a6", {
    "porte-avions": S("Porte-avions", "Gerald R. Ford"),
    croiseur: S("Croiseur", "Ticonderoga"),
    "contre-torpilleur": S("Destroyer", "Arleigh Burke"),
    "sous-marin": S("Sous-marin nucléaire", "Virginia"),
    torpilleur: S("Navire de combat littoral", "Freedom"),
  }),
  N("gb", "Royaume-Uni", "🇬🇧", "#9aa3ad", {
    "porte-avions": S("Porte-avions", "Queen Elizabeth"),
    croiseur: S("Destroyer", "Daring"),
    "contre-torpilleur": S("Frégate", "Duke of Kent"),
    "sous-marin": S("Sous-marin nucléaire", "Astute"),
    torpilleur: S("Patrouilleur", "Tyne"),
  }),
  N("de", "Allemagne", "🇩🇪", "#a2a9b0", {
    "porte-avions": S("Navire de soutien", "Berlin", "cruiser"),
    croiseur: S("Frégate", "Baden-Württemberg"),
    "contre-torpilleur": S("Frégate", "Sachsen"),
    "sous-marin": S("Sous-marin", "U-31"),
    torpilleur: S("Corvette", "Braunschweig"),
  }),
  N("jp", "Japon", "🇯🇵", "#8d949c", {
    "porte-avions": S("Porte-aéronefs", "Izumo"),
    croiseur: S("Destroyer", "Maya"),
    "contre-torpilleur": S("Frégate", "Mogami"),
    "sous-marin": S("Sous-marin", "Taigei"),
    torpilleur: S("Patrouilleur", "Hayabusa"),
  }),
  N("cn", "Chine", "🇨🇳", "#97a1ad", {
    "porte-avions": S("Porte-avions", "Fujian"),
    croiseur: S("Destroyer", "Nanchang"),
    "contre-torpilleur": S("Destroyer", "Kunming"),
    "sous-marin": S("Sous-marin nucléaire", "Type 093"),
    torpilleur: S("Corvette", "Bengbu"),
  }),
  N("it", "Italie", "🇮🇹", "#9ea5ab", {
    "porte-avions": S("Porte-avions", "Cavour"),
    croiseur: S("Destroyer", "Andrea Doria"),
    "contre-torpilleur": S("Frégate", "Carlo Bergamini"),
    "sous-marin": S("Sous-marin", "Salvatore Todaro"),
    torpilleur: S("Patrouilleur", "Comandante Cigala Fulgosi"),
  }),
  N("in", "Inde", "🇮🇳", "#8f9aa4", {
    "porte-avions": S("Porte-avions", "Vikrant"),
    croiseur: S("Destroyer", "Visakhapatnam"),
    "contre-torpilleur": S("Frégate", "Shivalik"),
    "sous-marin": S("Sous-marin", "Kalvari"),
    torpilleur: S("Corvette", "Kamorta"),
  }),
];

export const nation = (id) => NATIONS.find((n) => n.id === id) || NATIONS[0];
/** { kind, type, name, label } pour un emplacement de flotte d'une nation. */
export function shipInfo(nationId, slotId) {
  const s = nation(nationId).ships[slotId] || { type: slotId, name: "" };
  return { ...s, kind: s.kind || SLOT_KIND[slotId], label: `${s.type} « ${s.name} »` };
}
