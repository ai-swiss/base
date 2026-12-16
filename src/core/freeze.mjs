// Facts kept across calls are read by every later call: a write into them would make one answer depend on the calls
// answered before it. Every object, array, Map and Set is frozen at every depth so that such a write throws where it
// is made.

const frozenWrite = (/** @type {string} */ kind) => () => { throw new TypeError(`Cannot mutate frozen ${kind}`); };

/** Block mutation methods on a Map or Set before Object.freeze so writes fail loudly at the call site. */
function lockCollection(/** @type {Map<any, any> | Set<any>} */ col, /** @type {string} */ kind, /** @type {string[]} */ methods) {
  if (Object.isFrozen(col)) return;
  const value = frozenWrite(kind);
  for (const name of methods) Object.defineProperty(col, name, { value, configurable: false, writable: false });
}

/** Push the values held by `v` onto `stack` without argument spreading, and lock Map/Set mutators. */
function visitValue(/** @type {any[]} */ stack, /** @type {any} */ v) {
  if (v instanceof Map) {
    for (const [k, val] of v) stack.push(k, val);
    lockCollection(v, 'Map', ['set', 'delete', 'clear']);
    return;
  }
  if (v instanceof Set) {
    for (const item of v) stack.push(item);
    lockCollection(v, 'Set', ['add', 'delete', 'clear']);
    return;
  }
  for (const val of Object.values(v)) stack.push(val);
}

/**
 * Freezes a value and every object, array, Map and Set it holds at every depth; returns it. Uses an explicit stack
 * without argument spreading so large arrays and Maps never overflow the call stack.
 * @template T @param {T} value @returns {T}
 */
export function deepFreeze(value) {
  /** @type {any[]} */
  const stack = [value];
  const seen = new Set();
  while (stack.length > 0) {
    const v = stack.pop();
    if (v === null || typeof v !== 'object' || seen.has(v) || ArrayBuffer.isView(v)) continue;
    seen.add(v);
    visitValue(stack, v);
    Object.freeze(v);
  }
  return value;
}
