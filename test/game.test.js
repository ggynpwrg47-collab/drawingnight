import test, { mock } from 'node:test';
import assert from 'node:assert/strict';
import { Room, TIMES } from '../js/game.js';
import { WORDS } from '../js/words.js';

function setup(n, settings = {}) {
  mock.timers.reset();
  mock.timers.enable({ apis: ['setTimeout', 'Date'], now: 1_000_000 });
  const room = new Room('TEST');
  const mk = () => { const c = { log: [], send: (m) => c.log.push(structuredClone(m)) }; c.state = () => c.log.filter((m) => m.t === 'state').at(-1); return c; };
  const tv = mk();
  room.addTv(tv);
  const ps = Array.from({ length: n }, (_, i) => { const c = mk(); return Object.assign(room.join(c, { name: `P${i}` }).player, { c }); });
  room.handle(ps[0].id, { t: 'settings', ...settings });
  const start = () => { room.handle(ps[0].id, { t: 'start' }); };
  const by = (id) => ps.find((p) => p.id === id);
  return { room, tv, ps, start, by, mk };
}
const drawerOf = (g, i = 0) => g.by(g.room.turn.drawers[i].id);

test('Wörter sind eindeutig und reichlich vorhanden', () => {
  const all = Object.values(WORDS).flat();
  assert.deepEqual(all.filter((w, i) => all.indexOf(w) !== i), []);
  for (const l of [1, 2, 3]) assert.ok(WORDS[l].length >= 100, `Stufe ${l}: ${WORDS[l].length}`);
});

test('Alle gegen alle: buzzern stoppt Malen und Uhr, richtig gibt beiden Punkte', () => {
  const g = setup(3); g.start();
  const d = drawerOf(g);
  const [a, b] = g.ps.filter((p) => p !== d);
  g.room.handle(d.id, { t: 'pick', i: 1 });
  g.room.handle(d.id, { t: 'stroke', c: '#000000', w: 10, p: [1, 1] });
  g.room.handle(d.id, { t: 'points', p: [5, 5] });
  mock.timers.tick(10_000);
  g.room.handle(a.id, { t: 'buzz' });
  g.room.handle(b.id, { t: 'buzz' });
  assert.equal(g.tv.state().buzz.id, a.id);
  g.room.handle(d.id, { t: 'points', p: [9, 9] });
  assert.deepEqual(g.room.turn.drawers[0].strokes[0].p, [1, 1, 5, 5]);
  mock.timers.tick(60_000);
  assert.equal(g.room.phase, 'buzz');
  assert.equal(g.tv.state().drawLeft, 80_000);
  g.room.handle(a.id, { t: 'judge', verdict: 'right' });
  assert.equal(g.room.phase, 'buzz', 'nur wer malt darf werten');
  g.room.handle(d.id, { t: 'judge', verdict: 'right' });
  assert.equal(g.room.phase, 'reveal');
  assert.deepEqual([a.score, d.score, b.score], [2, 2, 0]);
});

test('Falsch sperrt 8 s, „Fast“ nur für die allgemeine Pause', () => {
  const g = setup(3); g.start();
  const d = drawerOf(g); const [a] = g.ps.filter((p) => p !== d);
  g.room.handle(d.id, { t: 'pick', i: 0 });
  g.room.handle(a.id, { t: 'buzz' });
  g.room.handle(d.id, { t: 'judge', verdict: 'wrong' });
  g.room.handle(a.id, { t: 'buzz' });
  assert.equal(g.room.phase, 'draw');
  mock.timers.tick(TIMES.lock);
  g.room.handle(a.id, { t: 'buzz' });
  assert.equal(g.room.phase, 'buzz');
  g.room.handle(d.id, { t: 'judge', verdict: 'close' });
  assert.equal(g.tv.state().note.verdict, 'close');
  g.room.handle(a.id, { t: 'buzz' });
  assert.equal(g.room.phase, 'draw');
  mock.timers.tick(TIMES.pause);
  g.room.handle(a.id, { t: 'buzz' });
  assert.equal(g.room.phase, 'buzz');
});

test('Das Wort sehen nur Berechtigte', () => {
  const g = setup(4, { mode: 'duel' }); g.start();
  mock.timers.tick(TIMES.ready);
  const words = g.room.turn.drawers.map((d) => d.word);
  assert.notEqual(words[0], words[1]);
  const drawers = g.room.turn.drawers.map((d) => d.id);
  const guesser = g.ps.find((p) => !drawers.includes(p.id) && p.team === 0);
  g.room.handle(guesser.id, { t: 'buzz' });
  const [judge, other] = drawers.map(g.by);
  assert.equal(judge.c.state().you.buzz.id, guesser.id);
  assert.equal(other.c.state().you.buzz, null);
  g.room.handle(other.id, { t: 'judge', verdict: 'right' });
  assert.equal(g.room.phase, 'draw', 'andere Teams dürfen nicht werten');
  for (const c of [g.tv, ...g.ps.filter((p) => !drawers.includes(p.id)).map((p) => p.c)]) {
    for (const w of words) assert.ok(!JSON.stringify(c.log).includes(`"${w}"`));
  }
  g.room.handle(judge.id, { t: 'judge', verdict: 'right' });
  assert.equal(g.room.teamScores[0], g.room.turn.drawers[0].level);
});

test('Teams: eigenes Team bekommt Bonuspunkt, Klauen ohne Bonus', () => {
  for (const own of [true, false]) {
    const g = setup(4, { mode: 'teams' }); g.start();
    const d = drawerOf(g);
    g.room.handle(d.id, { t: 'pick', i: 2 });
    const a = g.ps.find((p) => p !== d && (p.team === d.team) === own);
    g.room.handle(a.id, { t: 'buzz' });
    g.room.handle(d.id, { t: 'judge', verdict: 'right' });
    assert.equal(g.room.teamScores[a.team], own ? 4 : 3);
  }
});

test('Auslosen verteilt gleichmäßig; ungleiche Teams starten nicht', () => {
  const g = setup(7, { mode: 'teams', teamCount: 3 });
  g.room.handle(g.ps[0].id, { t: 'shuffle' });
  assert.deepEqual([0, 1, 2].map((t) => g.ps.filter((p) => p.team === t).length).sort(), [2, 2, 3]);
  g.ps.forEach((p) => g.room.handle(p.id, { t: 'team', team: 0 }));
  g.start();
  assert.equal(g.room.phase, 'lobby');
});

test('Ganzes Spiel: alle malen gleich oft, kein Wort doppelt', () => {
  for (const [n, s] of [[5, { rounds: 3 }], [6, { mode: 'teams', rounds: 2 }], [8, { mode: 'duel', teamCount: 4, rounds: 3 }]]) {
    const g = setup(n, s); g.start();
    const seen = [];
    let guard = 0;
    while (g.room.phase !== 'end' && guard++ < 100) {
      seen.push(...g.room.turn.drawers.flatMap((d) => (d.options ? d.options.map((o) => o.word) : [d.word])));
      mock.timers.tick(TIMES.choose); // automatische Wahl
      while (g.room.phase === 'draw') mock.timers.tick(10_000);
      assert.equal(g.room.phase, 'reveal');
      mock.timers.tick(TIMES.reveal);
    }
    assert.equal(g.room.phase, 'end');
    assert.equal(new Set(seen).size, seen.length);
    assert.deepEqual(new Set(g.ps.map((p) => p.draws)), new Set([s.rounds]));
  }
});

test('Wiederverbinden behält Punkte; Verlassen beim Malen überspringt', () => {
  const g = setup(3); g.start();
  const d = drawerOf(g);
  d.score = 7;
  g.room.disconnect(d.c);
  const c = g.mk();
  assert.equal(g.room.join(c, { token: d.token }).player.score, 7);
  assert.ok(c.state().you.options);
  g.room.handle(d.id, { t: 'leave' });
  assert.equal(g.room.phase, 'reveal');
  assert.equal(g.room.players.size, 2);
});

test('Warteschlange: nacheinander raten, dann Pause für alle', () => {
  const g = setup(5); g.start();
  const d = drawerOf(g); const [a, b, c, e] = g.ps.filter((p) => p !== d);
  const say = (verdict) => g.room.handle(d.id, { t: 'judge', verdict });
  const buzz = (p) => g.room.handle(p.id, { t: 'buzz' });
  g.room.handle(d.id, { t: 'pick', i: 0 });
  buzz(a); buzz(b); buzz(a); buzz(c);
  assert.deepEqual(g.tv.state().queue, [b.id, c.id]);
  mock.timers.tick(TIMES.queue);
  buzz(e);
  assert.equal(g.room.turn.queue.length, 3, 'zu spät angestellt');
  const no = g.tv.state().buzz.no;
  say('wrong');
  assert.equal(g.tv.state().buzz.id, b.id);
  assert.equal(g.tv.state().buzz.no, no + 1);
  assert.equal(g.tv.state().buzz.left, TIMES.verdict + TIMES.answer);
  g.room.handle(b.id, { t: 'leave' });
  assert.equal(g.tv.state().buzz.id, c.id);
  say('wrong');
  assert.equal(g.room.phase, 'draw');
  buzz(e);
  assert.equal(g.room.phase, 'draw', 'Pause gilt auch für Unbeteiligte');
  mock.timers.tick(TIMES.pause);
  buzz(a);
  assert.equal(g.room.phase, 'draw', 'falsch geraten sperrt länger');
  buzz(e);
  assert.equal(g.room.phase, 'buzz');
});

test('Ohne Warteschlange zählt nur, wer zuerst drückt', () => {
  const g = setup(3, { queue: false }); g.start();
  const d = drawerOf(g); const [a, b] = g.ps.filter((p) => p !== d);
  g.room.handle(d.id, { t: 'pick', i: 0 });
  g.room.handle(a.id, { t: 'buzz' });
  g.room.handle(b.id, { t: 'buzz' });
  assert.deepEqual(g.tv.state().queue, []);
});

test('Duell: nur das ratende Team hält an, rechtzeitige Antworten zählen nach Ablauf', () => {
  const g = setup(4, { mode: 'duel', seconds: 60 }); g.start();
  mock.timers.tick(TIMES.ready);
  const [d0, d1] = [drawerOf(g, 0), drawerOf(g, 1)];
  const guesser = (t) => g.ps.find((p) => p.team === t && p !== d0 && p !== d1);
  const line = (d) => g.room.handle(d.id, { t: 'stroke', c: '#000000', w: 10, p: [1, 1] });
  g.room.handle(guesser(0).id, { t: 'buzz' });
  line(d0); line(d1);
  assert.deepEqual(g.room.turn.drawers.map((d) => d.strokes.length), [0, 1]);
  g.room.handle(d0.id, { t: 'judge', verdict: 'wrong' });
  line(d0);
  assert.equal(g.room.turn.drawers[0].strokes.length, 1);
  g.room.handle(guesser(1).id, { t: 'buzz' });
  assert.ok(g.room.turn.drawers[1].buzz, 'Sperre gilt nur fürs eigene Team');
  mock.timers.tick(60000);
  assert.equal(g.room.phase, 'draw');
  line(d0);
  assert.equal(g.room.turn.drawers[0].strokes.length, 1, 'nach Ablauf malt niemand mehr');
  g.room.handle(d1.id, { t: 'judge', verdict: 'right' });
  assert.equal(g.room.phase, 'reveal');
  assert.ok(g.room.teamScores[1] > 0);
});

test('Pause hält Uhr, Malen und Buzzer an', () => {
  const g = setup(3, { seconds: 60 }); g.start();
  const d = drawerOf(g); const [a] = g.ps.filter((p) => p !== d);
  g.room.handle(d.id, { t: 'pick', i: 0 });
  mock.timers.tick(20000);
  g.room.handle(a.id, { t: 'pause' });
  assert.equal(g.tv.state().paused, a.name);
  mock.timers.tick(500000);
  g.room.handle(a.id, { t: 'buzz' });
  g.room.handle(d.id, { t: 'stroke', c: '#000000', w: 10, p: [1, 1] });
  assert.equal(g.room.phase, 'draw');
  assert.equal(g.room.turn.drawers[0].strokes.length, 0);
  g.room.handle(d.id, { t: 'resume' });
  assert.equal(g.tv.state().paused, null);
  assert.equal(g.tv.state().left, 40000);
  mock.timers.tick(39000);
  assert.equal(g.room.phase, 'draw');
  mock.timers.tick(1000);
  assert.equal(g.room.phase, 'reveal');
  // Verlässt jemand in der Pause das Spiel, bleibt es angehalten
  g.room.handle(a.id, { t: 'pause' });
  g.room.handle(d.id, { t: 'leave' });
  mock.timers.tick(100000);
  assert.equal(g.room.phase, 'reveal');
});
