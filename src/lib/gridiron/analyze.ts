import type {GridCell} from '../../reducers/grid';
import type {Wordlist} from '../readcross';
import {isDefined} from '../isDefined';
import {searchAllLists} from './util';
import {LRUCache} from '../LRUCache';

const WILDCARD = '*';

const WORD_KEYS = ['acrossWord', 'downWord'] as const;

/**
 * Pluck out all the queries for every word in the puzzle.
 *
 * Uses wildcards to fill in missing letters.
 */
const extractWordQueries = (content: GridCell[]) => {
  const queries = {
    acrossWord: new Map<number, string>(),
    downWord: new Map<number, string>(),
  };

  for (const cell of content) {
    for (const key of WORD_KEYS) {
      const w = cell[key];
      if (isDefined(w)) {
        const c = cell.value || WILDCARD;
        const q = queries[key].get(w);
        queries[key].set(w, q ? q + c : c);
      }
    }
  }

  return queries;
};

/**
 * Results of a slot query: the matching words, plus a bitmask per position of
 * the letters that appear at that position in at least one matching word.
 * Bit `n` is set for the letter with char code `65 + n` (A = bit 0).
 */
type SlotData = Readonly<{
  words: string[];
  masks: Uint32Array;
}>;

const EMPTY_SLOT: SlotData = {words: [], masks: new Uint32Array(0)};

/**
 * Compute positional letter masks for a list of same-length words.
 */
const computeMasks = (words: string[], len: number) => {
  const masks = new Uint32Array(len);
  for (const w of words) {
    for (let i = 0; i < len; i++) {
      const code = w.charCodeAt(i) - 65;
      if (code >= 0 && code < 26) {
        masks[i] |= 1 << code;
      }
    }
  }
  return masks;
};

/**
 * Count set bits in a 32-bit int.
 */
export const popcount = (x: number) => {
  x = x - ((x >>> 1) & 0x55555555);
  x = (x & 0x33333333) + ((x >>> 2) & 0x33333333);
  return (((x + (x >>> 4)) & 0x0f0f0f0f) * 0x01010101) >>> 24;
};

/**
 * Wordbank query cache.
 */
const Q_CACHE = new LRUCache<SlotData, string>(1e6);

/**
 * Reset the query cache.
 */
export const resetQueryCache = () => {
  Q_CACHE.clear();
};

/**
 * Try to answer a query without searching the word lists, by filtering the
 * cached results of a "parent" query: the same pattern with one of its letters
 * replaced by a wildcard. When the solver places a letter, the slot's previous
 * pattern is exactly such a parent, so this turns a full dictionary search into
 * a filter over the (usually much smaller) previous candidate list.
 *
 * Returns undefined if no parent is cached.
 */
export const deriveFromParent = (q: string): SlotData | undefined => {
  for (let i = 0; i < q.length; i++) {
    const c = q[i];
    if (c === WILDCARD) {
      continue;
    }
    const parent = Q_CACHE.getByKey(
      q.slice(0, i) + WILDCARD + q.slice(i + 1),
    );
    if (!parent) {
      continue;
    }
    // Every parent word already matches the rest of the pattern; only the
    // letter at position i needs checking.
    const words = parent.words.filter((w) => w[i] === c);
    const data = {words, masks: computeMasks(words, q.length)};
    Q_CACHE.addByKey(q, data);
    return data;
  }
  return undefined;
};

/**
 * Examine grid and report solvability metrics for each cell.
 */
export const analyzeGrid = async (content: GridCell[], lists: Wordlist) => {
  const wordQueries = extractWordQueries(content);

  // Run all the word queries and save the returned lists
  const wordData = {
    acrossWord: new Map<number, SlotData>(),
    downWord: new Map<number, SlotData>(),
  };

  // Kick off search queries for every word in the grid, across and down.
  const p: Array<Promise<void>> = [];
  for (const key of WORD_KEYS) {
    const queries = wordQueries[key];
    for (const [id, q] of queries.entries()) {
      const cached = Q_CACHE.getByKey(q) || deriveFromParent(q);
      if (cached) {
        wordData[key].set(id, cached);
      } else {
        const promise = searchAllLists(q, lists).then((words) => {
          const data = {words, masks: computeMasks(words, q.length)};
          Q_CACHE.addByKey(q, data);
          wordData[key].set(id, data);
        });
        p.push(promise);
      }
    }
  }

  // Wait for all promises to come back.
  await Promise.all(p);

  // Return annotations for the grid based on returned metadata.
  return content.map((cell) => {
    if (cell.type === 'BLOCK') {
      return {
        acrossQuery: {
          query: null,
          results: [],
        },
        downQuery: {
          query: null,
          results: [],
        },
        acrossable: null,
        downable: null,
        heat: null,
        solvability: null,
        domain: 0,
        options: 0,
      };
    }

    const across = wordData.acrossWord.get(cell.acrossWord!) || EMPTY_SLOT;
    const down = wordData.downWord.get(cell.downWord!) || EMPTY_SLOT;
    const acrossWords = across.words;
    const downWords = down.words;
    // Letters that can go in this cell: those that appear at this position in
    // some across candidate AND in some down candidate.
    const domain =
      (across.masks[cell.acrossWordPos!] || 0) &
      (down.masks[cell.downWordPos!] || 0);
    const acrossable = acrossWords.length;
    const downable = downWords.length;

    return {
      acrossQuery: {
        query: wordQueries.acrossWord.get(cell.acrossWord!),
        results: acrossWords,
      },
      downQuery: {
        query: wordQueries.downWord.get(cell.downWord!),
        results: downWords,
      },
      acrossable: acrossable,
      downable: downable,
      heat: !cell.value ? takeTemp(acrossable, downable) : 0,
      solvability: scoreSolvability(acrossable, downable),
      domain,
      options: popcount(domain),
      valid: !!cell.value && acrossable > 0 && downable > 0,
      filled: !!cell.value,
    };
  });
};

/**
 * Compute an approximate rank of "solvability" for this cell.
 *
 * If either of the across / down words have no possibilities, the score is 0,
 * meaning the cell is not solvable.
 *
 * If both scores have some possibilities, it's given a low score. Higher
 * scores mean that both the across and down scores have many words that are
 * able to fit.
 */
const scoreSolvability = (acrossCount: number, downCount: number) => {
  // The number is arbitrary. A good heuristic is just the number of available
  // solutions (take the min of both directions).
  return Math.min(acrossCount, downCount);
};

/**
 * Come up with a rating in [0, 5] to indicate how hard this square will be
 * to fill.
 *
 * This is heuristic based on the number of viable crosses in the word list.
 *
 * A score of 5 means there are no crosses in at least one direction. At the
 * other end, 0 means there are a plethora of available words.
 */
const takeTemp = (acrossCount: number, downCount: number) => {
  const n = Math.min(downCount, acrossCount);

  if (n === 0) {
    return 5;
  } else if (n < 5) {
    return 4;
  } else if (n < 20) {
    return 3;
  } else if (n < 50) {
    return 2;
  } else if (n < 100) {
    return 1;
  }

  return 0;
};

/**
 * Type of the analysis that's returned.
 */
export type GridAnalysis = Awaited<ReturnType<typeof analyzeGrid>>;
