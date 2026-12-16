#!/usr/bin/env node
// check: {"kind":"case","requires":"none","axes":{"surface":["files"],"mechanism":["recursive-parts","ways-of-working","scoped-rules","exhaustive-decision-tables","custom-metadata"]},"title":{"en":"Tests of the new reference reader (`test/test-m.mjs`): the reader of `src/core/m/`, built beside the current reader, on its own cases, the strata of the Datalog annex, the properties of strata, carried text and normalisation, and a seeded sample of the evidence that carried text never changes delivery (`test/t12/`).","fr":"Tests du nouveau lecteur de référence (`test/test-m.mjs`): le lecteur de `src/core/m/`, construit à côté du lecteur actuel, sur ses propres cas, les strates de l'annexe Datalog, les propriétés des strates, du texte transporté et de la normalisation, et un échantillon de la preuve que le texte transporté ne change jamais la livraison (`test/t12/`)."}}
// The new reader of src/core/m/, judged by its own cases before it replaces src/core/m.mjs: the Unicode tables and
// the normaliser, the header scanner, the effect facts and the tables, the page function, the strata of the Datalog
// annex, the reader itself on the folders the design named, each with the state the design computed, the property
// (carried text never changes delivery), `show`, the points where the reader was found to differ from the format text
// (readerPoints, textPoints), and the sample of the evidence for T12 (test/t12/cases.mjs).
//
//   node test/test-m.mjs              every case
//   node test/test-m.mjs header page  the cases of the named groups (the files of test/m/, and t12)

import { createSuite } from './lib/harness.mjs';
import { cases as carried } from './m/carried.mjs';
import { cases as effect } from './m/effect.mjs';
import { cases as header } from './m/header.mjs';
import { cases as harnessKeys } from './m/harness-keys.mjs';
import { cases as commentFence } from './m/comment-fence.mjs';
import { cases as effectMarks } from './m/effect-marks.mjs';
import { cases as nameFindings } from './m/name-findings.mjs';
import { cases as unicodeRanges } from './m/unicode-ranges.mjs';
import { cases as register } from './m/register.mjs';
import { cases as pageParts } from './m/page-parts.mjs';
import { cases as effectUses } from './m/effect-uses.mjs';
import { cases as systemFiles } from './m/system-files.mjs';
import { cases as headerSubset } from './m/header-subset.mjs';
import { cases as identity } from './m/identity.mjs';
import { cases as page } from './m/page.mjs';
import { cases as reader } from './m/reader.mjs';
import { cases as reservedKeys } from './m/reserved-keys.mjs';
import { cases as show } from './m/show.mjs';
import { cases as strata } from './m/strata.mjs';
import { cases as table } from './m/table.mjs';
import { cases as t12 } from './t12/cases.mjs';
import { cases as textPoints } from './m/text-points.mjs';
import { cases as readerPoints } from './m/reader-points.mjs';
import { cases as verdicts } from './m/verdicts.mjs';
import { cases as writings } from './m/writings.mjs';
import { cases as formatExamples } from './m/format-examples.mjs';

/** @typedef {Array<[string, () => (void | Promise<void>)]>} Cases */

/** @type {Record<string, Cases>} */
const GROUPS = { identity, header, effect, table, page, strata, reader, carried, show, t12, readerPoints, textPoints, reservedKeys, harnessKeys, commentFence, effectMarks, nameFindings, unicodeRanges, register, pageParts, effectUses, systemFiles, headerSubset, writings, verdicts, formatExamples };

const asked = process.argv.slice(2);
const unknown = asked.filter((name) => !(name in GROUPS));
if (unknown.length > 0) {
  console.error(`test/test-m.mjs: no group ${unknown.join(', ')}; the groups are ${Object.keys(GROUPS).join(', ')}`);
  process.exit(2);
}
const chosen = asked.length > 0 ? asked : Object.keys(GROUPS);
const all = chosen.flatMap((name) => GROUPS[name].map(([caseName, fn]) => /** @type {[string, () => (void | Promise<void>)]} */ ([`${name}: ${caseName}`, fn])));

const { test, finish } = createSuite({ summary: 'M SUMMARY', source: new URL(import.meta.url), declares: null, generated: all.length });
for (const [name, fn] of all) await test(name, fn);
finish();
