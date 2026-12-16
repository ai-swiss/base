// Maps that gather values by key: a list per key, in the order the values came, or a set per key.

/** Appends `value` to the list of `key`, made on first use. */
export function pushMap(map, key, value) {
  let list = map.get(key);
  if (!list) {
    list = [];
    map.set(key, list);
  }
  list.push(value);
}

/** Adds `value` to the set of `key`, made on first use. */
export function addMap(map, key, value) {
  let set = map.get(key);
  if (!set) {
    set = new Set();
    map.set(key, set);
  }
  set.add(value);
}
