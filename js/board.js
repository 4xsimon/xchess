// board.js — plansza (Chessground): ostatni ruch, strzałka SVG, ruchy w trybie „Co, gdyby?”.
// Kolor strzałki: config.js → arrowBrush. Kolory pól: css/style.css → :root.
import { Chessground } from '../vendor/chessground/chessground.min.js';
import { SQUARES } from '../vendor/chess.js/chess.js';
import { CONFIG } from './config.js';

const colorName = (turn) => (turn === 'w' ? 'white' : 'black');

export function createBoard(element, dialog, onMove) {
  let current = null; // instancja chess.js pokazywanej pozycji
  let interactive = false;

  const ground = Chessground(element, {
    coordinates: true,
    animation: { enabled: true, duration: 180 },
    movable: { free: false, color: undefined, showDests: true },
    premovable: { enabled: false },
    draggable: { enabled: true, showGhost: true },
    drawable: { enabled: true, visible: true },
    events: {},
  });

  function askPromotion() {
    return new Promise((resolve) => {
      dialog.returnValue = '';
      dialog.addEventListener('close', () => resolve(dialog.returnValue || null), { once: true });
      dialog.showModal();
    });
  }

  async function handleMove(from, to) {
    const chess = current;
    if (!interactive || !chess) return;
    const candidates = chess.moves({ verbose: true }).filter((m) => m.from === from && m.to === to);
    if (!candidates.length) return;
    let promotion;
    if (candidates[0].promotion) {
      promotion = await askPromotion();
      // Anulowano albo w międzyczasie zmieniono pozycję.
      if (current !== chess || !interactive) return;
      if (!promotion) { shownFen = null; show(last); return; }
    }
    onMove({ from, to, promotion });
  }

  let last = null;
  let shownFen = null;
  ground.set({ movable: { events: { after: handleMove } } });

  /** view: { chess, lastMove, orientation, arrow (UCI), interactive } */
  function show(view) {
    last = view;
    current = view.chess;
    interactive = view.interactive;
    const turn = colorName(view.chess.turn());
    const dests = new Map();
    if (interactive) {
      for (const square of SQUARES) {
        const targets = view.chess.moves({ square, verbose: true }).map((m) => m.to);
        if (targets.length) dests.set(square, targets);
      }
    }
    const fen = view.chess.fen();
    // Wynik silnika przychodzi z opóźnieniem — nie kasuj wtedy zaznaczonej figury.
    const changed = fen !== shownFen;
    shownFen = fen;
    ground.set({
      fen,
      orientation: view.orientation,
      turnColor: turn,
      lastMove: view.lastMove ?? undefined,
      check: view.chess.isCheck() ? turn : false,
      ...(changed ? { selected: undefined } : {}),
      movable: { color: interactive ? turn : undefined, dests },
    });
    ground.setAutoShapes(view.arrow
      ? [{ orig: view.arrow.slice(0, 2), dest: view.arrow.slice(2, 4), brush: CONFIG.arrowBrush }]
      : []);
  }

  // Przerysuj po zmianie rozmiaru (obrót telefonu, zmiana okna).
  let width = element.clientWidth;
  new ResizeObserver(() => {
    if (element.clientWidth !== width) {
      width = element.clientWidth;
      ground.redrawAll();
    }
  }).observe(element);

  return { show };
}
