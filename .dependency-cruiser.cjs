// Layering of BASE, as stated in ARCHITECTURE.md (code map, design invariants, extension boundary), written as
// dependency-cruiser rules and counted by scripts/check-rules.mjs against rules/ceilings.json. Each rule states the
// intent in its comment. Allowed on purpose: scripts/ may import src/core and ui/tokens (the bundler and the page
// generators read them), simulations/run.mjs may import src/core, test/ may import anything.
/** @type {import('dependency-cruiser').IConfiguration} */
module.exports = {
  forbidden: [
    {
      name: 'L01-no-cycle',
      severity: 'error',
      comment: 'No import cycle anywhere. scripts/inline-modules.mjs evaluates a module after its imports, so a cycle in bundled code has no order.',
      from: {},
      to: { circular: true },
    },
    {
      name: 'L02-core-below-ops',
      severity: 'error',
      comment: 'src/core is what every operation shares: it imports nothing from src/ops, src/server, src/cli.mjs or the converter.',
      from: { path: '^src/core/' },
      to: { path: '^src/(ops|server|from-1)/|^src/(cli|base-from-1)\\.mjs$' },
    },
    {
      name: 'L03-ops-below-surfaces',
      severity: 'error',
      comment: 'An operation is reached by the CLI and the MCP server alike: src/ops imports nothing from src/server, src/cli.mjs or the converter.',
      from: { path: '^src/ops/' },
      to: { path: '^src/(server|from-1)/|^src/(cli|base-from-1)\\.mjs$' },
    },
    {
      name: 'L04-server-not-cli',
      severity: 'error',
      comment: 'The server is a surface beside the CLI, not below it: src/server imports nothing from src/cli.mjs or the converter.',
      from: { path: '^src/server/' },
      to: { path: '^src/(cli|base-from-1)\\.mjs$|^src/from-1/' },
    },
    {
      name: 'L05-converter-standalone',
      severity: 'error',
      comment: 'dist/base-from-1.mjs is a standalone converter: src/from-1 and src/base-from-1.mjs import only src/core and themselves.',
      from: { path: '^src/(from-1/|base-from-1\\.mjs$)' },
      to: { path: '^src/(ops|server)/|^src/cli\\.mjs$' },
    },
    {
      name: 'L06-src-closed',
      severity: 'error',
      comment: 'The program is src/ alone (bundled into dist/): it imports nothing from ui/, contrib/, scripts/, test/, simulations/, assets/ or examples/.',
      from: { path: '^src/' },
      to: { path: '^(ui|contrib|scripts|test|simulations|assets|examples)/' },
    },
    {
      name: 'L07-zero-runtime-dependency',
      severity: 'error',
      comment: 'Invariant 5: dist/base.mjs runs on plain Node.js. src/ imports only node: builtins and relative modules, never a package.',
      from: { path: '^src/' },
      to: { dependencyTypes: ['npm', 'npm-dev', 'npm-optional', 'npm-peer', 'npm-no-pkg', 'npm-unknown'] },
    },
    {
      name: 'L08-studio-page-is-a-page',
      severity: 'error',
      comment: 'Invariant 6: Studio is one self-contained page. ui/studio/src imports only ui/studio/src: no node: builtin, no package, nothing of src/.',
      from: { path: '^ui/studio/src/' },
      to: { pathNot: '^ui/studio/src/' },
    },
    {
      name: 'L09-contrib-isolated',
      severity: 'error',
      comment: 'Extension boundary: contrib/ talks to the program over documented JSON/HTTP seams. contrib/ imports nothing from src/, ui/studio/src, scripts/ or test/.',
      from: { path: '^contrib/' },
      to: { path: '^(src|ui/studio/src|scripts|test)/' },
    },
    {
      name: 'L10-nothing-imports-contrib',
      severity: 'error',
      comment: 'contrib/ is opt-in: no module outside contrib/ and test/ imports it.',
      from: { pathNot: '^(contrib|test)/' },
      to: { path: '^contrib/' },
    },
    {
      name: 'L11-product-does-not-import-tests',
      severity: 'error',
      comment: 'Nothing outside test/ imports test/.',
      from: { pathNot: '^test/' },
      to: { path: '^test/' },
    },
    {
      name: 'L12-contrib-no-package',
      severity: 'warn',
      comment: 'contrib/ modules are single files a user copies: they import node: builtins and contrib/lib only, no package.',
      from: { path: '^contrib/' },
      to: { dependencyTypes: ['npm', 'npm-dev', 'npm-optional', 'npm-peer', 'npm-no-pkg', 'npm-unknown'] },
    },
    {
      name: 'L13-guide-assets-standalone',
      severity: 'error',
      comment: 'The three release assets of the guide stand alone: assets/guide/pages imports nothing from src/, ui/studio/src, contrib/ or test/.',
      from: { path: '^assets/' },
      to: { path: '^(src|ui/studio/src|contrib|test)/' },
    },
    {
      name: 'L14-no-unresolvable',
      severity: 'error',
      comment: 'Every import resolves.',
      from: {},
      to: { couldNotResolve: true },
    },
  ],
  options: {
    doNotFollow: { path: 'node_modules' },
    exclude: { path: '^(node_modules|dist|data|next|test/oracle|test/fixtures/(routage-echelle|trouver-reperes))/' },
    moduleSystems: ['es6', 'cjs'],
    builtInModules: { add: [] },
    tsPreCompilationDeps: false,
    combinedDependencies: false,
    reporterOptions: { dot: { collapsePattern: '^(node_modules)/[^/]+' } },
  },
};
