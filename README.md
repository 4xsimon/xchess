# Hetman — darmowa analiza partii szachowych

Aplikacja działa w całości w przeglądarce, bez backendu i bez kompilacji.

## Uruchomienie lokalne
W folderze `hetman-analiza`:

    python3 -m http.server 8000        (Windows: py -m http.server 8000)

i otwórz http://localhost:8000. Dwuklik na index.html nie zadziała (moduły ES i Web Worker).

## GitHub Pages
1. Załóż publiczne repozytorium.
2. Add file → Upload files: przeciągnij ZAWARTOŚĆ folderu (index.html ma być w głównym katalogu) i zatwierdź.
3. Settings → Pages → Source: Deploy from a branch → main, /(root) → Save.
4. Po chwili strona będzie pod https://TWOJ-LOGIN.github.io/NAZWA-REPO/

## Cloudflare Pages
1. Workers & Pages → Create application → Get started → Drag and drop your files.
2. Podaj nazwę, przeciągnij rozpakowany folder hetman-analiza → Deploy site.
3. Adres: https://NAZWA.pages.dev

## Pliki i ustawienia
| Plik | Rola | Ustawienia |
|---|---|---|
| index.html | struktura strony | teksty, nazwa |
| css/style.css | motyw i układ | :root (kolory, pola planszy) |
| js/config.js | konfiguracja | głębokość, progi błędów, Accuracy |
| js/chess-api.js | API Chess.com | config → chessCom |
| js/cache.js | zapis analiz | config → cache (podbij schema po zmianie progów) |
| js/engine-worker.js | sterownik Stockfisha | config → engine |
| js/openings.js | księga debiutów | tablica LINES |
| js/analyzer.js | oceny i Accuracy | config → thresholds, brilliant |
| js/board.js | plansza i strzałka | config → arrowBrush |
| js/ui.js | wykres, listy, paski | GRAPH_W, GRAPH_H, MARKED |
| js/app.js | połączenie całości | skróty klawiszowe |

## Skróty
← → ruch, ↑ początek, ↓ koniec, F obrót planszy.

## Licencje
Kod Hetmana: GPL-3.0 (LICENSE). Stockfish.js 19 i Stockfish: GPL-3.0. Chessground: GPL-3.0-or-later.
chess.js: BSD-2-Clause. Figury cburnett: Colin M.L. Burnett.
