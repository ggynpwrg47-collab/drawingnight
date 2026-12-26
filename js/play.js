// Handy: Beitreten, Malen, Buzzern, Werten.
import { h, show, ranking, points, MODES, Board } from './ui.js';

const app = document.getElementById('app');
const toastEl = document.getElementById('toast');
const params = new URLSearchParams(location.search);
// Im Testmodus sind mehrere „Handys“ Tabs desselben Browsers und dürfen sich nichts teilen.
const storage = Net.isLocal() ? sessionStorage : localStorage;
const COLORS = ['#1b1626', '#e5322d', '#ff9500', '#ffd400', '#1fa34a', '#1d7cf2', '#8b4fd9', '#8a5a33', '#ff9ec4', '#9aa0a8'];
const SIZES = [8, 20, 48];

let me = {};
try { me = JSON.parse(storage.getItem('dn-me')) || {}; } catch (e) { /* leer */ }
const save = () => { try { storage.setItem('dn-me', JSON.stringify(me)); } catch (e) { /* privater Modus */ } };

let link = null;
let joined = false;
let state = null;
let deadline = null;
let lockUntil = 0;
let heard = 0;
let retry = null;
let paused = false; // Verbindung absichtlich nicht wieder aufbauen

const send = (m) => { if (link) link.send(m); };

// ---------- Verbindung ----------
function connect() {
  clearTimeout(retry);
  if (link) link.close();
  const mine = Net.join(me.code, {
    onStage(s) { if (!joined) status(s === 'relay' ? 'Ausweichweg wird probiert' : 'Verbinde mit dem Fernseher'); },
    onOpen() {
      if (link && link !== mine) return;
      heard = Date.now();
      mine.send({ t: 'join', name: me.name, token: me.token });
    },
    onData(m) { if (link === mine) onMessage(m); },
    onClose(reason) {
      if (link !== mine) return;
      link = null;
      if (joined) { offline(true); retry = setTimeout(connect, 1500); return; }
      joinScreen(reason === 'not-found' ? 'Diesen Raum gibt es nicht. Stimmt der Code auf dem TV?' : 'Keine Verbindung zum Fernseher. Seid ihr im selben WLAN?');
    },
  });
  link = mine;
}

setInterval(() => {
  if (!joined || !link) return;
  if (Date.now() - heard > 13000) { offline(true); heard = Date.now(); connect(); return; }
  send({ t: 'ping' });
}, 3000);
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState !== 'visible') return;
  keepAwake();
  if (joined && !link && !paused) connect();
  else if (joined) send({ t: 'ping' });
});
function keepAwake() {
  if (navigator.wakeLock) navigator.wakeLock.request('screen').catch(() => {});
}

function onMessage(m) {
  heard = Date.now();
  if (m.t === 'pong') return offline(false);
  if (m.t === 'rejoin') return send({ t: 'join', name: me.name, token: me.token });
  if (m.t === 'joined') { me.token = m.token; save(); joined = true; offline(false); keepAwake(); return; }
  if (m.t === 'error') { leaveLocal(); return joinScreen(m.msg); }
  if (m.t === 'gone') { leaveLocal(); return joinScreen('Du bist nicht mehr im Raum.'); }
  if (m.t === 'replaced') {
    paused = true;
    link.close();
    link = null;
    return show(app, h('div.center', null, h('h1', null, 'Woanders geöffnet'), h('p', null, 'Du spielst gerade in einem anderen Tab mit.'),
      h('button.btn', { onclick: () => { paused = false; connect(); } }, 'Hier weiterspielen')));
  }
  if (m.t === 'toast') return toast(m.msg);
  if (m.t === 'canvas') { strokes = m.strokes.map((s) => ({ c: s.c, w: s.w, p: s.p.slice() })); active = false; if (board) board.redraw(strokes); return; }
  if (m.t === 'trim') return trim(m);
  if (m.t === 'state') onState(m);
}
function leaveLocal() {
  joined = false;
  state = null;
  boardKey = null;
  delete me.token;
  save();
  offline(false);
  if (link) link.close();
  link = null;
}

const offline = (on) => { document.body.classList.toggle('offline', on); };
let toastTimer;
function toast(msg) {
  toastEl.textContent = msg;
  toastEl.className = 'on';
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { toastEl.className = ''; }, 3500);
}

// ---------- Beitreten ----------
function status(text) { show(app, h('div.center', null, h('h1.logo', null, 'Drawing Night'), h('p', null, text))); }

function joinScreen(error) {
  document.body.className = 'phone';
  document.body.style.setProperty('--c', '');
  const code = h('input', { id: 'code', maxlength: 4, autocapitalize: 'characters', autocomplete: 'off', spellcheck: 'false', value: params.get('room') || me.code || '' });
  const name = h('input', { id: 'name', maxlength: 14, autocomplete: 'off', value: me.name || '' });
  show(app, h('form.join', {
    onsubmit(e) {
      e.preventDefault();
      const c = code.value.trim().toUpperCase();
      const n = name.value.trim();
      if (c.length !== 4) return toast('Der Code hat 4 Buchstaben.');
      if (!n) return toast('Wie heißt du?');
      if (c !== me.code || n !== me.name) delete me.token;
      me.code = c;
      me.name = n;
      save();
      status('Verbinde mit dem Fernseher');
      connect();
    },
  },
  h('h1.logo', null, 'Drawing Night'),
  error && h('p.error', { role: 'alert' }, error),
  h('label', { for: 'name' }, 'Dein Name'), name,
  h('label', { for: 'code' }, 'Raum-Code vom Fernseher'), code,
  h('button.btn', null, 'Mitspielen')));
}

// ---------- Spiel ----------
const byId = (id) => state.players.find((p) => p.id === id) || { name: '?', color: '#ffffff' };
const colorOf = (p) => (state.settings.mode === 'ffa' ? p.color : (state.teams[p.team] || p).color);
const isHost = () => state.hostId === state.you.id;
const vibrate = (p) => { if (navigator.vibrate) navigator.vibrate(p); };

function onState(s) {
  const old = state;
  state = s;
  deadline = s.left === null ? null : Date.now() + s.left;
  lockUntil = Date.now() + (s.you.lock || 0);
  offline(false);
  if (s.phase === 'buzz' && (!old || old.phase !== 'buzz') && (s.buzz.id === s.you.id || s.judgeId === s.you.id)) vibrate(200);
  if (s.phase === 'choose' && s.you.drawer && (!old || old.phase !== 'choose')) vibrate([80, 60, 80]);
  render();
}

function render() {
  const s = state;
  const my = byId(s.you.id);
  document.body.classList.add('phone');
  document.body.style.setProperty('--c', colorOf(my));
  const drawing = s.you.drawer && (s.phase === 'draw' || s.phase === 'buzz');
  if (!drawing) { boardKey = null; board = null; }
  if (s.phase === 'lobby') return lobby(my);
  if (s.phase === 'end') return end();
  if (drawing) return drawScreen();
  let body;
  if (s.phase === 'choose') body = chooseScreen();
  else if (s.phase === 'draw') body = buzzer();
  else if (s.phase === 'buzz') body = waiting();
  else body = reveal();
  show(app, top(), body, hostBar());
  tick();
}

const top = () => h('header', null, h('span.me', null, byId(state.you.id).name), h('span.time', { id: 'time' }));

function hostBar() {
  if (!isHost()) return null;
  return h('footer', null,
    state.phase === 'reveal'
      ? h('button.small.strong', { onclick: () => send({ t: 'next' }) }, 'Weiter')
      : h('button.small', { onclick: () => send({ t: 'skip' }) }, 'Überspringen'),
    h('button.small', { onclick: () => { if (confirm('Spiel jetzt beenden?')) send({ t: 'stop' }); } }, 'Spiel beenden'));
}

function choice(label, value, options, onpick) {
  return h('div.choice', { role: 'group', 'aria-label': label }, h('div.label', null, label),
    h('div.seg', null, options.map(([v, text]) => h('button', { type: 'button', 'aria-pressed': String(v === value), onclick: () => onpick(v) }, text))));
}

function lobby(my) {
  const s = state;
  const set = s.settings;
  const host = isHost();
  const scroll = app.scrollTop;
  const kick = (p) => host && p.id !== s.you.id && h('button.kick', {
    'aria-label': p.name + ' entfernen', onclick: () => { if (confirm(p.name + ' aus dem Raum entfernen?')) send({ t: 'kick', id: p.id }); },
  }, '×');
  const person = (p) => h('div.person', { class: 'person' + (p.online ? '' : ' off') }, p.name, kick(p));
  show(app,
    h('header', null, h('span.me', null, my.name), h('button.small', { onclick: () => { if (confirm('Raum verlassen?')) send({ t: 'leave' }); } }, 'Verlassen')),
    host
      ? h('section', null, h('h2', null, 'Du leitest das Spiel'),
        choice('Modus', set.mode, Object.keys(MODES).map((k) => [k, MODES[k].name]), (mode) => send({ t: 'settings', mode })),
        h('p.hint', null, MODES[set.mode].text),
        set.mode !== 'ffa' && choice('Anzahl Teams', set.teamCount, [2, 3, 4].map((n) => [n, String(n)]), (teamCount) => send({ t: 'settings', teamCount })),
        choice('Malzeit in Sekunden', set.seconds, [60, 90, 120].map((n) => [n, String(n)]), (seconds) => send({ t: 'settings', seconds })),
        choice('Wie oft malt jeder?', set.rounds, [1, 2, 3].map((n) => [n, n + '×']), (rounds) => send({ t: 'settings', rounds })))
      : h('section', null, h('h2', null, MODES[set.mode].name), h('p.hint', null, MODES[set.mode].text)),
    set.mode === 'ffa'
      ? h('section', null, h('h2', null, 'Dabei sind'), h('div.people', null, s.players.map(person)))
      : h('section', null, h('h2', null, my.team === null ? 'Tippe auf dein Team' : 'Teams'),
        h('div.teams', null, s.teams.map((t, i) => h('div.team', { color: t.color, class: 'team' + (my.team === i ? ' mine' : '') },
          h('button.pickteam', { onclick: () => send({ t: 'team', team: i }) }, 'Team ' + t.name, h('small', null, my.team === i ? 'Dein Team' : 'Beitreten')),
          s.players.filter((p) => p.team === i).map(person)))),
        s.players.some((p) => p.team === null) && h('div.people', null, h('span.hint', null, 'Ohne Team:'), s.players.filter((p) => p.team === null).map(person)),
        host && h('button.small.wide', { onclick: () => send({ t: 'shuffle' }) }, 'Teams auslosen')),
    host ? h('footer', null, h('button.btn', { onclick: () => send({ t: 'start' }) }, 'Spiel starten')) : h('p.hint.mid', null, byId(s.hostId).name + ' startet das Spiel.'));
  app.scrollTop = scroll;
}

function chooseScreen() {
  const y = state.you;
  if (y.options) {
    return h('div.center', null, h('h1', null, 'Was malst du?'),
      y.options.map((o, i) => h('button.word', { onclick: () => send({ t: 'pick', i }) }, h('b', null, o.word), h('span', null, points(o.level)))),
      h('p', null, 'Keine Buchstaben und keine Zahlen malen!'));
  }
  if (y.word) return h('div.center', null, h('p', null, 'Gleich malst du'), h('h1.big', null, y.word), h('p', null, 'Keine Buchstaben und keine Zahlen malen!'));
  const names = state.drawers.map((d) => byId(d.id).name).join(' und ');
  return h('div.center', null, h('h1', null, names + (state.drawers.length > 1 ? ' malen gleich' : ' malt gleich')), h('p', null, 'Schau auf den Fernseher und halte den Buzzer bereit.'));
}

function buzzer() {
  if (!state.you.mayGuess) return h('div.center', null, h('h1', null, 'Schau zu'), h('p', null, 'Dein Team malt in dieser Runde nicht.'));
  const press = (e) => {
    e.preventDefault();
    if (Date.now() < lockUntil) return;
    vibrate(60);
    send({ t: 'buzz' });
  };
  // pointerdown statt click: beim Buzzern zählt jede Millisekunde
  return h('div.center', null,
    h('button.buzzer', { id: 'buzzer', onpointerdown: press, onkeydown: (e) => { if (e.key === 'Enter' || e.key === ' ') press(e); } }, 'Buzzer'),
    h('p', { id: 'buzzhint' }, 'Drücken, sobald du es weißt'));
}

function verdict() {
  const j = (v, text) => h('button', { class: 'v ' + v, onclick: () => send({ t: 'judge', verdict: v }) }, text);
  return h('div.verdict', null,
    h('p', null, h('b', null, byId(state.buzz.id).name), ' rät. Gesucht ist'),
    h('h1', null, state.you.judgeWord),
    j('right', 'Richtig'),
    h('div.two', null, j('close', 'Fast! Weiter'), j('wrong', 'Falsch')));
}

function waiting() {
  const s = state;
  if (s.you.judgeWord) return verdict();
  if (s.buzz.id === s.you.id) return h('div.center.go', null, h('h1.big', null, 'Du bist dran!'), h('p', null, 'Sag deine Antwort laut. ' + byId(s.judgeId).name + ' wertet.'));
  return h('div.center', null, h('h1', null, byId(s.buzz.id).name + ' rät'), h('p', null, 'Gemalt wird erst danach weiter.'));
}

function reveal() {
  const s = state;
  const r = s.result;
  const words = s.drawers.map((d) => d.word).filter(Boolean).join(' und ');
  const won = r.reason === 'right' && (s.settings.mode === 'ffa' ? r.id === s.you.id || s.you.drawer : r.team === byId(s.you.id).team);
  return h('div.center', null,
    h('p', null, r.reason === 'right' ? byId(r.id).name + ' hat es erraten' : r.reason === 'time' ? 'Die Zeit ist um' : 'Übersprungen'),
    words && h('h1.big', null, r.reason === 'right' ? s.drawers[r.target].word : words),
    won && h('p.plus', null, '+' + points(r.points)));
}

function end() {
  show(app, top(), h('div.center', null, h('h1', null, 'Endstand'),
    h('div.rank', null, ranking(state).map((x) => h('div.row', { color: x.color }, h('i', null, x.rank + '.'), h('span', null, x.name), h('b', null, String(x.score)))))),
  isHost() && h('footer', null, h('button.btn', { onclick: () => send({ t: 'lobby' }) }, 'Neue Runde')));
}

// ---------- Malen ----------
let board = null;
let boardKey = null;
let drawParts = null;
let strokes = [];
let active = false; // Finger liegt gerade auf dem Blatt
let pending = [];
let flushTimer = null;
let color = COLORS[0];
let size = SIZES[1];

function drawScreen() {
  const s = state;
  if (boardKey !== s.turnNo) {
    boardKey = s.turnNo;
    board = new Board();
    color = COLORS[0];
    size = SIZES[1];
    drawParts = { top: h('div'), tools: h('div.tools'), below: h('div.below') };
    const paper = h('div.paper', null, board.el);
    board.el.addEventListener('pointerdown', down);
    board.el.addEventListener('pointermove', move);
    ['pointerup', 'pointercancel'].forEach((e) => board.el.addEventListener(e, up));
    show(app, h('div.drawing', null, drawParts.top, paper, drawParts.below));
    if (board.fit()) board.redraw(strokes);
  }
  const frozen = s.phase === 'buzz';
  if (frozen) { active = false; pending = []; }
  document.body.classList.toggle('frozen', frozen);
  show(drawParts.top, top(), h('p.task', null, frozen ? 'Stift weg!' : h('b', null, s.you.word)));
  if (frozen) show(drawParts.below, waiting(), hostBar());
  else { tools(); show(drawParts.below, drawParts.tools, hostBar()); }
  tick();
}

function tools() {
  const swatch = (c) => h('button.swatch', { color: c, 'aria-label': 'Farbe ' + c, 'aria-pressed': String(c === color), onclick: () => { color = c; tools(); } });
  show(drawParts.tools,
    h('div.colors', null, COLORS.map(swatch)),
    h('div.line', null,
      SIZES.map((w, i) => h('button.size', { 'aria-label': 'Strichstärke ' + (i + 1), 'aria-pressed': String(w === size), onclick: () => { size = w; tools(); } }, h('i', { style: 'width:' + (6 + i * 8) + 'px;height:' + (6 + i * 8) + 'px' }))),
      h('button.tool', { 'aria-pressed': String(color === '#ffffff'), onclick: () => { color = '#ffffff'; tools(); } }, 'Radierer'),
      h('button.tool', { onclick: () => { if (strokes.pop()) { active = false; pending = []; board.redraw(strokes); send({ t: 'undo' }); } } }, 'Zurück'),
      h('button.tool', { onclick: () => { strokes = []; active = false; pending = []; board.redraw(strokes); send({ t: 'clear' }); } }, 'Leeren')));
}

function pos(e) {
  const r = board.el.getBoundingClientRect();
  const c = (v) => Math.max(0, Math.min(1000, Math.round(v * 1000)));
  return [c((e.clientX - r.left) / r.width), c((e.clientY - r.top) / r.height)];
}
let finger = null;
function down(e) {
  e.preventDefault();
  if (state.phase !== 'draw' || active) return;
  board.el.setPointerCapture(e.pointerId);
  finger = e.pointerId;
  active = true;
  const p = pos(e);
  strokes.push({ c: color, w: size, p: p.slice() });
  board.stroke(color, size, p);
  send({ t: 'stroke', c: color, w: size, p });
}
function move(e) {
  if (!active || e.pointerId !== finger) return;
  const list = e.getCoalescedEvents ? e.getCoalescedEvents() : [];
  const cur = strokes[strokes.length - 1].p;
  const add = [];
  (list.length ? list : [e]).forEach((ev) => {
    const [x, y] = pos(ev);
    const n = cur.length;
    // Winzige Schritte weglassen, das spart Daten auf dem Ausweichweg
    if (Math.abs(cur[n - 2] - x) + Math.abs(cur[n - 1] - y) < 4) return;
    cur.push(x, y);
    add.push(x, y);
  });
  if (!add.length) return;
  board.points(add);
  pending.push(...add);
  if (!flushTimer) flushTimer = setTimeout(flush, 50);
}
function flush() {
  clearTimeout(flushTimer);
  flushTimer = null;
  while (pending.length) send({ t: 'points', p: pending.splice(0, 1000) });
}
function up(e) {
  if (!active || e.pointerId !== finger) return;
  flush();
  active = false;
}
// Beim Buzzern: alles entfernen, was der Fernseher nicht mehr angenommen hat
function trim(m) {
  active = false;
  pending = [];
  const last = strokes[m.n - 1];
  if (m.n > strokes.length || (last && last.p.length < m.last)) return send({ t: 'canvas' });
  strokes.length = m.n;
  if (last) last.p.length = m.last;
  if (board) board.redraw(strokes);
}
window.addEventListener('resize', () => { if (board && board.fit()) board.redraw(strokes); });

// ---------- Uhr ----------
function tick() {
  if (!state) return;
  const el = document.getElementById('time');
  if (el) el.textContent = deadline === null || state.phase === 'reveal' ? '' : String(Math.max(0, Math.ceil((deadline - Date.now()) / 1000)));
  const b = document.getElementById('buzzer');
  if (!b) return;
  const wait = Math.ceil((lockUntil - Date.now()) / 1000);
  b.classList.toggle('locked', wait > 0);
  b.textContent = wait > 0 ? String(wait) : 'Buzzer';
  document.getElementById('buzzhint').textContent = wait > 0 ? 'Falsch geraten, kurze Pause' : 'Drücken, sobald du es weißt';
}
setInterval(tick, 200);

// Nach dem Neuladen direkt zurück ins laufende Spiel
if (me.token && me.code && (!params.get('room') || params.get('room').toUpperCase() === me.code)) {
  status('Verbinde mit dem Fernseher');
  connect();
} else joinScreen();
