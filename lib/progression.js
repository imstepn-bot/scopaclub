const rankFor = (p) => p >= 1e3 ? "Diamante" : p >= 650 ? "Platino" : p >= 350 ? "Oro" : p >= 120 ? "Argento" : "Bronzo";
const unlocks = [{ id: "first", name: "Prima vittoria", desc: "Vinci una partita", check: (s) => s.wins >= 1 }, { id: "scopa", name: "Maestro della scopa", desc: "Fai 10 scope", check: (s) => s.scopes >= 10 }, { id: "seven", name: "Settebello", desc: "Conquista 7 settebelli", check: (s) => s.sevens >= 7 }, { id: "streak", name: "Inarrestabile", desc: "Vinci 3 partite consecutive", check: (s) => s.bestStreak >= 3 }, { id: "veteran", name: "Veterano", desc: "Completa 25 partite", check: (s) => s.played >= 25 }, { id: "champion", name: "Campione", desc: "Vinci 50 partite", check: (s) => s.wins >= 50 }];
const cosmetics = { avatar: [{ id: "\u2660", name: "Picche", wins: 0 }, { id: "\u{1F451}", name: "Re", wins: 1 }, { id: "\u{1F525}", name: "Fuoco", wins: 5 }, { id: "\u{1F3C6}", name: "Campione", wins: 10 }], theme: [{ id: "green", name: "Bordeaux classico", wins: 0 }, { id: "blue", name: "Blu notte", wins: 1 }, { id: "red", name: "Bordeaux", wins: 5 }, { id: "purple", name: "Viola imperiale", wins: 10 }], back: [{ id: "classic", name: "Classico", wins: 0 }, { id: "gold", name: "Oro", wins: 1 }, { id: "ruby", name: "Rubino", wins: 5 }, { id: "royal", name: "Reale", wins: 10 }], deck: [{ id: "napoli", name: "Napoletane tradizionali", wins: 0 }] };
const defaultProfile = { avatar: "\u2660", theme: "green", back: "classic", deck: "napoli" };
export {
  cosmetics,
  defaultProfile,
  rankFor,
  unlocks
};
