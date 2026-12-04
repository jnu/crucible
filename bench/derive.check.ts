/**
 * Check that analyzeGrid's derived (filtered-from-parent) slot results match
 * a full word-list search, including order.
 */
import * as fs from 'fs';
import * as path from 'path';
import {WordBank} from '../src/lib/readcross/WordBank';
import {analyzeGrid, resetQueryCache} from '../src/lib/gridiron/analyze';
import {searchAllLists} from '../src/lib/gridiron/util';

const DATA_DIR = path.resolve(__dirname, '../data/dist/broda');
const manifest = fs.readdirSync(DATA_DIR).filter((f) => f.startsWith('manifest.')).sort().pop()!;
const dawgs: {[k: number]: string} = {};
for (const m of fs.readFileSync(path.join(DATA_DIR, manifest), 'utf8').matchAll(/(\d+): import\('\.\/([^']+)'\)/g)) {
  dawgs[+m[1]] = fs.readFileSync(path.join(DATA_DIR, m[2]), 'utf8');
}

// Single across row; each cell is its own 1-letter down slot.
const row = (pattern: string) =>
  [...pattern].map((ch, i) => ({
    type: 'CONTENT', value: ch === '*' ? '' : ch,
    acrossWord: 0, downWord: i + 1, acrossWordPos: i, downWordPos: 0,
  })) as any;

let seed = 1;
const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);

const main = async () => {
  resetQueryCache();
  const lists = {broda: WordBank.fromPacked(dawgs), banned: new WordBank(['ABATE', 'CRANES'], 1e6, true)};
  let checked = 0;
  for (let t = 0; t < 400; t++) {
    const len = 3 + Math.floor(rnd() * 8);
    const pool = await lists.broda.search('*'.repeat(len));
    const word = pool[Math.floor(rnd() * pool.length)];
    // Parent: keep ~30% of letters; child: reveal one more.
    const chars = [...word].map((c) => (rnd() < 0.3 ? c : '*'));
    const hidden = chars.map((c, i) => (c === '*' ? i : -1)).filter((i) => i >= 0);
    if (!hidden.length) continue;
    const parent = chars.join('');
    const i = hidden[Math.floor(rnd() * hidden.length)];
    const child = parent.slice(0, i) + word[i] + parent.slice(i + 1);
    await analyzeGrid(row(parent), lists);
    const derived = (await analyzeGrid(row(child), lists))[0].acrossQuery.results;
    const expected = await searchAllLists(child, lists);
    if (JSON.stringify(derived) !== JSON.stringify(expected)) {
      throw new Error(`mismatch for ${child} (parent ${parent}): ${derived.length} vs ${expected.length}`);
    }
    checked++;
  }
  console.log(`ok: ${checked} derived queries match full search`);
};
main().catch((e) => { console.error(e); process.exit(1); });
