import {db} from "../lib/db.js";
import { newRound, play, options, automaticPlay, matchWinner, surrender } from "../lib/scopa.js";
import { cosmetics, defaultProfile, rankFor, unlocks } from "../lib/progression.js";
const json = (data, status = 200) => ({ data, status });
const id = () => crypto.randomUUID();
const day = () => new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Rome", year: "numeric", month: "2-digit", day: "2-digit" }).format(/* @__PURE__ */ new Date());
async function hash(password, salt) {
  const k = await crypto.subtle.importKey("raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveBits"]);
  const a = await crypto.subtle.deriveBits({ name: "PBKDF2", salt: new TextEncoder().encode(salt), iterations: 1e5, hash: "SHA-256" }, k, 256);
  return Array.from(new Uint8Array(a), (x) => x.toString(16).padStart(2, "0")).join("");
}
function view(r, uid) {
  const me = r.players.findIndex((p) => p.id === uid);
  return { ...r, serverNow:Date.now(), spectators: void 0, spectatorCount: r.spectators?.length || 0, deck: void 0, deckCount: r.deck.length, hands: r.hands.map((h, i) => i === me ? h : h.map(() => null)), taken: r.taken.map((a) => a.length), me, choices: me === r.turn && r.phase === "playing" ? Object.fromEntries(r.hands[me].map((c) => [c.id, options(c, r.table, r.mode)])) : {} };
}
async function game(b) {
  try {
    const q = (sql, ...args) => db.prepare(sql).bind(...args);
    if (b.action === "register" || b.action === "login") {
      const name = String(b.name || "").trim(), password = String(b.password || "");
      if (!/^[a-zA-Z0-9_]{3,20}$/.test(name) || password.length < 6 || password.length > 100) throw Error("Username: 3\u201320 lettere, numeri o underscore. Password: almeno 6 caratteri.");
      const handle = name.toLowerCase();
      let u2 = await q("SELECT * FROM users WHERE handle=?", handle).first();
      if (b.action === "register") {
        const gender = b.gender;
        if (!["male", "female"].includes(gender)) throw Error("Seleziona maschile o femminile.");
        if (u2) throw Error("Username gi\xE0 in uso.");
        const salt = id();
        u2 = { id: id(), name, handle, salt, hash: await hash(password, salt), gender };
        try {
          await q("INSERT INTO users (id,name,handle,salt,hash,gender) VALUES (?,?,?,?,?,?)", u2.id, name, handle, salt, u2.hash, gender).run();
        } catch {
          throw Error("Username gi\xE0 in uso.");
        }
      } else if (!u2 || await hash(password, u2.salt) !== u2.hash) throw Error("Username o password errati.");
      const token = id() + id();
      await q("INSERT INTO sessions VALUES (?,?)", token, u2.id).run();
      return json({ token, user: { id: u2.id, name: u2.name, gender: u2.gender } });
    }
    // Fetch the room and authenticated identity together on the gameplay hot path.
    const hot = b.action === "state" || b.action === "play";
    const token = String(b.token || "");
    const account = hot
      ? await q("SELECT users.id,users.name,users.gender,rooms.code AS \"roomCode\",rooms.state AS \"roomState\",rooms.version AS \"roomVersion\" FROM sessions JOIN users ON sessions.uid=users.id LEFT JOIN rooms ON rooms.code=? WHERE token=?", String(b.code || "").trim().toUpperCase(), token).first()
      : await q("SELECT users.id,users.name,users.gender FROM sessions JOIN users ON sessions.uid=users.id WHERE token=?", token).first();
    if (!account) return json({ error: "Accedi per continuare." }, 401);
    const u = { id: account.id, name: account.name };
    const int = (x, min, max, fallback) => typeof x === "number" && Number.isFinite(x) ? Math.max(min, Math.min(max, Math.trunc(x))) : fallback;
    const makeRoom = (owner, opts = {}, players = [owner]) => ({ code: id().slice(0, 8).toUpperCase(), name: String(opts.name || "Tavolo di " + owner.name).trim().slice(0, 40) || "Tavolo di " + owner.name, private: !!opts.private, target: int(opts.target, 0, 100, 11), winCondition: opts.winCondition === "rounds" && !opts.tournament ? "rounds" : "points", roundLimit: int(opts.roundLimit, 1, 100, 3), max: opts.mode === "scopone" || opts.max === 4 ? 4 : 2, players, host: owner.id, phase: "waiting", match: id(), round: 1, dealer: 0, turn: 0, deck: [], table: [], hands: [], taken: [], scope: [], scores: [0, 0], last: -1, log: "In attesa di giocatori", summary: [], chat: [], ready: [], mode: ["scopone", "assi"].includes(opts.mode) ? opts.mode : "classic", timer: 10, ranked: !!opts.ranked && !opts.bot, bot: !!opts.bot, allowSpectators: opts.allowSpectators !== false, chatMuted: false, spectators: [], tournament: opts.tournament, scopeTotal: players.map(() => 0), sevenTotal: players.map(() => 0) });
    const winCount = async (uid) => Number((await q("SELECT COALESCE(SUM(win),0) AS wins FROM results WHERE uid=?", uid).first())?.wins || 0);
    const presence = () => q("INSERT INTO profiles (uid,avatar,theme,back,deck,seen) SELECT ?,?,?,?,?,? WHERE EXISTS (SELECT 1 FROM users WHERE id=?) ON CONFLICT(uid) DO UPDATE SET seen=excluded.seen WHERE profiles.seen<?", u.id, defaultProfile.avatar, defaultProfile.theme, defaultProfile.back, defaultProfile.deck, Date.now(), u.id, Date.now() - 2e4).run();
    const getSocial = async () => {
      const friends = (await q("SELECT f.id,f.sender,f.recipient,f.accepted,users.name,users.id AS uid,COALESCE(profiles.seen,0) AS seen,profiles.avatar AS avatar,avatar_photos.version AS avatarVersion FROM friendships f JOIN users ON users.id=CASE WHEN f.sender=? THEN f.recipient ELSE f.sender END LEFT JOIN profiles ON profiles.uid=users.id LEFT JOIN avatar_photos ON avatar_photos.uid=users.id WHERE f.sender=? OR f.recipient=?", u.id, u.id, u.id).all()).results.map((x) => ({ ...x, online: Date.now() - x.seen < 45e3, incoming: x.recipient === u.id }));
      const unread = (await q("SELECT dm.sender,COUNT(*) AS count FROM direct_messages dm JOIN friendships f ON f.accepted=1 AND ((f.sender=dm.sender AND f.recipient=dm.recipient) OR (f.recipient=dm.sender AND f.sender=dm.recipient)) WHERE dm.recipient=? AND dm.seen=0 GROUP BY dm.sender", u.id).all()).results;
      const invites = (await q("SELECT invites.id,invites.code,users.name FROM invites JOIN users ON users.id=invites.sender WHERE recipient=? AND created>? ORDER BY created DESC", u.id, Date.now() - 864e5).all()).results;
      return { friends, invites, unread };
    };
    if (b.action === "friendsstatus") {
      await presence();
      return json(await getSocial());
    }
    if (b.action === "rename") {
      const name = String(b.name || "").trim(), handle = name.toLowerCase();
      if (!/^[a-zA-Z0-9_]{3,20}$/.test(name)) throw Error("Username: 3\u201320 lettere, numeri o underscore.");
      if (name === u.name) return json({ ok: true, user: { ...u, gender: account.gender } });
      const existing = await q("SELECT id FROM users WHERE handle=?", handle).first();
      if (existing && existing.id !== u.id) throw Error("Username gi\xE0 in uso.");
      const change = (p2) => {
        if (p2?.id === u.id) p2.name = name;
      };
      const words = new RegExp("(^|[^a-zA-Z0-9_])" + u.name + "(?=$|[^a-zA-Z0-9_])", "g");
      const updateText = (v) => v.replace(words, (_, prefix) => prefix + name);
      const statements = [q("UPDATE users SET name=?,handle=? WHERE id=?", name, handle, u.id)];
      const roomRows = (await q("SELECT code,state,version FROM rooms WHERE EXISTS (SELECT 1 FROM json_each(rooms.state,'$.players') WHERE json_extract(value,'$.id')=?) OR EXISTS (SELECT 1 FROM json_each(rooms.state,'$.chat') WHERE json_extract(value,'$.uid')=?)", u.id, u.id).all()).results;
      for (const row2 of roomRows) {
        const r2 = JSON.parse(row2.state);
        r2.players.forEach(change);
        for (const m of r2.chat || []) if (m.uid === u.id || !m.uid && m.name === u.name) {
          m.name = name;
          m.uid = u.id;
        }
        if (r2.surrenderedBy === u.name) r2.surrenderedBy = name;
        if (r2.log) r2.log = updateText(r2.log);
        if (r2.host === u.id && ["Tavolo di " + u.name, "Sfida di " + u.name].includes(r2.name)) r2.name = updateText(r2.name);
        statements.push(q("UPDATE rooms SET state=?,version=version+1 WHERE code=? AND version=?", JSON.stringify(r2), row2.code, row2.version));
      }
      const tourRows = (await q("SELECT code,state,version FROM tournaments WHERE EXISTS (SELECT 1 FROM json_each(tournaments.state,'$.players') WHERE json_extract(value,'$.id')=?)", u.id).all()).results;
      for (const row2 of tourRows) {
        const t = JSON.parse(row2.state);
        t.players.forEach(change);
        change(t.winner);
        for (const round of t.rounds || []) for (const match of round) {
          match.players.forEach(change);
          change(match.winner);
        }
        if (t.host === u.id && t.name === "Torneo di " + u.name) t.name = "Torneo di " + name;
        statements.push(q("UPDATE tournaments SET state=?,version=version+1 WHERE code=? AND version=?", JSON.stringify(t), row2.code, row2.version));
      }
      try {
        await db.batch(statements);
      } catch (e) {
        if (/unique|duplicate/i.test(String(e))) throw Error("Username gi\xE0 in uso.");
        throw e;
      }
      return json({ ok: true, user: { id: u.id, name, gender: account.gender } });
    }
    if (b.action === "gender") {
      if (!["male", "female"].includes(b.gender)) throw Error("Seleziona maschile o femminile.");
      await q("UPDATE users SET gender=? WHERE id=?", b.gender, u.id).run();
      return json({ ok: true, user: { ...u, gender: b.gender } });
    }
    if (["dm", "dmsend", "directinvite"].includes(b.action)) {
      const uid = String(b.uid || "");
      if (!uid || uid === u.id) throw Error("Amico non valido.");
      const f = await q("SELECT accepted FROM friendships WHERE id=?", [uid, u.id].sort().join(":")).first();
      if (!f?.accepted) throw Error("\xC8 necessario essere amici per continuare.");
      if (b.action === "directinvite") {
        const existing = String(b.code || "").trim().toUpperCase();
        if (existing) {
          const rr = await q("SELECT state FROM rooms WHERE code=?", existing).first();
          if (!rr) throw Error("Tavolo non trovato.");
          const r3 = JSON.parse(rr.state);
          if (r3.phase !== "waiting" || r3.players.length >= r3.max || !r3.players.some((x) => x.id === u.id)) throw Error("Puoi invitare amici solo in un tavolo in attesa con un posto libero.");
          await q("INSERT OR REPLACE INTO invites VALUES (?,?,?,?,?)", existing + uid, u.id, uid, existing, Date.now()).run();
          return json({ ok: true });
        }
        const r2 = makeRoom(u, { private: true, max: 2, name: "Sfida di " + u.name });
        await db.batch([q("INSERT INTO rooms VALUES (?,?,?,?)", r2.code, JSON.stringify(r2), 0, Date.now()), q("INSERT OR REPLACE INTO invites VALUES (?,?,?,?,?)", r2.code + uid, u.id, uid, r2.code, Date.now())]);
        return json({ ok: true, room: view(r2, u.id) });
      }
      if (b.action === "dmsend") {
        const body = String(b.text || "").trim().slice(0, 500);
        if (!body) throw Error("Scrivi un messaggio.");
        await q("INSERT INTO direct_messages VALUES (?,?,?,?,?,0)", id(), u.id, uid, body, Date.now()).run();
      }
      if (b.markSeen !== false) await q("UPDATE direct_messages SET seen=1 WHERE sender=? AND recipient=? AND seen=0", uid, u.id).run();
      const messages = (await q("SELECT id,sender,recipient,body,created,seen FROM direct_messages WHERE (sender=? AND recipient=?) OR (sender=? AND recipient=?) ORDER BY created DESC,id DESC LIMIT 100", u.id, uid, uid, u.id).all()).results.reverse();
      return json({ messages });
    }
    if (b.action === "dismissinvite") {
      await q("DELETE FROM invites WHERE id=? AND recipient=?", String(b.id), u.id).run();
      return json({ ok: true });
    }
    if (b.action === "lobby" || b.action === "social") {
      await presence();
      const rows = await q("SELECT state FROM rooms WHERE updated>? ORDER BY updated DESC LIMIT 200", Date.now() - 864e5).all();
      const rooms = rows.results.map((x) => JSON.parse(x.state)).filter((r2) => r2.players.some((p2) => p2.id === u.id) || !r2.private && (r2.phase === "waiting" || r2.phase === "playing" && r2.allowSpectators !== false)).map((r2) => ({ code: r2.code, name: r2.name, private: r2.private, phase: r2.phase, players: r2.players.length, max: r2.max, target: r2.target, winCondition: r2.winCondition || "points", roundLimit: r2.roundLimit || 3, mine: r2.players.some((p2) => p2.id === u.id), mode: r2.mode || "classic", ranked: r2.ranked, allowSpectators: r2.allowSpectators !== false, bot: r2.bot, tournament: r2.tournament }));
      const leaders = async (today) => {
        const sql = "SELECT users.name,COUNT(*) AS played,SUM(win) AS wins,SUM(points) AS points FROM results JOIN users ON users.id=results.uid " + (today ? "WHERE day=? " : "") + "GROUP BY uid,users.name ORDER BY wins DESC,points DESC,users.name LIMIT 50";
        return (await q(sql, ...today ? [day()] : []).all()).results;
      };
      const stats = await q("SELECT COUNT(*) AS played,COALESCE(SUM(win),0) AS wins,COALESCE(SUM(points),0) AS points,COALESCE(SUM(draw),0) AS draws FROM results WHERE uid=?", u.id).first();
      const history = (await q("SELECT * FROM match_details WHERE uid=? ORDER BY date DESC", u.id).all()).results.map((x) => ({ ...x, opponents: JSON.parse(x.opponents) }));
      const opponentNames = (await q("SELECT DISTINCT users.id,users.name FROM match_details JOIN json_each(match_details.opponents) AS op JOIN users ON users.id=json_extract(op.value,'$.id') WHERE match_details.uid=?", u.id).all()).results;
      const namesById = new Map(opponentNames.map((x) => [x.id, x.name]));
      for (const h of history) for (const op of h.opponents) op.name = namesById.get(op.id) || op.name;
      const historic = (await q("SELECT win FROM results WHERE uid=? ORDER BY day DESC,rowid DESC", u.id).all()).results;
      let streak = 0, bestStreak = 0, cur = 0;
      for (const x of historic) {
        cur = x.win ? cur + 1 : 0;
        bestStreak = Math.max(bestStreak, cur);
      }
      for (const x of historic) {
        if (!x.win) break;
        streak++;
      }
      const rating = Math.max(0, history.reduce((a, x) => a + (x.ranked ? x.draw ? 0 : x.win ? 25 : -10 : 0), 0));
      Object.assign(stats, { streak, bestStreak, rating, rank: rankFor(rating), scopes: history.reduce((a, x) => a + x.scopes, 0), sevens: history.reduce((a, x) => a + x.sevens, 0) });
      const rivals = {};
      history.forEach((x) => x.opponents.forEach((op) => {
        const r2 = rivals[op.id] || { name: op.name, wins: 0, losses: 0, draws: 0 };
        r2[x.draw ? "draws" : x.win ? "wins" : "losses"]++;
        rivals[op.id] = r2;
      }));
      const ranked = (await q("SELECT users.name,COUNT(*) AS played,SUM(win) AS wins,MAX(0,SUM(CASE WHEN draw=1 THEN 0 WHEN win=1 THEN 25 ELSE -10 END)) AS rating FROM match_details JOIN users ON users.id=match_details.uid WHERE ranked=1 GROUP BY uid,users.name ORDER BY rating DESC,wins DESC LIMIT 50").all()).results.map((x) => ({ ...x, rank: rankFor(x.rating) }));
      const { friends, invites, unread } = await getSocial();
      const profile = await q("SELECT profiles.avatar,profiles.theme,profiles.back,profiles.deck,avatar_photos.version AS avatarVersion FROM profiles LEFT JOIN avatar_photos ON avatar_photos.uid=profiles.uid WHERE profiles.uid=?", u.id).first() || defaultProfile;
      const tournaments = (await q("SELECT state FROM tournaments WHERE updated>? ORDER BY updated DESC LIMIT 100", Date.now() - 6048e5).all()).results.map((x) => JSON.parse(x.state)).filter((t) => t.players.some((p2) => p2.id === u.id));
      return json({ user: { ...u, gender: account.gender }, rooms, all: await leaders(false), daily: await leaders(true), ranked, stats, history: history.slice(0, 50), rivals: Object.values(rivals), achievements: unlocks.map((a) => ({ id: a.id, name: a.name, desc: a.desc, unlocked: a.check(stats) })), friends, invites, unread, profile, tournaments });
    }
    if (b.action === "avatarphoto") {
      await presence();
      if (b.remove === true) {
        await q("DELETE FROM avatar_photos WHERE uid=?", u.id).run();
        return json({ ok: true, avatarVersion: null });
      }
      const data = String(b.image || "");
      if (data.length > 1e5 || !/^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/.test(data)) throw Error("Immagine non valida o troppo grande.");
      let binary = "";
      try {
        binary = atob(data.split(",")[1]);
      } catch {
        throw Error("Immagine non valida.");
      }
      if (binary.length < 50 || binary.charCodeAt(0) !== 255 || binary.charCodeAt(1) !== 216 || binary.charCodeAt(2) !== 255 || binary.charCodeAt(binary.length - 2) !== 255 || binary.charCodeAt(binary.length - 1) !== 217) throw Error("Immagine JPEG non valida.");
      const version2 = Date.now();
      await q("INSERT INTO avatar_photos VALUES (?,?,?) ON CONFLICT(uid) DO UPDATE SET data=excluded.data,version=excluded.version", u.id, data, version2).run();
      return json({ ok: true, avatarVersion: version2 });
    }
    if (b.action === "profile") {
      const wins = await winCount(u.id);
      const old = await q("SELECT * FROM profiles WHERE uid=?", u.id).first() || defaultProfile;
      for (const key of Object.keys(cosmetics)) {
        if (b[key] !== void 0) {
          const opt = cosmetics[key].find((x) => x.id === b[key]);
          if (!opt || opt.wins > wins) throw Error("Personalizzazione non ancora sbloccata.");
          old[key] = opt.id;
        }
      }
      await q("INSERT INTO profiles VALUES (?,?,?,?,?,?) ON CONFLICT(uid) DO UPDATE SET avatar=excluded.avatar,theme=excluded.theme,back=excluded.back,deck=excluded.deck,seen=excluded.seen", u.id, old.avatar, old.theme, old.back, old.deck, Date.now()).run();
      if (b.avatar !== void 0) await q("DELETE FROM avatar_photos WHERE uid=?", u.id).run();
      return json({ ok: true });
    }
    if (b.action === "friend") {
      const other = await q("SELECT id,name FROM users WHERE handle=?", String(b.name || "").trim().toLowerCase()).first();
      if (!other || other.id === u.id) throw Error("Utente non trovato.");
      const fid = [u.id, other.id].sort().join(":");
      await q("INSERT OR IGNORE INTO friendships VALUES (?,?,?,0)", fid, u.id, other.id).run();
      return json({ ok: true });
    }
    if (b.action === "friendaccept" || b.action === "friendremove") {
      const fid = String(b.id);
      if (b.action === "friendaccept") await q("UPDATE friendships SET accepted=1 WHERE id=? AND recipient=?", fid, u.id).run();
      else await q("DELETE FROM friendships WHERE id=? AND (sender=? OR recipient=?)", fid, u.id, u.id).run();
      return json({ ok: true });
    }
    if (b.action === "invite") {
      const recipient = String(b.uid), code2 = String(b.code).toUpperCase();
      const f = await q("SELECT accepted FROM friendships WHERE id=?", [recipient, u.id].sort().join(":")).first();
      const rr = await q("SELECT state FROM rooms WHERE code=?", code2).first();
      if (!f?.accepted || !rr || !JSON.parse(rr.state).players.some((p2) => p2.id === u.id)) throw Error("Invito non consentito.");
      await q("INSERT OR REPLACE INTO invites VALUES (?,?,?,?,?)", code2 + recipient, u.id, recipient, code2, Date.now()).run();
      return json({ ok: true });
    }
    if (b.action === "tcreate") {
      const t = { code: id().slice(0, 8).toUpperCase(), name: String(b.name || "Torneo di " + u.name).slice(0, 40), host: u.id, players: [u], max: b.max === 8 ? 8 : 4, phase: "waiting", rounds: [], winner: null };
      await q("INSERT INTO tournaments VALUES (?,?,0,?)", t.code, JSON.stringify(t), Date.now()).run();
      return json({ ok: true, tournament: t });
    }
    if (["tjoin", "tstart", "tadvance"].includes(b.action)) {
      const tc = String(b.code || "").toUpperCase(), row2 = await q("SELECT * FROM tournaments WHERE code=?", tc).first();
      if (!row2) throw Error("Torneo non trovato.");
      const t = JSON.parse(row2.state), stmts2 = [];
      const member = t.players.some((p2) => p2.id === u.id);
      if (b.action === "tjoin") {
        if (!member) {
          if (t.phase !== "waiting" || t.players.length >= t.max) throw Error("Torneo pieno o gi\xE0 avviato.");
          t.players.push(u);
        }
      } else {
        if (!member || b.action === "tstart" && t.host !== u.id) throw Error("Azione non consentita.");
        let advancing = [];
        if (b.action === "tstart") {
          if (t.phase !== "waiting" || t.players.length !== t.max) throw Error("Attendi tutti i giocatori.");
          advancing = [...t.players];
          t.phase = "playing";
        } else {
          if (t.phase !== "playing") return json({ ok: true });
          const matches = t.rounds.at(-1);
          for (const match of matches) {
            const rr = await q("SELECT state FROM rooms WHERE code=?", match.code).first();
            if (!rr) throw Error("Tavolo mancante.");
            const r2 = JSON.parse(rr.state);
            if (r2.phase !== "finished") throw Error("Non tutte le partite sono concluse.");
            match.winner = r2.players[matchWinner(r2)];
            advancing.push(match.winner);
          }
          if (advancing.length === 1) {
            t.phase = "finished";
            t.winner = advancing[0];
          }
        }
        if (advancing.length > 1) {
          let matches = [];
          for (let i = 0; i < advancing.length; i += 2) {
            const ps = advancing.slice(i, i + 2), r2 = makeRoom(ps[0], { name: t.name + " \xB7 Turno " + (t.rounds.length + 1), private: true, tournament: t.code, timer: 10 }, ps);
            newRound(r2);
            matches.push({ code: r2.code, players: ps, winner: null });
            stmts2.push(q("INSERT INTO rooms SELECT ?,?,0,? FROM tournaments WHERE code=? AND version=?", r2.code, JSON.stringify(r2), Date.now(), tc, row2.version));
          }
          t.rounds.push(matches);
        }
      }
      stmts2.push(q("UPDATE tournaments SET state=?,version=version+1,updated=? WHERE code=? AND version=?", JSON.stringify(t), Date.now(), tc, row2.version));
      const res2 = await db.batch(stmts2);
      if (!res2.at(-1)?.meta.changes) throw Error("Torneo aggiornato, riprova.");
      return json({ ok: true, tournament: t });
    }
    if (b.action === "create" || b.action === "practice") {
      const practice = b.action === "practice";
      const r2 = makeRoom(u, { ...b, bot: practice, private: practice || b.private, max: practice ? 2 : b.max, mode: practice && b.mode === "scopone" ? "classic" : b.mode }, practice ? [u, { id: "bot", name: "CPU" }] : [u]);
      if (practice) {
        newRound(r2);
        if (r2.turn === 1) automaticPlay(r2);
      }
      await q("INSERT INTO rooms VALUES (?,?,?,?)", r2.code, JSON.stringify(r2), 0, Date.now()).run();
      return json({ room: view(r2, u.id) });
    }
    const code = String(b.code || "").trim().toUpperCase();
    const row = hot ? (account.roomCode ? {code:account.roomCode,state:account.roomState,version:account.roomVersion} : null) : await q("SELECT * FROM rooms WHERE code=?", code).first();
    if (!row) throw Error("Stanza non trovata.");
    const r = JSON.parse(row.state);
    r.revision = row.version;
    // A synchronized client needs no new snapshot until the room changes.
    // Always check membership and run the authoritative expiry path when due.
    if (b.action === "state" && r.timer === 10 && (r.phase !== "playing" || (r.deadline > Date.now() && !(r.bot && r.players[r.turn]?.id === "bot")))) {
      if (!r.players.some(p => p.id === u.id) && !r.spectators?.includes(u.id)) throw Error("Entra nella stanza prima di giocare.");
      return json(b.knownVersion === row.version ? {unchanged:true,revision:row.version} : {room:view(r,u.id)});
    }
    const ids = [.../* @__PURE__ */ new Set([...r.players.map((p2) => p2.id), ...r.chat.map((m) => m.uid).filter((x) => !!x)])];
    const activeNames = !hot && ids.length ? (await q("SELECT id,name FROM users WHERE id IN (" + ids.map(() => "?").join(",") + ")", ...ids).all()).results : [];
    const activeMap = new Map(activeNames.map((x) => [x.id, x.name]));
    for (const p2 of r.players) {
      const next = activeMap.get(p2.id);
      if (next && next !== p2.name) {
        const old = p2.name;
        p2.name = next;
        if (r.surrenderedBy === old) r.surrenderedBy = next;
        if (r.log) r.log = r.log.replace(new RegExp("(^|[^a-zA-Z0-9_])" + old + "(?=$|[^a-zA-Z0-9_])", "g"), (_, prefix) => prefix + next);
        if (r.host === p2.id && ["Tavolo di " + old, "Sfida di " + old].includes(r.name)) r.name = r.name.replace(old, next);
      }
    }
    for (const m of r.chat) if (m.uid && activeMap.has(m.uid)) m.name = activeMap.get(m.uid);
    r.host ??= r.players[0]?.id;
    r.spectators ??= [];
    r.mode ??= "classic";
    r.allowSpectators ??= true;
    let p = r.players.findIndex((p2) => p2.id === u.id);
    const spectator = r.spectators.includes(u.id);
    let changed = false;
    if (r.timer !== 10) {
      r.timer = 10;
      if (r.phase === "playing") r.deadline = Math.min(r.deadline && r.deadline > 0 ? r.deadline : Date.now() + 1e4, Date.now() + 1e4);
      changed = true;
    }
    if(b.action==="close"){
      if(r.host!==u.id||p<0||!["waiting","finished"].includes(r.phase)||r.tournament)throw Error("Solo l’host può chiudere una lobby in attesa o una partita terminata.");
      const result=await q("DELETE FROM rooms WHERE code=? AND version=?",code,row.version).run();
      if(!result.meta.changes)throw Error("Stanza aggiornata: riprova.");
      await q("DELETE FROM invites WHERE code=?",code).run();
      return {...json({left:true}),changed:true};
    }
    if (b.action === "watch") {
      if (p >= 0) return json({ room: view(r, u.id) });
      if (!r.allowSpectators || r.phase === "waiting" || r.bot) throw Error("Spettatori non disponibili.");
      if (!spectator) {
        if (r.spectators.length >= 40) throw Error("Troppi spettatori.");
        r.spectators.push(u.id);
        changed = true;
      }
    } else if (b.action === "join") {
      if (p < 0) {
        if (r.phase !== "waiting" || r.players.length >= r.max) throw Error("La stanza \xE8 piena o la partita \xE8 gi\xE0 iniziata.");
        r.players.push(u);
        r.spectators = r.spectators.filter((x) => x !== u.id);
        p = r.players.length - 1;
        r.log = u.name + " \xE8 entrato nella stanza.";
        changed = true;
      } else if (!changed) return json({ room: view(r, u.id) });
    } else {
      if (p < 0 && !spectator) throw Error("Entra nella stanza prima di giocare.");
      if (b.action === "state") {
        if (r.phase === "playing" && (!r.deadline || Date.now() >= r.deadline)) {
          automaticPlay(r);
          changed = true;
        } else if (!changed) return json({ room: view(r, u.id) });
      } else if (b.action === "leave" && p < 0) {
        r.spectators = r.spectators.filter((x) => x !== u.id);
        changed = true;
      } else if (p < 0) throw Error("Sei uno spettatore: puoi solo guardare.");
      else if (b.action === "start") {
        if (r.host !== u.id || r.phase !== "waiting" || r.players.length !== r.max) throw Error("Attendi tutti i giocatori.");
        newRound(r);
        changed = true;
      } else if (b.action === "settings") {
        if (r.host !== u.id || r.phase !== "waiting" || r.tournament || r.bot) throw Error("Solo l\u2019host pu\xF2 modificare una stanza prima di iniziare.");
        const next = makeRoom(u, b);
        if (next.max < r.players.length) throw Error("Ci sono gi\xE0 troppi giocatori per questo formato.");
        Object.assign(r, { name: next.name, mode: next.mode, max: next.max, target: next.target, winCondition: next.winCondition, roundLimit: next.roundLimit, ranked: next.ranked, private: next.private, allowSpectators: next.allowSpectators });
        changed = true;
      } else if (b.action === "skip") {
        if(r.ranked||r.tournament||!["playing","round"].includes(r.phase))throw Error("Salto consentito solo nelle partite amichevoli.");
        r.skipVotes??=[]; if(!r.skipVotes.includes(u.id))r.skipVotes.push(u.id);
        if(r.bot&&!r.skipVotes.includes("bot"))r.skipVotes.push("bot");
        if(r.players.every(x=>r.skipVotes.includes(x.id))){
          r.match=id();r.scores=[0,0];r.round=1;delete r.winnerTeam;delete r.surrenderedBy;r.scopeTotal=r.players.map(()=>0);r.sevenTotal=r.players.map(()=>0);r.dealer=(r.dealer+1)%r.players.length;newRound(r);
        }
        changed=true;
      } else if (b.action === "surrender") {
        surrender(r, p);
        changed = true;
      } else if (b.action === "play") {
        if (r.deadline && Date.now() >= r.deadline) {
          automaticPlay(r);
          changed = true;
        } else {
          play(r, p, String(b.card), b.take || []);
          changed = true;
        }
      } else if (b.action === "chat") {
        if (r.chatMuted) throw Error("Chat disattivata dall\u2019host.");
        const text = String(b.text || "").trim().slice(0, 180);
        if (!text) throw Error("Messaggio vuoto.");
        r.chat.push({ uid: u.id, name: u.name, text });
        r.chat = r.chat.slice(-30);
        changed = true;
      } else if (["kick", "host", "mute"].includes(b.action)) {
        if (r.host !== u.id) throw Error("Solo l\u2019host pu\xF2 gestire il tavolo.");
        if (b.action === "mute") r.chatMuted = !r.chatMuted;
        else {
          const index = r.players.findIndex((x) => x.id === b.uid);
          if (index < 0 || index === p || r.players[index].id === "bot") throw Error("Giocatore non valido.");
          if (b.action === "host") r.host = r.players[index].id;
          else {
            if (r.phase !== "waiting") throw Error("Espulsione consentita nella sala d\u2019attesa.");
            r.players.splice(index, 1);
          }
        }
        changed = true;
      } else if (b.action === "leave") {
        if (r.phase !== "waiting" && !r.bot) throw Error("Torna alla lobby per rientrare pi\xF9 tardi.");
        r.players.splice(p, 1);
        if (!r.players.length || r.bot) {
          await q("DELETE FROM rooms WHERE code=? AND version=?", code, row.version).run();
          return {...json({ left: true }),changed:true};
        }
        if (r.host === u.id) r.host = r.players[0].id;
        changed = true;
      } else if (b.action === "ready") {
        if (!["round", "finished"].includes(r.phase) || r.tournament && r.phase === "finished") throw Error("La partita \xE8 conclusa.");
        if (!r.ready.includes(u.id)) r.ready.push(u.id);
        if (r.bot && !r.ready.includes("bot")) r.ready.push("bot");
        if (r.ready.length === r.players.length) {
          if (r.phase === "finished") {
            r.match = id();
            r.scores = [0, 0];
            r.round = 1;
            delete r.winnerTeam;
            delete r.surrenderedBy;
            r.scopeTotal = r.players.map(() => 0);
            r.sevenTotal = r.players.map(() => 0);
          } else r.round++;
          r.dealer = (r.dealer + 1) % r.players.length;
          newRound(r);
        }
        changed = true;
      } else throw Error("Azione non valida.");
    }
    if (r.bot && r.phase === "playing" && r.players[r.turn]?.id === "bot") {
      automaticPlay(r);
      changed = true;
    }
    if (!changed) return json({ room: view(r, u.id) });
    const version = row.version + 1; r.revision=version; const state = JSON.stringify(r);
    const update = q("UPDATE rooms SET state=?,version=?,updated=? WHERE code=? AND version=?", state, version, Date.now(), code, row.version);
    const stmts = [update];
    if (b.action === "join") stmts.push(q("DELETE FROM invites WHERE recipient=? AND code=? AND EXISTS (SELECT 1 FROM rooms WHERE code=? AND version=? AND state=?)", u.id, code, code, version, state));
    const prior = JSON.parse(row.state);
    if (prior.phase !== "finished" && r.phase === "finished" && !r.bot) {
      r.players.forEach((pl, i) => {
        const winner = matchWinner(r), win = winner === i % 2 ? 1 : 0, draw = winner === -1 ? 1 : 0;
        const guard = [code, version, state];
        stmts.push(q("INSERT OR IGNORE INTO results (id,day,uid,win,points,draw) SELECT ?,?,?,?,?,? FROM rooms WHERE code=? AND version=? AND state=?", r.match + pl.id, day(), pl.id, win, r.scores[i % 2], draw, ...guard));
        stmts.push(q("INSERT OR IGNORE INTO match_details (id,uid,match,date,mode,ranked,win,score,opponentScore,opponents,scopes,sevens,draw) SELECT ?,?,?,?,?,?,?,?,?,?,?,?,? FROM rooms WHERE code=? AND version=? AND state=?", r.match + pl.id, pl.id, r.match, Date.now(), r.mode, r.ranked ? 1 : 0, win, r.scores[i % 2], r.scores[1 - i % 2], JSON.stringify(r.players.filter((_, j) => j % 2 !== i % 2)), r.scopeTotal?.[i] || 0, r.sevenTotal?.[i] || 0, draw, ...guard));
      });
    }
    const res = await db.batch(stmts);
    if (!res[0].meta.changes) throw Error("Stanza aggiornata: riprova.");
    return { ...json(b.action === "leave" ? { left: true } : { room: view(r, u.id) }), changed: true };
  } catch (e) {
    return json({ error: e instanceof Error ? e.message : "Errore del server." }, 400);
  }
}


export {game};
