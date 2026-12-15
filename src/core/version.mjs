// The versions the program states in every envelope and in `version`: of the program, of the format it reads,
// of the issue of the suite it passes, and of the form of its envelope; and the claim of conformance that `version`
// prints, fixed when the release is made with the counts of its run (program §10.4), which test/run-conformance.mjs
// compares with the run of the suite.

export const ISSUE = '2.0';
export const FORMAT_VERSION = '2.0';
export const PROGRAM_VERSION = '2.0.0';
// Form 3 (AR2 B): named objects everywhere (refusal and findings included), no `columns` member, `lines` on prints.
export const ENVELOPE_FORM = 3;
export const CONFORMANCE_CLAIM =
  'Reads BASE 2.0: facts conformance with pages, edition 2.0-draft.1, from memory, 15047 of 15047 vectors, 2717 of 2717 page vectors, 100 of 100 maps that are no state refused, 28 of 28 size vectors done, 111 of 111 cases of a tool, Unicode through 17.0.0, texts up to 536,870,888 bytes.';
