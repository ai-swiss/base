// The DOM builder of the page and what it draws with: values as text, an address cut for the line, the clipboard, the
// narrow layout. Nothing here writes innerHTML or loads a library. Text, dates and byte order are in text.js, SHA-256
// in sha256.js, the `base` command of a call in cli-command.js.

export function el(tag, attrs, ...children) {
  const node = document.createElement(tag);
  if (attrs) {
    for (const [k, v] of Object.entries(attrs)) {
      if (v === undefined || v === null || v === false) continue;
      if (k === "class" || k === "className") {
        node.className = String(v);
      } else if (k === "style" && typeof v === "object") {
        for (const [sk, sv] of Object.entries(v)) {
          if (sv !== undefined && sv !== null) node.style[sk] = String(sv);
        }
      } else if (k.startsWith("on") && typeof v === "function") {
        node.addEventListener(k.slice(2).toLowerCase(), v);
      } else if (k === "value" && (tag === "input" || tag === "textarea" || tag === "select")) {
        node.value = String(v);
      } else if (k === "checked" && tag === "input") {
        node.checked = Boolean(v);
      } else if (k === "disabled" || k === "open" || k === "selected" || k === "required" || k === "readOnly") {
        node[k] = Boolean(v);
      } else if (v === true) {
        node.setAttribute(k, "");
      } else {
        node.setAttribute(k, String(v));
      }
    }
  }
  appendChildren(node, children);
  return node;
}

// Words of the program shown as it gives them, which stay English in every language of the page (its codes, causes and
// messages): marked, so that a screen reader says them in English (WCAG 3.1.2).
/** @param {...any} children */
export function inEnglish(...children) {
  return el("span", { lang: "en" }, ...children);
}

function appendChildren(parent, items) {
  for (const item of items) {
    if (item === undefined || item === null || item === false) continue;
    if (Array.isArray(item)) {
      appendChildren(parent, item);
    } else if (item instanceof Node) {
      parent.appendChild(item);
    } else {
      parent.appendChild(document.createTextNode(String(item)));
    }
  }
}

export function clearNode(node) {
  while (node.firstChild) node.removeChild(node.firstChild);
}

export function formatCellValue(value) {
  if (value === null || value === undefined || value === "") return "-";
  if (Array.isArray(value)) {
    if (value.length === 0) return "-";
    if (Array.isArray(value[0])) {
      return value.map((inner) => inner.map((x) => (x === null || x === "" ? "-" : String(x))).join(" ")).join(", ");
    }
    return value.map((x) => (x === null || x === "" ? "-" : String(x))).join(", ");
  }
  return String(value).replace(/\n/g, "\\n").replace(/\t/g, "\\t");
}

// An address cut into its segments, each ending at a `/` or a `#`, as atoms of one line: a line breaks between
// segments first, and inside one only when that segment alone is wider than the line. Copying the address gives it
// whole, with no added character.
export function addressNodes(address) {
  const segments = String(address).match(/[^/#]*(?:[/#]|$)/g).filter(Boolean);
  return segments.map((seg) => el("span", { class: "addr-seg" }, seg));
}

export async function copyText(str) {
  if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
    try {
      await navigator.clipboard.writeText(str);
      return true;
    } catch (_) {
      // The clipboard refused: the copy goes through a textarea instead.
    }
  }
  // The textarea takes the focus to be selected; the focus goes back where it was once it is removed.
  const before = document.activeElement;
  const ta = document.createElement("textarea");
  ta.value = str;
  ta.className = "sr-only";
  document.body.appendChild(ta);
  ta.select();
  let ok = false;
  try {
    ok = document.execCommand("copy");
  } catch (_) {
    ok = false;
  }
  document.body.removeChild(ta);
  if (before && before !== document.body && typeof before.focus === "function" && before.isConnected !== false) before.focus();
  return ok;
}

// The width under which the top bar takes two lines, as the style sheet lays it out under its first breakpoint.
// Shared by what draws a narrow form of its own.
export const NARROW_QUERY = "(max-width: 639px)";
export function isNarrow() {
  try {
    return typeof window !== "undefined" && typeof window.matchMedia === "function" && window.matchMedia(NARROW_QUERY).matches;
  } catch (_) {
    return false;
  }
}
