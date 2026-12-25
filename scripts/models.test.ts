import { describe, expect, it } from 'vitest';
import { creditOf, licenceRow, lostCredits, moreCredit, putCredit, putRow, signsOfCopy, usable, type Source } from './models.ts';

const balloon: Source = { name: 'The "Big" Balloon & {co}', page: 'https://sketchfab.com/3d-models/big-1', author: { name: "O'Neil" }, licence: 'CC Attribution', faces: 1000 };
const stone: Source = { name: 'Stone', page: 'https://sketchfab.com/3d-models/stone-2', author: { name: 'Museum' }, licence: 'CC0 Public Domain', faces: 500 };

describe('what may be used', () => {
  it('takes CC0, CC BY and CC BY-SA only', () => {
    for (const ok of ['CC0 Public Domain', 'CC Attribution', 'CC Attribution-ShareAlike']) expect(usable(ok), ok).toBe(true);
    for (const no of ['CC Attribution-NonCommercial', 'CC Attribution-NoDerivs', 'CC Attribution-NonCommercial-ShareAlike', 'Free Standard', 'Editorial', '']) expect(usable(no), no).toBe(false);
  });

  it('points out the words that belong to games, films and shops, and lets ordinary ones pass', () => {
    expect(signsOfCopy('T-Rex ripped from Jurassic World Evolution, JWE2')).toEqual(expect.arrayContaining(['jurassic', 'jwe2']));
    expect(signsOfCopy('Extracted model, all rights to Disney')).toEqual(['extracted', 'disney']);
    expect(signsOfCopy('A wooden rowing boat I modelled in Blender for practice. Portable stove, sonnet, wowed')).toEqual([]);
  });

  it('refuses to record any other licence', () => {
    expect(() => licenceRow('x.glb', { ...stone, licence: 'Free Standard' }, 1, '', '')).toThrow(/cannot be used/);
  });
});

describe('the records', () => {
  it('name the author unless the work is CC0, and say what was done to it', () => {
    expect(licenceRow('content/a.glb', balloon, 400, 'without its flag', 'used in Test')).toBe(
      '| `content/a.glb` | Sketchfab "The "Big" Balloon & {co}" by O\'Neil (https://sketchfab.com/3d-models/big-1); simplified from 1,000 to 400 triangles; without its flag; used in Test | CC BY 4.0 (attribution: O\'Neil) |',
    );
    expect(licenceRow('content/b.glb', stone, 500, '', '')).toMatch(/packed and optimised \| CC0 \|$/);
  });

  it('name every source of a file that is made of several, under the strictest of their licences', () => {
    const shared: Source = { ...stone, name: 'Moss', page: 'https://sketchfab.com/3d-models/moss-3', author: { name: 'Mo' }, licence: 'CC Attribution-ShareAlike' };
    const row = licenceRow('content/c.glb', [balloon, stone, shared], 700, 'laid together', '');
    for (const s of [balloon, stone, shared]) expect(row).toContain(`by ${s.author.name} (${s.page})`);
    expect(row).toContain('; parts of them, 700 triangles; laid together |');
    expect(row).toMatch(/\| CC BY-SA 4\.0 \(attribution: O'Neil, Mo\) \|$/);
    expect(() => licenceRow('x.glb', [balloon, { ...stone, licence: 'Editorial' }], 1, '', '')).toThrow(/cannot be used/);
  });

  it('go to the end of their table, and take the place of an older row for the same file', () => {
    const doc = ['# x', '### Here', '', 'Words.', '', '| File | Origin | Licence |', '|---|---|---|', '| `a` | old | CC0 |', '', '### Next', '', '| File |', '|---|', '| `z` |'].join('\n');
    const once = putRow(doc, '### Here', '| `b` | new | CC0 |');
    expect(once.split('\n').slice(7, 10)).toEqual(['| `a` | old | CC0 |', '| `b` | new | CC0 |', '']);
    expect(putRow(once, '### Here', '| `a` | newer | CC0 |').split('\n').slice(7, 10)).toEqual(['| `a` | newer | CC0 |', '| `b` | new | CC0 |', '']);
    expect(() => putRow(doc, '### Nowhere', '| `b` |')).toThrow(/no section/);
  });

  it('write a credit that is valid JSX whatever the names hold', () => {
    const p = creditOf("The Warden's Test", [balloon, stone], '');
    expect(p).toBe(
      '        <p>The Warden&rsquo;s Test: Sketchfab models &ldquo;The &quot;Big&quot; Balloon &amp; co&rdquo; by O&rsquo;Neil (sketchfab.com/3d-models/big-1), CC BY 4.0; &ldquo;Stone&rdquo; by Museum (sketchfab.com/3d-models/stone-2), CC0.</p>',
    );
    const screen = ['<div>', '        <p>Old: Sketchfab model x</p>', '        <p>Built with three.js (MIT)</p>', '</div>'].join('\n');
    const once = putCredit(screen, p);
    expect(once.split('\n')).toHaveLength(5);
    expect(putCredit(once, creditOf("The Warden's Test", [stone], 'in dots')).split('\n')[2]).toMatch(/Stone.*; in dots\.<\/p>$/);
  });

  it('adds to a paragraph written by hand without a word of it lost', () => {
    const hand = '        <p>Reef: Sketchfab models &ldquo;Pink coral&rdquo; and &ldquo;Blue coral&rdquo; by Somebody (sketchfab.com/somebody), all CC BY 4.0, simplified.</p>';
    const screen = ['a', hand, '        <p>Built with three.js'].join('\n');
    const more = moreCredit(screen, 'Reef', [stone], '');
    expect(more.startsWith(hand.slice(0, -5))).toBe(true);
    expect(more).toMatch(/simplified; &ldquo;.*Stone.*&rdquo; by .*\.<\/p>$/);
    expect(lostCredits(screen, 'Reef', more)).toEqual([]);
    // Once is enough, and a level without a paragraph gets one.
    expect(moreCredit(putCredit(screen, more), 'Reef', [stone], '')).toBe(more);
    expect(moreCredit(screen, 'Nowhere', [stone], '')).toBe(creditOf('Nowhere', [stone], ''));
    // Written anew it would lose two names.
    expect(lostCredits(screen, 'Reef', creditOf('Reef', [stone], ''))).toEqual(['&ldquo;Pink coral&rdquo;', '&ldquo;Blue coral&rdquo;']);
    expect(lostCredits(screen, 'Nowhere', '')).toEqual([]);
  });
});
