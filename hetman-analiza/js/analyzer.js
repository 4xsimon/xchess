// analyzer.js — wczytywanie partii, ocena pozycji, klasyfikacja ruchów, Accuracy.
// Progi błędów, Brilliant i wzory: config.js → thresholds, brilliant, winModel, accuracy.
import { Chess, DEFAULT_POSITION, validateFen } from '../vendor/chess.js/chess.js';
import { CONFIG } from './config.js';
import { bookName } from './openings.js';
import { getCached, setCached, makeSignature } from './cache.js';

const VALUES = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };
const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
export const toUci = (move) => move.from + move.to + (move.promotion ?? '');
const fromUci = (uci) => ({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });

/* ---------- Wczytywanie ---------- */

export function parsePgn(pgn) {
  const text = String(pgn ?? '').trim();
  if (!text) throw new Error('Wklej najpierw PGN.');
  const chess = new Chess();
  try {
    chess.loadPgn(text);
  } catch {
    throw new Error('Nie udało się odczytać PGN. Sprawdź zapis ruchów (notacja angielska: K, Q, R, B, N).');
  }
  const headers = chess.getHeaders();
  if (headers.Variant && !/^(standard|from position)$/i.test(headers.Variant)) {
    throw new Error(`Wariant „${headers.Variant}” nie jest obsługiwany.`);
  }
  const history = chess.history({ verbose: true });
  const startFen = history[0]?.before ?? chess.fen();
  if (!history.length && startFen === DEFAULT_POSITION) throw new Error('W PGN nie ma żadnych ruchów.');
  const plies = history.map((m) => ({
    san: m.san, uci: toUci(m), from: m.from, to: m.to, promotion: m.promotion,
    color: m.color, fenBefore: m.before, fenAfter: m.after,
  }));
  return { startFen, headers, plies };
}

export function parseFen(fen) {
  const text = String(fen ?? '').trim().replace(/\s+/g, ' ');
  const check = validateFen(text);
  if (!check.ok) throw new Error(`Nieprawidłowy FEN: ${check.error}`);
  const chess = new Chess(text);
  // Strona, która nie jest na ruchu, nie może stać w szachu.
  const waiting = chess.turn() === 'w' ? 'b' : 'w';
  const [king] = chess.findPiece({ type: 'k', color: waiting });
  if (chess.isAttacked(king, chess.turn())) throw new Error('Nieprawidłowy FEN: król może zostać zbity.');
  return { startFen: chess.fen(), headers: {}, plies: [] };
}

/* ---------- Oceny ---------- */

/** Ocena z punktu widzenia białych: { cp, mate, winner }. */
export function toWhiteEval(line, turn) {
  const sign = turn === 'w' ? 1 : -1;
  if (line.mate !== null && line.mate !== undefined) {
    const mate = line.mate * sign;
    const winner = line.mate > 0 ? turn : (turn === 'w' ? 'b' : 'w');
    return { cp: null, mate, winner };
  }
  return { cp: line.cp * sign, mate: null, winner: null };
}

/** Szansa białych na wygraną, 0–100. */
export function winPercent(evaluation) {
  if (!evaluation) return 50;
  if (evaluation.mate !== null) return evaluation.winner === 'w' ? 100 : 0;
  const cp = clamp(evaluation.cp, -CONFIG.winModel.mateCp, CONFIG.winModel.mateCp);
  return 100 / (1 + Math.exp(-CONFIG.winModel.k * cp));
}

export function formatEval(evaluation) {
  if (!evaluation) return '—';
  if (evaluation.mate !== null) {
    if (evaluation.mate === 0) return evaluation.winner === 'w' ? '1-0' : '0-1';
    return `${evaluation.mate > 0 ? '' : '-'}M${Math.abs(evaluation.mate)}`;
  }
  const pawns = evaluation.cp / 100;
  return `${pawns > 0 ? '+' : ''}${pawns.toFixed(1)}`;
}

export function pvToSan(fen, pv, limit = 10) {
  const chess = new Chess(fen);
  const out = [];
  for (const uci of pv.slice(0, limit)) {
    try { out.push(chess.move(fromUci(uci)).san); } catch { break; }
  }
  return out;
}

/** Ocena końcowa bez silnika (mat, pat itd.) albo null. */
function terminalEval(chess, isLast) {
  if (chess.isCheckmate()) return { cp: null, mate: 0, winner: chess.turn() === 'w' ? 'b' : 'w' };
  if (chess.isStalemate() || chess.isInsufficientMaterial() || (isLast && chess.isDraw())) {
    return { cp: 0, mate: null, winner: null };
  }
  return null;
}

/** Pełna ocena jednej pozycji (używana też w trybie „Co by było, gdyby?”). */
export async function evaluatePosition(engine, { chess, startFen, moves, depth, signal, isLast = true }) {
  const fen = chess.fen();
  const finished = terminalEval(chess, isLast);
  if (finished) return { eval: finished, best: null, lines: [] };

  const result = await engine.analyse({ fen: startFen, moves, depth, signal });
  if (!result.lines.length) throw new Error('Silnik nie zwrócił oceny pozycji.');
  const turn = chess.turn();
  const lines = result.lines.map((line) => ({
    eval: toWhiteEval(line, turn),
    depth: line.depth,
    san: pvToSan(fen, line.pv),
    uci: line.pv[0],
  }));
  return { eval: lines[0].eval, best: result.best, lines };
}

/* ---------- Brilliant ---------- */

/** Ile materiału może wygrać strona na ruchu wymianą na polu `square`. */
function exchangeGain(chess, square) {
  const captures = chess.moves({ verbose: true })
    .filter((m) => m.to === square && m.captured)
    .sort((a, b) => (a.piece === 'k' ? 100 : VALUES[a.piece]) - (b.piece === 'k' ? 100 : VALUES[b.piece]));
  if (!captures.length) return 0;
  const move = captures[0];
  chess.move(move);
  const promotionBonus = move.promotion ? VALUES[move.promotion] - 1 : 0;
  const gain = VALUES[move.captured] + promotionBonus - exchangeGain(chess, square);
  chess.undo();
  return Math.max(0, gain);
}

function isSacrifice(ply) {
  const before = new Chess(ply.fenBefore);
  if (before.moves().length < 2) return false;
  const move = before.move(fromUci(ply.uci));
  if (move.piece === 'p' || move.piece === 'k' || move.promotion) return false;
  const offered = exchangeGain(before, move.to) - (move.captured ? VALUES[move.captured] : 0);
  return offered >= CONFIG.brilliant.minSacrifice;
}

/* ---------- Klasyfikacja ---------- */

export function classifyMove({ ply, before, after, inBook }) {
  const side = (evaluation) => (ply.color === 'w' ? winPercent(evaluation) : 100 - winPercent(evaluation));
  const winBefore = side(before.eval);
  const winAfter = side(after.eval);
  const isBest = before.best === ply.uci || after.eval.mate === 0;
  const loss = isBest || inBook ? 0 : Math.max(0, winBefore - winAfter);
  const { thresholds: t, brilliant: b } = CONFIG;

  let cls;
  if (inBook) cls = 'book';
  else if (loss <= b.maxLoss && winAfter >= b.minWinAfter && winBefore <= b.maxWinBefore && isSacrifice(ply)) cls = 'brilliant';
  else if (isBest) cls = 'best';
  else if (loss <= t.excellent) cls = 'excellent';
  else if (loss <= t.good) cls = 'good';
  else if (loss <= t.inaccuracy) cls = 'inaccuracy';
  else if (loss <= t.mistake) cls = 'mistake';
  else cls = 'blunder';

  const { a, b: decay, c } = CONFIG.accuracy;
  const accuracy = loss === 0 ? 100 : clamp(a * Math.exp(-decay * loss) - c, 0, 100);
  const bestSan = before.best ? (pvToSan(ply.fenBefore, [before.best])[0] ?? null) : null;
  return { cls, loss, accuracy, bestSan };
}

/** Średnia z średniej arytmetycznej i harmonicznej (karze pojedyncze wpadki). */
function gameAccuracy(values) {
  if (!values.length) return null;
  const mean = values.reduce((sum, v) => sum + v, 0) / values.length;
  const harmonic = values.length / values.reduce((sum, v) => sum + 1 / Math.max(v, 1), 0);
  return (mean + harmonic) / 2;
}

function summarize(plies, moves) {
  const summary = {};
  for (const color of ['w', 'b']) {
    const own = moves.filter((_, i) => plies[i].color === color);
    const counts = Object.fromEntries(Object.keys(CONFIG.classes).map((key) => [key, 0]));
    own.forEach((m) => { counts[m.cls] += 1; });
    summary[color] = { accuracy: gameAccuracy(own.map((m) => m.accuracy)), counts };
  }
  return summary;
}

/* ---------- Cała partia ---------- */

const signatureOf = (game, depth) => makeSignature(game.startFen, game.plies.map((p) => p.uci), depth);

export const loadCachedAnalysis = (game, depth) => getCached(signatureOf(game, depth));

/** onProgress(zrobione, wszystkie). Przerwanie: AbortController → signal. */
export async function analyzeGame(game, { engine, depth, signal, onProgress }) {
  const cached = await loadCachedAnalysis(game, depth);
  if (cached) return cached;

  await engine.newGame();
  const total = game.plies.length + 1;
  const uciMoves = game.plies.map((p) => p.uci);
  const positions = new Array(total);

  // Od końca do początku: tablica transpozycji niesie wtedy wiedzę o dalszych
  // ruchach wstecz, więc płytka analiza rzadziej przeoczy kombinację.
  const chess = new Chess(game.startFen);
  for (const ply of game.plies) chess.move(fromUci(ply.uci));

  for (let i = total - 1; i >= 0; i -= 1) {
    if (signal?.aborted) throw new DOMException('Przerwano analizę.', 'AbortError');
    positions[i] = await evaluatePosition(engine, {
      chess, startFen: game.startFen, moves: uciMoves.slice(0, i), depth, signal, isLast: i === total - 1,
    });
    if (i > 0) chess.undo();
    onProgress?.(total - i, total);
  }

  // Weryfikacja sprzeczności: silnik polecał zagrany ruch, a po nim ocena wyraźnie
  // spadła. To znak, że płytka analiza coś przeoczyła — liczymy tę pozycję głębiej.
  for (let i = game.plies.length - 1; i >= 0; i -= 1) {
    const ply = game.plies[i];
    const sign = ply.color === 'w' ? 1 : -1;
    const drop = sign * (winPercent(positions[i].eval) - winPercent(positions[i + 1].eval));
    if (positions[i].best !== ply.uci || drop <= CONFIG.thresholds.good) continue;
    const at = new Chess(game.startFen);
    for (const previous of game.plies.slice(0, i)) at.move(fromUci(previous.uci));
    positions[i] = await evaluatePosition(engine, {
      chess: at, startFen: game.startFen, moves: uciMoves.slice(0, i),
      depth: depth + CONFIG.engine.verifyExtraDepth, signal, isLast: false,
    });
  }

  let inBook = game.startFen === DEFAULT_POSITION;
  let opening = null;
  const moves = game.plies.map((ply, i) => {
    const name = inBook ? bookName(ply.fenAfter) : null;
    inBook = name !== null;
    if (name) opening = name;
    return classifyMove({ ply, before: positions[i], after: positions[i + 1], inBook });
  });

  const analysis = { depth, opening, positions, moves, summary: summarize(game.plies, moves) };
  await setCached(signatureOf(game, depth), analysis);
  return analysis;
}
