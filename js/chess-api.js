// chess-api.js — publiczne API Chess.com (bez klucza, obsługuje CORS).
// Adres i limit czasu: config.js → chessCom.
import { CONFIG } from './config.js';

const DRAW_RESULTS = new Set(['agreed', 'repetition', 'stalemate', 'insufficient', '50move', 'timevsinsufficient']);

async function fetchJson(url) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), CONFIG.chessCom.timeoutMs);
  try {
    const response = await fetch(url, { signal: controller.signal, headers: { Accept: 'application/json' } });
    if (response.status === 404) throw new Error('Nie znaleziono takiego gracza lub archiwum.');
    if (response.status === 429) throw new Error('Chess.com ogranicza liczbę zapytań. Spróbuj za chwilę.');
    if (!response.ok) throw new Error(`Chess.com zwrócił błąd ${response.status}.`);
    return await response.json();
  } catch (error) {
    if (error.name === 'AbortError') throw new Error('Chess.com nie odpowiada. Spróbuj ponownie.');
    if (error instanceof TypeError) throw new Error('Brak połączenia z Chess.com. Sprawdź internet lub blokady w przeglądarce.');
    if (error instanceof SyntaxError) throw new Error('Chess.com zwrócił nieczytelną odpowiedź.');
    throw error;
  } finally {
    clearTimeout(timer);
  }
}

/** Lista miesięcy z partiami, od najnowszego. */
export async function getArchives(username) {
  const name = String(username ?? '').trim().toLowerCase();
  if (!/^[a-z0-9_-]{2,40}$/.test(name)) throw new Error('Nick może zawierać litery, cyfry, „_” i „-”.');
  const data = await fetchJson(`${CONFIG.chessCom.baseUrl}/${encodeURIComponent(name)}/games/archives`);
  const archives = Array.isArray(data?.archives) ? data.archives : [];
  return archives
    .filter((url) => typeof url === 'string' && url.startsWith('https://api.chess.com/'))
    .map((url) => {
      const [year, month] = url.split('/').slice(-2);
      return { url, label: `${month}.${year}` };
    })
    .reverse();
}

export function formatTimeControl(raw) {
  const text = String(raw ?? '');
  if (text.includes('/')) {
    const days = Math.round(Number(text.split('/')[1]) / 86400);
    return `${days} d/ruch`;
  }
  const [base, increment] = text.split('+');
  const seconds = Number(base);
  if (!Number.isFinite(seconds) || seconds <= 0) return '—';
  const main = seconds >= 60 ? `${+(seconds / 60).toFixed(1)} min` : `${seconds} s`;
  return increment ? `${main} + ${increment}` : main;
}

/** Partie z jednego miesiąca (tylko klasyczne zasady), od najnowszej. */
export async function getGames(archiveUrl, username) {
  if (!String(archiveUrl).startsWith('https://api.chess.com/')) throw new Error('Nieprawidłowy adres archiwum.');
  const data = await fetchJson(archiveUrl);
  const me = String(username).trim().toLowerCase();
  const games = Array.isArray(data?.games) ? data.games : [];
  return games
    .filter((game) => game?.pgn && game.rules === 'chess' && game.white && game.black)
    .map((game) => {
      const color = String(game.black.username).toLowerCase() === me ? 'black' : 'white';
      const mine = game[color];
      const opponent = game[color === 'white' ? 'black' : 'white'];
      let outcome = 'loss';
      if (mine.result === 'win') outcome = 'win';
      else if (DRAW_RESULTS.has(mine.result)) outcome = 'draw';
      return {
        pgn: game.pgn,
        color,
        outcome,
        opponent: String(opponent.username ?? '?'),
        opponentRating: opponent.rating ?? '?',
        timeClass: String(game.time_class ?? ''),
        timeControl: formatTimeControl(game.time_control),
        date: game.end_time ? new Date(game.end_time * 1000).toLocaleDateString('pl-PL') : '',
      };
    })
    .reverse();
}
