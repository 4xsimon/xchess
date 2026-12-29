// openings.js — mała księga debiutów. Ruch dostaje ocenę „Book”, gdy prowadzi
// do pozycji z tej listy (działa też przy transpozycji). Dopisz własne linie niżej.
import { Chess } from '../vendor/chess.js/chess.js';

const LINES = [
  ['Partia hiszpańska', 'e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O Be7 Re1 b5 Bb3 d6 c3 O-O'],
  ['Partia hiszpańska, obrona berlińska', 'e4 e5 Nf3 Nc6 Bb5 Nf6 O-O Nxe4 d4 Nd6'],
  ['Partia włoska', 'e4 e5 Nf3 Nc6 Bc4 Bc5 c3 Nf6 d3 d6 O-O O-O'],
  ['Obrona dwóch skoczków', 'e4 e5 Nf3 Nc6 Bc4 Nf6 Ng5 d5 exd5 Na5'],
  ['Partia szkocka', 'e4 e5 Nf3 Nc6 d4 exd4 Nxd4 Nf6 Nxc6 bxc6'],
  ['Partia czterech skoczków', 'e4 e5 Nf3 Nc6 Nc3 Nf6 Bb5 Bb4'],
  ['Obrona rosyjska', 'e4 e5 Nf3 Nf6 Nxe5 d6 Nf3 Nxe4 d4 d5'],
  ['Obrona Philidora', 'e4 e5 Nf3 d6 d4 exd4 Nxd4 Nf6 Nc3 Be7'],
  ['Partia wiedeńska', 'e4 e5 Nc3 Nf6 f4 d5'],
  ['Gambit królewski', 'e4 e5 f4 exf4 Nf3 g5'],
  ['Obrona sycylijska, Najdorf', 'e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6 Be3 e5'],
  ['Obrona sycylijska, smoczy', 'e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 g6 Be3 Bg7'],
  ['Obrona sycylijska, Swiesznikow', 'e4 c5 Nf3 Nc6 d4 cxd4 Nxd4 Nf6 Nc3 e5 Ndb5 d6'],
  ['Obrona sycylijska, Tajmanow', 'e4 c5 Nf3 e6 d4 cxd4 Nxd4 Nc6 Nc3 Qc7'],
  ['Obrona sycylijska, Ałapin', 'e4 c5 c3 Nf6 e5 Nd5 d4 cxd4'],
  ['Obrona sycylijska, zamknięta', 'e4 c5 Nc3 Nc6 g3 g6 Bg2 Bg7'],
  ['Obrona francuska', 'e4 e6 d4 d5 Nc3 Bb4 e5 c5 a3 Bxc3+ bxc3 Ne7'],
  ['Obrona francuska, wariant zamknięty', 'e4 e6 d4 d5 e5 c5 c3 Nc6 Nf3 Qb6'],
  ['Obrona francuska, Tarrasch', 'e4 e6 d4 d5 Nd2 Nf6 e5 Nfd7'],
  ['Obrona Caro-Kann', 'e4 c6 d4 d5 Nc3 dxe4 Nxe4 Bf5 Ng3 Bg6'],
  ['Obrona Caro-Kann, wariant zamknięty', 'e4 c6 d4 d5 e5 Bf5 Nf3 e6 Be2 c5'],
  ['Obrona skandynawska', 'e4 d5 exd5 Qxd5 Nc3 Qa5 d4 Nf6'],
  ['Obrona Pirca', 'e4 d6 d4 Nf6 Nc3 g6 f4 Bg7'],
  ['Obrona nowoczesna', 'e4 g6 d4 Bg7 Nc3 d6'],
  ['Obrona Alechina', 'e4 Nf6 e5 Nd5 d4 d6 Nf3 Bg4'],
  ['Gambit hetmański odrzucony', 'd4 d5 c4 e6 Nc3 Nf6 Bg5 Be7 e3 O-O Nf3 h6'],
  ['Gambit hetmański przyjęty', 'd4 d5 c4 dxc4 Nf3 Nf6 e3 e6 Bxc4 c5'],
  ['Obrona słowiańska', 'd4 d5 c4 c6 Nf3 Nf6 Nc3 dxc4 a4 Bf5'],
  ['System londyński', 'd4 d5 Bf4 Nf6 e3 c5 c3 Nc6 Nd2 e6'],
  ['System londyński', 'd4 Nf6 Bf4 g6 e3 Bg7 Nf3 O-O'],
  ['Obrona królewsko-indyjska', 'd4 Nf6 c4 g6 Nc3 Bg7 e4 d6 Nf3 O-O Be2 e5'],
  ['Obrona Grünfelda', 'd4 Nf6 c4 g6 Nc3 d5 cxd5 Nxd5 e4 Nxc3 bxc3 Bg7'],
  ['Obrona Nimzowitscha', 'd4 Nf6 c4 e6 Nc3 Bb4 e3 O-O'],
  ['Obrona hetmańsko-indyjska', 'd4 Nf6 c4 e6 Nf3 b6 g3 Bb7 Bg2 Be7'],
  ['Partia katalońska', 'd4 Nf6 c4 e6 g3 d5 Bg2 Be7 Nf3 O-O'],
  ['Obrona Benoni', 'd4 Nf6 c4 c5 d5 e6 Nc3 exd5 cxd5 d6'],
  ['Obrona holenderska', 'd4 f5 g3 Nf6 Bg2 e6 Nf3 Be7'],
  ['Debiut angielski', 'c4 e5 Nc3 Nf6 Nf3 Nc6 g3 d5'],
  ['Debiut angielski, symetryczny', 'c4 c5 Nf3 Nc6 Nc3 g6'],
  ['Debiut Rétiego', 'Nf3 d5 g3 Nf6 Bg2 c6 O-O Bg4'],
  ['Debiut Birda', 'f4 d5 Nf3 Nf6 e3 g6'],
];

const epd = (fen) => fen.split(' ').slice(0, 4).join(' ');
let book = null;

function buildBook() {
  const map = new Map();
  for (const [name, line] of LINES) {
    const chess = new Chess();
    for (const san of line.split(' ')) {
      chess.move(san);
      const key = epd(chess.fen());
      if (!map.has(key)) map.set(key, name);
    }
  }
  return map;
}

/** Nazwa debiutu dla pozycji albo null. */
export function bookName(fen) {
  book ??= buildBook();
  return book.get(epd(fen)) ?? null;
}
