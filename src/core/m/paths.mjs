// Paths of a state: the folder of a path, a path in a folder, and whether a path lies at or below a folder.

/** @param {string} path */
export const parentOf = (path) => (path.includes('/') ? path.slice(0, path.lastIndexOf('/')) : '');

/** @param {string} path */
export const nameOf = (path) => path.slice(path.lastIndexOf('/') + 1);

/** @param {string} dir @param {string} name */
export const joinPath = (dir, name) => (dir === '' ? name : `${dir}/${name}`);

/** Whether a path is the folder `dir` or lies below it; every path lies at or below the root. @param {string} path @param {string} dir */
export const atOrBelow = (path, dir) => dir === '' || path === dir || path.startsWith(`${dir}/`);

/** The address of a part from its folder: `.` for the root. @param {string} dir */
export const partAddress = (dir) => (dir === '' ? '.' : dir);
