// app.js — stan aplikacji i połączenie modułów. Domyślna głębokość: config.js → engine.
import { Chess } from '../vendor/chess.js/chess.js';
import { CONFIG } from './config.js';
import { Engine } from './engine-worker.js';
import { getArchives, getGames } from './chess-api.js';
import { clearCache } from './cache.js';
import {
  parsePgn, parseFen, analyzeGame, loadCachedAnalysis, evaluatePosition, classifyMove, toUci,
} from './analyzer.js';
import { createBoard } from './board.js';
import * as ui from './ui.js';

const $ = (id) => document.getElementById(id);
const analysisEngine = new Engine(); // pełna analiza
const exploreEngine = new Engine();  // „Co, gdyby?” (nie czeka na analizę)

const state = {
  game: { startFen: new Chess().fen(), headers: {}, plies: [] },
  loaded: false,
  analysis: null,
  ply: 0,
  orientation: 'white',
  showArrow: true,
  running: null,  // AbortController trwającej analizy
  explore: null,  // { chess, evals: Map, controller, token, view }
  gameId: 0,
};

const board = createBoard($('board'), $('promotionDialog'), playExploreMove);

/* ---------- Widok ---------- */

const known = (value) => (value && value !== '?' ? value : null);

function playerNames() {
  const h = state.game.headers;
  const name = (player, elo, fallback) => (known(player) ? `${player}${known(elo) ? ` (${elo})` : ''}` : fallback);
  return { w: name(h.White, h.WhiteElo, 'Białe'), b: name(h.Black, h.BlackElo, 'Czarne') };
}

function chessAt(ply) {
  const chess = new Chess(state.game.startFen);
  for (const move of state.game.plies.slice(0, ply)) {
    chess.move({ from: move.from, to: move.to, promotion: move.promotion });
  }
  return chess;
}

const describeBest = (move) => (move.bestSan && !['best', 'book', 'brilliant'].includes(move.cls)
  ? ` Najlepszy był ${move.bestSan}.`
  : '');

function renderAccuracy() {
  const summary = state.analysis?.summary;
  ui.renderPlayers(playerNames(), summary ? { w: summary.w.accuracy, b: summary.b.accuracy } : null, state.orientation);
}

function render() {
  if (state.explore) {
    renderExplore();
    return;
  }
  const { ply, analysis, game } = state;
  const chess = chessAt(ply);
  const played = ply > 0 ? game.plies[ply - 1] : null;
  const position = analysis?.positions[ply];
  board.show({
    chess,
    orientation: state.orientation,
    lastMove: played ? [played.from, played.to] : null,
    arrow: state.showArrow ? position?.best : null,
    interactive: false,
  });
  renderAccuracy();
  ui.renderEval(position?.eval ?? null, state.orientation);
  ui.renderPv(position?.lines, chess.fen(), chess.isGameOver() ? 'Koniec partii.' : 'Linia silnika pojawi się po analizie.');
  const move = played ? analysis?.moves[ply - 1] : null;
  if (move) {
    ui.renderVerdict(`${played.san}: ${CONFIG.classes[move.cls].label}.${describeBest(move)}`, move.cls);
  } else if (played) {
    ui.renderVerdict(`Ostatni ruch: ${played.san}`);
  } else if (analysis?.opening) {
    ui.renderVerdict(`Debiut: ${analysis.opening}`);
  } else {
    ui.renderVerdict(state.loaded ? 'Pozycja początkowa.' : 'Wczytaj partię, aby zacząć.');
  }
  ui.highlightMove(ply);
  ui.renderGraph(analysis, ply);
}

function renderAll() {
  ui.renderMoveList(state.game, state.analysis, goTo);
  ui.renderSummary(state.analysis, playerNames());
  render();
}

function goTo(ply) {
  stopExplore();
  state.ply = Math.max(0, Math.min(ply, state.game.plies.length));
  render();
}

/* ---------- „Co by było, gdyby?” ---------- */

function startExplore() {
  state.explore = { chess: chessAt(state.ply), base: state.ply, evals: new Map(), controller: null, token: 0, view: null };
  $('whatIfBanner').hidden = false;
  $('btnWhatIf').setAttribute('aria-pressed', 'true');
  refreshExplore();
}

function stopExplore() {
  if (!state.explore) return;
  state.explore.controller?.abort();
  state.explore = null;
  $('whatIfBanner').hidden = true;
  $('btnWhatIf').setAttribute('aria-pressed', 'false');
}

function playExploreMove(move) {
  if (!state.explore) return;
  state.explore.chess.move(move);
  refreshExplore();
}

function undoExploreMove(all = false) {
  const { explore } = state;
  // Cofamy tylko ruchy dodane w tym trybie.
  while (explore.chess.history().length > explore.base) {
    explore.chess.undo();
    if (!all) break;
  }
  refreshExplore();
}

function renderExplore() {
  const { chess, view, base } = state.explore;
  const history = chess.history({ verbose: true });
  const lastMove = history.at(-1);
  board.show({
    chess,
    orientation: state.orientation,
    lastMove: lastMove ? [lastMove.from, lastMove.to] : null,
    arrow: state.showArrow ? view?.position.best : null,
    interactive: true,
  });
  renderAccuracy();
  ui.renderEval(view?.position.eval ?? null, state.orientation);
  ui.renderPv(view?.position.lines, chess.fen(), view ? 'Koniec partii.' : 'Liczę…');
  const added = history.length > base;
  if (!view) ui.renderVerdict('Silnik liczy…');
  else if (added && view.move) {
    ui.renderVerdict(`${lastMove.san}: ${CONFIG.classes[view.move.cls].label}.${describeBest(view.move)}`, view.move.cls);
  } else ui.renderVerdict('Zagraj dowolny ruch na planszy.');
}

async function refreshExplore() {
  const { explore } = state;
  explore.controller?.abort();
  const controller = new AbortController();
  explore.controller = controller;
  explore.token += 1;
  const { token } = explore;
  explore.view = null;
  renderExplore();
  const stale = () => state.explore !== explore || explore.token !== token;

  const history = explore.chess.history({ verbose: true });
  const startFen = state.game.startFen;
  const evaluate = async (count) => {
    const moves = history.slice(0, count).map(toUci);
    const id = moves.join(' ');
    if (!explore.evals.has(id)) {
      const chess = new Chess(startFen);
      for (const m of history.slice(0, count)) chess.move({ from: m.from, to: m.to, promotion: m.promotion });
      const result = await evaluatePosition(exploreEngine, {
        chess, startFen, moves, depth: CONFIG.engine.exploreDepth, signal: controller.signal,
      });
      explore.evals.set(id, result);
    }
    return explore.evals.get(id);
  };

  try {
    const position = await evaluate(history.length);
    let move = null;
    if (history.length > explore.base) {
      const before = await evaluate(history.length - 1);
      const m = history.at(-1);
      const ply = { uci: toUci(m), color: m.color, fenBefore: m.before };
      move = classifyMove({ ply, before, after: position, inBook: false });
    }
    if (stale()) return;
    explore.view = { position, move };
    renderExplore();
  } catch (error) {
    if (error.name === 'AbortError' || stale()) return;
    ui.renderVerdict('Silnik nie działa.');
    ui.toast(error.message);
  }
}

/* ---------- Analiza ---------- */

function setRunning(controller) {
  state.running = controller;
  $('btnAnalyze').disabled = !state.loaded || Boolean(controller);
  $('btnCancel').hidden = !controller;
  if (!controller) ui.renderProgress(0, 0);
}

function stopAnalysis() {
  state.running?.abort();
  setRunning(null);
}

function applyAnalysis(analysis) {
  state.analysis = analysis;
  renderAll();
}

async function runAnalysis() {
  if (state.running || !state.loaded) return;
  const controller = new AbortController();
  const { game } = state;
  setRunning(controller);
  ui.renderProgress(0, game.plies.length + 1);
  try {
    const analysis = await analyzeGame(game, {
      engine: analysisEngine,
      depth: Number($('depthSelect').value),
      signal: controller.signal,
      onProgress: (done, total) => {
        if (state.running === controller) ui.renderProgress(done, total);
      },
    });
    if (state.running === controller) applyAnalysis(analysis);
  } catch (error) {
    if (error.name !== 'AbortError') ui.toast(error.message);
  } finally {
    // Nowsza analiza mogła już przejąć interfejs.
    if (state.running === controller) setRunning(null);
  }
}

async function showCached() {
  const { gameId, game } = state;
  const depth = $('depthSelect').value;
  const cached = await loadCachedAnalysis(game, Number(depth));
  if (cached && gameId === state.gameId && depth === $('depthSelect').value && !state.running) {
    applyAnalysis(cached);
    ui.toast('Wczytano zapisaną analizę.');
  }
}

function loadGame(game, orientation = 'white') {
  stopAnalysis();
  stopExplore();
  state.gameId += 1;
  state.game = game;
  state.loaded = true;
  state.analysis = null;
  state.ply = 0;
  state.orientation = orientation;
  $('btnAnalyze').disabled = false;
  $('btnAnalyze').textContent = game.plies.length ? 'Analizuj partię' : 'Analizuj pozycję';
  renderAll();
  showCached();
}

/* ---------- Import ---------- */

let comRequest = 0;
let comUser = '';

async function loadMonth(url) {
  comRequest += 1;
  const request = comRequest;
  ui.renderGames([], () => {});
  ui.setStatus('comStatus', 'Pobieram partie…');
  try {
    const games = await getGames(url, comUser);
    if (request !== comRequest) return;
    ui.renderGames(games, (entry) => {
      try {
        loadGame(parsePgn(entry.pgn), entry.color);
        if (window.matchMedia('(max-width: 900px)').matches) $('playerTop').scrollIntoView({ behavior: 'smooth' });
      } catch (error) {
        ui.toast(error.message);
      }
    });
    ui.setStatus('comStatus', games.length ? `Partie: ${games.length}. Wybierz jedną.` : 'Brak partii w tym miesiącu.');
  } catch (error) {
    if (request === comRequest) ui.setStatus('comStatus', error.message, true);
  }
}

$('comForm').addEventListener('submit', async (event) => {
  event.preventDefault();
  comUser = $('comUser').value.trim();
  comRequest += 1;
  const request = comRequest;
  const select = $('comMonth');
  select.hidden = true;
  ui.renderGames([], () => {});
  ui.setStatus('comStatus', 'Szukam gracza…');
  try {
    const archives = await getArchives(comUser);
    if (request !== comRequest) return;
    if (!archives.length) {
      ui.setStatus('comStatus', 'Ten gracz nie ma zapisanych partii.');
      return;
    }
    select.replaceChildren(...archives.map((a) => new Option(a.label, a.url)));
    select.hidden = false;
    try { localStorage.setItem('hetman:user', comUser); } catch { /* storage zablokowany */ }
    await loadMonth(archives[0].url);
  } catch (error) {
    if (request === comRequest) ui.setStatus('comStatus', error.message, true);
  }
});
$('comMonth').addEventListener('change', (event) => loadMonth(event.target.value));

function loadManual(parse, text) {
  try {
    loadGame(parse(text));
    ui.setStatus('manualStatus', 'Wczytano.');
  } catch (error) {
    ui.setStatus('manualStatus', error.message, true);
  }
}
$('btnLoadPgn').addEventListener('click', () => loadManual(parsePgn, $('pgnInput').value));
$('btnLoadFen').addEventListener('click', () => loadManual(parseFen, $('fenInput').value));
$('tabCom').addEventListener('click', () => ui.selectTab('com'));
$('tabManual').addEventListener('click', () => ui.selectTab('manual'));

/* ---------- Sterowanie ---------- */

const actions = {
  start: () => (state.explore ? undoExploreMove(true) : goTo(0)),
  prev: () => (state.explore ? undoExploreMove() : goTo(state.ply - 1)),
  next: () => { if (!state.explore) goTo(state.ply + 1); },
  end: () => { if (!state.explore) goTo(state.game.plies.length); },
  flip: () => {
    state.orientation = state.orientation === 'white' ? 'black' : 'white';
    render();
  },
};
$('btnStart').addEventListener('click', actions.start);
$('btnPrev').addEventListener('click', actions.prev);
$('btnNext').addEventListener('click', actions.next);
$('btnEnd').addEventListener('click', actions.end);
$('btnFlip').addEventListener('click', actions.flip);
$('btnArrow').addEventListener('click', (event) => {
  state.showArrow = !state.showArrow;
  event.currentTarget.setAttribute('aria-pressed', String(state.showArrow));
  render();
});
$('btnWhatIf').addEventListener('click', () => {
  if (state.explore) { stopExplore(); render(); } else startExplore();
});
$('btnExitWhatIf').addEventListener('click', () => { stopExplore(); render(); });
$('btnAnalyze').addEventListener('click', runAnalysis);
$('btnCancel').addEventListener('click', stopAnalysis);
$('depthSelect').addEventListener('change', () => { if (state.loaded && !state.running) showCached(); });
$('btnClearCache').addEventListener('click', async () => {
  await clearCache();
  ui.toast('Usunięto zapisane analizy.');
});

$('evalGraph').addEventListener('click', (event) => {
  if (!state.analysis || !state.game.plies.length) return;
  const rect = event.currentTarget.getBoundingClientRect();
  goTo(Math.round(((event.clientX - rect.left) / rect.width) * state.game.plies.length));
});

document.addEventListener('keydown', (event) => {
  if (event.altKey || event.ctrlKey || event.metaKey || $('promotionDialog').open) return;
  if (event.target.closest?.('input, textarea, select')) return;
  const keys = { ArrowLeft: 'prev', ArrowRight: 'next', ArrowUp: 'start', ArrowDown: 'end', f: 'flip', F: 'flip' };
  const action = keys[event.key];
  if (!action) return;
  event.preventDefault();
  actions[action]();
});

/* ---------- Start ---------- */

for (const depth of CONFIG.engine.depthOptions) {
  $('depthSelect').append(new Option(`Głębokość ${depth}`, depth, false, depth === CONFIG.engine.defaultDepth));
}
try { $('comUser').value = localStorage.getItem('hetman:user') ?? ''; } catch { /* storage zablokowany */ }
renderAll();
