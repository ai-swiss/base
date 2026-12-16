// The captures of the browser suite, without a browser: the screens each declared state draws (its matrix of widths,
// themes and languages, and its mode), the name of each capture, the faults of the list of states, and the manifest
// written beside the captures. test/e2e/run.mjs draws; this module says what must be drawn and holds the run to it.
//
// A capture is named <surface>-<state>-<width>-<theme>-<lang>[-focus|-zoom200].png. The surface is the one surface
// of the state's axes. The state is its id, without the surface in front (a state of the portal, the sheets or the
// panel carries its surface in its id, so that --only and the log name it plainly) and without its mode behind (a
// state of a mode ends its id with it, for the same reason). A Studio state carries no surface in its id; the index of
// checks names each state `state:<id>`.

const MANIFEST_SCHEMA = 'base.e2e-captures.v1';
export const MANIFEST_FILE = 'index.json';

// `focus`: a control of one kind reached by the keyboard and holding the focus, its ring drawn. `zoom200`: the text of
// the browser at 200 % (its default sizes doubled, as a person sets them), the layout at the width of the window.
const MODES = ['focus', 'zoom200'];

// The default text sizes of Chromium, standard and fixed, doubled: what a person who sets the text at 200 % gets.
export const TEXT_200 = { standard: 32, fixed: 26 };

/**
 * @typedef {{ width: number, theme: string, lang: string }} Combo
 * @typedef {{ widths: number[], themes: string[], langs: string[] }} Matrix
 * @typedef {{ id: string, axes: Record<string, string[]> } & Record<string, any>} State A state of test/e2e/states.mjs: its id, its axes, and the fields this module reads (mode, matrix, focus, known, draw, fixture)
 */

/** The one surface of a state, from its axes. @param {State} state */
export function surfaceOf(state) {
  const list = state.axes && state.axes.surface;
  if (!Array.isArray(list) || list.length !== 1) throw new Error(`the state ${state.id} names ${Array.isArray(list) ? list.length : 'no'} surface in its axes, where a capture needs exactly one`);
  return list[0];
}

/** The combinations of a state, in the order of the capture files. @param {State} state @param {Matrix} all */
export function combinationsOf(state, all) {
  const m = { ...all, ...(state.matrix || {}) };
  const out = [];
  for (const width of m.widths) for (const theme of m.themes) for (const lang of m.langs) out.push({ width, theme, lang });
  return out;
}

/** The part of the file name that names the state. @param {State} state */
function stemOf(state) {
  const surface = surfaceOf(state);
  let stem = state.id;
  if (surface !== 'studio' && stem.startsWith(`${surface}-`)) stem = stem.slice(surface.length + 1);
  if (state.mode && stem.endsWith(`-${state.mode}`)) stem = stem.slice(0, -state.mode.length - 1);
  return `${surface}-${stem}`;
}

/** The file of one capture. @param {State} state @param {Combo} combo */
export function captureName(state, combo) {
  const mode = state.mode ? `-${state.mode}` : '';
  return `${stemOf(state)}-${combo.width}-${combo.theme}-${combo.lang}${mode}.png`;
}

/** Every capture the states declare, in their order: { file, state, combo }. @param {State[]} states @param {Matrix} all */
export function declaredCaptures(states, all) {
  return states.flatMap((state) => combinationsOf(state, all).map((combo) => ({ file: captureName(state, combo), state, combo })));
}

// The faults of one state, one sentence each: a surface that is not one, an id that does not carry its surface or its
// mode as the names need, a mode no capture knows, a focus state that says no control, a known failure that names no
// finding, a matrix that leaves the widths, themes and languages of the suite, a state of a surface other than Studio
// with nothing that draws it.
/** @param {State} s @param {Matrix} allowed @returns {string[]} */
function faultsOfState(s, allowed) {
  const faults = [];
  let surface;
  try {
    surface = surfaceOf(s);
  } catch (err) {
    return [/** @type {Error} */ (err).message];
  }
  if (surface === 'studio') {
    if (typeof s.fixture !== 'string') faults.push('a state of Studio names its fixture');
  } else {
    if (!s.id.startsWith(`${surface}-`)) faults.push(`a state of the ${surface} begins its id with "${surface}-"`);
    if (typeof s.draw !== 'function') faults.push(`a state of the ${surface} has a draw(s, combo) that opens its page`);
  }
  if (s.mode !== undefined) faults.push(...modeFaultsOf(s));
  if (s.known !== undefined && !(s.known && s.known.finding && (s.known.widths || s.known.langs))) faults.push('a known failure names its finding and the widths or languages it holds for (known: { widths, langs, finding })');
  return [...faults, ...matrixFaults(s, allowed)];
}

/** @param {State} s @param {Matrix} all @returns {string[]} */
function matrixFaults(s, all) {
  const faults = [];
  for (const [key, values] of Object.entries(s.matrix || {})) {
    const known = /** @type {Record<string, unknown[]>} */ (all)[key];
    if (!known) faults.push(`the matrix names ${key}, which is none of ${Object.keys(all).join(', ')}`);
    else if (!Array.isArray(values) || values.length === 0 || values.some((v) => !known.includes(v))) faults.push(`its ${key} ${JSON.stringify(values)} are not some of ${JSON.stringify(known)}`);
  }
  return faults;
}

/** @param {State} s @returns {string[]} */
function modeFaultsOf(s) {
  const mode = String(s.mode);
  if (!MODES.includes(mode)) return [`the mode ${mode} is none of ${MODES.join(', ')}`];
  const faults = [];
  if (!s.id.endsWith(`-${mode}`)) faults.push(`a state of the mode ${mode} ends its id with "-${mode}"`);
  if (mode === 'focus' && !(s.focus && s.focus.kind && s.focus.selector)) faults.push('a focus state says the kind of control and its selector (focus: { kind, selector })');
  return faults;
}

// The faults of the list of states, one sentence each: those of each state, then each capture two states name alike
// (two states of one id), said once by the first capture they share. `all` is the matrix a state sweeps when it
// narrows nothing; `allowed`, the values a matrix may name, which a state may take beyond `all` (a language the sweep
// draws for a few screens only).
/** @param {State[]} states @param {Matrix} all @param {Matrix} [allowed] */
export function stateFaults(states, all, allowed = all) {
  const faults = states.flatMap((s) => faultsOfState(s, allowed).map((f) => `test/e2e/states.mjs, state ${s.id}: ${f}`));
  const seen = new Map();
  const told = new Set();
  const named = states.filter((s) => faultsOfState(s, allowed).length === 0);
  for (const { file, state } of declaredCaptures(named, all)) {
    const pair = `${seen.get(file)} ${state.id}`;
    if (seen.has(file) && !told.has(pair)) {
      faults.push(`the capture ${file} is named by two states, ${seen.get(file)} and ${state.id}`);
      told.add(pair);
    }
    seen.set(file, state.id);
  }
  return faults;
}

// The manifest of a capture run: each capture the states played declare, with its state, the check of the index that
// plays it, its axes and its combination, and every declared capture that was not drawn. `complete` holds when none
// is missing: the manifest then lists exactly the declared states times their matrices.
/** @param {State[]} played @param {Matrix} all @param {Set<string>} drawn */
export function captureManifest(played, all, drawn) {
  const declared = declaredCaptures(played, all);
  /** @param {{ file: string, state: State, combo: Combo }} c */
  const entry = ({ file, state, combo }) => ({
    file,
    state: state.id,
    check: `state:${state.id}`,
    kind: 'state',
    surface: surfaceOf(state),
    width: combo.width,
    theme: combo.theme,
    lang: combo.lang,
    mode: state.mode || null,
    axes: state.axes,
  });
  const captures = declared.filter((c) => drawn.has(c.file)).map(entry);
  const missing = declared.filter((c) => !drawn.has(c.file)).map(({ file, state }) => ({ file, state: state.id }));
  const extra = [...drawn].filter((file) => !declared.some((c) => c.file === file)).sort();
  return {
    schema: MANIFEST_SCHEMA,
    complete: missing.length === 0 && extra.length === 0,
    states: played.map((s) => s.id),
    captures,
    missing,
    extra,
  };
}
