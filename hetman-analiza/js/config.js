// config.js — wszystkie ustawienia aplikacji w jednym miejscu.

export const CONFIG = Object.freeze({
  engine: {
    // Ścieżka względem index.html. Plik .wasm musi leżeć obok i mieć tę samą nazwę.
    scriptPath: 'vendor/stockfish/stockfish-19-lite-single.js',
    defaultDepth: 14,                 // domyślna głębokość analizy
    depthOptions: [10, 12, 14, 16, 18], // wartości w liście wyboru
    exploreDepth: 14,                 // głębokość w trybie „Co by było, gdyby?”
    verifyExtraDepth: 4,              // dodatkowa głębokość dla podejrzanych pozycji
    multiPv: 2,                       // liczba linii (druga pomaga wykryć ruchy jedyne)
    hashMb: 32,
    initTimeoutMs: 30000,
    searchTimeoutMs: 90000,
  },

  // Progi klasyfikacji: utrata szans na wygraną w punktach procentowych.
  thresholds: {
    excellent: 2,   // strata <= 2  → Excellent
    good: 5,        // strata <= 5  → Good
    inaccuracy: 10, // strata <= 10 → Inaccuracy
    mistake: 20,    // strata <= 20 → Mistake, powyżej → Blunder
  },

  // Prosta detekcja „Brilliant” (poświęcenie materiału).
  brilliant: {
    maxLoss: 2,          // ruch musi być (prawie) najlepszy
    minSacrifice: 2,     // ile punktów materiału oddaje (skoczek za piona = 2)
    minWinAfter: 45,     // po ruchu pozycja nie może być gorsza
    maxWinBefore: 95,    // w wygranej pozycji nie przyznajemy
  },

  // Model: ocena w centypionach → szansa na wygraną (krzywa jak w Lichess).
  winModel: { k: 0.00368208, mateCp: 10000 },

  // Accuracy = a * exp(-b * strata) - c
  accuracy: { a: 103.1668, b: 0.04354, c: 3.1669 },

  // Kolory ocen są w css/style.css (:root, zmienne --cls-*).
  classes: {
    brilliant:  { label: 'Brilliant', symbol: '!!' },
    book:       { label: 'Book', symbol: '📖' },
    best:       { label: 'Best', symbol: '★' },
    excellent:  { label: 'Excellent', symbol: '!' },
    good:       { label: 'Good', symbol: '✓' },
    inaccuracy: { label: 'Inaccuracy', symbol: '?!' },
    mistake:    { label: 'Mistake', symbol: '?' },
    blunder:    { label: 'Blunder', symbol: '??' },
  },

  arrowBrush: 'green', // pędzel strzałki Chessground: green, blue, red, yellow

  chessCom: { baseUrl: 'https://api.chess.com/pub/player', timeoutMs: 15000 },

  // Zmień "schema", gdy zmienisz progi lub logikę — stare analizy zostaną pominięte.
  cache: { dbName: 'hetman', store: 'analyses', lsPrefix: 'hetman:', schema: 3 },
});
