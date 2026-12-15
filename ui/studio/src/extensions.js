// The frames of extensions: a file of its author that the page frames and never trusts. Each frame is an iframe
// with sandbox="allow-scripts" only (no token, no origin, no cookie) that talks to the page through one
// MessageChannel, by the operations `read`, `propose` and `ext_call`.
//
// The security invariant, held here and nowhere else: `unmountAllExtensions` removes every frame from the document
// and closes its port, synchronously, before the sheet `You confirm` is drawn, when a write commits and when the
// baseline digest changes; and no frame is made while the sheet is open. A frame therefore never sees the page
// while a write is being confirmed, and never outlives the state of the folder it was given.

import { READ_TOOLS } from "./envelope.js";
import { el } from "./dom.js";
import { labelOf } from "./messages.js";
import { currentRegion, invalidate, onRegionDrawn } from "./render.js";
import { callExtensionBackend, rpcRequest } from "./rpc.js";
import { app } from "./state.js";

// The frames made and not yet unmounted: { iframe, region, mounted, unmount }.
const frames = new Set();
// The regions whose frames the last unmount removed: they are drawn again when their slots may show a frame.
let unmountedRegions = new Set();
let onProposal = () => {};

// What the page does with the edits a frame proposes: `handler(extDef, edits, note)`.
export function setProposalHandler(handler) {
  onProposal = handler;
}

export function unmountAllExtensions() {
  for (const frame of Array.from(frames)) {
    if (frame.region) unmountedRegions.add(frame.region);
    frame.unmount();
  }
}

// Draws again the regions whose frames were unmounted: a slot that is still shown then mounts a new frame with a
// new channel, which starts from nothing and reads the folder as it now is.
export function remountExtensions() {
  const regions = Array.from(unmountedRegions);
  unmountedRegions = new Set();
  if (regions.length > 0) invalidate(...regions);
}

// After a load that draws the screen anew, no region waits to be drawn again for its frames.
export function forgetUnmountedExtensions() {
  unmountedRegions = new Set();
}

// A frame that a redraw of its region took out of the document is closed like any other.
onRegionDrawn(() => {
  for (const frame of Array.from(frames)) {
    if (frame.iframe.isConnected) frame.mounted = true;
    else if (frame.mounted) frame.unmount();
  }
});

const WRITE_KINDS = new Set(["part", "rule", "way of working", "skill", "tool", "passage", "file"]);

// Whether a line of a proposed change is an edit of the change language that an extension may propose: an array
// of strings whose length fits its first word. `fetch`, which reaches the network, is refused before this is asked.
export function isValidEditShape(arr) {
  if (!Array.isArray(arr) || arr.length < 2 || arr.some((x) => typeof x !== "string")) return false;
  const op = arr[0];
  if (op === "start") return arr.length === 2 || arr.length === 3;
  if (op === "write") return arr.length === 4 && WRITE_KINDS.has(arr[1]);
  if (op === "replace") return arr.length === 4;
  if (op === "set" || op === "row") return arr.length >= 3;
  if (op === "record" || op === "drop" || op === "pin") return arr.length === 2;
  if (op === "move") return arr.length === 3;
  if (op === "convert") return arr.length === 3 && (arr[2] === "heading" || arr[2] === "skill");
  return false;
}

// The edits of a proposed change text, one per line, or the code and reason of its refusal.
export function parseProposedChange(changeText, note) {
  const lines = String(changeText).replace(/\r\n/g, "\n").split("\n").filter((l) => !/^[ \t]*$/.test(l));
  if (lines.length === 0) return { ok: false, code: "change", reason: "change holds no edit line" };
  const edits = [];
  for (const line of lines) {
    let parsed;
    try {
      parsed = JSON.parse(line);
    } catch (_) {
      return { ok: false, code: "change", reason: "change line is not valid JSON" };
    }
    if (!Array.isArray(parsed) || typeof parsed[0] !== "string") return { ok: false, code: "change", reason: "change line must be a JSON array starting with op" };
    if (parsed[0] === "fetch") return { ok: false, code: "fetch", reason: "extensions cannot propose fetch edits" };
    if (!isValidEditShape(parsed)) return { ok: false, code: "change", reason: "invalid edit shape in change" };
    edits.push({ op: parsed[0], raw: parsed, note: note || "" });
  }
  return { ok: true, edits };
}

const onlyKeys = (msg, allowed) => Object.keys(msg).every((k) => allowed.includes(k));
const shape = (reason) => ({ ok: false, code: "shape", reason });

// `read`: one of the read tools, on the state on disk, with the token and the root of the page. The answer
// is the envelope as the program gave it, never the form the page reads it in for its own screens.
async function answerRead(msg) {
  if (!onlyKeys(msg, ["id", "op", "tool", "arguments"])) return shape("unexpected key on read message");
  if (typeof msg.tool !== "string" || (msg.arguments !== undefined && (typeof msg.arguments !== "object" || msg.arguments === null || Array.isArray(msg.arguments)))) {
    return shape("read requires string tool and object arguments");
  }
  if (!READ_TOOLS.includes(msg.tool)) return { ok: false, code: "tool", reason: "tool is not in the five read tools" };
  const args = msg.arguments || {};
  if (args.state !== undefined && args.state !== "disk") return shape("extensions may only read the current disk state");
  if (typeof args.from === "string" && (args.from.startsWith("dir:") || args.from.startsWith("facts:"))) return shape("extensions may not read dir: or facts: paths");
  if (msg.tool === "check" && args.behind) return shape("extensions may not trigger network package checks");
  // The folder is always the page's own: a folder the extension gave is never sent.
  const ctx = app.rpcCtx();
  const sendArgs = Object.assign({}, args);
  delete sendArgs.folder;
  delete sendArgs.root;
  if (ctx.root) sendArgs.folder = ctx.root;
  try {
    const res = await rpcRequest("tools/call", { name: msg.tool, arguments: sendArgs }, ctx.token);
    if (res && res.structuredContent && typeof res.structuredContent === "object") return { ok: true, result: res.structuredContent };
    return { ok: false, code: "read", reason: "the server gave no envelope" };
  } catch (err) {
    return { ok: false, code: "read", reason: (err && (err.message || err.kind)) || "read failed" };
  }
}

// `propose`: the edits are staged as a proposal, shown on `Change`. Nothing is written, and nothing enters the
// active change without `Keep`.
/** @param {any} msg @param {any} extDef */
function answerPropose(msg, extDef) {
  if (!onlyKeys(msg, ["id", "op", "change", "note"])) return shape("unexpected key on propose message");
  if (typeof msg.change !== "string" || (msg.note !== undefined && typeof msg.note !== "string")) {
    return shape("propose requires string change and optional string note");
  }
  const parsed = parseProposedChange(msg.change, msg.note);
  if (!parsed.ok) {
    return parsed;
  }
  const proposeFn = /** @type {any} */ (onProposal);
  proposeFn(extDef, parsed.edits, msg.note || "");
  return { ok: true, result: { staged: (parsed.edits ?? []).length } };
}

// `ext_call`: an extension reaches its own backend and no other.
/** @param {any} msg @param {any} extDef */
async function answerExtCall(msg, extDef) {
  if (!onlyKeys(msg, ["id", "op", "payload"]) || !Object.prototype.hasOwnProperty.call(msg, "payload")) {
    return shape("ext_call requires only id, op and payload");
  }
  const res = /** @type {any} */ (await callExtensionBackend(extDef.id, msg.payload, /** @type {any} */ (app.params).token || ""));
  return res.ok ? { ok: true, result: res.result } : { ok: false, code: res.code || "R08", reason: res.reason || "backend failed" };
}

// The answer to one message of a frame. A message that is no object, or that has another `op`, does nothing.
export async function answerExtensionMessage(msg, extDef) {
  if (!msg || typeof msg !== "object" || Array.isArray(msg) || typeof msg.op !== "string") return shape("message must be an object with string op");
  if (msg.op === "read") return answerRead(msg);
  if (msg.op === "propose") return answerPropose(msg, extDef);
  if (msg.op === "ext_call") return answerExtCall(msg, extDef);
  return shape("unknown op");
}

// The theme of the page changed: every live frame is told, on its own port, so that it need not start again to
// follow. The message carries the name of the theme and nothing else; a frame may ignore it.
export function tellExtensionsTheme(theme) {
  for (const frame of frames) frame.tell({ type: "theme", theme });
}

// Draws the frame of an extension in the region being drawn, or nothing while `You confirm` is open. The region
// that holds a frame is not drawn again while the frame lives: a redraw would make a new frame, which starts
// from nothing. `options.labelled: false` leaves out the line that names the extension, for a slot that names it
// itself. `options.fill: true` is for a place that has a height of its own: the frame takes that height.
export function renderExtensionFrame(extDef, slotContext, options) {
  if (app.confirmSheet) return null;

  const iframe = el("iframe", {
    class: "ext-frame-iframe",
    "data-el": "ext-frame-iframe",
    title: labelOf(extDef),
    sandbox: "allow-scripts",
    referrerpolicy: "no-referrer",
    src: "/ext/" + encodeURIComponent(extDef.id) + "/"
  });
  let channel = null;
  const frame = { iframe, region: currentRegion(), mounted: false, unmount: null, tell: null };

  const reply = (reqId, payload) => {
    if (!channel) return;
    const id = typeof reqId === "number" && Number.isFinite(reqId) ? reqId : null;
    channel.port1.postMessage(Object.assign({ id }, payload));
  };

  // Each load gives the document in the frame a new port, and closes the port of the load before: a request sent
  // by the document before is never answered to the one after. A frame loads again when its host moves in the page,
  // so a later load is no sign that it left the page of its extension.
  iframe.addEventListener("load", () => {
    if (!frames.has(frame) || !iframe.contentWindow) return;
    frame.mounted = true;
    if (channel) {
      try { channel.port1.close(); } catch (_) { /* a port already closed */ }
    }
    channel = new MessageChannel();
    channel.port1.onmessage = async (ev) => {
      if (!frames.has(frame)) return;
      const msg = ev.data;
      reply(msg && msg.id, await answerExtensionMessage(msg, extDef));
    };
    iframe.contentWindow.postMessage(
      {
        type: "init",
        extension: extDef.id,
        slot: extDef.slot,
        address: (slotContext && slotContext.address) || "",
        lang: app.lang,
        theme: app.theme,
        context: slotContext || {}
      },
      "*",
      [channel.port2]
    );
  });

  frame.tell = (message) => {
    if (channel) channel.port1.postMessage(message);
  };

  frame.unmount = () => {
    if (!frames.delete(frame)) return;
    if (channel) {
      try { channel.port1.close(); } catch (_) { /* a port already closed */ }
      channel = null;
    }
    if (iframe.parentNode) iframe.parentNode.removeChild(iframe);
  };
  frames.add(frame);

  const labelled = !(options && options.labelled === false);
  return el("div", { class: options && options.fill === true ? "ext-frame-wrap ext-frame-fill" : "ext-frame-wrap" }, labelled ? el("div", { class: "ext-frame-status muted" }, labelOf(extDef)) : null, iframe);
}
