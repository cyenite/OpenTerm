const PIP = 0.0001;
const AXIS = 76;
const BARS = 240;
const ENTRY = 1.08528;
const BALANCE = 25000;
const PIP_VALUE = 10;
const LIMITS = { stop: [5, 50], target: [5, 60] };

const RED = '#E0352B';
const BLUE = '#0A84FF';
const GRID = '#EEF0F3';
const AMBER = '#FF9F0A';
const LABEL = '#7A7E86';

// A fixed seed, so every visitor sees the same history.
function seeded(seed) {
  let state = seed;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

function history() {
  const random = seeded(29);
  const bars = [];
  let price = 0;
  for (let index = 0; index < BARS; index += 1) {
    const path = Math.sin(index / 31 - 1.43) * 0.0034 + Math.sin(index / 11) * 0.0012 + (1 - index / BARS) * 0.0075;
    const close = price + (path - price) * 0.16 + (random() - 0.5) * 0.0016;
    const high = Math.max(price, close) + random() * 0.0006;
    const low = Math.min(price, close) - random() * 0.0006;
    bars.push({ open: price, high, low, close });
    price = close;
  }
  const shift = ENTRY - price;
  return bars.map((bar) => ({ open: bar.open + shift, high: bar.high + shift, low: bar.low + shift, close: bar.close + shift }));
}

function money(value) {
  return Math.abs(value).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function startTicket() {
  const ticket = document.querySelector('[data-ticket]');
  if (!ticket) return;
  const bars = history();
  const plot = ticket.querySelector('[data-plot]');
  const canvas = plot.querySelector('canvas');
  const levels = Object.fromEntries([...plot.querySelectorAll('[data-level]')].map((level) => [level.dataset.level, level]));
  const state = { risk: 1, stop: 20, target: 30 };
  const show = (name, text) => { for (const node of ticket.querySelectorAll(`[data-show="${name}"]`)) node.textContent = text; };
  let scale = null;

  const priceOf = (name) => (name === 'stop' ? ENTRY - state.stop * PIP : ENTRY + state.target * PIP);

  const measure = () => {
    const width = plot.clientWidth;
    const height = plot.clientHeight;
    const area = width - AXIS;
    const step = Math.min(9, Math.max(5, area / 150));
    const future = area * (width < 620 ? 0.42 : 0.3);
    const shown = bars.slice(-Math.floor((area - future) / step));
    const top = Math.max(ENTRY + (LIMITS.target[1] + 8) * PIP, ...shown.map((bar) => bar.high));
    const bottom = Math.min(ENTRY - (LIMITS.stop[1] + 8) * PIP, ...shown.map((bar) => bar.low));
    const pad = 18;
    scale = {
      width, height, area, step, shown,
      start: area - future,
      y: (price) => pad + (top - price) / (top - bottom) * (height - pad * 2),
      price: (y) => top - (y - pad) / (height - pad * 2) * (top - bottom),
    };
  };

  const draw = () => {
    const { width, height, area, step, shown, start, y } = scale;
    const ratio = window.devicePixelRatio || 1;
    if (canvas.width !== Math.round(width * ratio) || canvas.height !== Math.round(height * ratio)) {
      canvas.width = Math.round(width * ratio);
      canvas.height = Math.round(height * ratio);
    }
    const context = canvas.getContext('2d');
    context.setTransform(ratio, 0, 0, ratio, 0, 0);
    context.clearRect(0, 0, width, height);

    context.font = '500 12px "Instrument Sans", system-ui, sans-serif';
    context.textBaseline = 'middle';
    context.lineWidth = 1;
    for (let price = Math.ceil(scale.price(height) / 0.002) * 0.002; price < scale.price(0); price += 0.002) {
      const at = Math.round(y(price)) + 0.5;
      context.strokeStyle = GRID;
      context.beginPath();
      context.moveTo(0, at);
      context.lineTo(area, at);
      context.stroke();
      context.fillStyle = LABEL;
      context.fillText(price.toFixed(5), area + 10, at);
    }
    context.strokeStyle = '#E3E5E9';
    context.beginPath();
    context.moveTo(area + 0.5, 0);
    context.lineTo(area + 0.5, height);
    context.stroke();

    const stopAt = y(priceOf('stop'));
    const targetAt = y(priceOf('target'));
    const entryAt = y(ENTRY);
    context.fillStyle = 'rgba(224, 53, 43, 0.08)';
    context.fillRect(start, entryAt, area - start, stopAt - entryAt);
    context.fillStyle = 'rgba(10, 132, 255, 0.08)';
    context.fillRect(start, targetAt, area - start, entryAt - targetAt);

    const x = (index) => start - (shown.length - index) * step + step / 2;
    const body = Math.max(2.5, step * 0.6);
    shown.forEach((bar, index) => {
      const centre = Math.round(x(index)) + 0.5;
      context.strokeStyle = context.fillStyle = bar.close >= bar.open ? BLUE : RED;
      context.beginPath();
      context.moveTo(centre, y(bar.high));
      context.lineTo(centre, y(bar.low));
      context.stroke();
      const top = y(Math.max(bar.open, bar.close));
      context.fillRect(Math.round(centre - body / 2), top, Math.round(body), Math.max(1.5, y(Math.min(bar.open, bar.close)) - top));
    });

    let mean = shown[0].close;
    context.strokeStyle = AMBER;
    context.lineWidth = 1.5;
    context.beginPath();
    shown.forEach((bar, index) => {
      mean += (bar.close - mean) * (2 / 22);
      if (index === 0) context.moveTo(x(index), y(mean));
      else context.lineTo(x(index), y(mean));
    });
    context.stroke();

    const tag = (price, colour) => {
      const at = Math.round(y(price));
      context.fillStyle = colour;
      context.beginPath();
      context.roundRect(area + 3, at - 11, AXIS - 7, 22, 5);
      context.fill();
      context.fillStyle = '#fff';
      context.font = '600 12px "Instrument Sans", system-ui, sans-serif';
      context.fillText(price.toFixed(5), area + 10, at + 0.5);
    };
    tag(priceOf('target'), BLUE);
    tag(priceOf('stop'), RED);
    tag(ENTRY, '#1D1D1F');
  };

  const place = () => {
    for (const [name, level] of Object.entries(levels)) {
      const price = name === 'entry' ? ENTRY : priceOf(name);
      level.style.top = `${Math.round(scale.y(price))}px`;
      level.style.width = `${scale.area}px`;
    }
  };

  const update = () => {
    const lots = Math.max(0.01, Math.floor(BALANCE * state.risk / 100 / (state.stop * PIP_VALUE) * 100) / 100);
    const loss = lots * state.stop * PIP_VALUE;
    const gain = lots * state.target * PIP_VALUE;
    show('lots', `${lots.toFixed(2)} lots`);
    show('entryLots', lots.toFixed(2));
    show('loss', `−${money(loss)}`);
    show('gain', `+${money(gain)}`);
    show('stopMoney', `−${money(loss)}`);
    show('targetMoney', `+${money(gain)}`);
    show('stopPrice', priceOf('stop').toFixed(5));
    show('targetPrice', priceOf('target').toFixed(5));
    show('ratio', (state.target / state.stop).toFixed(1));
    for (const name of ['stop', 'target']) {
      const level = levels[name];
      level.setAttribute('aria-valuemin', LIMITS[name][0]);
      level.setAttribute('aria-valuemax', LIMITS[name][1]);
      level.setAttribute('aria-valuenow', state[name]);
      const amount = name === 'stop' ? `losing ${money(loss)} USD` : `making ${money(gain)} USD`;
      level.setAttribute('aria-valuetext', `${state[name]} pips away at ${priceOf(name).toFixed(5)}, ${amount}`);
    }
    for (const button of ticket.querySelectorAll('[data-risk]')) button.setAttribute('aria-checked', String(Number(button.dataset.risk) === state.risk));
    place();
    draw();
  };

  const setPips = (name, pips) => {
    const [least, most] = LIMITS[name];
    const next = Math.min(most, Math.max(least, Math.round(pips)));
    if (next === state[name]) return;
    state[name] = next;
    update();
  };

  for (const name of ['stop', 'target']) {
    const level = levels[name];
    const follow = (event) => {
      const price = scale.price(event.clientY - plot.getBoundingClientRect().top);
      setPips(name, name === 'stop' ? (ENTRY - price) / PIP : (price - ENTRY) / PIP);
    };
    level.addEventListener('pointerdown', (event) => {
      event.preventDefault();
      level.focus({ preventScroll: true });
      level.setPointerCapture(event.pointerId);
      level.addEventListener('pointermove', follow);
    });
    const release = () => level.removeEventListener('pointermove', follow);
    level.addEventListener('pointerup', release);
    level.addEventListener('pointercancel', release);
    level.addEventListener('keydown', (event) => {
      const away = name === 'stop' ? -1 : 1;
      const size = event.shiftKey ? 10 : 1;
      const moves = { ArrowUp: away * size, ArrowRight: away * size, ArrowDown: -away * size, ArrowLeft: -away * size, PageUp: away * 10, PageDown: -away * 10 };
      if (event.key === 'Home') setPips(name, LIMITS[name][0]);
      else if (event.key === 'End') setPips(name, LIMITS[name][1]);
      else if (event.key in moves) setPips(name, state[name] + moves[event.key]);
      else return;
      event.preventDefault();
    });
  }

  ticket.querySelector('[role="radiogroup"]').addEventListener('click', (event) => {
    const button = event.target.closest('[data-risk]');
    if (!button) return;
    state.risk = Number(button.dataset.risk);
    update();
  });

  const refresh = () => { measure(); update(); };
  new ResizeObserver(refresh).observe(plot);
  document.fonts?.ready.then(() => draw());
  refresh();
}

function startTabs() {
  const list = document.querySelector('[data-tabs]');
  if (!list) return;
  const tabs = [...list.querySelectorAll('[role="tab"]')];
  const image = document.querySelector('[data-shot]');
  const caption = document.querySelector('[data-shot-caption]');
  const alts = {
    'trading.png': 'OpenTerm in Trade mode with a EURUSD chart and five open positions',
    'ai-agent.png': 'The AI Agent panel beside a EURUSD chart, with a trend line and a zone it drew',
    'trade-copier.png': 'The Trade Copier with a master account and its followers',
    'bar-replay.png': 'Backtest mode replaying a chart on a simulated account',
    'light-theme.png': 'OpenTerm in a light theme with a gold chart',
  };
  for (const tab of tabs) new Image().src = `docs/images/screenshots/${tab.dataset.image}`;

  const select = (tab) => {
    for (const other of tabs) {
      other.setAttribute('aria-selected', String(other === tab));
      other.tabIndex = other === tab ? 0 : -1;
    }
    image.src = `docs/images/screenshots/${tab.dataset.image}`;
    image.alt = alts[tab.dataset.image];
    caption.textContent = tab.dataset.caption;
  };

  list.addEventListener('click', (event) => {
    const tab = event.target.closest('[role="tab"]');
    if (tab) select(tab);
  });
  list.addEventListener('keydown', (event) => {
    const moves = { ArrowRight: 1, ArrowLeft: -1 };
    if (!(event.key in moves)) return;
    const next = tabs[(tabs.indexOf(document.activeElement) + moves[event.key] + tabs.length) % tabs.length];
    next.focus();
    select(next);
    event.preventDefault();
  });
}

function markDownload() {
  const agent = navigator.userAgent;
  const os = /Windows/.test(agent) ? 'windows' : /Mac OS X/.test(agent) && !/iPhone|iPad/.test(agent) ? 'mac' : /Linux/.test(agent) && !/Android/.test(agent) ? 'linux' : null;
  if (!os) return;
  const names = { linux: 'Linux', mac: 'macOS', windows: 'Windows' };
  document.querySelector(`[data-os="${os}"]`)?.setAttribute('data-mine', '');
  const button = document.querySelector('[data-download]');
  if (button) button.textContent = `Download for ${names[os]}`;
}

startTicket();
startTabs();
markDownload();
