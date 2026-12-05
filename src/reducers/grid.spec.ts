import * as chai from 'chai';
import {CellType} from '../lib/crux';
import type {Cell} from '../lib/crux';
import {updateGridContent, isValidCell} from './grid';

const {expect} = chai;

/**
 * Build grid content from a picture: `#` is a block, anything else is content.
 */
const parse = (rows: string[]) => {
  const height = rows.length;
  const width = rows[0].length;
  const content: Cell[] = rows.flatMap(row =>
    row
      .split('')
      .map(ch =>
        ch === '#'
          ? {type: CellType.Block, value: null}
          : {type: CellType.Content, value: ''},
      ),
  ) as Cell[];
  return updateGridContent(content, [], height, width).content;
};

/**
 * Render validity back as a picture: `#` block, `.` valid, `x` invalid.
 */
const validity = (rows: string[]) => {
  const width = rows[0].length;
  const content = parse(rows);
  const out: string[] = [];
  for (let r = 0; r < rows.length; r++) {
    out.push(
      content
        .slice(r * width, (r + 1) * width)
        .map(c =>
          c.type === CellType.Block ? '#' : isValidCell(c) ? '.' : 'x',
        )
        .join(''),
    );
  }
  return out;
};

describe('grid validation', () => {
  it('accepts an open grid', () => {
    expect(validity(['...', '...', '...'])).to.deep.equal([
      '...',
      '...',
      '...',
    ]);
  });

  it('accepts a grid where every cell is crossed by 3+ letter words', () => {
    const grid = ['...#', '....', '....', '#...'];
    expect(validity(grid)).to.deep.equal(grid);
  });

  it('rejects a cell not crossed in the across direction', () => {
    // Middle column cells are boxed in left and right by blocks.
    expect(validity(['#.#', '#.#', '#.#'])).to.deep.equal([
      '#x#',
      '#x#',
      '#x#',
    ]);
  });

  it('rejects a cell not crossed in the down direction', () => {
    expect(validity(['###', '...', '###'])).to.deep.equal([
      '###',
      'xxx',
      '###',
    ]);
  });

  it('rejects an uncrossed cell even when word 0 is long', () => {
    // Top row is a long across word (word 0). The bottom-left cell has no
    // across neighbor and must not borrow word 0's length.
    expect(validity(['.....', '.....', '.....', '.#...'])).to.deep.equal([
      '.....',
      '.....',
      '.....',
      'x#...',
    ]);
  });

  it('rejects words shorter than 3', () => {
    expect(validity(['..#', '..#', '###'])).to.deep.equal([
      'xx#',
      'xx#',
      '###',
    ]);
  });
});
