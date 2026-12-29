import { FONT } from './kit.js';
import { $, api, element } from './ui.js';

const RANGES = { '1d': 'Séance', '5d': '5 jours', '1mo': '1 mois', '6mo': '6 mois', '1y': '1 an', '5y': '5 ans' };
const NAMES = { '^GSPC': 'S&P 500', QBTS: 'D-Wave', NVDA: 'NVIDIA', AAPL: 'Apple', TSLA: 'Tesla', ANT: 'Anthropic', SPCX: 'SpaceX' };
const SLOTS = 8;
const REFRESH = 15_000;
const INK = '#f0f5f4';
const DIM = '#9fb2ba';
const UP = '#5fd9a0';
const DOWN = '#ef6b5b';

const number = (value, digits = Math.abs(value) < 1 ? 4 : 2) => value.toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: digits });
const money = (quote) => `${number(quote.price)} ${{ USD: '$', EUR: '€' }[quote.currency] ?? quote.currency}`;
const change = (quote) => ((quote.price - quote.base) / quote.base) * 100;
const signed = (quote) => `${change(quote) >= 0 ? '▲ +' : '▼ −'}${number(Math.abs(change(quote)), 2)} %`;
const nameOf = (symbol, quote) => NAMES[symbol] ?? quote?.name ?? symbol;
const clock = (seconds) => new Date(seconds * 1000).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
const state = (quote) => {
  const today = new Date(quote.time * 1000).toDateString() === new Date().toDateString();
  return `${quote.open ? 'Séance ouverte' : 'Séance fermée'}, cours ${today ? 'de' : `du ${new Date(quote.time * 1000).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' })} à`} ${clock(quote.time)}`;
};
const label = (range, seconds, full) => {
  const date = new Date(seconds * 1000);
  if (range === '1d') return clock(seconds);
  if (full && (range === '5d' || range === '1mo')) return date.toLocaleString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
  if (full) return date.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' });
  return date.toLocaleDateString('fr-FR', range === '5y' || range === '1y' ? { month: 'short', year: 'numeric' } : { day: 'numeric', month: 'short' });
};

// Draws the curve and returns the horizontal place of each point.
function plot(ctx, quote, x, y, w, h, size, hover) {
  const { points, session, base, range } = quote;
  if (!points.length) {
    ctx.fillStyle = DIM;
    ctx.font = `${size}px ${FONT}`;
    ctx.fillText('Aucun échange sur cette période', x, y + h / 2);
    return [];
  }
  const values = points.map(([, value]) => value);
  let [low, high] = [Math.min(base, ...values), Math.max(base, ...values)];
  const margin = (high - low || Math.abs(high) * 0.01 || 1) * 0.08;
  [low, high] = [low - margin, high + margin];
  const digits = high - low < 0.5 ? 3 : high - low > 50 ? 0 : 2;
  const axis = (value) => value.toLocaleString('fr-FR', { minimumFractionDigits: digits, maximumFractionDigits: digits });
  ctx.font = `${size}px ${FONT}`;
  ctx.textBaseline = 'middle';
  const gutter = Math.max(ctx.measureText(axis(high)).width, ctx.measureText(axis(low)).width) + size;
  const bottom = y + h - size * 1.7;
  const width = w - gutter;
  const place = (time, i) => x + width * (session ? Math.min(1, Math.max(0, (time - session[0]) / (session[1] - session[0]))) : points.length > 1 ? i / (points.length - 1) : 1);
  const level = (value) => y + (bottom - y) * (1 - (value - low) / (high - low));

  ctx.lineWidth = 1;
  for (let i = 0; i < 4; i++) {
    const value = low + ((high - low) * (i + 0.5)) / 4;
    ctx.fillStyle = '#1d2f36';
    ctx.fillRect(x, level(value), width, Math.max(1, size / 16));
    ctx.fillStyle = DIM;
    ctx.textAlign = 'right';
    ctx.fillText(axis(value), x + w, level(value));
  }
  const ticks = w > size * 32 ? 5 : 3;
  let written = '';
  for (let i = 0; i < ticks; i++) {
    const part = i / (ticks - 1);
    const time = session ? session[0] + (session[1] - session[0]) * part : points[Math.round((points.length - 1) * part)][0];
    ctx.fillStyle = DIM;
    ctx.textAlign = i === 0 ? 'left' : i === ticks - 1 ? 'right' : 'center';
    if (label(range, time) !== written) ctx.fillText(written = label(range, time), x + width * part, y + h - size * 0.5);
  }
  // Where the price stood before the period.
  ctx.setLineDash([size * 0.4, size * 0.4]);
  ctx.strokeStyle = '#6f8791';
  ctx.lineWidth = Math.max(1, size / 14);
  ctx.beginPath(); ctx.moveTo(x, level(base)); ctx.lineTo(x + width, level(base)); ctx.stroke();
  ctx.setLineDash([]);

  const spots = points.map(([time], i) => place(time, i));
  ctx.strokeStyle = change(quote) >= 0 ? UP : DOWN;
  ctx.lineWidth = Math.max(2, size / 8);
  ctx.lineJoin = 'round';
  ctx.beginPath();
  points.forEach(([, value], i) => ctx.lineTo(spots[i], level(value)));
  ctx.stroke();
  const marked = hover ?? points.length - 1;
  if (hover !== undefined) { ctx.fillStyle = DIM; ctx.fillRect(spots[hover], y, 1, bottom - y); }
  ctx.fillStyle = '#0c1518';
  ctx.beginPath(); ctx.arc(spots[marked], level(values[marked]), size * 0.32, 0, 7); ctx.fill();
  ctx.fillStyle = ctx.strokeStyle;
  ctx.beginPath(); ctx.arc(spots[marked], level(values[marked]), size * 0.22, 0, 7); ctx.fill();
  return spots;
}

const drawBoard = (symbol, quote, range) => (ctx, w, h) => {
  const u = h / 100;
  ctx.fillStyle = '#0c1518';
  ctx.fillRect(0, 0, w, h);
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  const write = (value, x, y, size, color, align = 'left', width = w * 0.55) => {
    ctx.textAlign = align;
    ctx.fillStyle = color;
    ctx.font = `600 ${size * u}px ${FONT}`;
    ctx.fillText(value, x, y * u, width);
  };
  if (!symbol) { write('Écran libre', w / 2, 52, 10, DIM, 'center'); return; }
  const wide = range !== undefined;
  const edge = 5 * u;
  write(nameOf(symbol, quote), edge, 12, wide ? 9 : 11, INK);
  write(wide ? `${symbol}, ${RANGES[range].toLowerCase()}` : symbol, edge, wide ? 19 : 21, wide ? 5 : 7, DIM);
  if (!quote || quote.error) return write(quote?.error ?? 'Lecture en cours…', edge, 50, 7, quote ? DOWN : DIM, 'left', w - edge * 2);
  write(money(quote), w - edge, 12, wide ? 9 : 11, INK, 'right', w * 0.42);
  write(signed(quote), w - edge, wide ? 20 : 22, wide ? 6 : 8, change(quote) >= 0 ? UP : DOWN, 'right', w * 0.42);
  plot(ctx, quote, edge, (wide ? 26 : 29) * u, w - edge * 2, (wide ? 64 : 58) * u, (wide ? 3.6 : 6) * u);
  ctx.textBaseline = 'alphabetic';
  write(state(quote), edge, 96, wide ? 4 : 5.6, DIM, 'left', w - edge * 2);
};

// The stock room: eight wall screens, a big one, a ticker, and a window to explore any other stock.
export function createMarket({ main, wall, ticker }, active) {
  const saved = { main: '^GSPC', range: '1d', wall: [...Object.keys(NAMES), null] };
  try {
    const last = JSON.parse(localStorage.getItem('bourse'));
    if (typeof last.main === 'string' && RANGES[last.range] && last.wall.length === SLOTS) Object.assign(saved, last);
  } catch { /* first visit, or storage refused */ }
  const day = new Map();
  let big = null;
  let at = 0;

  function paint() {
    main.paint(drawBoard(saved.main, big, saved.range));
    wall.forEach((screen, i) => screen.paint(drawBoard(saved.wall[i], day.get(saved.wall[i]))));
    ticker.paint((ctx, w, h) => {
      ctx.fillStyle = '#05090b';
      ctx.fillRect(0, 0, w, h);
      ctx.textBaseline = 'middle';
      ctx.textAlign = 'left';
      const list = saved.wall.filter((symbol) => day.get(symbol)?.price);
      list.forEach((symbol, i) => {
        const quote = day.get(symbol);
        const x = (i * w) / list.length + 14;
        ctx.font = `600 ${h * 0.6}px ${FONT}`;
        ctx.fillStyle = INK;
        const text = `${nameOf(symbol, quote)}  ${number(quote.price)}  `;
        const room = w / list.length - 28;
        ctx.fillText(text, x, h * 0.54, room * 0.66);
        ctx.fillStyle = change(quote) >= 0 ? UP : DOWN;
        ctx.fillText(signed(quote), x + Math.min(ctx.measureText(text).width, room * 0.68), h * 0.54, room * 0.32);
      });
    });
  }
  const read = (symbols, range) => api('GET', `quotes?range=${range}&symbols=${encodeURIComponent(symbols.join(','))}`);
  // A failed reading keeps the last known price, whose time is on the screen.
  const keep = (before, next) => (next.error && before && !before.error && before.symbol === next.symbol && before.range === next.range ? before : next);
  async function refresh() {
    at = Date.now();
    const { main: symbol, range } = saved;
    const list = [...new Set(saved.wall.filter(Boolean))];
    const safe = (symbols, of) => read(symbols, of).catch((error) => symbols.map((one) => ({ symbol: one, range: of, error: error.message })));
    const [quotes, [large]] = await Promise.all([list.length ? safe(list, '1d') : [], safe([symbol], range)]);
    for (const quote of quotes) day.set(quote.symbol, keep(day.get(quote.symbol), quote));
    if (saved.main === symbol && saved.range === range) big = keep(big, large);
    paint();
  }
  function update(values) {
    Object.assign(saved, values);
    try { localStorage.setItem('bourse', JSON.stringify(saved)); } catch { /* kept until the page closes */ }
    if (big?.symbol !== saved.main || big?.range !== saved.range) big = null;
    paint();
    refresh();
  }
  const nextRange = () => { const keys = Object.keys(RANGES); update({ range: keys[(keys.indexOf(saved.range) + 1) % keys.length] }); };

  // --- Explorer ---
  const dialog = $('#market');
  const canvas = $('canvas', dialog);
  const search = $('input', dialog);
  let shown = null;
  let slot = null;
  let symbol = '';
  let range = '1d';
  let spots = [];
  let hover;
  let asked = 0;
  function drawShown() {
    const ready = shown && !shown.error;
    $('#quote h3').textContent = nameOf(symbol, shown);
    $('#quote small').textContent = ready ? `${symbol}, ${shown.exchange}. ${state(shown)}` : symbol;
    $('#quote b').textContent = ready ? money(shown) : '';
    $('#quote span').textContent = ready ? signed(shown) : '';
    $('#quote span').style.color = ready && change(shown) >= 0 ? UP : DOWN;
    $('#place').disabled = !ready;
    const scale = Math.min(2, devicePixelRatio);
    const [w, h] = [canvas.clientWidth, canvas.clientHeight];
    canvas.width = w * scale;
    canvas.height = h * scale;
    const ctx = canvas.getContext('2d');
    ctx.scale(scale, scale);
    if (ready && hover >= shown.points.length) hover = undefined;
    spots = ready ? plot(ctx, shown, 2, 6, w - 4, h - 8, 14, hover) : [];
    const point = shown?.points?.[hover];
    $('#reading').textContent = shown?.error ?? (!shown ? 'Lecture en cours…' : point ? `${label(range, point[0], true)} : ${number(point[1])}` : 'Survolez la courbe, ou utilisez ← et →, pour lire un cours.');
    canvas.setAttribute('aria-label', ready ? `Courbe de ${nameOf(symbol, shown)}, ${RANGES[range]} : ${money(shown)}, ${signed(shown)}` : 'Courbe');
    for (const button of $('#ranges').children) button.setAttribute('aria-pressed', button.value === range);
  }
  async function load() {
    const mine = ++asked;
    let next;
    try { [next] = await read([symbol], range); } catch (error) { next = { symbol, range, error: error.message }; }
    if (mine !== asked) return;
    shown = keep(shown, next);
    drawShown();
  }
  function choose(next, period = range) {
    [symbol, range, shown, hover] = [next, period, null, undefined];
    drawShown();
    load();
  }
  const offer = (list) => $('#found').replaceChildren(...list.map(({ symbol: one, name, exchange }) => {
    const button = element('button', '', { type: 'button', onclick: () => choose(one) });
    button.append(element('b', name), element('small', [one, exchange].filter(Boolean).join(', ')));
    return button;
  }));
  const offerWall = () => offer([...new Set(saved.wall.filter(Boolean))].map((one) => ({ symbol: one, name: nameOf(one, day.get(one)) })));
  let typing;
  let searches = 0;
  search.oninput = () => {
    clearTimeout(typing);
    const mine = ++searches;
    const words = search.value.trim();
    if (!words) return offerWall();
    typing = setTimeout(async () => {
      let list;
      let problem = 'Aucune valeur trouvée.';
      try { list = await api('GET', `symbols?q=${encodeURIComponent(words)}`); } catch (error) { [list, problem] = [[], error.message]; }
      if (mine !== searches) return;
      offer(list);
      if (!list.length) $('#found').append(element('p', problem, { className: 'dim' }));
    }, 250);
  };
  search.onkeydown = (event) => { if (event.key === 'Enter') { event.preventDefault(); $('#found button')?.click(); } };
  $('#ranges').append(...Object.entries(RANGES).map(([value, text]) => element('button', text, { type: 'button', value, onclick: () => choose(symbol, value) })));
  canvas.onpointermove = ({ offsetX }) => {
    if (!spots.length) return;
    hover = spots.reduce((best, x, i) => (Math.abs(x - offsetX) < Math.abs(spots[best] - offsetX) ? i : best), 0);
    drawShown();
  };
  canvas.onpointerleave = () => { hover = undefined; drawShown(); };
  canvas.onkeydown = (event) => {
    const step = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
    if (!step || !spots.length) return;
    event.preventDefault();
    hover = Math.min(spots.length - 1, Math.max(0, (hover ?? spots.length - 1) + step));
    drawShown();
  };
  $('#place').onclick = () => {
    if (slot === null) update({ main: symbol, range });
    else update({ wall: saved.wall.map((one, i) => (i === slot ? symbol : one)) });
    dialog.close();
  };
  // Without a slot, the choice goes to the big screen.
  function explore(place = null) {
    slot = place;
    $('#place').textContent = slot === null ? 'Mettre au grand écran' : 'Mettre sur cet écran';
    search.value = '';
    offerWall();
    dialog.showModal();
    search.focus();
    if (slot === null) choose(saved.main, saved.range);
    else choose(saved.wall[slot] ?? saved.main, '1d');
  }

  setInterval(() => {
    if (document.hidden) return;
    if (active() && Date.now() - at > REFRESH) refresh();
  }, 1000);
  setInterval(() => { if (dialog.open && !document.hidden) load(); }, REFRESH);
  paint();

  const note = (quote) => (quote?.price ? `${money(quote)}, ${signed(quote)}` : quote?.error);
  return {
    refresh,
    scroll(dt) { ticker.material.map.offset.x = (ticker.material.map.offset.x + dt * 0.02) % 1; },
    things: (overlay) => [
      { x: main.position.x, y: 1.6, z: main.position.z, range: 6.5, title: `${nameOf(saved.main, big)}, ${RANGES[saved.range].toLowerCase()}`, note: note(big), keys: [['E', 'Explorer la bourse'], ['C', 'Changer la période']], e: () => overlay(() => explore()), c: nextRange },
      ...wall.map((screen, i) => {
        const one = saved.wall[i];
        const swap = () => overlay(() => explore(i));
        return { x: screen.position.x, y: 1.7, z: screen.position.z, range: 3.6, title: one ? nameOf(one, day.get(one)) : 'Écran libre', note: one && note(day.get(one)), keys: one ? [['E', 'Mettre au grand écran'], ['L', 'Changer de valeur']] : [['E', 'Choisir une valeur']], e: one ? () => update({ main: one }) : swap, l: swap };
      }),
    ],
  };
}
