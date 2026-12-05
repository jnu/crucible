/**
 * Autofill solver benchmark.
 *
 * Runs the gridiron autofill solver against a fixed set of grids using the
 * production `broda` word list, and prints time / search-effort stats.
 *
 * Usage:
 *   npm run bench:solver -- [--timeout 30] [--filter 15x15] [--json out.json]
 */
import * as fs from 'fs';
import * as path from 'path';

import {WordBank} from '../src/lib/readcross/WordBank';
import {fill} from '../src/lib/gridiron/autofill';
import {resetQueryCache} from '../src/lib/gridiron/analyze';
import type {GridCell, IProgressStats} from '../src/lib/gridiron/types';
import {FIXTURES, Fixture} from './fixtures';

const DATA_DIR = path.resolve(__dirname, '../data/dist/broda');

/**
 * Load the packed DAWGs for the broda list, keyed by word length. Uses the
 * manifest to pick the right file for each length.
 */
const loadDawgs = () => {
  const manifest = fs
    .readdirSync(DATA_DIR)
    .filter((f) => f.startsWith('manifest.'))
    .sort()
    .pop()!;
  const src = fs.readFileSync(path.join(DATA_DIR, manifest), 'utf8');
  const dawgs: {[k: number]: string} = {};
  for (const m of src.matchAll(/(\d+): import\('\.\/([^']+)'\)/g)) {
    dawgs[+m[1]] = fs.readFileSync(path.join(DATA_DIR, m[2]), 'utf8');
  }
  return dawgs;
};

/**
 * Turn a fixture into annotated grid cells (acrossWord / downWord ids and
 * positions), mirroring what the grid reducer produces.
 */
export const buildGrid = (f: Fixture): GridCell[] => {
  const h = f.rows.length;
  const w = f.rows[0].length;
  const at = (r: number, c: number) =>
    r >= 0 && r < h && c >= 0 && c < w && f.rows[r][c] !== '#';

  const cells: GridCell[] = [];
  let nextWord = 0;
  const acrossId: number[] = [];
  const downId: number[] = [];
  for (let r = 0; r < h; r++) {
    for (let c = 0; c < w; c++) {
      const i = r * w + c;
      const ch = f.rows[r][c];
      if (ch === '#') {
        cells.push({type: 'BLOCK', value: null} as any);
        continue;
      }
      acrossId[i] = at(r, c - 1) ? acrossId[i - 1] : nextWord++;
      downId[i] = at(r - 1, c) ? downId[i - w] : nextWord++;
      let ap = 0;
      while (at(r, c - ap - 1)) ap++;
      let dp = 0;
      while (at(r - dp - 1, c)) dp++;
      if (!at(r, c - 1) && !at(r, c + 1)) {
        throw new Error(`${f.name}: unchecked cell (across) at ${r},${c}`);
      }
      if (!at(r - 1, c) && !at(r + 1, c)) {
        throw new Error(`${f.name}: unchecked cell (down) at ${r},${c}`);
      }
      cells.push({
        type: 'CONTENT',
        value: ch === '.' ? '' : ch,
        acrossWord: acrossId[i],
        downWord: downId[i],
        acrossWordPos: ap,
        downWordPos: dp,
      } as any);
    }
  }
  return cells;
};

type Result = {
  name: string;
  status: 'solved' | 'timeout' | 'unsolvable' | 'error';
  seconds: number;
  visits: number;
  backtracks: number;
  pruned: number;
  message?: string;
};

const runOne = async (
  f: Fixture,
  dawgs: {[k: number]: string},
  timeoutSec: number,
): Promise<Result> => {
  // Fresh word bank + caches so each case is measured cold.
  resetQueryCache();
  const lists = {broda: WordBank.fromPacked(dawgs)};
  const grid = buildGrid(f);

  let last: IProgressStats | null = null;
  const t0 = Date.now();
  const future = fill(
    'bench',
    grid,
    lists,
    (stats) => {
      last = stats;
      if (Date.now() - t0 > timeoutSec * 1000) {
        future.cancel();
      }
    },
    100,
  );

  const base = () => ({
    name: f.name,
    seconds: (Date.now() - t0) / 1000,
    visits: (last as IProgressStats | null)?.visits ?? 0,
    backtracks: (last as IProgressStats | null)?.backtracks ?? 0,
    pruned: (last as IProgressStats | null)?.pruned ?? 0,
  });

  try {
    const solution = await future.promise;
    verifySolution(f, solution, lists.broda);
    return {...base(), status: 'solved'};
  } catch (e) {
    const msg = (e as Error).message;
    if (/cancel/.test(msg)) return {...base(), status: 'timeout'};
    if (/no more possibilities|no solution/.test(msg)) {
      return {...base(), status: 'unsolvable'};
    }
    return {...base(), status: 'error', message: msg};
  }
};

/**
 * Sanity check: every slot in the solution is a real word and pre-filled
 * letters are preserved.
 */
const verifySolution = (f: Fixture, solution: GridCell[], wb: WordBank) => {
  const w = f.rows[0].length;
  const words = new Map<string, string>();
  solution.forEach((cell, i) => {
    if (cell.type === 'BLOCK') return;
    const given = f.rows[Math.floor(i / w)][i % w];
    if (given !== '.' && given !== cell.value) {
      throw new Error(`pre-filled cell ${i} changed`);
    }
    if (!cell.value) throw new Error(`cell ${i} left empty`);
    for (const k of ['a' + cell.acrossWord, 'd' + cell.downWord]) {
      words.set(k, (words.get(k) || '') + cell.value);
    }
  });
  for (const word of words.values()) {
    if (!wb.testSync(word)) throw new Error(`invalid word in solution: ${word}`);
  }
};

const parseArgs = () => {
  const args = process.argv.slice(2);
  const get = (flag: string) => {
    const i = args.indexOf(flag);
    return i >= 0 ? args[i + 1] : undefined;
  };
  return {
    timeout: +(get('--timeout') || 30),
    filter: get('--filter'),
    json: get('--json'),
  };
};

const main = async () => {
  const {timeout, filter, json} = parseArgs();
  const dawgs = loadDawgs();
  const fixtures = FIXTURES.filter((f) => !filter || f.name.includes(filter));

  const results: Result[] = [];
  for (const f of fixtures) {
    const r = await runOne(f, dawgs, timeout);
    results.push(r);
    console.log(
      [
        r.name.padEnd(14),
        r.status.padEnd(10),
        `${r.seconds.toFixed(2)}s`.padStart(8),
        `visits=${r.visits}`.padEnd(16),
        `backtracks=${r.backtracks}`.padEnd(18),
        r.message || '',
      ].join(' '),
    );
  }

  if (json) {
    fs.writeFileSync(json, JSON.stringify(results, null, 2));
  }
};

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
