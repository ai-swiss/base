// The seeded defects of the interface suite: for each family, one change of the source of the reference program and
// the vectors of that family that must fail on the program that holds it (test/run-interface.mjs plays them on a
// copy of src/ and data/). A seed whose text no longer stands once in its file fails the run, so a seed is never
// silently void. Each vector a seed names passes on the program as it is.

/** @type {{ family: string, file: string, from: string, to: string, what: string, vectors: string[] }[]} */
export const SEEDS = [
  {
    family: 'q',
    file: 'src/core/version.mjs',
    from: 'export const ENVELOPE_FORM = 3;',
    to: 'export const ENVELOPE_FORM = 4;',
    what: 'the envelope names another version of the JSON form',
    vectors: ['q:json-form-example-I-1', 'q:claim-nine-operations'],
  },
  {
    family: 'c',
    file: 'src/core/plain.mjs',
    from: 'JSON.stringify({ previous, witness, date, tool })',
    to: 'JSON.stringify({ witness, previous, date, tool })',
    what: 'the first line of the manifest holds its members in another order',
    vectors: ['c:plain-manifest', 'c:plain-agreement-chain'],
  },
  {
    family: 'f',
    file: 'src/ops/facts.mjs',
    from: 'result: { lines },',
    to: 'result: { lines, hint: null },',
    what: 'the result of facts holds a member that Part 1 does not state',
    vectors: ['f:facts'],
  },
  {
    family: 'a',
    file: 'src/core/m/page.mjs',
    from: 'const n = (ctx.ix.deliveredTo.get(way) ?? []).length;',
    to: 'const n = (ctx.ix.deliveredTo.get(way) ?? []).length + 1;',
    what: 'every page counts one rule too many for each way of working',
    vectors: ['a:part:code:001@kitchen', 'a:part:code:045@kitchen', 'a:part:code:116@kitchen', 'a:part:p1:21@kitchen'],
  },
  {
    family: 'r',
    file: 'src/ops/find/literal.mjs',
    from: "const FIELDS = /** @type {const} */ (['title', 'when', 'text']);",
    to: "const FIELDS = /** @type {const} */ (['text', 'title', 'when']);",
    what: 'the matched entry names the field text before the title',
    // r:hut:laws-part left the list with entry 88: its rule now meets the word in its title and in its text (a field
    // line), and the laws accept either field, so the order of the fields does not show there.
    vectors: ['r:hut:deposit', 'r:hut:names-and-when', 'r:hut:prefix', 'r:lodge:tokyo-no'],
  },
  {
    family: 'x',
    file: 'src/core/run-clause.mjs',
    from: "if (eff.level === 'external' && !idempotent) return door === 'cli' ? 'witness' : 'L+witness';",
    to: "if (eff.level === 'external') return door === 'cli' ? 'witness' : 'L+witness';",
    what: 'the mark idempotent no longer waives the run witness',
    vectors: ['x:cover-idempotent', 'x:connector'],
  },
];

// The seeded defects that only the server door shows: a change of the source of the server, and the vectors that must
// fail through it (test/run-interface.mjs --door server plays them with the seeds above).
/** @type {typeof SEEDS} */
export const SERVER_SEEDS = [
  {
    family: 'q',
    file: 'src/server/tools.mjs',
    from: "return o.kind === 'repeat' ? [] : null;",
    to: 'return null;',
    what: 'the server gives an option that repeats and is not given as null, where the command line gives the empty list',
    vectors: ['q:arguments-order'],
  },
];
