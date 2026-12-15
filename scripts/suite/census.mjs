// The census of the regeneration (MIGRATION 6, "The census"; PREUVES PR03): for each vector invalid at CP5, the
// widest outcome under the unit table, read from the facts the new reader wrote; and for each family of ids, the
// units out, the things with a gap and the things sound. It replaces the crude count of the design.

/** @typedef {string[]} Fact */

/** The outcomes, from the narrowest to the widest, as the rows of the census name them. */
const OUTCOMES = [
  'becomes valid', 'partial, nothing out', 'one or more items out', 'a head line of a face out', 'a file out',
  'an entry out', 'a package out', 'the root face out', 'no BASE folder',
];
const RANK = new Map([['item', 2], ['file', 4], ['entry', 5], ['package', 6]]);

/**
 * The widest outcome of one state.
 * @param {Fact[]} facts
 * @returns {string}
 */
function outcomeOf(facts) {
  const state = facts.find((f) => f[0] === 'state') ?? ['state', 'none'];
  if (state[1] === 'valid') return OUTCOMES[0];
  if (state[1] === 'none') return state[2] === 'E232' ? OUTCOMES[8] : OUTCOMES[7];
  const heads = facts.filter((f) => f[0] === 'part').map((f) => ({ face: f[1] === '.' ? 'AGENTS.md' : `${f[1]}/AGENTS.md`, first: Number(f[5]), last: Number(f[6]) }));
  let widest = 1;
  for (const f of facts.filter((g) => g[0] === 'out')) {
    if (f[1] === 'file' && f[2] === 'AGENTS.md') return OUTCOMES[7];
    let rank = RANK.get(f[1]) ?? 1;
    const at = /^(.*):(\d+)$/s.exec(f[4]);
    if (f[1] === 'item' && at && heads.some((h) => h.face === at[1] && h.first <= Number(at[2]) && Number(at[2]) <= h.last)) rank = 3;
    widest = Math.max(widest, rank);
  }
  return OUTCOMES[widest];
}

/**
 * The things of a state (parts and ways of working), those with a gap, those out, those sound.
 * @param {Fact[]} facts
 */
function thingsOf(facts) {
  const things = new Set([...facts.filter((f) => f[0] === 'part').map((f) => f[1]), ...facts.filter((f) => f[0] === 'object' && f[2] === 'way').map((f) => f[1])]);
  const gapped = new Set(facts.filter((f) => f[0] === 'gap').map((f) => f[1]));
  const outs = facts.filter((f) => f[0] === 'out');
  const sound = [...things].filter((t) => !gapped.has(t));
  return { things: things.size, gapped: [...things].filter((t) => gapped.has(t)).length, sound: sound.length, outs: outs.length };
}

/**
 * The census of a list of regenerated vectors.
 * @param {Array<{ id: string, was: string, facts: Fact[], hasTool: boolean }>} rows `was` is the CP5 verdict
 * @returns {string} the census as text, one table per question
 */
export function census(rows) {
  const outcome = new Map(OUTCOMES.map((o) => [o, 0]));
  const verdicts = new Map();
  let everyGap = 0;
  let everyGapTool = 0;
  /** @type {Map<string, { vectors: number, outs: number, gapped: number, sound: number }>} */
  const families = new Map();
  for (const r of rows) {
    const state = (r.facts.find((f) => f[0] === 'state') ?? ['state', 'none'])[1];
    verdicts.set(`${r.was} -> ${state}`, (verdicts.get(`${r.was} -> ${state}`) ?? 0) + 1);
    const t = thingsOf(r.facts);
    const family = r.id.slice(0, r.id.indexOf(':'));
    const f = families.get(family) ?? { vectors: 0, outs: 0, gapped: 0, sound: 0 };
    families.set(family, { vectors: f.vectors + 1, outs: f.outs + t.outs, gapped: f.gapped + t.gapped, sound: f.sound + t.sound });
    if (r.was !== 'invalid') continue;
    const o = outcomeOf(r.facts);
    outcome.set(o, (outcome.get(o) ?? 0) + 1);
    if (state !== 'valid' && t.sound === 0) {
      everyGap += 1;
      if (r.hasTool) everyGapTool += 1;
    }
  }
  const invalid = rows.filter((r) => r.was === 'invalid').length;
  return [
    'Verdicts, CP5 -> 2.0',
    ...[...verdicts].sort().map(([k, n]) => `  ${k}\t${n}`),
    `Outcome of the ${invalid} vectors invalid at CP5 (the widest unit out)`,
    ...OUTCOMES.map((o) => `  ${o}\t${outcome.get(o)}`),
    `  every way of working and every part has a gap\t${everyGap}\t${(100 * everyGap / Math.max(invalid, 1)).toFixed(1)} %`,
    `    of them, vectors that hold a tool\t${everyGapTool}`,
    `  something stays sound\t${invalid - everyGap}`,
    'Per family of ids: vectors, units out, things with a gap, things sound',
    ...[...families].sort(([a], [b]) => (a < b ? -1 : 1)).map(([k, f]) => `  ${k}\t${f.vectors}\t${f.outs}\t${f.gapped}\t${f.sound}`),
  ].join('\n');
}
