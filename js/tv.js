// Fernseher: führt das Spiel (Room) und zeigt es an. Kein ?. oder ??, siehe game.js.
import { Room, TIMES } from './game.js';
import { h, show, ranking, points, MODES, guide, Board, countdown, VERDICTS } from './ui.js';
import { sound, speak, canSpeak } from './sound.js';

const app = document.getElementById('app');
const STALE_MS = 13000; // so lange ohne Lebenszeichen gilt ein Handy als weg
let room = null;
let net = null;
let state = null;
let deadline = null;
let boards = [];
let boardsTurn = null;
let parts = {};
let answers = []; // je Blatt: wer gerade rät und bis wann
let lastGuess = 0;
let beeped = {}; // letzte gepiepte Zahl je Antwort
let stamps = []; // je Blatt: Urteil, das gerade groß dasteht
let lastTick = null;
let stateAt = 0;
const now = () => (state.paused ? stateAt : Date.now()); // in der Pause steht die Anzeige still
let noteUntil = 0; // so lange wird „Falsch“ oder „Fast richtig“ gezeigt
const phones = {}; // cid -> { conn, playerId, seen }

// ---------- Verbindung ----------
function loadUsed() {
  try { return JSON.parse(localStorage.getItem('dn-used')) || []; } catch (e) { return []; }
}
function saveUsed() {
  try { localStorage.setItem('dn-used', JSON.stringify([...room.used])); } catch (e) { /* privater Modus */ }
}

function open(tries) {
  const code = Net.makeCode();
  let failed = false;
  show(app, h('div.center', null, h('h1', null, 'Raum wird geöffnet')));
  net = Net.host(code, {
    onOpen() {
      room = new Room(code, loadUsed());
      room.canSpeak = canSpeak;
      room.addTv({ send: onRoom });
    },
    onConnect(cid) {
      phones[cid] = { conn: { send: (m) => net.send(cid, m) }, playerId: null, seen: Date.now() };
    },
    onClose: drop,
    onData(cid, m) {
      const ph = phones[cid];
      if (!room || !m || typeof m !== 'object') return;
      if (!ph) return net.send(cid, { t: 'rejoin' });
      ph.seen = Date.now();
      if (m.t === 'ping') return net.send(cid, { t: ph.playerId ? 'pong' : 'rejoin' });
      if (m.t === 'join') {
        if (ph.playerId && room.players.has(ph.playerId)) return;
        const known = room.players.size;
        const res = room.join(ph.conn, m);
        if (res.error) return net.send(cid, { t: 'error', msg: res.error });
        ph.playerId = res.player.id;
        if (room.players.size > known) sound.join();
        return;
      }
      if (ph.playerId) room.handle(ph.playerId, m);
    },
    onError(err) {
      if (failed || room) return;
      failed = true;
      net.close();
      if (err && err.type === 'unavailable-id' && tries < 5) return open(tries + 1);
      show(app, h('div.center', null,
        h('h1', null, 'Keine Verbindung'),
        h('p', null, 'Der Raum konnte nicht geöffnet werden. Prüf die Internetverbindung und versuch es nochmal.'),
        h('button.btn', { onclick: () => open(0) }, 'Nochmal versuchen')));
    },
  });
}

function drop(cid) {
  const ph = phones[cid];
  if (!ph) return;
  delete phones[cid];
  if (room) room.disconnect(ph.conn);
}

setInterval(() => {
  if (!room) return;
  Object.keys(phones).forEach((cid) => { if (Date.now() - phones[cid].seen > STALE_MS) drop(cid); });
  room.checkHost();
}, 3000);

// ---------- Anzeige ----------
function onRoom(m) {
  const b = boards[m.i];
  if (m.t === 'state') return onState(m);
  if (!b) return;
  if (m.t === 'canvas') b.redraw(m.strokes);
  else if (m.t === 'stroke') b.stroke(m.c, m.w, m.p);
  else if (m.t === 'points') b.points(m.p);
}

function onState(s) {
  const old = state;
  state = s;
  stateAt = Date.now();
  const pauseEl = document.getElementById('pause');
  if (s.paused) show(pauseEl, h('i.bars'), h('h1', null, 'Pause'), h('p', null, s.paused + ' hat angehalten. Weiter geht es am Handy.'));
  deadline = s.left === null ? null : Date.now() + s.left;
  if (!old || old.phase !== s.phase) {
    lastTick = null;
    if (s.phase === 'draw' && old.phase !== 'buzz') sound.start();
    else if (s.phase === 'reveal') (s.result.reason === 'right' ? sound.right : sound.over)();
    else if (s.phase === 'end') sound.fanfare();
    if (s.phase === 'choose') saveUsed();
  }
  const same = old && old.turnNo === s.turnNo;
  if (!same) { stamps = []; beeped = {}; }
  const judged = s.note && !(same && old.note && old.note.no === s.note.no);
  if (judged) {
    noteUntil = Date.now() + 4000;
    sound[s.note.verdict]();
    stamp(s.note.verdict, s.note.target, playerById(s.note.id).name);
  }
  if (s.phase === 'reveal' && old.phase !== 'reveal' && s.result.reason === 'right') stamp('right', s.result.target, playerById(s.result.id).name);
  if (guessing(s) > (same ? guessing(old) : 0)) sound.buzz();
  (s.drawers || []).map((d) => d.buzz).concat(s.buzz).filter((b) => b && b.no > lastGuess).sort((a, b) => a.no - b.no).forEach((b) => {
    lastGuess = b.no;
    // Erst der Buzzer oder das Urteil, dann der Name
    if (canSpeak()) speak(playerById(b.id).name + ' ist dran!', judged && s.phase === 'buzz' ? TIMES.verdict : 600);
  });
  answers = s.drawers ? s.drawers.map((d) => { const b = d.buzz || s.buzz; return b ? { no: b.no, until: Date.now() + b.left } : null; }) : [];
  render();
}

// Urteil groß anzeigen. Nur „Richtig“ füllt den Bildschirm; sonst bleibt das Bild frei zum Weiterüberlegen.
function stamp(verdict, target, name) {
  stamps[target] = { verdict, name, until: Date.now() + TIMES.verdict };
}

const guessing = (s) => (s.drawers ? (s.buzz ? 1 + s.queue.length : 0) + s.drawers.filter((d) => d.buzz).length : 0);
const note = () => (state.note && Date.now() < noteUntil ? state.note : null);
const playerById = (id) => state.players.find((p) => p.id === id) || { name: '?', color: '#ffffff' };
const colorOf = (p) => (state.settings.mode === 'ffa' ? p.color : (state.teams[p.team] || p).color);

function render() {
  const s = state;
  document.body.className = 'tv ' + s.phase + (s.paused ? ' paused' : '');
  document.body.style.setProperty('--c', s.buzz ? colorOf(playerById(s.buzz.id)) : '');
  if (s.phase === 'lobby') lobby();
  else if (s.phase === 'end') end();
  else game();
  tick();
}

function joinUrl() {
  const base = location.href.replace(/[?#].*$/, '').replace(/[^/]*$/, '');
  // Test-Parameter (?local, ?relayhost) an die Handys weitergeben
  const extra = location.search.replace(/^\?/, '&');
  return base + 'play.html?room=' + room.code + extra;
}
function qrCode() {
  const qr = qrcode(0, 'M');
  qr.addData(joinUrl());
  qr.make();
  const box = h('div.qr');
  box.innerHTML = qr.createSvgTag({ scalable: true, margin: 2 }); // nur selbst erzeugtes SVG
  return box;
}

const chip = (p) => h('span.chip', { color: p.color, class: p.online ? 'chip' : 'chip off' }, p.name, p.id === state.hostId && h('small', null, 'Spielleitung'));

function lobby() {
  boards = [];
  boardsTurn = null;
  const s = state;
  const m = MODES[s.settings.mode];
  let people;
  if (!s.players.length) people = h('p.wait', null, 'Noch niemand da. Handy raus und QR-Code scannen!');
  else if (s.settings.mode === 'ffa') people = h('div.chips', null, s.players.map(chip));
  else {
    const free = s.players.filter((p) => p.team === null);
    people = h('div', null,
      h('div.teams', null, s.teams.map((t, i) => h('div.team', { color: t.color },
        h('h3', null, 'Team ' + t.name),
        h('div.names', null, s.players.filter((p) => p.team === i).map((p) => h('div', { class: p.online ? '' : 'off' }, p.name)))))),
      free.length > 0 && h('div.chips.free', null, h('span.label', null, 'Noch ohne Team:'), free.map(chip)));
  }
  show(app, h('div.lobby', null,
    h('div.joinbox', null, qrCode(),
      h('p', null, 'Scannen oder Code eingeben'),
      h('div.code', null, s.code)),
    h('div.info', null,
      h('h1.logo', null, 'Drawing Night'),
      h('div.mode', null, h('b', null, m.name), h('span', null, m.text), guide(s.settings.mode)),
      people,
      h('p.foot', null, s.players.length > 0 && 'Die Spielleitung wählt den Modus und startet am Handy.'))));
}

function headline() {
  const s = state;
  const names = s.drawers.map((d) => playerById(d.id).name);
  if (s.phase === 'choose') {
    return names.length > 1
      ? ['Macht euch bereit!', names.join(' gegen ')]
      : [names[0] + ' malt gleich', 'und sucht sich gerade ein Wort aus'];
  }
  const n = note();
  if (s.phase === 'draw' && n && names.length === 1) {
    const who = playerById(n.id).name;
    return n.verdict === 'close' ? ['Fast richtig!', who + ' war ganz nah dran'] : ['Leider falsch', who + ' lag daneben'];
  }
  if (s.over) return ['Zeit um!', 'Die letzten Antworten zählen noch'];
  if (s.phase === 'draw') return names.length > 1 ? ['Was malt euer Team?', 'Buzzer drücken, laut antworten'] : ['Was malt ' + names[0] + '?', 'Buzzer drücken, laut antworten'];
  if (s.phase === 'buzz') {
    const p = playerById(s.buzz.id);
    const before = n ? playerById(n.id).name + (n.verdict === 'close' ? ' war fast richtig. ' : ' lag daneben. ') : '';
    const next = s.queue.length ? ' Danach: ' + s.queue.map((id) => playerById(id).name).join(', ') : '';
    return [p.name + ' ist dran!', before + 'Sag die Antwort laut.' + next];
  }
  const r = s.result;
  if (r.reason === 'right') {
    const who = s.settings.mode === 'ffa'
      ? playerById(r.id).name + ' und ' + names[0] + ' bekommen je ' + points(r.points)
      : 'Team ' + s.teams[r.team].name + ' bekommt ' + points(r.points);
    return [s.drawers[r.target].word, playerById(r.id).name + ' hat es erraten. ' + who + '.'];
  }
  const words = s.drawers.map((d) => d.word).filter(Boolean).join(' und ');
  const why = r.reason === 'time' ? 'Die Zeit ist um.' : 'Runde übersprungen.';
  return words ? [words, why + ' Diesmal gibt es keine Punkte.'] : [why, ''];
}

function game() {
  const s = state;
  const n = s.drawers.length;
  const key = s.turnNo + ':' + n;
  if (boardsTurn !== key) {
    boardsTurn = key;
    boards = s.drawers.map(() => new Board());
    parts = { title: h('h1'), sub: h('p'), clock: h('div.clock'), bar: h('i'), side: h('div'), stamp: h('div.stamp'), caps: s.drawers.map(() => h('div.cap')), over: s.drawers.map(() => h('div.over')) };
    parts.papers = boards.map((b, i) => h('div.paper', null, b.el, parts.over[i], parts.caps[i]));
    show(app, h('div.game', { class: 'game n' + n },
      h('div.head', null, h('div.say', null, parts.title, parts.sub), parts.clock),
      h('div.bar', null, parts.bar),
      h('div.main', null, parts.papers, n === 1 && h('div.side', null, parts.side, parts.stamp))));
    fitBoards();
  }
  const [title, sub] = headline();
  parts.title.textContent = title;
  parts.sub.textContent = sub;
  parts.papers.forEach((el, i) => {
    const target = s.result && s.result.reason === 'right' ? s.result.target : null;
    el.className = 'paper' + (target !== null && target !== i ? ' dim' : '') + (s.drawers[i].buzz ? ' called' : '');
    el.style.setProperty('--c', colorOf(playerById(s.drawers[i].id)));
  });
  s.drawers.forEach((d, i) => {
    const p = playerById(d.id);
    parts.caps[i].style.setProperty('--c', colorOf(p));
    const nt = n > 1 && s.phase === 'draw' ? note() : null;
    if (d.buzz) show(parts.caps[i], h('b', null, playerById(d.buzz.id).name + ' ist dran!'));
    else if (nt && nt.target === i) show(parts.caps[i], h('b', null, nt.verdict === 'close' ? 'Fast richtig!' : 'Leider falsch'), h('span', null, playerById(nt.id).name));
    else if (n > 1) show(parts.caps[i], h('b', null, 'Team ' + s.teams[d.team].name), h('span', null, d.word || p.name), h('b', null, String(s.teams[d.team].score)));
    else show(parts.caps[i], h('b', null, p.name), h('span', null, d.level ? points(d.level) : ''));
  });
  if (s.buzz) return show(parts.side, h('div.count'));
  show(parts.side,
    h('div.round', null, 'Bild ' + s.turnNo + ' von ' + s.totalTurns),
    h('div.rank', null, ranking(s).slice(0, 10).map((x) => h('div.row', { color: x.color }, h('i', null, x.rank + '.'), h('span', null, x.name), h('b', null, String(x.score))))),
    h('div.round', null, 'Mitspielen: ', h('b', null, s.code)));
}

function end() {
  boards = [];
  boardsTurn = null;
  const list = ranking(state);
  const win = list.filter((x) => x.rank === 1);
  const title = win.length > 1 ? 'Gleichstand!' : win[0].name + ' gewinnt!';
  document.body.style.setProperty('--c', win[0].color);
  show(app, h('div.center.final', null,
    h('h1', null, title),
    h('div.rank', null, list.slice(0, 10).map((x) => h('div.row', { color: x.color }, h('i', null, x.rank + '.'), h('span', null, x.name), h('b', null, points(x.score))))),
    h('p', null, 'Die Spielleitung kann am Handy eine neue Runde starten.')));
}

// Ziffern bekommen eine viel größere Schrift als Wörter.
function setText(el, text) {
  el.className = el.className.split(' ')[0] + (/^\d$/.test(text) ? ' digit' : text ? ' msg' : '');
  if (el.textContent !== text) el.textContent = text;
}

function tick() {
  if (!state || !parts.clock || !state.drawers) { document.getElementById('verdict').className = ''; return; }
  if (noteUntil && Date.now() >= noteUntil) { noteUntil = 0; return render(); }
  const s = state;
  const n = s.drawers.length;
  let big = null;
  parts.caps.forEach((c, i) => {
    const a = answers[i];
    const st = stamps[i] && Date.now() < stamps[i].until ? stamps[i] : null;
    const text = a && !st ? countdown(a.until - now()) : '';
    if (a && text && beeped[a.no] !== text && !s.paused) {
      beeped[a.no] = text;
      if (text === 'Zeit um!') sound.timeup(); else sound.beep(Number(text));
    }
    if (st && st.verdict === 'right') big = st;
    const miss = st && !big ? st.verdict : '';
    ['wrong', 'close'].forEach((x) => parts.papers[i].classList.toggle(x, x === miss));
    setText(parts.over[i], n > 1 ? text : '');
    if (n === 1) {
      parts.stamp.className = 'stamp ' + miss;
      parts.stamp.textContent = miss ? VERDICTS[miss] : '';
    }
    const side = parts.side.querySelector('.count');
    if (n === 1 && side) setText(side, text || playerById(s.buzz.id).name);
  });
  const v = document.getElementById('verdict');
  v.className = big ? 'on ' + big.verdict : '';
  if (big) show(v, h('b', null, VERDICTS[big.verdict]), h('span', null, big.name));
  const left = deadline === null ? null : Math.max(0, deadline - now());
  const sec = left === null ? null : Math.ceil(left / 1000);
  parts.clock.textContent = ['reveal', 'buzz'].includes(s.phase) || sec === null ? '' : String(sec);
  const draw = s.phase === 'draw' ? left : s.drawLeft;
  parts.bar.style.width = (100 * draw) / (s.settings.seconds * 1000) + '%';
  if (sec !== null && sec !== lastTick && sec > 0 && s.phase === 'draw' && sec <= 10) {
    if (lastTick !== null) sound.tick();
  }
  lastTick = sec;
}
setInterval(tick, 100);

function fitBoards() {
  boards.forEach((b, i) => { if (b.fit() && room.turn) b.redraw(room.turn.drawers[i].strokes); });
}
window.addEventListener('resize', fitBoards);
// Ton sofort einschalten. Nur wenn der Browser dafür einen Klick verlangt, erscheint der Knopf.
sound.enable();
sound.onReady(() => sound.join());
setInterval(() => {
  if (!sound.ready()) sound.enable();
  document.getElementById('mute').className = sound.ready() ? '' : 'on';
}, 1000);
window.addEventListener('keydown', (e) => {
  if (e.key === 'f' && app.requestFullscreen) document.documentElement.requestFullscreen();
});
// Das Spiel lebt in diesem Tab: vor versehentlichem Schließen warnen.
window.addEventListener('beforeunload', (e) => {
  if (room && room.playing) { e.preventDefault(); e.returnValue = ''; }
});

function keepAwake() {
  if (navigator.wakeLock && document.visibilityState === 'visible') navigator.wakeLock.request('screen').catch(() => {});
}
document.addEventListener('visibilitychange', keepAwake);
keepAwake();
open(0);
