function deck() {
  const a = [];
  for (let s = 0; s < 4; s++) for (let v = 1; v <= 10; v++) a.push({ id: s + "-" + v, v, s });
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
function newRound(r) {
  r.dealSerial=(r.dealSerial||0)+1; r.lastMove=null; r.skipVotes=[];
  if (!r.scopeTotal || r.scopeTotal.length !== r.players.length) r.scopeTotal = r.players.map(() => 0);
  if (!r.sevenTotal || r.sevenTotal.length !== r.players.length) r.sevenTotal = r.players.map(() => 0);
  let d = deck();
  while (d.slice(0, 4).filter((c) => c.v === 10).length >= 3) d = deck();
  if (r.mode === "scopone") {
    r.table = [];
    r.hands = r.players.map(() => d.splice(0, 10));
  } else {
    r.table = d.splice(0, 4);
    r.hands = r.players.map(() => d.splice(0, 3));
  }
  r.deck = d;
  r.taken = r.players.map(() => []);
  r.scope = r.players.map(() => 0);
  r.scopaCards = r.players.map(() => []);
  r.last = -1;
  r.turn = (r.dealer + 1) % r.players.length;
  r.phase = "playing";
  r.ready = [];
  r.summary = [];
  r.log = "Nuova mano: " + r.players[r.turn].name + " inizia.";
  r.deadline = r.timer ? Date.now() + r.timer * 1e3 : 0;
  return r;
}
function options(c, table, mode) {
  if (mode === "assi" && c.v === 1 && table.length) return [table.map((x) => x.id)];
  const eq = table.filter((t) => t.v === c.v);
  if (eq.length) return eq.map((t) => [t.id]);
  const out = [];
  function go(i, left, ids) {
    if (left === 0) {
      out.push(ids);
      return;
    }
    if (left < 0) return;
    for (let j = i; j < table.length; j++) go(j + 1, left - table[j].v, [...ids, table[j].id]);
  }
  go(0, c.v, []);
  return out;
}
const prim = [0, 16, 12, 13, 14, 15, 18, 21, 10, 10, 10];
function finish(r) {
  if (r.last >= 0) r.taken[r.last].push(...r.table);
  r.table = [];
  const cards = [0, 1].map((t) => r.taken.flatMap((cs, i) => i % 2 === t ? cs : []));
  const scopes = [0, 1].map((t) => r.scope.reduce((a, x, i) => a + (i % 2 === t ? x : 0), 0));
  const vals = cards.map((cs) => [cs.length, cs.filter((c) => c.s === 0).length, cs.some((c) => c.s === 0 && c.v === 7) ? 1 : 0, [0, 1, 2, 3].every((s) => cs.some((c) => c.s === s)) ? [0, 1, 2, 3].reduce((a, s) => a + Math.max(...cs.filter((c) => c.s === s).map((c) => prim[c.v])), 0) : 0]);
  const names = ["Carte", "Denari", "Settebello", "Primiera"];
  const pts = [...scopes];
  r.summary = names.map((name, i) => {
    const a = vals[0][i], b = vals[1][i];
    if (a > b) pts[0]++;
    if (b > a) pts[1]++;
    return { name, values: [a, b], winner: a === b ? -1 : a > b ? 0 : 1 };
  });
  r.scopeTotal = (r.scopeTotal || r.players.map(() => 0)).map((x, i) => x + r.scope[i]);
  r.sevenTotal = (r.sevenTotal || r.players.map(() => 0)).map((x, i) => x + (r.taken[i].some((c) => c.s === 0 && c.v === 7) ? 1 : 0));
  r.summary.push({ name: "Scope", values: scopes, winner: -1 });
  r.scores = r.scores.map((s, i) => s + pts[i]);
  r.summary.push({ name: "Punti della mano", values: pts, winner: -1 });
  const isFixed = r.winCondition === "rounds";
  const end = isFixed ? r.round >= (r.roundLimit || 1) : Math.max(...r.scores) >= r.target && r.scores[0] !== r.scores[1];
  r.phase = end ? "finished" : "round";
  if (end) r.winnerTeam = r.scores[0] === r.scores[1] ? -1 : r.scores[0] > r.scores[1] ? 0 : 1;
  r.log = r.phase === "finished" ? r.winnerTeam === -1 ? "Partita terminata in pareggio!" : "Partita terminata!" : "Mano terminata";
}
function play(r, p, id, ids) {
  if (r.phase !== "playing" || r.turn !== p) throw Error("Non \xE8 il tuo turno.");
  const c = r.hands[p].find((c2) => c2.id === id);
  if (!c) throw Error("Carta non valida.");
  const opts = options(c, r.table, r.mode);
  if (!Array.isArray(ids) || new Set(ids).size !== ids.length || !(opts.length ? opts.some((o) => o.length === ids.length && o.every((x) => ids.includes(x))) : ids.length === 0)) throw Error("Scegli una presa valida.");
  r.lastMove={serial:(r.moveSerial||0)+1,player:p,card:c,capture:[...ids],at:Date.now()}; r.moveSerial=r.lastMove.serial;
  r.hands[p] = r.hands[p].filter((x) => x.id !== id);
  const end = r.deck.length === 0 && r.hands.every((h) => !h.length);
  if (ids.length) {
    r.taken[p].push(c, ...r.table.filter((t) => ids.includes(t.id)));
    r.table = r.table.filter((t) => !ids.includes(t.id));
    r.last = p;
    const scopa = !r.table.length && !end && !(r.mode === "assi" && c.v === 1);
    if (scopa) {
      r.scope[p]++;
      r.scopaCards ??= r.players.map(() => []);
      r.scopaCards[p].push(c);
    }
    r.log = r.players[p].name + (scopa ? " ha fatto SCOPA!" : " ha effettuato una presa.");
  } else {
    r.table.push(c);
    r.log = r.players[p].name + " ha giocato una carta.";
  }
  if (end) {
    finish(r);
    return;
  }
  if (r.hands.every((h) => !h.length)) {r.hands = r.players.map(() => r.deck.splice(0, 3));r.dealSerial=(r.dealSerial||0)+1;}
  r.turn = (p + 1) % r.players.length;
  r.deadline = r.timer ? Date.now() + r.timer * 1e3 : 0;
}
function automaticPlay(r) {
  const hand = r.hands[r.turn];
  if (!hand?.length) return;
  const choices = hand.flatMap((c) => {
    const opts = options(c, r.table, r.mode);
    return (opts.length ? opts : [[]]).map((take) => ({ c, take, value: take.length * 3 + (take.length === r.table.length && take.length > 0 ? 16 : 0) + r.table.filter((x) => take.includes(x.id)).reduce((a, x) => a + (x.v === 7 && x.s === 0 ? 20 : x.s === 0 ? 2 : 0), 0) }));
  });
  choices.sort((a, b) => b.value - a.value);
  const best = choices[0];
  play(r, r.turn, best.c.id, best.take);
}
function matchWinner(r) {
  return typeof r.winnerTeam === "number" ? r.winnerTeam : r.scores[0] === r.scores[1] ? -1 : r.scores[0] > r.scores[1] ? 0 : 1;
}
function surrender(r, p) {
  if (!["playing", "round"].includes(r.phase) || p < 0 || p >= r.players.length) throw Error("Non puoi arrenderti in questa fase.");
  r.phase = "finished";
  r.winnerTeam = 1 - p % 2;
  r.surrenderedBy = r.players[p].name;
  r.deadline = 0;
  r.ready = [];
  r.summary = [{ name: "Punti totalizzati", values: r.scores, winner: r.winnerTeam }];
  r.log = r.surrenderedBy + " si è arreso. Vince " + (r.players.length===2?r.players[r.winnerTeam].name:"la squadra "+(r.winnerTeam+1)) + ".";
}
export {
  automaticPlay,
  deck,
  matchWinner,
  newRound,
  options,
  play,
  surrender
};
