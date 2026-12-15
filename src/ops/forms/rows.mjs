// Named-object row conversion for form 3 (AR2 B): converts positional tuple rows to objects in the order of `keys`.

/**
 * Convert an array of positional tuple rows into named objects with keys in the order of `keys`.
 * Already-object entries pass through untouched; `null` stays `null`.
 * @param {any[] | null} rows
 * @param {string[]} keys
 */
export function toObjects(rows, keys) {
  if (!Array.isArray(rows)) return rows;
  return rows.map((row) => {
    if (!Array.isArray(row)) return row;
    if (row.length !== keys.length) {
      throw new Error(`toObjects: tuple length ${row.length} does not match ${keys.length} keys (${keys.join(', ')})`);
    }
    return Object.fromEntries(keys.map((k, i) => [k, row[i]]));
  });
}
