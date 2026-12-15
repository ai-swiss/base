// Inlines an ES module and every relative module it imports into one script, with no dependency. It is the one
// inliner of the repository: scripts/bundle.mjs makes dist/base.mjs and dist/base-from-1.mjs with it,
// ui/studio/build.mjs makes data/studio.html, and scripts/build-catalogs.mjs carries the Markdown reader of
// Studio into the portals.
//
// Each module becomes a closure, `const __mN = (() => { ...; return { <exports> }; })();`, placed after the
// closures of the modules it imports. Its imports become `const { a, b: c } = __mK;`. Two modules may therefore
// declare the same private name: a collision cannot happen, so nothing has to detect one.
//
// The forms rewritten, each at the start of a line:
//   import { a, b as c } from './x.mjs';        a relative module, inlined once whatever the number of importers
//   import { a } from 'node:fs';                only with `nodeImports: true`; the caller writes the returned
//                                               `import * as __node_fs from 'node:fs';` lines at the top
//   export function | async function | class | const NAME
//   export { a, b };
// Any other import or export form stops the build and names the file: left inside a closure it would be a
// syntax error at run time, or worse a module that loads and misbehaves. `export let` and `export var` are
// among them, since a closure returns a copy of the value and the importers would never see a reassignment, and
// so is a declaration list after `export const` (`export const a = 1, b = 2;`), whose names after the first the
// closure would not return. An imported name that the target module does not export stops the build too. The
// graph must have no cycle: a module is evaluated after its imports, so a cycle has no order.
//
// The forms are found by regular expressions over the text, so each match is checked against a light scan of the
// module (comments, strings, template literals, regular expressions): a line that only looks like an import or an
// export, because it starts a line inside a template literal or a comment, stops the build, naming the line, rather
// than being followed and rewritten as code. The scan tells a regular expression from a division by the token
// before the slash; a case it reads wrong is a string or a template that never closes, which stops the build too.
//
// Two meanings change once a module is a closure, and the build does not refuse them, since the sources rely on
// the first: `import.meta.url` names the built file (the bundle, the page), never the module it was written in;
// and a top-level `await` is a syntax error inside the closure, which is not async, found only when the built
// file loads. A module that needs its own path takes it from the caller; a module that needs to wait exports an
// async function.

import { readFileSync } from 'node:fs';
import { dirname, relative, resolve, sep } from 'node:path';

const RELATIVE_IMPORT = /^import\s+(\{[\s\S]*?\})\s+from\s+['"](\.[^'"]+)['"];?\s*$/gm;
const NODE_IMPORT = /^import\s+(\{[\s\S]*?\})\s+from\s+['"](node:[^'"]+)['"];?\s*$/gm;
const EXPORT_DECLARATION = /^export\s+(async\s+function|function|class|const|let|var)\s+([A-Za-z0-9_$]+)/gm;
const EXPORT_LIST = /^export\s+\{([^}]+)\};?\s*$/gm;
// What is left of a static import or of an export once the forms above are rewritten. A dynamic `import(`,
// `import.meta` and a property named `import` or `export` are expressions, and stay as written.
const LEFT_OVER = /^[ \t]*(?:import(?:\s+[\w$]|\s*[{*'"])|export(?:\s+[\w$]|\s*[{*]))/m;

const CODE = 0;
const COMMENT = 1;
const STRING = 2;
const TEMPLATE = 3;
const REGEX = 4;
const KIND_NAMES = ['code', 'a comment', 'a string', 'a template literal', 'a regular expression'];
// The words after which a slash opens a regular expression; after any other word, a number, `)`, `]` or `}`, a
// slash divides.
const REGEX_AFTER_WORD = new Set(['return', 'typeof', 'instanceof', 'in', 'of', 'new', 'delete', 'void', 'throw', 'case', 'do', 'else', 'yield', 'await']);
const REGEX_AFTER_PUNCTUATOR = new Set('(,=:[!&|?{};+-*%<>~^');
const WORD_START = /[A-Za-z0-9_$]/;
const WORD_PART = /[A-Za-z0-9_$.]/;

/** One pass over a module: each method reads one token from `at` and marks what it is. */
class KindScan {
  constructor(src, name) {
    this.src = src;
    this.name = name;
    this.kind = new Uint8Array(src.length);
    this.at = 0;
    this.braces = []; // one per open `{` of code: true when it is the `${` of a template literal
    this.before = ''; // the last token of code: a punctuator, a word, or 'value' after a literal
  }

  unclosed(what, from) {
    const line = this.src.slice(0, from).split('\n').length;
    return new Error(`${this.name}: ${what} opened at line ${line} is not closed; scripts/inline-modules.mjs reads this module as text and cannot follow it`);
  }

  mark(kind, from, to) {
    this.kind.fill(kind, from, to);
    this.at = to;
  }

  regexAllowed() {
    return this.before === '' || REGEX_AFTER_PUNCTUATOR.has(this.before) || REGEX_AFTER_WORD.has(this.before);
  }

  // From just after a backtick, or after the `}` that closes a substitution, to the closing backtick or the next `${`.
  templateText(from) {
    const { src } = this;
    let j = this.at;
    while (j < src.length && src[j] !== '`' && !(src[j] === '$' && src[j + 1] === '{')) j += src[j] === '\\' ? 2 : 1;
    if (j >= src.length) throw this.unclosed('a template literal', from);
    if (src[j] === '`') {
      this.before = 'value';
      this.mark(TEMPLATE, from, j + 1);
    } else {
      this.braces.push(true);
      this.before = '{';
      this.mark(TEMPLATE, from, j + 2);
    }
  }

  comment() {
    const { src, at } = this;
    if (src[at + 1] === '/') {
      const end = src.indexOf('\n', at);
      this.mark(COMMENT, at, end === -1 ? src.length : end);
      return;
    }
    const end = src.indexOf('*/', at + 2);
    if (end === -1) throw this.unclosed('a block comment', at);
    this.mark(COMMENT, at, end + 2);
  }

  string() {
    const { src, at } = this;
    let j = at + 1;
    while (j < src.length && src[j] !== src[at] && src[j] !== '\n') j += src[j] === '\\' ? 2 : 1;
    if (src[j] !== src[at]) throw this.unclosed('a string', at);
    this.before = 'value';
    this.mark(STRING, at, j + 1);
  }

  regex() {
    const { src, at } = this;
    let j = at + 1;
    let inClass = false;
    while (j < src.length && src[j] !== '\n' && (inClass || src[j] !== '/')) {
      if (src[j] === '[' || src[j] === ']') inClass = src[j] === '[';
      j += src[j] === '\\' ? 2 : 1;
    }
    if (src[j] !== '/') throw this.unclosed('a regular expression', at);
    j++;
    while (j < src.length && /[a-z]/i.test(src[j])) j++;
    this.before = 'value';
    this.mark(REGEX, at, j);
  }

  code() {
    const { src } = this;
    const c = src[this.at];
    if (WORD_START.test(c)) {
      let j = this.at;
      while (j < src.length && WORD_PART.test(src[j])) j++;
      this.before = src.slice(this.at, j);
      this.at = j;
      return;
    }
    if (c === '{') this.braces.push(false);
    if (c === '}' && this.braces.pop()) {
      this.at++;
      this.templateText(this.at - 1);
      return;
    }
    if (!/\s/.test(c)) this.before = c;
    this.at++;
  }

  run() {
    const { src } = this;
    while (this.at < src.length) {
      const c = src[this.at];
      if (c === '/' && (src[this.at + 1] === '/' || src[this.at + 1] === '*')) this.comment();
      else if (c === '"' || c === "'") this.string();
      else if (c === '`') {
        this.at++;
        this.templateText(this.at - 1);
      } else if (c === '/' && this.regexAllowed()) this.regex();
      else this.code();
    }
    return this.kind;
  }
}

/**
 * What each character of a module is: code, or part of a comment, a string, the text of a template literal (its
 * `${` and `}` included, the expression inside is code) or a regular expression.
 * @param {string} src
 * @param {string} name the module, for the error
 * @returns {Uint8Array}
 */
export function scanKinds(src, name) {
  return new KindScan(src, name).run();
}

const lineAt = (src, at) => src.slice(0, at).split('\n').length;

/** Stops the build when a form the inliner rewrites starts a line that is not code. */
function refuseFormsOutsideCode(src, kind, name) {
  for (const re of [RELATIVE_IMPORT, NODE_IMPORT, EXPORT_DECLARATION, EXPORT_LIST, new RegExp(LEFT_OVER.source, 'gm')]) {
    for (const m of src.matchAll(re)) {
      const at = m.index + m[0].search(/\S/);
      if (kind[at] === CODE) continue;
      const text = src.slice(at).split('\n')[0].trim().slice(0, 80);
      throw new Error(`${name}: line ${lineAt(src, at)}, "${text}" starts a line inside ${KIND_NAMES[kind[at]]}, and scripts/inline-modules.mjs reads such a line as an import or an export; move the text off the start of the line`);
    }
  }
}

/**
 * Whether the declaration that starts at `from` holds a `,` outside brackets. It ends at its `;`, or at a line feed
 * followed by a line that starts in its first column (a declaration written without its semicolon).
 */
function declaresList(src, kind, from) {
  let depth = 0;
  for (let j = from; j < src.length; j++) {
    const c = src[j];
    if (kind[j] !== CODE) continue;
    if ('([{'.includes(c)) depth++;
    else if (')]}'.includes(c)) depth--;
    else if (depth > 0) continue;
    else if (c === ',') return true;
    else if (c === ';' || (c === '\n' && /^[^\s,]/.test(src.slice(j + 1, j + 2)))) return false;
  }
  return false;
}

/** Stops the build when `export const` declares a list: the closure would return its first name only. */
function refuseDeclarationLists(src, kind, name) {
  for (const m of src.matchAll(EXPORT_DECLARATION)) {
    if (m[1] === 'const' && declaresList(src, kind, m.index + m[0].length)) {
      throw new Error(`${name}: line ${lineAt(src, m.index)}, \`${m[0]}\` declares a list, and the closure that inlines the module would return its first name only; write one \`export const\` per name`);
    }
  }
}

function parseImportBindings(clause) {
  const pairs = [];
  for (const part of clause.replace(/^\{|\}$/g, '').split(',')) {
    const p = part.trim();
    if (!p) continue;
    const m = /^(\S+)\s+as\s+(\S+)$/.exec(p);
    pairs.push(m ? { imported: m[1], local: m[2] } : { imported: p, local: p });
  }
  return pairs;
}

const destructure = (clause) => parseImportBindings(clause)
  .map(({ imported, local }) => (imported === local ? imported : `${imported}: ${local}`))
  .join(', ');

/**
 * @param {string} entryAbs the module to inline, with everything it imports
 * @param {object} options
 * @param {string} options.root the folder the names in the `// === <name> ===` lines are relative to
 * @param {boolean} [options.nodeImports] whether `import { ... } from 'node:...'` is allowed (a program) or
 *   refused (a page)
 * @param {(body: string, abs: string) => string} [options.transform] applied last to each module's body, after
 *   every rewrite, so that no rewrite ever reads what it inserts
 * @returns {{ nodeImports: string[], blocks: string[], files: string[], entryId: string, entryExports: string[] }}
 *   the `import * as` lines (sorted by module name), the closures in evaluation order (each ends with a line
 *   feed), the absolute paths of the modules in the same order, the name of the entry's closure and the names
 *   it exports
 */
export function inlineModules(entryAbs, { root, nodeImports = false, transform = (body) => body }) {
  const nameOf = (abs) => relative(root, abs).split(sep).join('/');
  const ordered = [];
  const done = new Set();
  const open = [];
  const collect = (fileAbs) => {
    const norm = resolve(fileAbs);
    if (done.has(norm)) return;
    if (open.includes(norm)) {
      throw new Error(`${nameOf(norm)}: import cycle ${[...open.slice(open.indexOf(norm)), norm].map(nameOf).join(' -> ')}; scripts/inline-modules.mjs evaluates a module after its imports, so a cycle has no order`);
    }
    open.push(norm);
    const src = readFileSync(norm, 'utf8').replace(/^#!.*\n/, '');
    // Checked on the module as written, before any rewrite moves its offsets.
    const kind = scanKinds(src, nameOf(norm));
    refuseFormsOutsideCode(src, kind, nameOf(norm));
    refuseDeclarationLists(src, kind, nameOf(norm));
    for (const m of src.matchAll(RELATIVE_IMPORT)) collect(resolve(dirname(norm), m[2]));
    open.pop();
    done.add(norm);
    ordered.push({ path: norm, src });
  };
  collect(entryAbs);

  const idByPath = new Map(ordered.map((mod, idx) => [mod.path, `__m${idx}`]));
  const nsBySpec = new Map();
  const exportsByPath = new Map();
  const blocks = [];
  let entryExports = [];

  for (const mod of ordered) {
    const name = nameOf(mod.path);
    const exportsList = [];
    let body = mod.src;

    body = body.replace(NODE_IMPORT, (_, clause, spec) => {
      if (!nodeImports) throw new Error(`${name}: imports ${spec}, and this build makes a page, which cannot load a module of Node`);
      if (!nsBySpec.has(spec)) nsBySpec.set(spec, `__node_${spec.slice(5).replace(/[^a-zA-Z0-9]/g, '_')}`);
      return `const { ${destructure(clause)} } = ${nsBySpec.get(spec)};`;
    });
    // A module comes after its imports, so the names each of them exports are known here. A name it does not
    // export would be `undefined` in the closure, where an ES module would not load at all.
    body = body.replace(RELATIVE_IMPORT, (_, clause, rel) => {
      const target = resolve(dirname(mod.path), rel);
      const missing = parseImportBindings(clause).map((b) => b.imported).filter((n) => !exportsByPath.get(target).includes(n));
      if (missing.length) throw new Error(`${name}: imports ${missing.join(', ')} from ${rel}, which ${nameOf(target)} does not export`);
      return `const { ${destructure(clause)} } = ${idByPath.get(target)};`;
    });
    body = body.replace(EXPORT_DECLARATION, (whole, kw, id) => {
      if (kw === 'let' || kw === 'var') {
        throw new Error(`${name}: \`${whole}\`: an exported ${kw} is copied once by the closure that inlines the module, so its importers would not see a reassignment; export a const or a function that reads it`);
      }
      exportsList.push(id);
      return `${kw} ${id}`;
    });
    body = body.replace(EXPORT_LIST, (whole, list) => {
      for (const p of list.split(',')) {
        const t = p.trim();
        if (!t) continue;
        if (!/^[A-Za-z0-9_$]+$/.test(t)) throw new Error(`${name}: \`${whole.trim().replace(/;$/, '')}\`: an export list names bindings as they are, without \`as\``);
        exportsList.push(t);
      }
      return '';
    });

    const left = LEFT_OVER.exec(body);
    if (left) {
      const line = body.slice(0, left.index).split('\n').length;
      const text = body.slice(left.index).split('\n')[0].trim();
      throw new Error(`${name}: an import or export form that scripts/inline-modules.mjs does not rewrite, near "${text.slice(0, 80)}" (line ${line} once the rewritten forms are taken out). Write it as one of the forms listed at the top of scripts/inline-modules.mjs.`);
    }

    exportsByPath.set(mod.path, exportsList);
    body = transform(body, mod.path);
    blocks.push(
      `// === ${name} ===\n` +
      `const ${idByPath.get(mod.path)} = (() => {\n` +
      `${body.trim()}\n` +
      `  return { ${exportsList.join(', ')} };\n` +
      `})();\n`
    );
    if (mod.path === resolve(entryAbs)) entryExports = exportsList;
  }

  const nodeImportLines = [...nsBySpec.entries()]
    .sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0))
    .map(([spec, ns]) => `import * as ${ns} from '${spec}';`);
  return { nodeImports: nodeImportLines, blocks, files: ordered.map((mod) => mod.path), entryId: idByPath.get(resolve(entryAbs)), entryExports };
}
