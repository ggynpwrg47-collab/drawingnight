// Spielregeln. Läuft im Browser des Fernsehers, der damit Schiedsrichter für alle Handys ist.
// Bewusst ohne neuere Syntax (?. ?? usw.), damit es auch ältere TV-Browser verstehen.
import { WORDS } from './words.js';

// Zufallszahl von min bis max - 1
const randomInt = (min, max) => min + Math.floor(Math.random() * (max - min));
const randomId = () => Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => b.toString(16).padStart(2, '0')).join('');

export const TIMES = {
  choose: 20000, // Wort aussuchen
  ready: 5000, // Duell: eigenes Wort lesen
  answer: 10000, // Anzeige nach dem Buzzern
  lock: 8000, // Sperre nach falscher Antwort (zählt nur Malzeit)
  reveal: 9000,
};
export const MAX_PLAYERS = 16;
const MAX_COORDS = 40000;
const TEAM_NAMES = ['Rot', 'Blau', 'Grün', 'Pink'];
const COLORS = ['#ff6b5e', '#4db8ff', '#4fdc90', '#ff8fe0', '#ffa63d', '#b79bff', '#3fe0d0', '#d6e85a'];

export function shuffle(input) {
  const a = [...input];
  for (let i = a.length - 1; i > 0; i--) {
    const j = randomInt(0, i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
const int = (v, min, max) => Number.isInteger(v) && v >= min && v <= max;

export class Room {
  // Verbindungen sind Objekte mit send(obj). So bleibt die Logik ohne Netzwerk testbar.
  constructor(code, used = []) {
    this.code = code;
    this.tvs = new Set();
    this.players = new Map();
    this.hostId = null;
    this.settings = { mode: 'ffa', teamCount: 2, seconds: 90, rounds: 2 };
    this.phase = 'lobby';
    this.used = new Set(used); // bleibt über mehrere Spiele erhalten: kein Wort kommt doppelt
    this.teamScores = [];
    this.turnNo = 0;
    this.totalTurns = 0;
    this.turn = null;
    this.timer = null;
    this.deadline = null;
  }

  get teamMode() { return this.settings.mode !== 'ffa'; }
  get playing() { return this.phase !== 'lobby' && this.phase !== 'end'; }
  online() { return [...this.players.values()].filter((p) => p.conn); }

  // ---------- Verbindungen ----------
  addTv(conn) {
    this.tvs.add(conn);
    conn.send(this.view(null));
    this.sendCanvases(conn);
  }

  join(conn, { name, token }) {
    let p = [...this.players.values()].find((x) => token && x.token === token);
    if (!p) {
      name = String(name || '').replace(/\s+/g, ' ').trim().slice(0, 14);
      if (!name) return { error: 'Bitte gib einen Namen ein.' };
      p = [...this.players.values()].find((x) => x.name.toLowerCase() === name.toLowerCase());
      if (p && p.conn) return { error: 'Der Name ist schon vergeben.' };
      if (!p) {
        if (this.players.size >= MAX_PLAYERS) return { error: 'Der Raum ist voll.' };
        const taken = [...this.players.values()].map((x) => x.color);
        p = {
          id: randomId().slice(0, 8), token: randomId(), name, team: null, score: 0,
          color: COLORS.find((c) => !taken.includes(c)) || COLORS[this.players.size % COLORS.length],
          // Nachzügler sollen nicht mehrmals hintereinander malen müssen.
          draws: this.playing ? Math.min(...[...this.players.values()].map((x) => x.draws), Infinity) : 0,
        };
        if (!Number.isFinite(p.draws)) p.draws = 0;
        this.players.set(p.id, p);
        if (this.playing && this.teamMode) p.team = this.smallestTeam();
      }
    }
    if (p.conn && p.conn !== conn) p.conn.send({ t: 'replaced' });
    p.conn = conn;
    p.offlineSince = null;
    if (!this.players.get(this.hostId)) this.hostId = p.id;
    conn.send({ t: 'joined', code: this.code, token: p.token });
    this.sendOwnCanvas(p.id);
    this.broadcast();
    return { player: p };
  }

  disconnect(conn) {
    if (this.tvs.delete(conn)) return;
    const p = [...this.players.values()].find((x) => x.conn === conn);
    if (!p) return;
    p.conn = null;
    p.offlineSince = Date.now();
    this.broadcast();
  }

  // Regelmäßig vom TV aufgerufen: ist die Spielleitung länger weg, übernimmt jemand anderes.
  checkHost() {
    const host = this.players.get(this.hostId);
    if (host && (host.conn || Date.now() - host.offlineSince < 20000)) return;
    const next = this.online()[0];
    if (!next) return;
    this.hostId = next.id;
    this.broadcast();
  }

  remove(id) {
    const p = this.players.get(id);
    if (!p) return;
    if (p.conn) p.conn.send({ t: 'gone' });
    p.conn = null;
    const active = ['choose', 'draw', 'buzz'].includes(this.phase);
    const drew = active && this.turn.drawers.some((d) => d.id === id);
    const buzzed = this.phase === 'buzz' && this.turn.buzz.id === id;
    this.players.delete(id);
    if (this.hostId === id) {
      const next = this.online()[0] || [...this.players.values()][0];
      this.hostId = next ? next.id : null;
    }
    if (drew) this.finishTurn({ reason: 'skip' });
    else if (buzzed) this.resume();
    else this.broadcast();
  }

  // ---------- Nachrichten vom Handy ----------
  handle(id, m) {
    const p = this.players.get(id);
    if (!p) return;
    const host = id === this.hostId;
    switch (m.t) {
      case 'leave': return this.remove(id);
      case 'team': return this.setTeam(p, m.team);
      case 'pick': return this.pick(id, m.i);
      case 'buzz': return this.buzz(p);
      case 'canvas': return this.sendOwnCanvas(id);
      case 'judge': return this.judge(id, m.verdict);
      case 'stroke': case 'points': case 'undo': case 'clear': return this.draw(id, m);
    }
    if (!host) return;
    switch (m.t) {
      case 'settings': return this.setSettings(m);
      case 'shuffle': return this.shuffleTeams();
      case 'kick': if (m.id !== id) this.remove(m.id); return;
      case 'start': return this.start(p);
      case 'skip': if (['choose', 'draw', 'buzz'].includes(this.phase)) this.finishTurn({ reason: 'skip' }); return;
      case 'next': if (this.phase === 'reveal') this.nextTurn(); return;
      case 'stop': if (this.playing) this.end(); return;
      case 'lobby': if (this.phase === 'end') { this.phase = 'lobby'; this.turn = null; this.broadcast(); } return;
    }
  }

  // ---------- Lobby ----------
  setSettings(m) {
    if (this.phase !== 'lobby') return;
    const s = this.settings;
    if (['ffa', 'teams', 'duel'].includes(m.mode)) s.mode = m.mode;
    if (int(m.teamCount, 2, 4)) s.teamCount = m.teamCount;
    if ([60, 90, 120].includes(m.seconds)) s.seconds = m.seconds;
    if (int(m.rounds, 1, 3)) s.rounds = m.rounds;
    for (const p of this.players.values()) if (p.team >= s.teamCount) p.team = null;
    this.broadcast();
  }

  setTeam(p, team) {
    if (this.phase !== 'lobby' || !this.teamMode || !int(team, 0, this.settings.teamCount - 1)) return;
    p.team = team;
    this.broadcast();
  }

  smallestTeam() {
    const size = (t) => this.online().filter((p) => p.team === t).length;
    const teams = [...Array(this.settings.teamCount).keys()];
    return teams.reduce((best, t) => (size(t) < size(best) ? t : best), 0);
  }

  shuffleTeams() {
    if (this.phase !== 'lobby' || !this.teamMode) return;
    for (const p of this.players.values()) p.team = null;
    shuffle(this.online()).forEach((p, i) => { p.team = i % this.settings.teamCount; });
    this.broadcast();
  }

  start(host) {
    if (this.phase !== 'lobby') return;
    const fail = (msg) => host.conn.send({ t: 'toast', msg });
    const on = this.online();
    const { teamCount, rounds, mode } = this.settings;
    if (this.teamMode) {
      if (on.length < teamCount * 2) return fail(`Für ${teamCount} Teams braucht ihr mindestens ${teamCount * 2} Leute.`);
      for (const p of shuffle(on)) if (p.team === null) p.team = this.smallestTeam();
      const sizes = Array.from({ length: teamCount }, (_, t) => on.filter((p) => p.team === t).length);
      if (Math.min(...sizes) < 2) {
        this.broadcast();
        return fail('Jedes Team braucht mindestens 2 Leute.');
      }
      this.totalTurns = rounds * Math.max(...sizes) * (mode === 'teams' ? teamCount : 1);
    } else {
      if (on.length < 2) return fail('Ihr müsst mindestens zu zweit sein.');
      this.totalTurns = rounds * on.length;
    }
    for (const p of this.players.values()) { p.score = 0; p.draws = 0; }
    this.teamScores = Array(teamCount).fill(0);
    this.teamOrder = shuffle(Array(teamCount).keys());
    this.lastDrawers = [];
    this.turnNo = 0;
    this.nextTurn();
  }

  // ---------- Runden ----------
  setPhase(phase, ms, onEnd) {
    clearTimeout(this.timer);
    this.phase = phase;
    this.deadline = ms ? Date.now() + ms : null;
    this.timer = ms && onEnd ? setTimeout(onEnd, ms) : null;
  }

  word(level) {
    let pool = WORDS[level].filter((w) => !this.used.has(w));
    if (!pool.length) {
      WORDS[level].forEach((w) => this.used.delete(w));
      pool = WORDS[level];
    }
    const w = pool[randomInt(0, pool.length)];
    this.used.add(w);
    return w;
  }

  pickDrawer(team) {
    const pool = shuffle(this.online().filter((p) => team === null || p.team === team));
    const again = (p) => (this.lastDrawers.includes(p.id) ? 1 : 0);
    // Wer gerade dran war, malt nur dann direkt wieder, wenn sonst niemand da ist.
    return pool.sort((a, b) => again(a) - again(b) || a.draws - b.draws)[0];
  }

  nextTurn() {
    if (this.turnNo >= this.totalTurns) return this.end();
    const { mode, teamCount } = this.settings;
    let chosen;
    if (mode === 'ffa') chosen = [this.pickDrawer(null)];
    else if (mode === 'duel') chosen = this.teamOrder.map((t) => this.pickDrawer(t)).sort((a, b) => (a ? a.team : 9) - (b ? b.team : 9));
    else {
      chosen = [];
      for (let i = 0; i < teamCount && !chosen.length; i++) {
        const p = this.pickDrawer(this.teamOrder[(this.turnNo + i) % teamCount]);
        if (p) chosen = [p];
      }
    }
    chosen = chosen.filter(Boolean);
    if (!chosen.length) {
      // Niemand verbunden: warten, bis die Spielleitung „Weiter“ tippt.
      if (this.phase === 'reveal') this.setPhase('reveal');
      else this.end();
      return;
    }
    this.turnNo++;
    chosen.forEach((p) => { p.draws++; });
    this.lastDrawers = chosen.map((p) => p.id);
    const duelLevel = randomInt(1, 4);
    this.turn = {
      drawers: chosen.map((p) => ({
        id: p.id, team: this.teamMode ? p.team : null, strokes: [], coords: 0, open: false,
        // Im Duell bekommt jedes Team ein eigenes Wort mit gleicher Schwierigkeit.
        ...(mode === 'duel'
          ? { word: this.word(duelLevel), level: duelLevel, options: null }
          : { word: null, level: null, options: [1, 2, 3].map((level) => ({ level, word: this.word(level) })) }),
      })),
      buzz: null, locks: new Map(), result: null, drawLeft: this.settings.seconds * 1000,
    };
    if (mode === 'duel') this.setPhase('choose', TIMES.ready, () => this.resume());
    else this.setPhase('choose', TIMES.choose, () => this.pick(chosen[0].id, 0));
    this.tvs.forEach((tv) => this.sendCanvases(tv));
    chosen.forEach((p) => this.sendOwnCanvas(p.id));
    this.broadcast();
  }

  pick(id, i) {
    if (this.phase !== 'choose') return;
    const d = this.turn.drawers.find((x) => x.id === id);
    if (!d || !d.options || !int(i, 0, 2)) return;
    Object.assign(d, d.options[i], { options: null });
    this.resume();
  }

  resume() {
    this.turn.buzz = null;
    this.setPhase('draw', this.turn.drawLeft, () => this.finishTurn({ reason: 'time' }));
    this.broadcast();
  }

  drawLeft() {
    return this.phase === 'draw' ? Math.max(0, this.deadline - Date.now()) : this.turn.drawLeft;
  }

  lockKey(p) { return this.teamMode ? p.team : p.id; }
  // Sperren sind als „Restmalzeit, ab der wieder gebuzzert werden darf“ gespeichert.
  lockLeft(p) {
    const until = this.turn.locks.get(this.lockKey(p));
    return until === undefined ? 0 : Math.max(0, this.drawLeft() - until);
  }

  mayGuess(p) {
    return !!this.turn && !this.turn.drawers.some((d) => d.id === p.id)
      && (this.settings.mode !== 'duel' || this.turn.drawers.some((d) => d.team === p.team));
  }

  buzz(p) {
    if (this.phase !== 'draw' || !this.mayGuess(p) || this.lockLeft(p) > 0) return;
    this.turn.drawLeft = this.drawLeft();
    const target = this.settings.mode === 'duel' ? this.turn.drawers.findIndex((d) => d.team === p.team) : 0;
    this.turn.buzz = { id: p.id, team: this.teamMode ? p.team : null, target };
    this.turn.drawers.forEach((d) => { d.open = false; });
    this.setPhase('buzz', TIMES.answer); // nur Anzeige: entschieden wird immer per Tipp
    // Striche, die beim Buzzern noch unterwegs waren, zählen nicht: Handy an TV-Stand angleichen.
    this.turn.drawers.forEach((d) => this.sendTrim(d));
    this.broadcast();
  }

  // Wer malt, entscheidet. Im Duell prüft das gegnerische Team, damit niemand für sich selbst wertet.
  judgeId() {
    if (this.phase !== 'buzz') return null;
    const { drawers, buzz } = this.turn;
    for (let i = 1; i < drawers.length; i++) {
      const d = drawers[(buzz.target + i) % drawers.length];
      const p = this.players.get(d.id);
      if (p && p.conn) return d.id;
    }
    return drawers[buzz.target].id;
  }

  judge(id, verdict) {
    if (this.phase !== 'buzz' || this.judgeId() !== id) return;
    const { buzz } = this.turn;
    const guesser = this.players.get(buzz.id);
    if (verdict === 'close') return this.resume();
    if (verdict === 'wrong') {
      this.turn.locks.set(this.lockKey(guesser), this.turn.drawLeft - TIMES.lock);
      return this.resume();
    }
    if (verdict !== 'right') return;
    const d = this.turn.drawers[buzz.target];
    let points = d.level;
    if (this.settings.mode === 'ffa') {
      guesser.score += points;
      this.players.get(d.id).score += points;
    } else {
      // Ist das eigene Team schneller als die Gegner, gibt es einen Punkt extra.
      if (this.settings.mode === 'teams' && d.team === buzz.team) points++;
      this.teamScores[buzz.team] += points;
    }
    this.finishTurn({ reason: 'right', id: guesser.id, team: buzz.team, target: buzz.target, points });
  }

  finishTurn(result) {
    const t = this.turn;
    t.drawLeft = this.drawLeft();
    t.buzz = null;
    t.result = result;
    t.drawers.forEach((d) => { d.open = false; });
    this.setPhase('reveal', TIMES.reveal, () => this.nextTurn());
    this.broadcast();
  }

  end() {
    this.setPhase('end');
    this.broadcast();
  }

  // ---------- Zeichnen ----------
  draw(id, m) {
    if (this.phase !== 'draw') return;
    const i = this.turn.drawers.findIndex((d) => d.id === id);
    if (i < 0) return;
    const d = this.turn.drawers[i];
    if (m.t === 'stroke') {
      if (!/^#[0-9a-f]{6}$/.test(m.c) || !int(m.w, 1, 100) || !this.validPoints(d, m.p)) return;
      d.strokes.push({ c: m.c, w: m.w, p: [...m.p] });
      d.open = true;
      this.toTvs({ t: 'stroke', i, c: m.c, w: m.w, p: m.p });
    } else if (m.t === 'points') {
      if (!d.open || !this.validPoints(d, m.p)) return;
      d.strokes[d.strokes.length - 1].p.push(...m.p);
      this.toTvs({ t: 'points', i, p: m.p });
    } else {
      if (m.t === 'undo') d.strokes.pop();
      else d.strokes = [];
      d.open = false;
      d.coords = d.strokes.reduce((n, s) => n + s.p.length, 0);
      this.toTvs({ t: 'canvas', i, strokes: d.strokes });
    }
  }

  validPoints(d, p) {
    if (!Array.isArray(p) || !p.length || p.length % 2 || p.length > 1000) return false;
    if (d.coords + p.length > MAX_COORDS || !p.every((v) => int(v, 0, 1000))) return false;
    d.coords += p.length;
    return true;
  }

  toTvs(msg) { this.tvs.forEach((tv) => tv.send(msg)); }
  sendCanvases(conn) {
    if (this.turn) this.turn.drawers.forEach((d, i) => conn.send({ t: 'canvas', i, strokes: d.strokes }));
  }
  sendOwnCanvas(id) {
    const d = this.turn && this.turn.drawers.find((x) => x.id === id);
    const p = this.players.get(id);
    if (d && p && p.conn) p.conn.send({ t: 'canvas', strokes: d.strokes });
  }
  // Wie sendOwnCanvas, schickt aber nur den Umfang: Das Handy kürzt auf diesen Stand.
  sendTrim(d) {
    const { conn } = this.players.get(d.id);
    const last = d.strokes[d.strokes.length - 1];
    if (conn) conn.send({ t: 'trim', n: d.strokes.length, last: last ? last.p.length : 0 });
  }

  // ---------- Zustand für die Geräte ----------
  broadcast() {
    this.tvs.forEach((tv) => tv.send(this.view(null)));
    for (const p of this.players.values()) if (p.conn) p.conn.send(this.view(p));
  }

  // p = null: Ansicht für den TV. Geheime Wörter stehen ausschließlich in `you`.
  view(p) {
    const t = this.turn;
    const inTurn = this.playing && t;
    const v = {
      t: 'state', code: this.code, phase: this.phase, settings: this.settings, hostId: this.hostId,
      players: [...this.players.values()].map((x) => ({
        id: x.id, name: x.name, color: x.color, team: x.team, score: x.score, online: !!x.conn,
      })),
      teams: Array.from({ length: this.settings.teamCount }, (_, i) => ({
        name: TEAM_NAMES[i], color: COLORS[i], score: this.teamScores[i] || 0,
      })),
      turnNo: this.turnNo, totalTurns: this.totalTurns,
      left: this.deadline ? Math.max(0, this.deadline - Date.now()) : null,
    };
    if (inTurn) {
      v.drawLeft = this.drawLeft();
      v.drawers = t.drawers.map((d) => ({
        id: d.id, team: d.team, level: d.level, word: this.phase === 'reveal' ? d.word : null,
      }));
      v.buzz = t.buzz;
      v.judgeId = this.judgeId();
      v.result = t.result;
    }
    if (!p) return v;
    v.you = { id: p.id };
    if (inTurn) {
      const d = t.drawers.find((x) => x.id === p.id);
      Object.assign(v.you, {
        drawer: !!d, word: d ? d.word : null, options: d ? d.options : null,
        judgeWord: this.judgeId() === p.id ? t.drawers[t.buzz.target].word : null,
        mayGuess: this.mayGuess(p), lock: this.lockLeft(p),
      });
    }
    return v;
  }
}
