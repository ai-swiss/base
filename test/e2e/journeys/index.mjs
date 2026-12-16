// The journeys the suite plays, in their order, each with its axes in the index of checks.
//
// Two kinds of names. A journey named by a word (smoke, regions, keyboard) holds one property of the page across
// screens. A journey named J02 to J21 is a guided flow, one task a person does from start to end; the number is only
// its id, which --only takes and every log prints, and refers to no document. A number no journey holds (J01, J03) is
// not given again, so that an id in an old log names one journey.
//
// The list is held against the modules of this folder before a run starts (lib/runner.mjs): a journey a module
// exports and this list leaves out, or an id two journeys or states share, fails the run.
//
// JOURNEYS play Studio, each on a server of its own with the toolbox `t`:
//   { id, title, fixture, flags (a list, or a function of the fixtures), globals(fixtures)?, timeoutMs?, run(t) }
// The toolbox gives the fixtures (`t.fixtures`), the folder of the journey (`t.folder`) and a directory of its own
// (`t.work`).
// SURFACES play the pages that are not Studio (the documentation portal, the two offline sheets, the panel of the
// co-thinker); each opens its own pages with the toolbox `s`:
//   { id, title, timeoutMs?, run(s) }

import { journey as smoke } from './smoke.mjs';
import { journey as regions } from './regions.mjs';
import { journey as frames } from './frames.mjs';
import { journey as typed } from './typed-text.mjs';
import { journey as leaveGuard } from './leave-guard.mjs';
import { journey as langMark } from './lang-mark.mjs';
import { journey as keyboard } from './keyboard.mjs';
import { journey as fields } from './fields.mjs';
import { journey as folderLists } from './folder-lists.mjs';
import { journey as references } from './references.mjs';
import { journey as tryScreen } from './try.mjs';
import { journey as page0, readonlyJourney as readonlyPage0 } from './page0.mjs';
import { journey as readonlyChange } from './readonly-change.mjs';
import { journey as rich } from './rich.mjs';
import { journey as narrow } from './narrow.mjs';
import { journey as title32 } from './title32.mjs';
import { journey as layout } from './layout.mjs';
import { themes, languages } from './themes-languages.mjs';
import { folder as axeFolder, page0 as axePage0, broken as axeBroken } from './axe.mjs';
import { journey as j02 } from './j02-repairs.mjs';
import { journey as j04 } from './j04-palette.mjs';
import { journey as j05 } from './j05-thing-edit.mjs';
import { journey as j06 } from './j06-table-row.mjs';
import { journey as j07 } from './j07-errors.mjs';
import { journey as j08 } from './j08-batch.mjs';
import { journey as j09, effect as j09effect } from './j09-try-modes.mjs';
import { journey as j10 } from './j10-docs.mjs';
import { journey as j11 } from './j11-export.mjs';
import { journey as j12 } from './j12-readonly.mjs';
import { journey as j13 } from './j13-roots.mjs';
import { journey as j14 } from './j14-runs.mjs';
import { journey as j15 } from './j15-extensions.mjs';
import { journey as j16 } from './j16-packages-dates.mjs';
import { journey as j17 } from './j17-one-filled-whole-bar.mjs';
import { journey as j18 } from './j18-menus-dialogs.mjs';
import { journey as j19 } from './j19-open-work-proposal.mjs';
import { journey as j20 } from './j20-runs-played.mjs';
import { journey as j21 } from './j21-copy-assistant.mjs';
import { journey as j22, journeyFr as j22fr } from './j22-waiting-yes.mjs';
import { journey as j23, journeyFr as j23fr } from './j23-return-to-tab.mjs';
import { journey as j24 } from './j24-waiting-readonly-export.mjs';
import { journey as j25 } from './j25-harness-setting.mjs';
import { journey as portal } from './s1-portal.mjs';
import { journey as proposition } from './s2-proposition.mjs';
import { journey as decisionSheet } from './s3-decision-sheet.mjs';
import { journey as panel } from './s4-panel.mjs';

// The journeys of the guided flows (J09 has a second server for the lock of an effect), then those that open what
// the others leave unopened. Journeys share the fixture folders: one that writes in its fixture puts the folder back
// as it was in its own `finally`, and run.mjs awaits that end, even for a journey out of time, before the next starts.
const FLOWS = [
  j02,
  j04,
  j05,
  j06,
  j07,
  j08,
  j09,
  j09effect,
  j10,
  j11,
  j12,
  j13,
  j14,
  j15,
  j16,
  j17,
  j18,
  j19,
  j20,
  j21,
  j22,
  j22fr,
  j23,
  j23fr,
  j24,
  j25,
];

// The axes of each journey in the index of checks (test/checks/axes.json), by its id. A journey with no line here, or
// a line with no journey, stops the import, so that the index can never miss one.
const AXES = {
  smoke: { mechanism: ['base-studio-workshop', 'exact-lookup'], surface: ['studio'] },
  regions: { mechanism: ['base-studio-workshop'], surface: ['studio'] },
  frames: { mechanism: ['base-studio-workshop', 'declarative-views-sandboxed-extensions'], surface: ['studio'] },
  'typed-text': { mechanism: ['base-studio-workshop', 'preview-then-write-edits', 'idempotent-witness-2pc-writes'], surface: ['studio'] },
  'leave-guard': { mechanism: ['base-studio-workshop', 'preview-then-write-edits'], surface: ['studio'] },
  'lang-mark': { mechanism: ['base-studio-workshop'], surface: ['studio'] },
  keyboard: { mechanism: ['base-studio-workshop'], surface: ['studio'] },
  fields: { mechanism: ['base-studio-workshop'], surface: ['studio'] },
  'folder-lists': { mechanism: ['base-studio-workshop', 'exact-lookup', 'custom-metadata'], surface: ['studio'] },
  references: { mechanism: ['base-studio-workshop', 'information-citable-passages'], surface: ['studio'] },
  try: { mechanism: ['base-studio-workshop', 'executable-script-tools', 'exhaustive-decision-tables', 'deterministic-delivery-walk'], surface: ['studio'] },
  page0: { mechanism: ['base-studio-workshop', 'preview-then-write-edits'], surface: ['studio'] },
  'readonly-page0': { mechanism: ['base-studio-workshop', 'idempotent-witness-2pc-writes'], surface: ['studio'] },
  'readonly-change': { mechanism: ['base-studio-workshop', 'idempotent-witness-2pc-writes'], surface: ['studio'] },
  rich: { mechanism: ['base-studio-workshop', 'declarative-views-sandboxed-extensions', 'custom-metadata'], surface: ['studio'] },
  narrow: { mechanism: ['base-studio-workshop'], surface: ['studio'] },
  title32: { mechanism: ['base-studio-workshop'], surface: ['studio'] },
  layout: { mechanism: ['base-studio-workshop'], surface: ['studio'] },
  themes: { mechanism: ['base-studio-workshop'], surface: ['studio'] },
  languages: { mechanism: ['base-studio-workshop'], surface: ['studio'] },
  'axe-folder': { mechanism: ['base-studio-workshop'], surface: ['studio'] },
  'axe-page0': { mechanism: ['base-studio-workshop'], surface: ['studio'] },
  'axe-broken': { mechanism: ['base-studio-workshop', 'recursive-parts'], surface: ['studio'] },
  J02: { mechanism: ['base-studio-workshop', 'recursive-parts', 'preview-then-write-edits', 'generated-navigation-maps'], surface: ['studio'] },
  J04: { mechanism: ['base-studio-workshop', 'exact-lookup'], surface: ['studio'] },
  J05: { mechanism: ['base-studio-workshop', 'ways-of-working', 'preview-then-write-edits'], surface: ['studio'] },
  J06: { mechanism: ['base-studio-workshop', 'exhaustive-decision-tables'], surface: ['studio'] },
  J07: { mechanism: ['base-studio-workshop', 'preview-then-write-edits', 'idempotent-witness-2pc-writes'], surface: ['studio'] },
  J08: { mechanism: ['base-studio-workshop', 'preview-then-write-edits', 'sound-incremental-verification'], surface: ['studio'] },
  J09: { mechanism: ['base-studio-workshop', 'executable-script-tools', 'deterministic-delivery-walk'], surface: ['studio'] },
  'J09-effect': { mechanism: ['base-studio-workshop', 'structured-capability-effects'], surface: ['studio'] },
  J10: { mechanism: ['base-studio-workshop', 'conversational-shaping-scaled-guide'], surface: ['studio'] },
  J11: { mechanism: ['base-studio-workshop', 'local-mcp-multi-root-server'], surface: ['studio'] },
  J12: { mechanism: ['base-studio-workshop', 'idempotent-witness-2pc-writes'], surface: ['studio'] },
  J13: { mechanism: ['base-studio-workshop', 'local-mcp-multi-root-server'], surface: ['studio'] },
  J14: { mechanism: ['base-studio-workshop', 'sandboxed-evaluation-run-store'], surface: ['studio'] },
  J15: { mechanism: ['base-studio-workshop', 'declarative-views-sandboxed-extensions'], surface: ['studio'] },
  J16: { mechanism: ['base-studio-workshop', 'pinned-external-packages', 'semantic-impact-due-dates', 'generated-navigation-maps'], surface: ['studio'] },
  J17: { mechanism: ['base-studio-workshop', 'declarative-views-sandboxed-extensions'], surface: ['studio'] },
  J18: { mechanism: ['base-studio-workshop', 'conversational-shaping-scaled-guide'], surface: ['studio'] },
  J19: { mechanism: ['base-studio-workshop', 'semantic-impact-due-dates', 'declarative-views-sandboxed-extensions'], surface: ['studio'] },
  J20: { mechanism: ['base-studio-workshop', 'sandboxed-evaluation-run-store'], surface: ['studio'] },
  J21: { mechanism: ['base-studio-workshop', 'executable-script-tools', 'recursive-parts'], surface: ['studio'] },
  J22: { mechanism: ['base-studio-workshop', 'preview-then-write-edits', 'idempotent-witness-2pc-writes', 'local-mcp-multi-root-server'], surface: ['studio'] },
  'J22-fr': { mechanism: ['base-studio-workshop', 'preview-then-write-edits', 'idempotent-witness-2pc-writes', 'local-mcp-multi-root-server'], surface: ['studio'] },
  J23: { mechanism: ['base-studio-workshop', 'preview-then-write-edits'], surface: ['studio'] },
  'J23-fr': { mechanism: ['base-studio-workshop', 'preview-then-write-edits'], surface: ['studio'] },
  J24: { mechanism: ['base-studio-workshop', 'semantic-impact-due-dates', 'idempotent-witness-2pc-writes'], surface: ['studio'] },
  J25: { mechanism: ['base-studio-workshop', 'preview-then-write-edits', 'idempotent-witness-2pc-writes'], surface: ['studio'] },
  's1-portal': { mechanism: ['conversational-shaping-scaled-guide'], surface: ['portal'] },
  's2-proposition': { mechanism: ['conversational-shaping-scaled-guide', 'information-citable-passages'], surface: ['sheet'] },
  's3-decision-sheet': { mechanism: ['conversational-shaping-scaled-guide', 'semantic-impact-due-dates'], surface: ['sheet'] },
  's4-panel': { mechanism: ['declarative-views-sandboxed-extensions', 'conversational-shaping-scaled-guide'], surface: ['panel'] },
};

// What each journey holds of data/statements.tsv, by its id; a journey with no line here holds nothing. A line with
// no journey stops the import.
/** @type {Record<string, string[]>} */
const HOLDS = {
  smoke: ['B2.K26', 'B2.K33', 'B2.S23'],
  'typed-text': ['B1.M21'],
  keyboard: ['B2.K26', 'B2.K33', 'B2.S23'],
  'folder-lists': ['B2.K09', 'B2.K26', 'B2.K33', 'B2.S23'],
  page0: ['B1.M12', 'B1.M34'],
  'readonly-page0': ['B1.M12', 'B1.M19', 'B1.M20', 'B1.M34', 'B1.M36'],
  'readonly-change': ['B1.M19', 'B1.M20', 'B1.M36'],
  rich: ['B2.S11', 'B2.S12'],
  languages: ['B2.K28', 'B2.S02'],
  'axe-folder': ['B2.K21'],
  'axe-broken': ['B2.V32'],
  J02: ['B1.M16', 'B2.P22', 'B2.V32'],
  J05: ['B1.M21'],
  J07: ['B1.M21'],
  J08: ['B1.M21', 'B2.P18'],
  'J09-effect': ['B1.K14', 'B1.K15', 'B1.K16'],
  J12: ['B1.M19', 'B1.M20', 'B1.M36'],
  J16: ['B2.P14'],
  J19: ['B1.M21'],
  J22: ['B1.M21'],
  'J22-fr': ['B1.M21'],
  's4-panel': ['B1.M21'],
};

const tagged = (list) => list.map((j) => {
  if (!AXES[j.id]) throw new Error(`test/e2e/journeys/index.mjs: the journey ${j.id} has no axes in AXES`);
  return { ...j, axes: AXES[j.id], holds: HOLDS[j.id] ?? [] };
});

export const JOURNEYS = tagged([smoke, regions, frames, typed, leaveGuard, langMark, keyboard, fields, folderLists, references, tryScreen, page0, readonlyPage0, readonlyChange, rich, narrow, title32, layout, themes, languages, axeFolder, axePage0, axeBroken, ...FLOWS]);
export const SURFACES = tagged([portal, proposition, decisionSheet, panel]);

for (const [name, table] of Object.entries({ AXES, HOLDS })) {
  const stray = Object.keys(table).filter((id) => ![...JOURNEYS, ...SURFACES].some((j) => j.id === id));
  if (stray.length > 0) throw new Error(`test/e2e/journeys/index.mjs: ${name} names ${stray.join(', ')}, which no journey has`);
}
