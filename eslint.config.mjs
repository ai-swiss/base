// ESLint rules of the repository, counted by scripts/check-rules.mjs against rules/ceilings.json.
// Every rule is at "error" and nothing is optional: a violation that the ceiling file does not allow fails
// `npm run check:rules`. Inline configuration comments are refused (noInlineConfig): the only way to accept a
// violation is a ceiling or an exception with a reason in rules/ceilings.json, where review sees it.
import js from '@eslint/js';
import sonarjs from 'eslint-plugin-sonarjs';
import globals from 'globals';

// Strings have one total order in BASE: the order of their UTF-8 bytes (cmpBytes of src/core/order.mjs).
// A bare sort, a relational operator or localeCompare inside a comparator orders by UTF-16 code units or by
// locale, which differ from byte order for names that mix U+E000..U+FFFF with supplementary characters.
const SORTS = new Set(['sort', 'toSorted']);
const RELATIONAL = new Set(['<', '>', '<=', '>=']);

/**
 * Every node below `node`, depth first.
 * @param {any} node
 * @returns {Generator<any>}
 */
function* descendants(node) {
  for (const [key, value] of Object.entries(node)) {
    if (key === 'parent' || !value || typeof value !== 'object') continue;
    for (const child of Array.isArray(value) ? value : [value]) {
      if (child && typeof child.type === 'string') {
        yield child;
        yield* descendants(child);
      }
    }
  }
}

/** @type {import('eslint').Rule.RuleModule} */
const byteOrder = {
  meta: {
    type: 'problem',
    docs: { description: 'Sort strings by UTF-8 bytes (cmpBytes), never by UTF-16 units or locale.' },
    schema: [],
    messages: {
      bare: '.{{name}}() without a comparator orders by UTF-16 code units, not by UTF-8 bytes. Pass cmpBytes of src/core/order.mjs, or a numeric comparator (a - b).',
      relational: 'A sort comparator that uses "{{op}}" orders strings by UTF-16 code units. Use cmpBytes of src/core/order.mjs for strings and subtraction for numbers.',
    },
  },
  create(context) {
    return {
      CallExpression(node) {
        const callee = /** @type {any} */ (node.callee);
        if (callee.type !== 'MemberExpression' || callee.computed || !SORTS.has(callee.property.name)) return;
        if (node.arguments.length === 0) {
          context.report({ node, messageId: 'bare', data: { name: callee.property.name } });
          return;
        }
        const cmp = node.arguments[0];
        if (cmp.type !== 'ArrowFunctionExpression' && cmp.type !== 'FunctionExpression') return;
        for (const inner of descendants(cmp.body)) {
          if (inner.type === 'BinaryExpression' && RELATIONAL.has(inner.operator)) {
            context.report({ node: inner, messageId: 'relational', data: { op: inner.operator } });
          } else if (
            inner.type === 'CallExpression' &&
            inner.callee.type === 'MemberExpression' &&
            !inner.callee.computed &&
            inner.callee.property.name === 'localeCompare'
          ) {
            context.report({ node: inner, messageId: 'relational', data: { op: 'localeCompare' } });
          }
        }
      },
    };
  },
};

// A child process or a fetch with no limit hangs its caller for ever when the other side stalls. The limit must be
// visible at the call: a `timeout` or `signal` property in an object literal passed to it.
const LIMITED = new Set(['spawn', 'spawnSync', 'execFile', 'execFileSync', 'execSync', 'fetch']);

/** @param {any} callee @returns {string | null} */
function calleeName(callee) {
  if (callee.type === 'Identifier') return callee.name;
  if (callee.type === 'MemberExpression' && !callee.computed) return callee.property.name;
  return null;
}

/** @param {any[]} args */
function hasLimit(args) {
  return args.some(
    (arg) =>
      arg.type === 'ObjectExpression' &&
      arg.properties.some(
        (/** @type {any} */ p) => p.type === 'Property' && !p.computed && ['timeout', 'signal'].includes(p.key.name ?? p.key.value),
      ),
  );
}

/** @type {import('eslint').Rule.RuleModule} */
const boundedCall = {
  meta: {
    type: 'problem',
    docs: { description: 'Every child process and fetch states its time limit at the call.' },
    schema: [],
    messages: {
      unbounded: '{{name}}() has no visible time limit: a stalled peer hangs the caller with no message. Put `timeout` (or `signal`) in the options object literal of this call.',
    },
  },
  create(context) {
    return {
      CallExpression(node) {
        const name = calleeName(node.callee);
        if (!name || !LIMITED.has(name)) return;
        // `x.fetch(...)` on an object other than the global is some other API.
        if (name === 'fetch' && node.callee.type === 'MemberExpression') {
          const obj = node.callee.object;
          if (obj.type !== 'Identifier' || !['globalThis', 'window', 'self'].includes(obj.name)) return;
        }
        if (!hasLimit(node.arguments)) context.report({ node, messageId: 'unbounded', data: { name } });
      },
    };
  },
};

// The identity of a file is read in one module, src/core/file-identity.mjs: a file number read elsewhere is compared as
// a JavaScript number (two NTFS indexes above 2^53 become one) or as 0 (a volume that numbers no file gives every file
// the number 0), the two ways a decoy passes for the file tested.
const STATUS_NUMBERS = new Set(['ino', 'dev']);

/** The name of a member or a key, as written or as a literal string; null for a computed one. @param {any} key @param {boolean} computed */
function keyName(key, computed) {
  if (!computed && key.type === 'Identifier') return key.name;
  return key.type === 'Literal' && typeof key.value === 'string' ? key.value : null;
}

/** @type {import('eslint').Rule.RuleModule} */
const fileNumber = {
  meta: {
    type: 'problem',
    docs: { description: 'Read the volume and the file number of a status in src/core/file-identity.mjs only.' },
    schema: [],
    messages: {
      read: '`{{name}}` of a file status is read outside src/core/file-identity.mjs: compare files with sameFile, otherFile, sameVolume or fileId there, which read the status in bigint form and never take a file number 0 for proof.',
    },
  },
  create(context) {
    const report = (/** @type {any} */ node, /** @type {string | null} */ name) => {
      if (name !== null && STATUS_NUMBERS.has(name)) context.report({ node, messageId: 'read', data: { name } });
    };
    return {
      MemberExpression(node) {
        report(node.property, keyName(node.property, node.computed));
      },
      'ObjectPattern > Property'(/** @type {any} */ node) {
        report(node.key, keyName(node.key, node.computed));
      },
    };
  },
};

// Every JSON text that does not come from this call is read by parseStrictJson of src/core/safe-json.mjs (Part 1,
// I.4.1, JSON read): JSON.parse keeps the last of two equal keys, where another reader of the same text keeps the
// first, so the two do not read one request. A JSON.parse that stays reads a text of this call, and says so.
/** @type {import('eslint').Rule.RuleModule} */
const bareJsonParse = {
  meta: {
    type: 'problem',
    docs: { description: 'Read JSON with parseStrictJson of src/core/safe-json.mjs, never with JSON.parse.' },
    schema: [],
    messages: {
      bare: 'JSON.parse keeps the last of two equal keys and takes any depth: read a JSON text that does not come from this call with parseStrictJson of src/core/safe-json.mjs.',
    },
  },
  create(context) {
    const isJson = (/** @type {any} */ node) => node?.type === 'Identifier' && node.name === 'JSON';
    return {
      MemberExpression(node) {
        if (isJson(node.object) && keyName(node.property, node.computed) === 'parse') context.report({ node, messageId: 'bare' });
      },
      VariableDeclarator(node) {
        if (!isJson(node.init) || node.id.type !== 'ObjectPattern') return;
        for (const p of /** @type {any[]} */ (node.id.properties)) {
          if (p.type === 'Property' && keyName(p.key, p.computed) === 'parse') context.report({ node: p, messageId: 'bare' });
        }
      },
    };
  },
};

const base = { rules: { 'byte-order': byteOrder, 'bounded-call': boundedCall, 'file-number': fileNumber, 'bare-json-parse': bareJsonParse } };

// Code that runs in a page: Studio's modules, the portal fragment, the fixtures the browser suite loads, the
// functions the browser journeys hand to the page (page.evaluate), and the view of the decision sheet, whose source
// renderDecisionHtml embeds in the page it writes.
const BROWSER = [
  'ui/studio/src/**/*.js',
  'test/e2e/**/*.{js,mjs}',
  'scripts/portal-client.js',
  'assets/guide/pages/work/create-a-decision-sheet/render-decision-sheet.mjs',
];

export default [
  { ignores: ['dist/**', 'data/**', 'node_modules/**', 'coverage/**', '.stryker-tmp/**'] },
  {
    files: ['**/*.{js,mjs,cjs}'],
    linterOptions: { noInlineConfig: true, reportUnusedDisableDirectives: 'off' },
    languageOptions: { ecmaVersion: 'latest', sourceType: 'module', globals: { ...globals.node } },
    plugins: { sonarjs, base },
    rules: {
      ...js.configs.recommended.rules,
      ...sonarjs.configs.recommended.rules,
      'sonarjs/cognitive-complexity': ['error', 15],
      complexity: ['error', { max: 15 }],
      'max-lines-per-function': ['error', { max: 50, skipBlankLines: true, skipComments: true, IIFEs: true }],
      'max-lines': ['error', { max: 400, skipBlankLines: true, skipComments: true }],
      'no-shadow': 'error',
      'base/bounded-call': 'error',
    },
  },
  { files: ['src/**/*.mjs'], rules: { 'base/byte-order': 'error', 'base/bare-json-parse': 'error' } },
  { files: ['**/*.{js,mjs,cjs}'], ignores: ['src/core/file-identity.mjs', 'test/**'], rules: { 'base/file-number': 'error' } },
  { files: ['test/**'], rules: { 'base/bounded-call': 'off' } },
  { files: ['**/*.cjs'], languageOptions: { sourceType: 'commonjs' } },
  { files: BROWSER, languageOptions: { globals: { ...globals.node, ...globals.browser } } },
  // ui/studio/build.mjs writes `const COMPILED_MESSAGES = {...}` in front of Studio's modules.
  { files: ['ui/studio/src/messages.js'], languageOptions: { globals: { COMPILED_MESSAGES: 'readonly' } } },
  { files: ['ui/studio/src/rpc.js'], languageOptions: { globals: { STUDIO_VERSION: 'readonly' } } },
  // ... and `const COMPILED_OPERATIONS = {...}`, the table of src/ops/table.mjs.
  { files: ['ui/studio/src/cli-command.js'], languageOptions: { globals: { COMPILED_OPERATIONS: 'readonly' } } },
  {
    // A fragment that scripts/build-catalogs.mjs wraps in a function, in front of which it defines these two names.
    files: ['scripts/portal-client.js'],
    languageOptions: {
      sourceType: 'script',
      parserOptions: { ecmaFeatures: { globalReturn: true } },
      globals: { ...globals.browser, markdownBlocks: 'readonly', inlineTokens: 'readonly' },
    },
  },
];
