// Names that a build step defines in front of a source file, declared for `tsc` (tsconfig.json).
// scripts/build-catalogs.mjs wraps scripts/portal-client.js in a function preceded by these two helpers.
declare function markdownBlocks(...args: any[]): any;
declare function inlineTokens(...args: any[]): any;
// ui/studio/build.mjs writes `const COMPILED_MESSAGES = {...}` before Studio's modules.
declare const COMPILED_MESSAGES: Record<string, Record<string, string>>;
// ui/studio/build.mjs writes `const STUDIO_VERSION = "<version>"` before Studio's modules.
declare const STUDIO_VERSION: string;
// ui/studio/build.mjs writes `const COMPILED_OPERATIONS = {...}` (src/ops/table.mjs) before Studio's modules.
declare const COMPILED_OPERATIONS: { operations: import('../src/ops/table.mjs').Operation[]; tools: import('../src/ops/table.mjs').Tool[] };
