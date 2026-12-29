// ui.js — rysowanie interfejsu (bez logiki szachowej). Cały tekst z zewnątrz
// trafia do DOM przez textContent. Rozmiar wykresu: GRAPH_W / GRAPH_H.
import { CONFIG } from './config.js';
import { winPercent, formatEval } from './analyzer.js';

const $ = (id) => document.getElementById(id);
const SVG = 'http://www.w3.org/2000/svg';
const GRAPH_W = 600;
const GRAPH_H = 160;
const MARKED = new Set(['brilliant', 'inaccuracy', 'mistake', 'blunder']);
let toastTimer = null;

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function svg(tag, attributes) {
  const node = document.createElementNS(SVG, tag);
  for (const [key, value] of Object.entries(attributes)) node.setAttribute(key, value);
  return node;
}

function badge(cls) {
  const info = CONFIG.classes[cls];
  const node = el('span', `badge cls-${cls}`, info.symbol);
  node.title = info.label;
  return node;
}

export function toast(message) {
  const node = $('toast');
  node.textContent = message;
  node.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { node.hidden = true; }, 4500);
}

export function setStatus(id, message, isError = false) {
  const node = $(id);
  node.textContent = message;
  node.classList.toggle('error', isError);
}

export function selectTab(name) {
  for (const [tab, panel, key] of [['tabCom', 'panelCom', 'com'], ['tabManual', 'panelManual', 'manual']]) {
    const active = key === name;
    $(tab).classList.toggle('active', active);
    $(tab).setAttribute('aria-selected', String(active));
    $(panel).hidden = !active;
  }
}

export function renderPlayers(names, accuracy, orientation) {
  const bottom = orientation === 'white' ? 'w' : 'b';
  const top = bottom === 'w' ? 'b' : 'w';
  for (const [prefix, color] of [['top', top], ['bottom', bottom]]) {
    $(`${prefix}Name`).textContent = names[color];
    $(`${prefix}Dot`).className = `player-dot ${color === 'w' ? 'white' : 'black'}`;
    const value = accuracy?.[color];
    $(`${prefix}Acc`).textContent = value === null || value === undefined ? '' : `${value.toFixed(1)}%`;
  }
}

export function renderEval(evaluation, orientation) {
  const bar = $('evalBar');
  bar.style.setProperty('--white-share', winPercent(evaluation).toFixed(1));
  bar.classList.toggle('flipped', orientation === 'black');
  const text = formatEval(evaluation);
  $('evalLabel').textContent = evaluation ? text.replace(/^[+-](?=\d)/, '') : '';
  $('evalText').textContent = text;
}

export function renderVerdict(text, cls) {
  const node = $('moveVerdict');
  node.className = cls ? `verdict cls-${cls}` : 'verdict';
  node.replaceChildren();
  if (cls) node.append(badge(cls));
  node.append(el('span', '', text));
}

/** lines: [{ eval, san: [], depth }] */
export function renderPv(lines, fen, emptyText) {
  const node = $('pvLine');
  node.replaceChildren();
  if (!lines?.length) {
    node.textContent = emptyText;
    return;
  }
  const [, turn, , , , fullMove] = fen.split(' ');
  lines.forEach((line) => {
    let number = Number(fullMove);
    let white = turn === 'w';
    const parts = line.san.map((san, i) => {
      let prefix = '';
      if (white) prefix = `${number}. `;
      else if (i === 0) prefix = `${number}… `;
      if (!white) number += 1;
      white = !white;
      return prefix + san;
    });
    node.append(el('div', '', `${formatEval(line.eval)}  ${parts.join(' ')}  (gł. ${line.depth})`));
  });
}

export function renderMoveList(game, analysis, onSelect) {
  const list = $('moveList');
  list.replaceChildren();
  if (!game?.plies.length) return;
  const fields = game.startFen.split(' ');
  let number = Number(fields[5]) || 1;
  let row = null;
  game.plies.forEach((ply, i) => {
    if (ply.color === 'w' || !row) {
      row = el('li', 'move-row');
      row.append(el('span', 'move-number', `${number}.`));
      if (ply.color === 'b') row.append(el('span', '', '…'));
      list.append(row);
    }
    const button = el('button', 'move-btn');
    button.type = 'button';
    button.dataset.ply = String(i + 1);
    button.append(el('span', '', ply.san));
    const move = analysis?.moves[i];
    if (move) button.append(badge(move.cls));
    button.addEventListener('click', () => onSelect(i + 1));
    row.append(button);
    if (ply.color === 'b') number += 1;
  });
}

export function highlightMove(ply) {
  const list = $('moveList');
  list.querySelector('.move-btn.active')?.classList.remove('active');
  const button = list.querySelector(`[data-ply="${ply}"]`);
  if (!button) {
    list.scrollTop = 0;
    return;
  }
  button.classList.add('active');
  // Przewijamy tylko listę, nigdy całą stronę.
  const offset = button.getBoundingClientRect().top - list.getBoundingClientRect().top;
  if (offset < 0) list.scrollTop += offset;
  else if (offset + button.offsetHeight > list.clientHeight) list.scrollTop += offset + button.offsetHeight - list.clientHeight;
}

export function renderGraph(analysis, ply) {
  const graph = $('evalGraph');
  graph.replaceChildren();
  graph.append(svg('line', { x1: 0, x2: GRAPH_W, y1: GRAPH_H / 2, y2: GRAPH_H / 2, class: 'graph-mid' }));
  const count = analysis?.positions.length ?? 0;
  if (count < 2) return;
  const x = (i) => (i / (count - 1)) * GRAPH_W;
  const y = (i) => GRAPH_H - (winPercent(analysis.positions[i].eval) / 100) * GRAPH_H;
  const points = analysis.positions.map((_, i) => `L${x(i).toFixed(2)} ${y(i).toFixed(2)}`).join(' ');
  graph.prepend(svg('path', { d: `M0 ${GRAPH_H} ${points} L${GRAPH_W} ${GRAPH_H} Z`, class: 'graph-area' }));
  analysis.moves.forEach((move, i) => {
    if (MARKED.has(move.cls)) {
      graph.append(svg('path', { d: `M${x(i + 1).toFixed(2)} ${y(i + 1).toFixed(2)} h0.01`, class: `graph-mark cls-${move.cls}` }));
    }
  });
  graph.append(svg('line', { x1: x(ply), x2: x(ply), y1: 0, y2: GRAPH_H, class: 'graph-cursor' }));
}

export function renderSummary(analysis, names) {
  const hasMoves = Boolean(analysis?.moves.length);
  $('accuracyPanel').hidden = !hasMoves;
  $('summaryTable').hidden = !hasMoves;
  const body = $('summaryBody');
  body.replaceChildren();
  if (!hasMoves) return;
  for (const [color, id] of [['w', 'White'], ['b', 'Black']]) {
    const value = analysis.summary[color].accuracy;
    $(`acc${id}`).textContent = value === null ? '—' : `${value.toFixed(1)}%`;
    $(`acc${id}Name`).textContent = names[color];
  }
  for (const [cls, info] of Object.entries(CONFIG.classes)) {
    const row = el('tr');
    const label = el('td', `cls-${cls}`);
    label.append(badge(cls), document.createTextNode(` ${info.label}`));
    row.append(
      el('td', '', String(analysis.summary.w.counts[cls])),
      label,
      el('td', '', String(analysis.summary.b.counts[cls])),
    );
    body.append(row);
  }
}

export function renderProgress(done, total) {
  const visible = total > 0;
  $('progressWrap').hidden = !visible;
  const percent = visible ? Math.round((done / total) * 100) : 0;
  $('progressFill').style.width = `${percent}%`;
  let text = `${percent}% (${done}/${total})`;
  if (done === 0) text = 'Uruchamiam silnik…';
  else if (done === total) text = 'Sprawdzam wyniki…';
  $('progressText').textContent = text;
}

export function renderGames(games, onSelect) {
  const list = $('gameList');
  list.replaceChildren();
  const results = { win: 'Wygrana', loss: 'Porażka', draw: 'Remis' };
  for (const game of games) {
    const item = el('li');
    const button = el('button', 'game-item');
    button.type = 'button';
    const dot = el('span', `player-dot ${game.color}`);
    dot.title = game.color === 'white' ? 'Grałeś białymi' : 'Grałeś czarnymi';
    const info = el('span', 'opponent', `vs ${game.opponent} (${game.opponentRating})`);
    info.append(el('span', 'meta', `${game.timeClass} · ${game.timeControl} · ${game.date} · ${game.color === 'white' ? 'białe' : 'czarne'}`));
    button.append(dot, info, el('span', `result ${game.outcome}`, results[game.outcome]));
    button.addEventListener('click', () => {
      list.querySelector('.active')?.classList.remove('active');
      button.classList.add('active');
      onSelect(game);
    });
    item.append(button);
    list.append(item);
  }
}
