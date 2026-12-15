// The string literals of a JavaScript source, each with where it stands: what call, array or object it is an
// argument, an element or a value of. No syntax tree: a lexer and a stack of open brackets, enough to tell a text
// handed to the page from a tag, a class or a key. A literal, comment or template that the text does not close stops
// the lexer with the file and the line where it opens: every scan ends at the end of the text.

const KEYWORDS_BEFORE_REGEX = new Set(["return", "typeof", "case", "in", "of", "delete", "void", "throw", "new", "else", "do"]);
const NOT_A_CALLEE = new Set(["if", "for", "while", "switch", "catch", "return", "typeof", "function", "await", "in", "of"]);

// A punctuator after which `/` divides: it closes an operand, as `)` does (`i++ / 2`).
const ENDS_OPERAND = new Set([")", "]", "}", "++", "--"]);

export function lex(text, file = "the source") {
  const tokens = [];
  let i = 0;
  let line = 1;
  const push = (type, value) => tokens.push({ type, value, line });
  const unterminated = (what, at) => new Error(`${file}:${at}: ${what} that the text does not close`);
  const regexMayStart = () => {
    const p = tokens[tokens.length - 1];
    if (!p) return true;
    if (p.type === "ident") return KEYWORDS_BEFORE_REGEX.has(p.value);
    if (p.type === "punct") return !ENDS_OPERAND.has(p.value);
    return false;
  };
  const template = () => {
    // i stands after the opening backtick or after the `}` that closes an expression.
    const opened = line;
    let chunk = "";
    while (i < text.length && text[i] !== "`") {
      if (text[i] === "\\") { chunk += text[i + 1]; i += 2; continue; }
      if (text[i] === "$" && text[i + 1] === "{") {
        push("str", chunk); chunk = "";
        i += 2;
        push("punct", "${");
        code("}");
        push("punct", "}");
        continue;
      }
      if (text[i] === "\n") line++;
      chunk += text[i++];
    }
    if (i >= text.length) throw unterminated("a template literal", opened);
    i++;
    push("str", chunk);
  };
  const code = (until) => {
    let depth = 0;
    while (i < text.length) {
      const c = text[i];
      if (c === "\n") { line++; i++; continue; }
      if (/\s/.test(c)) { i++; continue; }
      if (c === "/" && text[i + 1] === "/") { while (i < text.length && text[i] !== "\n") i++; continue; }
      if (c === "/" && text[i + 1] === "*") {
        const end = text.indexOf("*/", i + 2);
        if (end === -1) throw unterminated("a block comment", line);
        for (let k = i; k < end; k++) if (text[k] === "\n") line++;
        i = end + 2; continue;
      }
      if (c === '"' || c === "'") {
        let s = ""; i++;
        while (text[i] !== c) {
          if (i >= text.length || text[i] === "\n") throw unterminated("a string literal", line);
          if (text[i] === "\\") {
            // A backslash before a line end continues the literal on the next line: one escape of two or three characters.
            const width = text[i + 1] === "\r" && text[i + 2] === "\n" ? 3 : 2;
            if (text[i + width - 1] === "\n") line++;
            s += text.slice(i, i + width); i += width;
          } else s += text[i++];
        }
        i++;
        push("str", unescape(s)); continue;
      }
      if (c === "`") { i++; push("punct", "`"); template(); push("punct", "`end"); continue; }
      if (c === "/" && regexMayStart()) {
        let k = i + 1, inClass = false;
        while (text[k] !== "/" || inClass) {
          if (k >= text.length || text[k] === "\n") throw unterminated("a regular expression literal", line);
          if (text[k] === "\\") k++;
          else if (text[k] === "[") inClass = true;
          else if (text[k] === "]") inClass = false;
          k++;
        }
        k++;
        while (/[a-z]/.test(text[k])) k++;
        push("regex", text.slice(i, k)); i = k; continue;
      }
      if (/[A-Za-z_$]/.test(c)) {
        let k = i + 1;
        while (/[\w$]/.test(text[k])) k++;
        push("ident", text.slice(i, k)); i = k; continue;
      }
      if (/[0-9]/.test(c)) {
        let k = i + 1;
        while (/[\w.]/.test(text[k])) k++;
        push("num", text.slice(i, k)); i = k; continue;
      }
      if (until && c === until && depth === 0) { i++; return; }
      if (c === "{") depth++;
      if (c === "}") depth--;
      const three = text.slice(i, i + 3), two = text.slice(i, i + 2);
      const op = ["===", "!==", "...", "**=", "&&=", "||=", "??="].includes(three) ? three
        : ["==", "!=", "=>", "&&", "||", "??", "?.", "+=", "-=", "<=", ">=", "++", "--"].includes(two) ? two : c;
      push("punct", op); i += op.length;
    }
  };
  code(null);
  return tokens;
}

// The value JavaScript gives a string literal's escapes: a single-character escape, a hex or Unicode escape, and a line
// continuation (a backslash before a line terminator), which stands for nothing.
const SINGLE_ESCAPES = { n: "\n", t: "\t", r: "\r", b: "\b", f: "\f", v: "\v", "0": "\0" };
const LINE_TERMINATOR = /^(?:\r\n|[\n\r\u2028\u2029])$/;
function unescape(s) {
  return s.replace(/\\(u\{[0-9a-fA-F]+\}|u[0-9a-fA-F]{4}|x[0-9a-fA-F]{2}|\r\n|[\s\S])/g, (m, e) => {
    if (LINE_TERMINATOR.test(e)) return "";
    if (e[0] === "u") return String.fromCodePoint(parseInt(e.replace(/[u{}]/g, ""), 16));
    if (e[0] === "x") return String.fromCharCode(parseInt(e.slice(1), 16));
    return SINGLE_ESCAPES[e] ?? e;
  });
}

// Each string literal of `text` as {value, line, where, compared, isKey, assignedTo}.
// `where` is the open brackets around the literal, outermost first, each one of:
//   {kind: "call", callee, arg, first}  an argument of a call: its rank, and the first argument when it is a literal;
//   {kind: "object", key}               a value of an object literal, under that key;
//   {kind: "array", receiver}           an element of an array literal; `receiver` when a method is called on it;
//   {kind: "group"}, {kind: "template"}, {kind: "index"}.
// `compared` is true beside ===, !==, == or !=; `isKey` for the key of an object literal; `assignedTo` names the
// property a statement assigns the literal to (`node.textContent = "..."`), when no call stands between.
export function stringLiterals(text, file) {
  const tokens = lex(text, file);
  const out = [];
  const stack = [];
  let assign = null;
  const EQ = new Set(["===", "!==", "==", "!="]);
  const CLOSES = new Set([")", "]", "}", "`end"]);
  for (let n = 0; n < tokens.length; n++) {
    const tk = tokens[n], prev = tokens[n - 1], next = tokens[n + 1];
    const top = stack[stack.length - 1];
    if (tk.type === "punct") {
      if (tk.value === "(") {
        const call = prev && ((prev.type === "ident" && !NOT_A_CALLEE.has(prev.value)) || (prev.type === "punct" && (prev.value === ")" || prev.value === "]")));
        stack.push(call ? { kind: "call", callee: prev.type === "ident" ? prev.value : "", arg: 0, first: null } : { kind: "group" });
      } else if (tk.value === "[") {
        const index = prev && (prev.type === "ident" || (prev.type === "punct" && (prev.value === ")" || prev.value === "]")));
        stack.push(index ? { kind: "index" } : { kind: "array", receiver: false });
      } else if (tk.value === "{") {
        stack.push({ kind: "object", key: null });
      } else if (tk.value === "${") {
        stack.push({ kind: "group" });
      } else if (tk.value === "`") {
        stack.push({ kind: "template" });
      } else if (CLOSES.has(tk.value)) {
        const closed = stack.pop();
        if (closed && closed.kind === "array" && next && (next.value === "." || next.value === "?.")) closed.receiver = true;
        if (assign && stack.length < assign.depth) assign = null;
      } else if (tk.value === ",") {
        if (top && top.kind === "call") top.arg++;
        if (top && top.kind === "object") top.key = null;
        if (assign && stack.length === assign.depth) assign = null;
      } else if (tk.value === ";") {
        if (assign && stack.length <= assign.depth) assign = null;
      } else if (tk.value === ":" && top && top.kind === "object" && prev && (prev.type === "ident" || prev.type === "str")) {
        const before = tokens[n - 2];
        if (before && before.type === "punct" && (before.value === "{" || before.value === ",")) top.key = prev.value;
      } else if (tk.value === "=" && prev && prev.type === "ident" && tokens[n - 2] && tokens[n - 2].value === ".") {
        assign = { to: prev.value, depth: stack.length };
      }
      continue;
    }
    if (tk.type !== "str") continue;
    if (top && top.kind === "call" && top.arg === 0 && prev && prev.value === "(") top.first = tk.value;
    const between = assign ? stack.slice(assign.depth) : [];
    out.push({
      value: tk.value,
      line: tk.line,
      where: stack.map((s) => ({ of: s, arg: s.arg, key: s.key })),
      compared: Boolean((prev && EQ.has(prev.value)) || (next && EQ.has(next.value))),
      isKey: Boolean(next && next.value === ":" && top && top.kind === "object" && prev && (prev.value === "{" || prev.value === ",")),
      assignedTo: assign && between.every((s) => s.kind === "group" || s.kind === "array" || s.kind === "template") ? assign.to : null
    });
  }
  // What is known of a bracket only once it closes (a method called on an array) is read at the end.
  for (const l of out) l.where = l.where.map((w) => ({ kind: w.of.kind, callee: w.of.callee, first: w.of.first, receiver: w.of.receiver, arg: w.arg, key: w.key }));
  return out;
}
