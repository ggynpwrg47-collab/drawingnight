// Gemeinsame Helfer für TV und Handy. Texte landen immer als Textknoten im DOM, nie als HTML.
export function h(tag, props, ...kids) {
  const [name, ...cls] = tag.split('.');
  const el = document.createElement(name || 'div');
  if (cls.length) el.className = cls.join(' ');
  Object.keys(props || {}).forEach((k) => {
    const v = props[k];
    if (v === null || v === undefined || v === false) return;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'color') el.style.setProperty('--c', v);
    else el.setAttribute(k, v === true ? '' : v);
  });
  kids.forEach((kid) => {
    (Array.isArray(kid) ? kid : [kid]).forEach((x) => {
      if (x !== null && x !== undefined && x !== false) el.append(x);
    });
  });
  return el;
}
export function show(root, ...kids) {
  root.textContent = '';
  root.append(...kids.filter(Boolean));
}

export const MODES = {
  ffa: {
    name: 'Alle gegen alle', text: 'Jeder spielt für sich.',
    steps: [
      'Eine Person sucht sich ein Wort aus und malt es auf dem Handy.',
      'Wer es erkennt, buzzert und sagt die Antwort laut.',
      'Wer malt, tippt: Richtig, Fast richtig oder Falsch.',
      'Richtig bringt beiden 1 bis 3 Punkte: fürs Raten und fürs Malen.',
    ],
  },
  teams: {
    name: 'Teams', text: 'Die Teams malen abwechselnd, alle raten mit.',
    steps: [
      'Eine Person malt, alle Teams dürfen buzzern, auch das eigene.',
      'Wer buzzert, sagt die Antwort laut. Wer malt, wertet.',
      'Richtig bringt dem Team 1 bis 3 Punkte.',
      'Errät es das eigene Team, gibt es einen Punkt extra.',
    ],
  },
  duel: {
    name: 'Duell', text: 'Alle Teams malen gleichzeitig um die Wette.',
    steps: [
      'Aus jedem Team malt eine Person. Jedes Team hat ein anderes Wort.',
      'Ratet nur das Bild eures eigenen Teams: buzzern, laut antworten.',
      'Wer bei euch malt, wertet. Die anderen Teams malen so lange weiter.',
      'Das erste Team mit der richtigen Antwort holt die Punkte.',
    ],
  },
};
// Kurzanleitung zum gewählten Modus
export const guide = (mode) => h('ol.steps', null, MODES[mode].steps.map((t) => h('li', null, t)));
export const points = (n) => (n === 1 ? '1 Punkt' : n + ' Punkte');

// Anzeige nach dem Buzzern: erst nichts, dann 5 bis 1, dann „Zeit um!“
export function countdown(ms) {
  const n = Math.ceil(ms / 1000);
  return n > 5 ? '' : n > 0 ? String(n) : 'Zeit um!';
}
export const VERDICTS = { right: 'Richtig!', close: 'Fast richtig!', wrong: 'Falsch!' };

// Rangliste mit geteilten Plätzen; je nach Modus Teams oder Personen
export function ranking(s) {
  const list = (s.settings.mode === 'ffa' ? s.players : s.teams.map((t) => Object.assign({}, t, { name: 'Team ' + t.name })))
    .slice().sort((a, b) => b.score - a.score);
  return list.map((x) => Object.assign({}, x, { rank: 1 + list.filter((y) => y.score > x.score).length }));
}

// Quadratisches Blatt; Koordinaten laufen auf allen Geräten von 0 bis 1000.
export class Board {
  constructor() {
    this.el = document.createElement('canvas');
    this.ctx = this.el.getContext('2d');
    this.last = null;
  }
  // Passt die Auflösung an die Anzeigegröße an. true = Inhalt muss neu gemalt werden.
  fit() {
    const size = Math.round(this.el.clientWidth * Math.min(window.devicePixelRatio || 1, 3));
    if (!size || size === this.el.width) return false;
    this.el.width = size;
    this.el.height = size;
    return true;
  }
  redraw(strokes) {
    this.ctx.clearRect(0, 0, this.el.width, this.el.height);
    strokes.forEach((s) => this.stroke(s.c, s.w, s.p));
  }
  stroke(c, w, p) {
    this.pen = { c, w };
    this.last = [p[0], p[1]];
    this.points(p);
  }
  points(p) {
    if (!this.last) return;
    const k = this.el.width / 1000;
    const g = this.ctx;
    g.strokeStyle = this.pen.c;
    g.lineWidth = this.pen.w * k;
    g.lineCap = 'round';
    g.lineJoin = 'round';
    g.beginPath();
    g.moveTo(this.last[0] * k, this.last[1] * k);
    for (let i = 0; i < p.length; i += 2) g.lineTo(p[i] * k, p[i + 1] * k);
    g.stroke();
    this.last = [p[p.length - 2], p[p.length - 1]];
  }
}
