#!/usr/bin/env node
// check: {"kind":"case","requires":"none","axes":{"surface":["pages"],"mechanism":["generated-navigation-maps","post-compaction-reentry"],"language":["en","fr","de","it"]},"title":{"en":"Kernel port checks (`test/kernel-port.mjs`): the kernels against the texts of the earlier working state they are ported from, the pages variants, word budgets, the table of kernels, the cards, the START-HERE pages, withdrawn and registered calls; its self-test catches every break it seeds.","fr":"Contrôles du portage du noyau (`test/kernel-port.mjs`): les noyaux face aux textes de l'état de travail antérieur dont ils sont portés, les variantes des pages, les budgets de mots, la table des noyaux, les cartes, les pages START-HERE, les appels retirés et enregistrés; son autotest repère chaque cassure qu'il sème."}}
// The checks of the ported kernel: one kernel text per language, the `none` kernel of draft 2 spelled for 2.0,
// with a pages variant per language for a folder that declares `Views:`, and the START-HERE pages that carry them.
// Each check prints one line per finding, naming the file and what to do, and the run exits 1 on any finding.
//
// The texts it reads are those the release ships: the kernels, their table and the cards in data/, the START-HERE
// pages at the root. The kernels of draft 2 the port is made from are kept, pinned by their digests below, in
// test/oracle/draft-2/.
//
// usage: node test/kernel-port.mjs [--drafts <dir>] [--start-here <dir>] [--draft-2 <dir>] [--names <file>]
//                                  [--only port,pages,names,words,tsv,cards,start-here,withdrawn,registers,french] [--self-test]
//   --self-test plays every check on a broken copy of the texts and fails unless each check reports its break.
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { fold } from '../src/core/m/program.mjs';
import { withHarnessTable } from '../scripts/harness-table.mjs';
import { FOLDER_LINE_MAX } from '../src/server/instructions.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const SELF = 'node test/kernel-port.mjs';
const CHECKS = ['port', 'pages', 'names', 'words', 'tsv', 'cards', 'start-here', 'withdrawn', 'registers', 'french', 'server'];
const LANGS = ['en', 'fr', 'de', 'it'];

// The port: each row turns one span of the kernel of draft 2 into its 2.0 spelling. Nine rows only spell the same act
// by its 2.0 name; two change what the model is told, because the words of draft 2 describe an output or a call that
// 2.0 does not have. No other byte of the text of draft 2 changes, but for the two spans of AMENDED below.
const PORT = [
  ['`base find --rank --all` finds', '`base find` finds', 'spelling'],
  ['`base at <address> --body` gives', '`base at <address>` gives', 'spelling'],
  ['and the tables and passages these cite at one hop.', 'and the texts they follow.', 'meaning'],
  ['if `.temp/` exists, its files', 'if `.proposed/` exists, its files', 'spelling'],
  ['`base apply <file>`.', '`base change --put <path>=.proposed/<path>.txt`.', 'spelling'],
  ['`base at <way of working> --body`, or with `--instructions`', '`base at <way of working>`, or with `--brief`', 'spelling'],
  ['who typed `--effect` or `--allow-effect`', 'who typed `base allow --expect` or `base run --expect`', 'spelling'],
  ['preview with `base apply`,', 'preview with `base change`,', 'spelling'],
  ['confirm with `base apply --expect` and', 'confirm with `base keep` and', 'spelling'],
  ['under `.temp/` at the root; delete it once written.', 'under `.proposed/` at the root; delete it once written.', 'spelling'],
  ['`base data guide` lists shaping guidance: for a mistake, `correct-a-mistake`;',
    '`base -C <guide> find` searches the shaping guidance, `<guide>` being the folder that `base version` names: for a mistake, `shape/correct-a-mistake`;', 'meaning'],
];
// Two spans changed after the port, in the twelve kernels alike: a wish is not a yes, and a line written since stays
// where it is. Both change what the model is told.
const AMENDED = [
  [', agreement with a fact, a question,', ', agreement with a fact, a wish, a question,'],
  ['was written since: say so, never that you missed it.', 'was written since: say so, never that you missed it. Leave it in place.'],
];
// The texts of draft 2 the port is made from, pinned: a kernel of draft 2 that changed, or one read from the wrong
// folder, fails here.
const DRAFT_2 = [
  ['kernel.none.en.md', 'kernel.en.md', 'sha256:1859e9bfdc8a9f840c308287d92959347d6dc1612b01fc937000e7d895ed802c'],
  ['kernel.pages-3.en.md', 'kernel.pages.en.md', 'sha256:d0efdc72cf000e9927d21965f31f45883ec44b482655df7ffafa7b24cb02b78f'],
];
// The pages variant: the first sentence of paragraph 2 becomes the page sentences of the pages-3 kernel of draft 2, and
// paragraph 4 ends with one more sentence of it. Every other byte is the kernel's of the same language.
const PAGES = {
  en: {
    first: 'Before a task, and again whenever the task changes: look at the folders here, open the `AGENTS.md` of the part that fits and go down its folders to the way of working.',
    pages: 'Before a task, and again whenever the task changes: open `INDEX.md`, then the `INDEX.md` of the part that fits. A page only lists what a part holds. Open the way of working that fits and follow its steps; do not answer from a page alone. If no line of a page fits the task, go back up one page and look in another part.',
    last: ' Never edit an `INDEX.md`.',
  },
  fr: {
    first: "Avant une tâche, et de nouveau chaque fois que la tâche change: regarde les dossiers d'ici, ouvre le `AGENTS.md` de la partie qui convient et descends dans ses dossiers jusqu'à la façon de travailler.",
    pages: "Avant une tâche, et de nouveau chaque fois que la tâche change: ouvre `INDEX.md`, puis le `INDEX.md` de la partie qui convient. Une page ne fait que lister ce que contient une partie. Ouvre la façon de travailler qui convient et suis ses étapes; ne réponds pas à partir d'une page seule. Si aucune ligne d'une page ne convient à la tâche, remonte d'une page et regarde dans une autre partie.",
    last: ' Ne modifie jamais un `INDEX.md`.',
  },
  de: {
    first: 'Vor einer Aufgabe, und erneut jedes Mal, wenn die Aufgabe wechselt: schaue die Ordner hier an, öffne die `AGENTS.md` des passenden Teils und gehe seine Ordner bis zur Arbeitsweise hinunter.',
    pages: 'Vor einer Aufgabe, und erneut jedes Mal, wenn die Aufgabe wechselt: öffne `INDEX.md`, dann die `INDEX.md` des passenden Teils. Eine Seite listet nur auf, was ein Teil enthält. Öffne die passende Arbeitsweise und folge ihren Schritten; antworte nicht allein aus einer Seite. Passt keine Zeile einer Seite zur Aufgabe, gehe eine Seite hinauf und schaue in einem anderen Teil nach.',
    last: ' Bearbeite niemals eine `INDEX.md`.',
  },
  it: {
    first: "Prima di un compito, e di nuovo ogni volta che il compito cambia: guarda le cartelle qui, apri l'`AGENTS.md` della parte adatta e scendi nelle sue cartelle fino al modo di lavorare.",
    pages: "Prima di un compito, e di nuovo ogni volta che il compito cambia: apri `INDEX.md`, poi l'`INDEX.md` della parte adatta. Una pagina elenca soltanto ciò che contiene una parte. Apri il modo di lavorare adatto e segui i suoi passi; non rispondere da una sola pagina. Se nessuna riga di una pagina corrisponde al compito, risali di una pagina e guarda in un'altra parte.",
    last: ' Non modificare mai un `INDEX.md`.',
  },
};
// Words of each text, counted as runs of characters between ASCII white space (POSIX `wc -w` in the C locale, GNU
// `wc -w`). `wc -w` of macOS in a UTF-8 locale counts the token "là," as two words; it occurs twice in each French
// text, so that count is two higher for French.
const WORDS = {
  'kernel.en.md': 936, 'kernel.fr.md': 1030, 'kernel.de.md': 930, 'kernel.it.md': 968,
  'kernel.pages.en.md': 972, 'kernel.pages.fr.md': 1072, 'kernel.pages.de.md': 964, 'kernel.pages.it.md': 1005,
};
/** @type {Record<string, string>} */
const START_HERE = { en: 'START-HERE.md', fr: 'START-HERE.fr.md', de: 'START-HERE.de.md', it: 'START-HERE.it.md' };
const START_HERE_MAX = 600;
// The registers of the commands and options in force: a command or an option that a shipped text names stands there
// with an empty `withdrawn-in` cell (a decision of 2.0). The product commands of the command line that the register
// of operations does not hold are those of COMMAND_OPTIONS of src/ops/table.mjs.
const OPERATIONS = 'suite-interface/operations.tsv';
const OPTIONS = 'suite-interface/options.tsv';
const COMMANDS_OF_THE_PRODUCT = ['serve', 'version'];
// The other shipped pages whose calls of `base` are held to the registers: the README pair and the quickstart pair.
const PAGES_WITH_CALLS = ['README.md', 'README.fr.md', 'docs/quickstart.md', 'docs/fr/demarrage-rapide.md'];
// The server text, one per language, ported from the server kernel of draft 2 as the others are ported: the server
// sends a line of folder names, a blank line, then the text, and one host keeps the first 4,096 characters of that
// member, counted in UTF-16 code units. With the line of folders at its bound (src/server/instructions.mjs) the member
// stays under that count; the first paragraph stands alone in 512 characters (one host reads only those).
const SERVER_VARIANTS = LANGS.map((l) => `kernel.server.${l}.md`);
const HOST_KEEPS = 4096;
const SERVER_MAX = HOST_KEEPS - FOLDER_LINE_MAX - '\n\n'.length - 1;
const SERVER_ON = SERVER_VARIANTS.every((f) => existsSync(join(ROOT, 'data', f)));
const SERVER_FIRST_MAX = 512;
// The two sentences that a cut of the member may never take, by their words in each language: the yes waited for
// before a write, and what a refusal means. Each ends before the shortest cut measured in a host (4,096 UTF-16
// units in Claude Code), counted with the line of folders at its bound.
/** @type {Record<string, Record<string, string>>} */
const SERVER_SENTENCES = {
  en: { yes: "wait for the person's yes", refusal: 'A refusal means nothing was written' },
  fr: { yes: 'attends son oui', refusal: "Un refus veut dire que rien n'est écrit" },
  de: { yes: 'warte auf das Ja der Person', refusal: 'Eine Ablehnung bedeutet, dass nichts geschrieben wurde' },
  it: { yes: 'attendi il sì della persona', refusal: 'Un rifiuto significa che nulla è stato scritto' },
};
const VERDICTS = ['measured: pass', 'measured: fail', 'trial', 'not measured'];
const TSV_COLUMNS = ['file', 'language', 'digest', 'words', 'named line', 'harness', 'model', 'date', 'arm', 'conversations', 'scores', 'measured-on', 'verdict', 'withdrawn-in'];
// The rows withdrawn in 2.0 (program C.7), after those in force: the texts of draft 2 the start of the pre-release
// wrote into folders, each byte for byte the file of draft 2 it names.
const WITHDRAWN_TEXTS = [['kernel.pre-2.0.en.md', 'kernel.none.en.md'], ['kernel.pages.pre-2.0.en.md', 'kernel.pages-3.en.md']];
// Spellings of draft 2 that 2.0 withdrew: none may stand in a kernel, a card or a START-HERE page of 2.0.
const WITHDRAWN = ['base apply', 'apply --expect', '.temp/', 'base data', '--rank', '--all', '--body', '--instructions', '--effect', '--allow-effect', 'base impact', 'base packages', 'know-how', 'Know-how'];
// The open standards that a kernel may name, and that the list of harness names may therefore never hold.
const OPEN_STANDARDS = /^(MCP|git|Markdown|YAML)$/i;
// French wordings a review found wrong, each with its reason: none may come back in a shipped French text.
const FRENCH_WRONG = [["disent qui s'est passé", "not French: say «ce qui s'est passé d'après les lignes …»"]];
const DASH = /[\u2013\u2014]/;
const NO_BREAK_SPACE = /[\u00a0\u202f]/;
/** @type {Record<string, "drafts" | "startHere" | "draft2" | "names">} */
const VALUE_FLAGS = { '--drafts': 'drafts', '--start-here': 'startHere', '--draft-2': 'draft2', '--names': 'names' };
const USAGE = `Usage: ${SELF} [--drafts <dir>] [--start-here <dir>] [--draft-2 <dir>] [--names <file>] [--only ${CHECKS.join(',')}] [--self-test]`;

/** @param {string[]} argv */
function parseArgs(argv) {
  const opts = { drafts: 'data', startHere: '.', draft2: 'test/oracle/draft-2', names: 'data/harness-names.tsv', only: SERVER_ON ? CHECKS : CHECKS.filter((c) => c !== 'server'), selfTest: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    const v = argv[i + 1];
    if (a === '--self-test') opts.selfTest = true;
    else if (a in VALUE_FLAGS && v) opts[VALUE_FLAGS[a]] = argv[++i];
    else if (a === '--only' && v) opts.only = onlyChecks(argv[++i]);
    else throw new Error(`unknown argument ${a}. ${USAGE}`);
  }
  return opts;
}

/** @param {string} list */
function onlyChecks(list) {
  const only = list.split(',');
  const bad = only.filter((c) => !CHECKS.includes(c));
  if (bad.length) throw new Error(`unknown check ${bad.join(', ')}. The checks: ${CHECKS.join(', ')}`);
  return only;
}

/** What keeps a page from holding the generated table of harness files, or null. @param {string} page @param {string} lang */
function harnessTableProblem(page, lang) {
  try {
    return withHarnessTable(page, lang) === page ? null : 'its table of harness files is not the generated one';
  } catch (e) {
    return e instanceof Error ? e.message : String(e);
  }
}

/** @param {string} text */
const sha256 = (text) => `sha256:${createHash('sha256').update(text, 'utf8').digest('hex')}`;
/** @param {string} text */
const words = (text) => text.split(/[ \t\n\r\f\v]+/).filter((w) => w !== '').length;
/** @param {string} text @param {string} part */
const count = (text, part) => text.split(part).length - 1;
/** @param {string} text */
const tableOf = (text) => text.split('\n').filter((x) => x.startsWith('|')).join('\n');
/** The words of a START-HERE page besides the texts it carries. @param {string} page @param {string} kernel @param {string} card */
const ownWords = (page, kernel, card) => words(page) - words(kernel) - words(card) - words(tableOf(page));

/** Where two texts first differ, as a few words of each. @param {string} want @param {string} got */
function firstDifference(want, got) {
  let i = 0;
  while (i < want.length && want[i] === got[i]) i++;
  const from = Math.max(0, want.lastIndexOf(' ', i - 20));
  return `at byte ${i}: expected "${want.slice(from, i + 40)}", found "${got.slice(from, i + 40)}"`;
}

/**
 * Reads every text the checks need. A file that is missing is reported by the check that needs it.
 * @param {ReturnType<typeof parseArgs>} opts
 */
function readTexts(opts) {
  /** @type {Record<string, string | null>} */
  const t = {};
  const read = (/** @type {string} */ key, /** @type {string} */ path) => { t[key] = existsSync(join(ROOT, path)) ? readFileSync(join(ROOT, path), 'utf8') : null; };
  for (const [draft2] of DRAFT_2) read(`draft-2/${draft2}`, join(opts.draft2, draft2));
  for (const f of Object.keys(WORDS)) read(f, join(opts.drafts, f));
  for (const l of LANGS) read(`card.${l}.md`, join(opts.drafts, `card.${l}.md`));
  read('kernels.tsv', join(opts.drafts, 'kernels.tsv'));
  for (const l of LANGS) read(START_HERE[l], join(opts.startHere, START_HERE[l]));
  read('names', opts.names);
  for (const f of [OPERATIONS, OPTIONS, ...PAGES_WITH_CALLS]) read(f, f);
  for (const f of SERVER_VARIANTS) read(f, existsSync(join(ROOT, 'data', f)) ? join('data', f) : join('next/data', f));
  for (const [f] of WITHDRAWN_TEXTS) read(f, join(opts.drafts, f));
  return t;
}

/** @typedef {{ texts: Record<string, string | null>, opts: ReturnType<typeof parseArgs> }} Ctx */
/** @param {Ctx} ctx @param {string} key @param {string[]} out */
function need(ctx, key, out) {
  const v = ctx.texts[key];
  if (v === null || v === undefined) out.push(`${key}: missing, so the check cannot run; the folders read are --drafts ${ctx.opts.drafts}, --start-here ${ctx.opts.startHere}, --draft-2 ${ctx.opts.draft2} and --names ${ctx.opts.names}`);
  return v ?? null;
}

/**
 * The named line of a kernel: its language, "with pages" for the variant, the server text
 * named as such, and its word count rounded to tens, written with a space between thousands in French.
 * @param {string} file @param {number} n
 */
function namedLine(file, n) {
  const about = Math.round(n / 10) * 10;
  const pages = file.includes('.pages.');
  if (file.includes('.pre-2.0.')) return `[fixed text of the 2.0 pre-release${pages ? ' with pages' : ''}, in English, about ${about} words]`;
  const server = file.includes('.server.');
  const spaced = about < 1000 ? String(about) : `${Math.floor(about / 1000)} ${String(about % 1000).padStart(3, '0')}`;
  if (file.endsWith('.fr.md')) {
    if (server) return `[texte court que le serveur envoie, en français, environ ${spaced} mots]`;
    return `[texte fixe en français${pages ? ' avec pages' : ''}, environ ${spaced} mots]`;
  }
  if (file.endsWith('.de.md')) {
    if (server) return `[kurzer Text, den der Server sendet, auf Deutsch, etwa ${spaced} Wörter]`;
    return `[fester Text auf Deutsch${pages ? ' mit Seiten' : ''}, etwa ${spaced} Wörter]`;
  }
  if (file.endsWith('.it.md')) {
    if (server) return `[testo breve inviato dal server, in italiano, circa ${spaced} parole]`;
    return `[testo fisso in italiano${pages ? ' con pagine' : ''}, circa ${spaced} parole]`;
  }
  if (server) return `[short text the server sends, in English, about ${about} words]`;
  return `[fixed text in English${pages ? ' with pages' : ''}, about ${about} words]`;
}

/** The rows of the list of harness names, and what is wrong with it. @param {Ctx} ctx @param {string[]} out */
function harnessNames(ctx, out) {
  const tsv = need(ctx, 'names', out);
  if (tsv === null) return [];
  const [header, ...rows] = tsv.split('\n').filter(Boolean);
  if (header !== 'name\tkind') out.push(`${ctx.opts.names}: does not start with the header name<TAB>kind`);
  const names = rows.map((l) => l.split('\t'));
  for (const r of names) {
    if (r.length !== 2 || !r[0] || !['harness', 'tool'].includes(r[1])) out.push(`${ctx.opts.names}: the row "${r.join('\t')}" is not a name and the kind harness or tool`);
    else if (OPEN_STANDARDS.test(r[0])) out.push(`${ctx.opts.names}: lists the open standard ${r[0]}, which a kernel may name`);
  }
  return names;
}

/** The rows in force of a register: its cells by the names of its header. @param {Ctx} ctx @param {string} file @param {string[]} out */
function inForce(ctx, file, out) {
  const tsv = need(ctx, file, out);
  if (tsv === null) return [];
  const [head, ...rows] = tsv.split('\n').filter((l) => l !== '' && !l.startsWith('#')).map((l) => l.split('\t'));
  const at = head.indexOf('withdrawn-in');
  if (at === -1) out.push(`${file}: no column withdrawn-in in its header`);
  return rows.filter((r) => at === -1 || (r[at] ?? '') === '').map((r) => Object.fromEntries(head.map((h, i) => [h, r[i] ?? ''])));
}

/**
 * Every call of `base` that a text names in code font, with what is wrong with it: a command that no register holds in
 * force, or an option that is not in force for that command (or for every command, `*`). An option alone in code font
 * is held to the options of the last command named before it in the same paragraph, else to any command.
 * @param {string} text @param {Set<string>} commands @param {Map<string, Set<string>>} options @returns {string[]}
 */
function callProblems(text, commands, options) {
  const problems = [];
  const any = (/** @type {string} */ o) => [...options.values()].some((set) => set.has(o));
  const allowed = (/** @type {string | null} */ cmd, /** @type {string} */ o) =>
    (options.get('*') ?? new Set()).has(o) || (cmd === null ? any(o) : (options.get(cmd) ?? new Set()).has(o));
  for (const para of text.split(/\n\s*\n/)) {
    /** @type {string | null} */
    let last = null;
    for (const [, span] of para.matchAll(/`([^`\n]+)`/g)) {
      const call = /(?:^|[\s|(])base((?:\s+[^\s|;&)]+)*)/.exec(span);
      if (call) {
        const words = call[1].trim().split(/\s+/).filter(Boolean);
        while (words[0] === '-C' || words[0] === '--config' || words[0] === '--lang') words.splice(0, 2);
        while (words[0] === '--json') words.shift();
        const cmd = words[0];
        if (cmd === undefined || cmd.startsWith('<')) continue;
        if (!commands.has(cmd)) {
          problems.push(`\`${span}\` names the command ${cmd}, which is no command in force`);
          continue;
        }
        last = cmd;
        for (const w of words.slice(1)) {
          const o = w.split('=')[0];
          if (/^--?[a-zA-Z]/.test(o) && !allowed(cmd, o)) problems.push(`\`${span}\` names ${o}, which is no option in force of ${cmd}`);
        }
      } else if (/^--?[a-z][a-z-]*$/.test(span) && !allowed(last, span)) {
        problems.push(`\`${span}\` is no option in force${last ? ` of ${last}` : ''}`);
      }
    }
  }
  return problems;
}

/** The first place where a text names a harness, a product or a harness tool, or null. @param {string} text @param {string} name @param {string} kind */
function namedAt(text, name, kind) {
  const [hay, needle] = kind === 'harness' ? [fold(text), fold(name)] : [text, name];
  const word = needle.split(' ').map((/** @type {string} */ w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('\\s+');
  const at = new RegExp(`(?<![\\p{L}\\p{N}_])${word}(?![\\p{L}\\p{N}_])`, 'u').exec(hay);
  return at && hay.slice(Math.max(0, at.index - 30), at.index + 30);
}

/** One row of the draft of kernels.tsv. @param {Ctx} ctx @param {string} where @param {string[]} r @param {string[]} out */
function tsvRow(ctx, where, r, out) {
  if (r.length !== TSV_COLUMNS.length) {
    out.push(`${where}: the row of ${r[0]} has ${r.length} cells, ${TSV_COLUMNS.length} expected`);
    return;
  }
  const [file, lang, digest, n, named] = r;
  const [verdict, withdrawn] = r.slice(-2);
  const text = ctx.texts[file];
  if (text === null || text === undefined) {
    out.push(`${where}: names ${file}, which ${ctx.opts.drafts} does not hold`);
    return;
  }
  const want = namedLine(file, words(text));
  if (lang !== file.split('.').at(-2)) out.push(`${where}: the row of ${file} gives the language ${lang}`);
  if (digest !== sha256(text)) out.push(`${where}: the digest of ${file} is ${digest}, the file is ${sha256(text)}`);
  if (n !== String(words(text))) out.push(`${where}: the row of ${file} gives ${n} words, the file has ${words(text)}`);
  if (named !== want) out.push(`${where}: the named line of ${file} is "${named}", expected "${want}"`);
  if (!VERDICTS.includes(verdict)) out.push(`${where}: the verdict of ${file} is "${verdict}", one of ${VERDICTS.join(', ')} expected`);
  const draft2 = WITHDRAWN_TEXTS.find(([f]) => f === file)?.[1];
  if (withdrawn !== (draft2 ? '2.0' : '')) out.push(`${where}: the row of ${file} gives withdrawn-in "${withdrawn}", "${draft2 ? '2.0' : ''}" expected`);
  if (draft2 && text !== ctx.texts[`draft-2/${draft2}`]) out.push(`${where}: ${file} is not, byte for byte, ${ctx.opts.draft2}/${draft2}, the text the pre-release wrote`);
}

/** One START-HERE page. @param {Ctx} ctx @param {string} l @param {string[]} out */
function startHerePage(ctx, l, out) {
  const page = START_HERE[l];
  const where = `${ctx.opts.startHere}/${page}`;
  const text = need(ctx, page, out);
  const kernel = ctx.texts[`kernel.${l}.md`];
  const card = ctx.texts[`card.${l}.md`];
  if (text === null) return;
  if (!kernel || !card) {
    out.push(`${where}: the kernel or the card of ${l} is missing, so the page cannot be checked`);
    return;
  }
  const fences = [...text.matchAll(/^```text\n([\s\S]*?)^```$/gm)].map((m) => m[1]);
  if (fences.length !== 1 || fences[0] !== kernel) out.push(`${where}: holds ${fences.length} text block(s); one, equal to kernel.${l}.md byte for byte, expected: copy the file there unchanged`);
  if (count(text, card) !== 1) out.push(`${where}: does not carry card.${l}.md once, byte for byte`);
  const named = namedLine(`kernel.${l}.md`, words(kernel));
  if (!text.includes(`\`${named}\``)) out.push(`${where}: does not show the kernel by its named line ${named}`);
  if (!(ctx.texts['kernels.tsv'] ?? '').includes(`\t${named}\t`)) out.push(`${ctx.opts.drafts}/kernels.tsv: holds no named line ${named}, which ${page} shows`);
  // The table of harness files is the one scripts/harness-table.mjs generates.
  const table = harnessTableProblem(text, l);
  if (table !== null) out.push(`${where}: ${table}: run node scripts/harness-table.mjs`);
  if (!/^```markdown\n# <[^<>\n]+>\nBASE: 2\.0\.\n\n<[^<>\n]+>\n/m.test(text)) out.push(`${where}: the model of AGENTS.md does not open with its title, \`BASE: 2.0.\`, a blank line and the place of the fixed text`);
  if (/`base connect[^`\n]*`\s+(?:writes|écrit|schreibt|scrive)\b/i.test(text)) out.push(`${where}: says \`base connect\` writes the file; it only proposes it, and \`base keep\` writes it`);
  const own = ownWords(text, kernel, card);
  if (own > START_HERE_MAX) out.push(`${where}: ${own} words besides the kernel, the card and the harness files table; at most ${START_HERE_MAX}`);
}

/** The house rules on one French text. @param {string} f @param {string} t @param {string[]} out */
function frenchRules(f, t, out) {
  t.split('\n').forEach((line, i) => {
    const bare = line.replace(/`[^`]*`/g, 'X');
    if (DASH.test(line)) out.push(`${f}:${i + 1}: an em or en dash`);
    if (NO_BREAK_SPACE.test(line)) out.push(`${f}:${i + 1}: a no-break space`);
    if (/ [:;!?](?=\s|$)/.test(bare)) out.push(`${f}:${i + 1}: a space before : ; ! or ?`);
    if (/« | »/.test(bare)) out.push(`${f}:${i + 1}: a space inside « »`);
    for (const [wrong, why] of FRENCH_WRONG) if (bare.includes(wrong)) out.push(`${f}:${i + 1}: "${wrong}": ${why}`);
  });
}

/** @type {Record<string, (ctx: Ctx) => string[]>} */
const RUN = {
  server: serverVariants,
  port(ctx) {
    /** @type {string[]} */
    const out = [];
    const meaning = PORT.filter((r) => r[2] === 'meaning').length;
    if (PORT.length !== 11 || meaning !== 2) out.push(`the port table holds ${PORT.length} rows, ${meaning} of meaning; the port has 11, 2 of meaning`);
    for (const [draft2, draft, digest] of DRAFT_2) {
      const from = need(ctx, `draft-2/${draft2}`, out);
      const got = need(ctx, draft, out);
      if (from === null || got === null) continue;
      if (sha256(from) !== digest) out.push(`${ctx.opts.draft2}/${draft2}: digest ${sha256(from)}, the port is made from ${digest}; pass --draft-2 the folder that holds the kernels of draft 2`);
      let want = from;
      for (const [a, b] of [...PORT, ...AMENDED]) {
        if (count(want, a) !== 1) out.push(`${ctx.opts.draft2}/${draft2}: holds "${a}" ${count(want, a)} times, once expected`);
        want = want.replace(a, () => b);
      }
      if (got !== want) out.push(`${ctx.opts.drafts}/${draft}: is not ${draft2} of draft 2 with the eleven rows of the port and the two amended spans applied, ${firstDifference(want, got)}`);
    }
    return out;
  },

  pages(ctx) {
    /** @type {string[]} */
    const out = [];
    for (const l of LANGS) {
      const kernel = need(ctx, `kernel.${l}.md`, out);
      const pages = need(ctx, `kernel.pages.${l}.md`, out);
      if (kernel === null || pages === null) continue;
      const p = PAGES[/** @type {'en' | 'fr'} */ (l)];
      const paras = kernel.split('\n\n');
      if (paras.length !== 5 || !paras[1].startsWith(p.first)) {
        out.push(`${ctx.opts.drafts}/kernel.${l}.md: ${paras.length} paragraphs; five expected, the second opening with "${p.first.slice(0, 60)}..."`);
        continue;
      }
      paras[1] = p.pages + paras[1].slice(p.first.length);
      paras[3] += p.last;
      const want = paras.join('\n\n');
      if (pages !== want) out.push(`${ctx.opts.drafts}/kernel.pages.${l}.md: is not kernel.${l}.md with the page sentences of the pages variant, ${firstDifference(want, pages)}`);
    }
    return out;
  },

  // Need check KN16: no kernel text names a harness or a product, or a tool name of a
  // particular harness. A harness or a product is matched after the fold; a tool name that is also an English word
  // keeps its capital. MCP, git, Markdown and YAML are open standards that a kernel may name.
  names(ctx) {
    /** @type {string[]} */
    const out = [];
    const names = harnessNames(ctx, out);
    for (const f of Object.keys(WORDS)) {
      const kernel = need(ctx, f, out);
      if (kernel === null) continue;
      for (const [n, kind] of names) {
        const at = namedAt(kernel, n, kind);
        if (at !== null) out.push(`${ctx.opts.drafts}/${f}: names the ${kind} ${n}: "${at}"`);
      }
    }
    return out;
  },

  words(ctx) {
    /** @type {string[]} */
    const out = [];
    for (const [f, n] of Object.entries(WORDS)) {
      const t = need(ctx, f, out);
      if (t !== null && words(t) !== n) out.push(`${ctx.opts.drafts}/${f}: ${words(t)} words, ${n} expected`);
    }
    return out;
  },

  // The draft of data/kernels.tsv: one row per text, the server texts then the withdrawn ones last, its digest and word
  // count, the named line that stands for it in a shown text, the columns of the light measure, empty until a
  // measure fills them, and withdrawn-in.
  tsv(ctx) {
    /** @type {string[]} */
    const out = [];
    const tsv = need(ctx, 'kernels.tsv', out);
    if (tsv === null) return out;
    const where = `${ctx.opts.drafts}/kernels.tsv`;
    const [header, ...rows] = tsv.split('\n').filter((l) => l !== '').map((l) => l.split('\t'));
    if (header.join('\t') !== TSV_COLUMNS.join('\t')) out.push(`${where}: the header is "${header.join(', ')}", expected "${TSV_COLUMNS.join(', ')}"`);
    const files = rows.map((r) => r[0]).join(', ');
    const expected = [...Object.keys(WORDS), ...SERVER_VARIANTS, ...WITHDRAWN_TEXTS.map(([f]) => f)].join(', ');
    if (files !== expected) out.push(`${where}: rows for ${files}, expected ${expected}`);
    for (const r of rows) tsvRow(ctx, where, r, out);
    return out;
  },

  // The grammar card: twelve lines, one form each.
  cards(ctx) {
    /** @type {string[]} */
    const out = [];
    for (const l of LANGS) {
      const card = need(ctx, `card.${l}.md`, out);
      if (card === null) continue;
      const lines = card.split('\n');
      const last = lines.pop();
      if (last !== '' || lines.length !== 12 || lines.some((x) => !x.startsWith('- '))) out.push(`${ctx.opts.drafts}/card.${l}.md: ${lines.length} lines; twelve lines that each start with "- " and end with a line feed expected`);
    }
    return out;
  },

  // START-HERE: at most 600 words per language besides the texts it carries (the kernel, the
  // rows of the harness files table, the grammar card); it carries the kernel of its language unchanged, shows it by
  // its named line, and gives the harness file of the row `claude`.
  'start-here'(ctx) {
    /** @type {string[]} */
    const out = [];
    for (const l of LANGS) startHerePage(ctx, l, out);
    return out;
  },

  withdrawn(ctx) {
    /** @type {string[]} */
    const out = [];
    for (const f of [...Object.keys(WORDS), ...LANGS.map((l) => `card.${l}.md`), ...LANGS.map((l) => START_HERE[l]), ...PAGES_WITH_CALLS]) {
      const t = ctx.texts[f];
      if (t === null || t === undefined) continue;
      for (const w of WITHDRAWN) if (t.includes(w)) out.push(`${f}: names the form of draft 2 "${w}", which 2.0 withdrew`);
    }
    return out;
  },

  // A decision of 2.0: every command and option a shipped kernel, card, START-HERE, README or quickstart names in
  // code font is in force in the registers of suite-interface/.
  registers(ctx) {
    /** @type {string[]} */
    const out = [];
    const commands = new Set([...inForce(ctx, OPERATIONS, out).map((r) => r.name), ...COMMANDS_OF_THE_PRODUCT]);
    /** @type {Map<string, Set<string>>} */
    const options = new Map();
    for (const r of inForce(ctx, OPTIONS, out)) options.set(r.operation, (options.get(r.operation) ?? new Set()).add(r.option));
    const texts = [...Object.keys(WORDS), ...LANGS.map((l) => `card.${l}.md`), ...LANGS.map((l) => START_HERE[l]), ...PAGES_WITH_CALLS];
    for (const f of texts) {
      const t = ctx.texts[f];
      if (t === null || t === undefined) {
        out.push(`${f}: missing, so its calls cannot be held to the registers`);
        continue;
      }
      for (const p of callProblems(t, commands, options)) out.push(`${f}: ${p}`);
    }
    return out;
  },

  // The house rules for French, on every French text a release ships here, the kernels and the copy START-HERE
  // carries included: no em or en dash, no no-break space, no space before : ; ! ? nor inside « » outside code, and
  // none of the wordings FRENCH_WRONG names.
  french(ctx) {
    /** @type {string[]} */
    const out = [];
    const server = SERVER_ON ? ['kernel.server.fr.md'] : [];
    for (const f of ['kernel.fr.md', 'kernel.pages.fr.md', ...server, 'card.fr.md', START_HERE.fr]) {
      const t = ctx.texts[f];
      if (t === null || t === undefined) continue;
      frenchRules(f, t, out);
    }
    return out;
  },
};

/** Check required sentences in one server variant kernel file. */
function checkServerSentences(/** @type {string} */ f, /** @type {string} */ t, /** @type {string[]} */ out) {
  const lang = /** @type {keyof typeof SERVER_SENTENCES} */ (f.split('.').at(-2) ?? '');
  for (const [what, phrase] of Object.entries(SERVER_SENTENCES[lang] ?? {})) {
    const at = t.indexOf(phrase);
    if (at < 0) out.push(`${f}: holds no sentence "${phrase}" (${what}), which the member must carry`);
    else if (FOLDER_LINE_MAX + '\n\n'.length + at + phrase.length > HOST_KEEPS) out.push(`${f}: the sentence "${phrase}" (${what}) ends past the ${HOST_KEEPS} characters a host keeps`);
  }
}

/** Check one server variant kernel file against ceilings, harness names, and required sentences. */
function checkServerVariant(/** @type {string} */ f, /** @type {string} */ t, /** @type {string[][]} */ names, /** @type {string[]} */ out) {
  const units = t.replace(/\n$/, '').length;
  if (units > SERVER_MAX) out.push(`${f}: ${units} characters (UTF-16 code units), at most ${SERVER_MAX}, so that the member with a line of folders of ${FOLDER_LINE_MAX} stays under ${HOST_KEEPS}`);
  const p = t.replace(/\n$/, '').split('\n\n');
  if (!t.endsWith('\n') || t.endsWith('\n\n') || p.length !== 5 || p.some((x) => x === '' || x.includes('\n'))) out.push(`${f}: not five paragraphs of one line each, ending with one line feed`);
  if ([...p[0]].length > SERVER_FIRST_MAX) out.push(`${f}: its first paragraph has ${[...p[0]].length} characters, at most ${SERVER_FIRST_MAX}`);
  for (const [n, kind] of names) {
    const at = namedAt(t, n, kind);
    if (at !== null) out.push(`${f}: names the ${kind} ${n}: "${at}"`);
  }
  for (const w of WITHDRAWN) if (t.includes(w)) out.push(`${f}: names the form of draft 2 "${w}", which 2.0 withdrew`);
  checkServerSentences(f, t, out);
}

/** The server variants against their ceilings, the harness names and the form of a kernel. @param {Ctx} ctx */
function serverVariants(ctx) {
  /** @type {string[]} */
  const out = [];
  const names = harnessNames(ctx, out);
  for (const f of SERVER_VARIANTS) {
    const t = need(ctx, f, out);
    if (t !== null) checkServerVariant(f, t, names, out);
  }
  return out;
}

/** @param {Ctx} ctx @param {string[]} only */
function runAll(ctx, only) {
  /** @type {Record<string, string[]>} */
  const found = {};
  for (const c of only) found[c] = RUN[c](ctx);
  return found;
}

/** @param {Record<string, string | null>} t @param {string} key @param {string} a @param {string} b */
const edit = (t, key, a, b) => { t[key] = String(t[key]).replace(a, b); };

// Each break must be reported by the check named beside it: a check that stays silent on its own break is broken.
/** @type {[string, string, (t: Record<string, string | null>) => void][]} */
const BREAKS = [
  ['port', 'one more word in kernel.en.md', (t) => edit(t, 'kernel.en.md', 'This folder holds', 'This folder now holds')],
  ['port', 'a span of draft 2 left unported', (t) => edit(t, 'kernel.en.md', '`base find` finds', '`base find --rank --all` finds')],
  ['port', 'an amended sentence lost from the English pages variant', (t) => edit(t, 'kernel.pages.en.md', ' Leave it in place.', '')],
  ['pages', 'the last sentence of the French pages variant lost', (t) => edit(t, 'kernel.pages.fr.md', ' Ne modifie jamais un `INDEX.md`.', '')],
  ['names', 'a harness named in the French kernel', (t) => edit(t, 'kernel.fr.md', 'Ce dossier', 'Ce dossier de claude  code')],
  ['names', 'a harness tool named in the pages variant', (t) => edit(t, 'kernel.pages.en.md', 'look up the passage', 'Grep the passage')],
  ['words', 'a word dropped from kernel.pages.en.md', (t) => edit(t, 'kernel.pages.en.md', 'This folder holds', 'This folder')],
  ['tsv', 'a stale digest in kernels.tsv', (t) => edit(t, 'kernels.tsv', 'sha256:', 'sha256:0')],
  ['tsv', 'a verdict word that is no verdict', (t) => edit(t, 'kernels.tsv', 'not measured\t\n', 'passed\t\n')],
  ['tsv', 'a withdrawn text that is not the one the pre-release wrote', (t) => edit(t, 'kernel.pre-2.0.en.md', 'This folder holds', 'This folder now holds')],
  ['tsv', 'a row in force marked withdrawn', (t) => edit(t, 'kernels.tsv', 'not measured\t\n', 'not measured\t2.0\n')],
  ['cards', 'a thirteenth line in the English card', (t) => { t['card.en.md'] = `${t['card.en.md']}- One more form.\n`; }],
  ['start-here', 'a START-HERE of 601 words besides what it carries', (t) => {
    const page = String(t[START_HERE.en]);
    const extra = START_HERE_MAX + 1 - ownWords(page, String(t['kernel.en.md']), String(t['card.en.md']));
    edit(t, START_HERE.en, '# Start here\n', `# Start here\n\n${'word '.repeat(extra)}\n`);
  }],
  ['start-here', 'a kernel copy in START-HERE.fr.md that differs', (t) => edit(t, START_HERE.fr, 'Ce dossier contient', 'Ce dossier contient bien')],
  ['withdrawn', 'a working folder of draft 2 in the French START-HERE', (t) => edit(t, START_HERE.fr, '`.base/undone/', '`.temp/undone/')],
  ['registers', 'a withdrawn option of find in the kernel', (t) => edit(t, 'kernel.en.md', '`base find` finds', '`base find --any` finds')],
  ['registers', 'a command that no register holds in the quickstart', (t) => { t['docs/quickstart.md'] = `${t['docs/quickstart.md']}\nRun \`base packages\` now.\n`; }],
  ['registers', 'an option alone that the command named before it lacks', (t) => edit(t, 'kernel.en.md', 'or with `--brief`', 'or with `--pin`')],
  ['start-here', 'a row of the table of harness files changed in START-HERE.md', (t) => edit(t, START_HERE.en, '| `claude` |', '| `claude-code` |')],
  ['start-here', 'START-HERE.md says base connect writes instead of proposes', (t) => edit(t, START_HERE.en, '`base connect <harness>` proposes', '`base connect <harness>` writes')],
  ['server', 'a server variant over its ceiling', (t) => { t['kernel.server.en.md'] = `${'x'.repeat(500)} ${t['kernel.server.en.md']}`; }],
  ['server', 'the sentence of a refusal lost from the French server text', (t) => edit(t, 'kernel.server.fr.md', "Un refus veut dire que rien n'est écrit: dis-le. ", '')],
  ['server', 'a harness named in the English server variant', (t) => edit(t, 'kernel.server.en.md', 'call the MCP tool `find`', 'call the Cursor tool `find`')],
  ['french', 'an em dash and a space before a colon in card.fr.md', (t) => edit(t, 'card.fr.md', 'Une partie:', 'Une partie \u2014 ici :')],
  ['french', 'a space inside « » in the French kernel', (t) => edit(t, 'kernel.fr.md', '«Règles»', '« Règles »')],
  ['french', 'the wording of paragraph 2 that is not French, back in the pages variant', (t) => edit(t, 'kernel.pages.fr.md', "ce qui s'est passé d'après les lignes `effect:` et `output:`", "ce que les lignes `effect:` et `output:` disent qui s'est passé")],
];

/** @param {Record<string, string | null>} texts @param {ReturnType<typeof parseArgs>} opts */
function selfTest(texts, opts) {
  // Every check runs; those of the run (opts.only) must be clean first. A break counts as caught when its check gives
  // more findings than on the unbroken texts (the server check, off by default, may already hold one).
  const before = runAll({ texts, opts }, CHECKS);
  const dirty = opts.only.filter((c) => before[c].length);
  if (dirty.length) {
    console.log(`${SELF} --self-test: the texts must pass every check first; these do not: ${dirty.join(', ')}. Run ${SELF}`);
    return 1;
  }
  let silent = 0;
  for (const [check, what, breakIt] of BREAKS) {
    const copy = { ...texts };
    breakIt(copy);
    const got = RUN[check]({ texts: copy, opts }).filter((x) => !before[check].includes(x));
    const said = got.length ? ` (${got[0].slice(0, 110)})` : '';
    console.log(`${got.length ? 'caught' : 'SILENT'}  ${check}: ${what}${said}`);
    if (!got.length) silent++;
  }
  console.log(`${SELF} --self-test: ${BREAKS.length - silent} of ${BREAKS.length} breaks caught`);
  return silent ? 1 : 0;
}

/** @param {Record<string, string[]>} found */
function report(found) {
  let total = 0;
  for (const [check, lines] of Object.entries(found)) {
    for (const l of lines) console.log(`${check}: ${l}`);
    const plural = lines.length === 1 ? '' : 's';
    console.log(`${lines.length ? 'FAIL' : 'ok  '}  ${check} (${lines.length} finding${plural})`);
    total += lines.length;
  }
  if (found.words?.length === 0) console.log(`      words: ${Object.entries(WORDS).map(([f, n]) => f + ' ' + n).join(', ')}`);
  const verdict = total ? `${total} finding(s); the lines above name the file and what to change` : 'every check passes';
  console.log(`${SELF}: ${verdict}`);
  return total ? 1 : 0;
}

const opts = parseArgs(process.argv.slice(2));
const texts = readTexts(opts);
process.exit(opts.selfTest ? selfTest(texts, opts) : report(runAll({ texts, opts }, opts.only)));
