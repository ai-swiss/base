// The shape of an answer of `find`, shared by the operation and by the views of Studio, since a view is a saved
// search: the values `find --kind` takes, and the columns of a thing that a card and a view of Studio show.

/**
 * The values of `find --kind`, in the order a refusal lists them: the values of an earlier release that still name
 * something, in their earlier spelling (the column `find` of data/kinds.tsv).
 */
export const THING_KINDS = ['part', 'rule', 'way of working', 'information', 'passage', 'table', 'record', 'tool'];

/** The value of `--kind` that left the format: a refusal never prints it, and says what such a text is now. */
export const WITHDRAWN_KIND = 'know-how';

/** The columns of a thing as Studio shows it: the row of `find` with what the facts add (ui/studio/src/find-all.js). */
const FOUND_COLUMNS = [
  'address',
  'kind',
  'part',
  'description',
  'lines',
  'delivered',
  'used_by',
  'examples',
  'findings',
  'due',
];

/** The columns a view may show: those of a thing as Studio shows it. */
export const VIEW_COLUMNS = [...FOUND_COLUMNS];
