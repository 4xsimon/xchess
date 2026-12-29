// engine-worker.js — sterownik Stockfisha. Sam silnik działa w Web Workerze
// (plik z config.js → engine.scriptPath); ten moduł rozmawia z nim po UCI.
// Wyszukiwania są kolejkowane, więc odpowiedzi nigdy się nie mieszają.
import { CONFIG } from './config.js';

function abortError() {
  return new DOMException('Przerwano analizę.', 'AbortError');
}

export class Engine {
  #worker = null;
  #ready = null;
  #listener = null;
  #fail = null;
  #queue = Promise.resolve();

  /** Uruchamia silnik (bezpieczne do wielokrotnego wywołania). */
  init() {
    if (!this.#ready) {
      this.#ready = this.#boot().catch((error) => {
        this.destroy();
        throw error;
      });
    }
    return this.#ready;
  }

  async #boot() {
    if (typeof WebAssembly !== 'object') throw new Error('Ta przeglądarka nie obsługuje WebAssembly.');
    this.#worker = new Worker(CONFIG.engine.scriptPath);
    this.#worker.onmessage = (event) => {
      if (typeof event.data !== 'string') return;
      for (const line of event.data.split('\n')) this.#listener?.(line.trim());
    };
    this.#worker.onerror = (event) => {
      event.preventDefault?.();
      const error = new Error('Silnik się zatrzymał. Sprawdź, czy pliki w vendor/stockfish są na serwerze.');
      const fail = this.#fail;
      this.destroy();
      fail?.(error);
    };
    await this.#command('uci', 'uciok');
    this.#send(`setoption name Hash value ${CONFIG.engine.hashMb}`);
    this.#send(`setoption name MultiPV value ${CONFIG.engine.multiPv}`);
    await this.#command('isready', 'readyok');
  }

  #send(text) {
    this.#worker?.postMessage(text);
  }

  /** Wysyła komendę i czeka na linię zaczynającą się od `expected`. */
  #command(text, expected) {
    return new Promise((resolve, reject) => {
      const done = (callback, value) => {
        clearTimeout(timer);
        this.#listener = null;
        this.#fail = null;
        callback(value);
      };
      const timer = setTimeout(() => done(reject, new Error('Silnik nie odpowiada.')), CONFIG.engine.initTimeoutMs);
      this.#listener = (line) => { if (line.startsWith(expected)) done(resolve); };
      this.#fail = (error) => done(reject, error);
      this.#send(text);
    });
  }

  #enqueue(task) {
    const result = this.#queue.then(task);
    this.#queue = result.catch(() => {});
    return result;
  }

  newGame() {
    return this.#enqueue(async () => {
      await this.init();
      this.#send('ucinewgame');
      await this.#command('isready', 'readyok');
    });
  }

  /**
   * Analizuje pozycję startFen + moves (historia pozwala wykryć powtórzenia).
   * Oceny w wyniku są z punktu widzenia strony na ruchu.
   */
  analyse({ fen, moves = [], depth = CONFIG.engine.defaultDepth, signal } = {}) {
    return this.#enqueue(async () => {
      if (signal?.aborted) throw abortError();
      await this.init();
      if (signal?.aborted) throw abortError();
      return this.#search(fen, moves, depth, signal);
    });
  }

  #search(fen, moves, depth, signal) {
    return new Promise((resolve, reject) => {
      const lines = new Map();
      let timer = null;
      const onAbort = () => this.#send('stop'); // czekamy na bestmove, dopiero potem odrzucamy

      const finish = (error, result) => {
        clearTimeout(timer);
        signal?.removeEventListener('abort', onAbort);
        this.#listener = null;
        this.#fail = null;
        if (error) reject(error);
        else resolve(result);
      };

      this.#fail = (error) => finish(error);
      this.#listener = (line) => {
        if (line.startsWith('info ')) {
          const info = parseInfo(line);
          if (info) lines.set(info.multipv, info);
        } else if (line.startsWith('bestmove')) {
          if (signal?.aborted) { finish(abortError()); return; }
          const best = line.split(' ')[1];
          finish(null, {
            best: best && best !== '(none)' ? best : null,
            lines: [...lines.values()].sort((a, b) => a.multipv - b.multipv),
          });
        }
      };

      timer = setTimeout(() => {
        this.destroy();
        finish(new Error('Silnik przekroczył limit czasu.'));
      }, CONFIG.engine.searchTimeoutMs);
      signal?.addEventListener('abort', onAbort, { once: true });

      const history = moves.length ? ` moves ${moves.join(' ')}` : '';
      this.#send(`position fen ${fen}${history}`);
      this.#send(`go depth ${depth}`);
    });
  }

  destroy() {
    this.#worker?.terminate();
    this.#worker = null;
    this.#ready = null;
    this.#listener = null;
    this.#fail = null;
  }
}

function parseInfo(line) {
  if (/\b(lowerbound|upperbound)\b/.test(line)) return null;
  const score = line.match(/\bscore (cp|mate) (-?\d+)/);
  const pv = line.match(/ pv (.+)$/);
  if (!score || !pv) return null;
  return {
    depth: Number(line.match(/\bdepth (\d+)/)?.[1] ?? 0),
    multipv: Number(line.match(/\bmultipv (\d+)/)?.[1] ?? 1),
    cp: score[1] === 'cp' ? Number(score[2]) : null,
    mate: score[1] === 'mate' ? Number(score[2]) : null,
    pv: pv[1].split(' '),
  };
}
