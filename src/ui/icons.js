// Icônes SVG épurées (trait fin, une couleur) : remplacent les emojis de l'interface.
const P = {
  menu: '<path d="M4 7h16M4 12h16M4 17h16"/>',
  home: '<path d="M4 11.5 12 5l8 6.5"/><path d="M6.5 10v9h11v-9"/><path d="M10 19v-5h4v5"/>',
  anchor: '<circle cx="12" cy="5.5" r="2"/><path d="M12 7.5V20"/><path d="M8 11h8"/><path d="M4.5 13.5A7.5 7.5 0 0 0 12 20a7.5 7.5 0 0 0 7.5-6.5"/>',
  flag: '<path d="M5 21V3.5"/><path d="M5 4.5c3-1.6 5.5 1.6 8.5 0s4.5-.8 5.5 0v8.5c-1-.8-2.5-1.6-5.5 0s-5.5-1.6-8.5 0" fill="#fff"/>',
  settings: '<path d="M19.26 9.75 L21.86 10.31 L21.86 13.69 L19.26 14.25 L18.72 15.55 L20.17 17.77 L17.77 20.17 L15.55 18.72 L14.25 19.26 L13.69 21.86 L10.31 21.86 L9.75 19.26 L8.45 18.72 L6.23 20.17 L3.83 17.77 L5.28 15.55 L4.74 14.25 L2.14 13.69 L2.14 10.31 L4.74 9.75 L5.28 8.45 L3.83 6.23 L6.23 3.83 L8.45 5.28 L9.75 4.74 L10.31 2.14 L13.69 2.14 L14.25 4.74 L15.55 5.28 L17.77 3.83 L20.17 6.23 L18.72 8.45Z"/><circle cx="12" cy="12" r="3.2"/>',
  close: '<path d="M6 6l12 12M18 6 6 18"/>',
  play: '<path d="M8 5.5v13l10-6.5z"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  bot: '<rect x="5" y="8" width="14" height="11" rx="3"/><path d="M12 4.5V8"/><circle cx="12" cy="4" r="1"/><circle cx="9.5" cy="13" r="1"/><circle cx="14.5" cy="13" r="1"/><path d="M10 16.2h4"/>',
  users: '<circle cx="9" cy="8.5" r="3"/><path d="M3.5 19c.6-3 2.8-4.5 5.5-4.5s4.9 1.5 5.5 4.5"/><circle cx="16.5" cy="9.5" r="2.3"/><path d="M16 14.6c2.2.1 3.9 1.4 4.5 3.9"/>',
  zap: '<path d="M13 3 5.5 13.5H12L11 21l7.5-10.5H12z"/>',
  lock: '<rect x="5.5" y="10.5" width="13" height="9" rx="2"/><path d="M8.5 10.5V8a3.5 3.5 0 0 1 7 0v2.5"/>',
  target: '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="4"/><circle cx="12" cy="12" r="0.8"/>',
  dice: '<rect x="4.5" y="4.5" width="15" height="15" rx="3"/><circle cx="9" cy="9" r="1"/><circle cx="15" cy="15" r="1"/><circle cx="15" cy="9" r="1"/><circle cx="9" cy="15" r="1"/>',
  rotate: '<path d="M19 12a7 7 0 1 1-2.1-5"/><path d="M19 4.5V9h-4.5"/>',
  hand: '<path d="M8 13V6.5a1.5 1.5 0 0 1 3 0V12"/><path d="M11 11V5a1.5 1.5 0 0 1 3 0v6"/><path d="M14 11V6.5a1.5 1.5 0 0 1 3 0V14c0 3.6-2.4 6-6 6-2.6 0-4-1.3-5.2-3.4L4.4 14a1.4 1.4 0 0 1 2.3-1.6L8 14"/>',
  check: '<path d="M5 12.5 10 17.5 19 7"/>',
  chat: '<path d="M5 5.5h14a1.5 1.5 0 0 1 1.5 1.5v8.5a1.5 1.5 0 0 1-1.5 1.5H10l-4.5 3.5V17H5a1.5 1.5 0 0 1-1.5-1.5V7A1.5 1.5 0 0 1 5 5.5z"/><circle cx="8.5" cy="11.3" r=".6"/><circle cx="12" cy="11.3" r=".6"/><circle cx="15.5" cy="11.3" r=".6"/>',
  send: '<path d="M4 12 20 4l-4 16-4-6.5z"/><path d="M12 13.5 20 4"/>',
  share: '<circle cx="6" cy="12" r="2.2"/><circle cx="17.5" cy="6" r="2.2"/><circle cx="17.5" cy="18" r="2.2"/><path d="M8 11l7.5-4M8 13l7.5 4"/>',
  folder: '<path d="M4 7.5a2 2 0 0 1 2-2h3.5l2 2H18a2 2 0 0 1 2 2V17a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2z"/>',
  sound: '<path d="M5 10h3l4.5-4v12L8 14H5z"/><path d="M16 9.5a3.5 3.5 0 0 1 0 5M18.5 7a7 7 0 0 1 0 10"/>',
  logout: '<path d="M14 5H7a2 2 0 0 0-2 2v10a2 2 0 0 0 2 2h7"/><path d="M11 12h9M17 9l3 3-3 3"/>',
  replay: '<path d="M5 12a7 7 0 1 0 2.1-5"/><path d="M5 4.5V9h4.5"/>',
  trophy: '<path d="M8 4.5h8v5a4 4 0 0 1-8 0z"/><path d="M8 6.5H5a3 3 0 0 0 3 4M16 6.5h3a3 3 0 0 1-3 4"/><path d="M12 13.5V17M8.5 20h7M9.5 17h5v3h-5z"/>',
  waves: '<path d="M3 9c2-1.6 4-1.6 6 0s4 1.6 6 0 4-1.6 6 0M3 14c2-1.6 4-1.6 6 0s4 1.6 6 0 4-1.6 6 0M3 19c2-1.6 4-1.6 6 0s4 1.6 6 0 4-1.6 6 0"/>',
  download: '<path d="M12 4v11M7.5 10.5 12 15l4.5-4.5"/><path d="M5 19.5h14"/>',
  // armes spéciales
  jam: '<circle cx="12" cy="12" r="1.5"/><path d="M8.5 8.5a5 5 0 0 0 0 7M15.5 8.5a5 5 0 0 1 0 7M5.6 5.6a9 9 0 0 0 0 12.8M18.4 5.6a9 9 0 0 1 0 12.8"/>',
  salvo: '<rect x="9.5" y="9.5" width="5" height="5" rx="1"/><path d="M12 3.5v4M12 16.5v4M3.5 12h4M16.5 12h4"/>',
  line: '<path d="M3.5 12h14"/><path d="M14 8l4 4-4 4"/><path d="M3.5 8.5v7"/>',
  sonar: '<circle cx="12" cy="12" r="8"/><path d="M12 12 17.5 6.5"/><path d="M12 4v2M12 18v2M4 12h2M18 12h2"/><circle cx="12" cy="12" r="3.5"/>',
  precision: '<circle cx="12" cy="12" r="7.5"/><path d="M12 2.5v5M12 16.5v5M2.5 12h5M16.5 12h5"/><circle cx="12" cy="12" r="1"/>',
};
export function icon(name, cls = "") {
  return `<svg class="ic ${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${P[name] || ""}</svg>`;
}
/** Remplace chaque <i data-i="nom"></i> par l'icône correspondante. */
export function hydrateIcons(root = document) {
  root.querySelectorAll("i[data-i]").forEach((el) => { el.outerHTML = icon(el.dataset.i); });
}
