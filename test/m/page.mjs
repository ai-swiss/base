// The page function of src/core/m/page.mjs on hand-written facts: the blocks of 3.8 clause 4, the language of the
// governing `Views` field, the incomplete block of clause 6, pages(S) of clause 3 and the view mark.

import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { REPO_ROOT } from '../lib/harness.mjs';
import { markLine, page, pages, parsePageText } from '../../src/core/m/page.mjs';

const TEXT = parsePageText(readFileSync(join(REPO_ROOT, 'suite', 'page-text.tsv'), 'utf8'));

/** @param {string} c @returns {string} */
const digest = (c) => `sha256:${c.repeat(64)}`;

/**
 * A root with a part below, three ways of working (one a skill folder), a followed-only way of working with two other
 * names, two rules (one delivered to every way of working, one to one), and a mounted package that declares the view.
 * @param {string} language
 * @returns {Array<Array<unknown>>}
 */
function hut(language = 'en') {
  return [
    ['part', '.', null, 'Hut', '2.0. Views: pages-3.', 1, 3, digest('1'), digest('2')],
    ['part', 'kitchen', '.', 'Kitchen [main]', '', 1, 2, digest('1'), digest('2')],
    ['part', 'vendor/pkg', '.', 'Pkg', '2.0. Views: pages-3.', 1, 3, digest('1'), digest('2')],
    ['part', 'vendor/pkg/sub', 'vendor/pkg', 'Sub', '', 1, 2, digest('1'), digest('2')],
    ['field', '.', 'Views', `pages-3 ${language}`, 1],
    ['field', 'vendor/pkg', 'Views', 'pages-3 en', 1],
    ['field', 'vendor/pkg', 'Pin', digest('9'), 4],
    ['edge', '.', 'mounts', 'vendor/pkg'],
    ['file', 'AGENTS.md', 'face', 900, digest('3')],
    ['file', 'kitchen/AGENTS.md', 'face', 300, digest('3')],
    ['file', 'skills/clean/SKILL.md', 'skill', 200, digest('3')],
    ['file', 'vendor/pkg/AGENTS.md', 'face', 200, digest('3')],
    ['file', 'vendor/pkg/INDEX.md', 'view', 200, digest('3')],
    ['file', 'vendor/pkg/sub/AGENTS.md', 'face', 100, digest('3')],
    ['object', '.#knives', 'rule', '.', 'AGENTS.md', 5, 6, 'Knives are sharp', digest('4')],
    ['object', '.#wash-hands', 'rule', '.', 'AGENTS.md', 7, 8, 'Wash your hands', digest('4')],
    ['object', 'cook', 'way', '.', 'AGENTS.md', 10, 12, 'When cooking', digest('4')],
    ['object', 'serve', 'way', '.', 'AGENTS.md', 13, 15, 'When serving', digest('4')],
    ['object', 'skills/clean', 'way', '.', 'skills/clean/SKILL.md', 1, 9, 'When cleaning', digest('4')],
    ['object', 'taste', 'way', '.', 'AGENTS.md', 16, 18, 'checks the salt', digest('e')],
    ['not-offered', 'taste'],
    ['name', 'taste', 'tasting'],
    ['name', 'taste', 'degustation'],
    ['object', 'kitchen/bake', 'way', 'kitchen', 'kitchen/AGENTS.md', 3, 5, 'When baking', digest('4')],
    ['object', 'vendor/pkg#tidy', 'rule', 'vendor/pkg', 'vendor/pkg/AGENTS.md', 3, 4, 'Tidy up', digest('4')],
    ['object', 'vendor/pkg/sweep', 'way', 'vendor/pkg', 'vendor/pkg/AGENTS.md', 6, 8, 'When sweeping', digest('4')],
    ['delivered', '.#knives', 'cook'],
    ['delivered', '.#wash-hands', 'cook'],
    ['delivered', '.#wash-hands', 'serve'],
    ['delivered', '.#wash-hands', 'skills/clean'],
    ['delivered', '.#wash-hands', 'kitchen/bake'],
    ['delivered', 'vendor/pkg#tidy', 'vendor/pkg/sweep'],
    ['need', 'cook', digest('a')],
    ['need', 'serve', digest('b')],
    ['need', 'skills/clean', digest('c')],
    ['need', 'kitchen/bake', digest('d')],
    ['need', 'vendor/pkg/sweep', digest('f')],
    ['state', 'valid'],
  ];
}

const NOTE = 'This page is a list and not the work itself. Before you act, open the way of working that fits and follow its steps. '
  + 'If no line here fits the task, go up one page and look in another part.';

const ROOT_PAGE = [
  '# Hut',
  '',
  NOTE,
  '',
  '## Parts',
  '',
  '- [Kitchen \\[main\\]](kitchen/INDEX.md)',
  '- [Pkg](vendor/pkg/INDEX.md)',
  '',
  '## Ways of working',
  '',
  '- [cook](AGENTS.md#cook): When cooking (rules 2, need aaaaaaaaaaaa)',
  '- [serve](AGENTS.md#serve): When serving (rules 1, need bbbbbbbbbbbb)',
  '- [skills/clean](skills/clean/SKILL.md): When cleaning (rules 1, need cccccccccccc)',
  '',
  '## Followed only',
  '',
  '- [taste](AGENTS.md#taste): checks the salt Also: degustation; tasting. (text eeeeeeeeeeee)',
  '',
  '## Rules delivered here',
  '',
  '- Knives are sharp ([.#knives](AGENTS.md#knives)). Delivered here only to: cook.',
  '- Wash your hands ([.#wash-hands](AGENTS.md#wash-hands)). Delivered here to every way of working.',
  '',
].join('\n');

/** @type {Array<[string, () => (void | Promise<void>)]>} */
export const cases = [
  ['the root page lists its parts, ways of working, followed-only ways of working and rules, in English', () => {
    assert.equal(page('.', hut(), TEXT), ROOT_PAGE);
  }],

  ['the facts may be given as their text, one JSON array per line', () => {
    const text = hut().map((line) => JSON.stringify(line)).join('\n');
    assert.equal(page('.', `${text}\n`, TEXT), ROOT_PAGE);
  }],

  ['a part below links the rule of the root by a relative path and says it reaches every way of working', () => {
    assert.equal(page('kitchen', hut(), TEXT), [
      '# Kitchen [main]', '', NOTE, '',
      '## Ways of working', '',
      '- [kitchen/bake](AGENTS.md#bake): When baking (rules 1, need dddddddddddd)', '',
      '## Rules delivered here', '',
      '- Wash your hands ([.#wash-hands](../AGENTS.md#wash-hands)). Delivered here to every way of working.', '',
    ].join('\n'));
  }],

  ['Vues: gives the page in French, every fixed text from page-text.tsv', () => {
    const french = page('.', hut('fr'), TEXT);
    assert.match(french, /^# Hut\n\nCette page est une liste\. /);
    assert.ok(french.includes('\n## Parties\n'));
    assert.ok(french.includes('\n## Façons de travailler\n'));
    assert.ok(french.includes('- [cook](AGENTS.md#cook): When cooking (règles 2, empreinte aaaaaaaaaaaa)\n'));
    assert.ok(french.includes('- [taste](AGENTS.md#taste): checks the salt Aussi: degustation; tasting. (texte eeeeeeeeeeee)\n'));
    assert.ok(french.includes('\n## Règles en vigueur ici\n'));
    assert.ok(french.includes('Wash your hands ([.#wash-hands](AGENTS.md#wash-hands)). En vigueur ici pour chaque façon de travailler.\n'));
    assert.ok(french.includes('Knives are sharp ([.#knives](AGENTS.md#knives)). En vigueur ici seulement pour: cook.\n'));
  }],

  ['a part with a gap and an out item has the incomplete block, and the way of working the mark, in French', () => {
    const facts = hut('fr').filter((line) => !(line[0] === 'need' && line[1] === 'kitchen/bake') && !(line[0] === 'delivered' && line[2] === 'kitchen/bake'));
    facts.push(
      ['out', 'item', 'kitchen#broken', 'E220', 'kitchen/AGENTS.md:12'],
      ['out', 'item', 'notes/recipes.md#bread', 'E270', 'notes/recipes.md:3'],
      ['gap', 'kitchen/bake', 3, 'E107', 'notes/recipes.md', 'shown'],
      ['provisional', 'delivered', 'kitchen/bake', '.#wash-hands', 'inside .'],
    );
    assert.equal(page('kitchen', facts, TEXT), [
      '# Kitchen [main]', '',
      'Cette page est une liste. Avant d\'agir, ouvre la façon de travailler qui convient et suis ses étapes. '
        + 'Si aucune ligne ne convient à la tâche, remonte d\'une page et cherche dans une autre partie.', '',
      '## Incomplet', '',
      'Une partie de ce dossier n\'a pas pu être lue. Des lignes peuvent manquer dans les listes ci-dessous. '
        + 'Lis le fichier `AGENTS.md` de cette partie.', '',
      '- mis à l\'écart: kitchen#broken (E220)\n- lecture incomplète: kitchen/bake (E107 notes/recipes.md)', '',
      '## Façons de travailler', '',
      '- [kitchen/bake](AGENTS.md#bake): When baking (lecture incomplète)', '',
    ].join('\n'));
  }],

  ['a hand file at a page path has no page in pages(S), and the parent page links the face', () => {
    const facts = [...hut(), ['file', 'kitchen/INDEX.md', 'information', 40, digest('5')]];
    const written = pages(facts, TEXT);
    assert.deepEqual([...written.keys()], ['INDEX.md']);
    assert.ok(/** @type {string} */ (written.get('INDEX.md')).includes('- [Kitchen \\[main\\]](kitchen/AGENTS.md)\n'));
  }],

  ['pages(S) holds no path inside a mounted package, and links a part of the package by its view file', () => {
    const written = pages(hut(), TEXT);
    assert.deepEqual([...written.keys()], ['INDEX.md', 'kitchen/INDEX.md']);
    const withoutView = hut().filter((line) => !(line[0] === 'file' && line[1] === 'vendor/pkg/INDEX.md'));
    assert.ok(page('.', withoutView, TEXT).includes('- [Pkg](vendor/pkg/AGENTS.md)\n'));
  }],

  ['the page of a package takes every address in the package', () => {
    const body = page('vendor/pkg', hut(), TEXT);
    // A part of the package is a part of the root in the package read alone, under the package's declaration (format
    // 3.9, Pages of a package; lot V5x): with no hand file at its page path it has a page, and the link goes there.
    assert.ok(body.includes('- [Sub](sub/INDEX.md)\n'));
    assert.ok(body.includes('- [sweep](AGENTS.md#sweep): When sweeping (rules 1, need ffffffffffff)\n'));
    assert.ok(body.includes('- Tidy up ([.#tidy](AGENTS.md#tidy)). Delivered here to every way of working.\n'));
  }],

  ['pages(S) is empty when the root declares no view', () => {
    const facts = hut().filter((line) => !(line[0] === 'field' && line[1] === '.' && line[2] === 'Views'));
    assert.equal(pages(facts, TEXT).size, 0);
    assert.throws(() => page('.', facts, TEXT), /no view governs the part \./);
  }],

  ['the mark of each page holds the digest of the text after it, CR LF read as LF', () => {
    for (const [path, file] of pages(hut(), TEXT)) {
      const end = file.indexOf('\n');
      const body = file.slice(end + 1);
      const hex = createHash('sha256').update(body).digest('hex');
      assert.equal(file.slice(0, end), `<!-- BASE view pages-3 sha256:${hex} -->`, path);
      assert.equal(markLine(body.replace(/\n/g, '\r\n')), file.slice(0, end), path);
    }
  }],

  ['a page-text.tsv without a row is refused with its name', () => {
    const text = readFileSync(join(REPO_ROOT, 'suite', 'page-text.tsv'), 'utf8');
    const damaged = text.split('\n').filter((line) => !line.startsWith('also\t')).join('\n');
    assert.throws(() => parsePageText(damaged), /suite\/page-text\.tsv: rows missing \(also\)/);
  }],
];
