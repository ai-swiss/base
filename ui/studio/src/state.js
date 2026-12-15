// The state of the page: every field, its first value and what it means, with the plain changes made to it. No DOM.
// The object is sealed: a field created anywhere else throws, so the whole state is read here.

export const app = Object.seal({
  // --- The route, read from the fragment ---
  screen: "folder",
  params: {},
  // The pieces of the fragment the grammar does not know, shown in a banner.
  fragmentWarnings: [],
  lang: "en",
  theme: "light",
  // The root the screen was last loaded for; null before the first load.
  loadedRoot: null,
  // Set by a choice of the palette that opens another screen: the heading of that screen takes the focus once drawn.
  focusHeadingAfterNav: false,
  // Set by a link that sends to a section of a screen (Not yet agreed on Changes): the `data-el` of that section,
  // whose heading takes the focus once the screen is drawn; null otherwise.
  focusSectionAfterNav: /** @type {string | null} */ (null),

  // --- The session with the server ---
  rootName: "",
  roots: [],
  tools: new Set(),
  config: { views: [], extensions: [], messages: {} },
  // The HTTP status of a /studio-config the server could not give; null when the configuration was read.
  configUnread: null,
  // The title of each root of the selector, by alias, and the roots already asked.
  rootTitles: {},
  rootTitlesAsked: new Set(),
  // The digest every answer is held against: of one root, and whether an answer showed another digest.
  baseline: { root: null, digest: null, changed: false },
  // The kind and description of every thing a `find` or the `object` facts have listed, by address, for the
  // baseline digest: a list that names a thing by its address alone shows the same title as its card.
  seenDescriptions: new Map(),
  // The `facts` of titles and delivery, read once per root and baseline digest.
  deliveredFacts: { key: null, value: null },
  // The lines of `facts` the screens of a thing read beside `at`, once per root and digest (thing-facts.js).
  thingFacts: { key: null, value: null },
  // The calls the screen shown has made, for `Commands`.
  screenCalls: [],

  // --- What the screens hold ---
  latestCheck: null,
  cachedThings: [],
  titles: {},
  // The state of the screen shown, made by its load; null while it loads.
  screenState: null,
  // What `Try` opens with when a card or a thing sends there; read once.
  tryPrefill: null,
  // Whether the filter panel of a narrow Folder opens again after a load.
  keepFolderFiltersOpen: false,

  // --- The change being prepared ---
  pendingEdits: [],
  stagedExtension: null,
  extensionProposal: null,

  // --- The dialogs over the page ---
  // The open ones, the last opened last: { name, opener, openerKey }. Escape closes the last.
  overlays: [],
  guideOpen: false,
  guideTab: "quick",
  aiBridge: null,
  confirmSheet: null,
  askDialog: null,
  palette: { open: false, query: "", selectedIndex: 0, status: "", findHits: [] },
  healthPopoverOpen: false,
  menuOpen: false,
  // Whether the drawer of a thing-drawer extension is open: it stays open from one thing to the next.
  thingDrawerOpen: false,

  // --- The documentation ---
  // The list of GET /docs; null before it is read.
  docsList: null,
  // The HTTP status of a GET /docs that failed (0 for a network failure); null otherwise.
  docsUnread: null,
  docsQuery: "",
  activeDoc: null,

  // --- What the banners say ---
  networkError: null,
  // A tools/call that has not answered for a while, `{ tool }`: said in the banners until it answers.
  stillRunning: null,
  // The fault of a call a control sent after the screen had loaded: said in the same banner, until the next call.
  // The screen keeps what it shows and what was typed.
  callFault: null,
  noticeRefusal: null,
  // A refusal whose sentence stands as a notice (a write refused because the folder moved): the refusal is held,
  // and its sentence is made when the banner is drawn, in the language of the page then.
  noticeOf: null,
  lastWrite: null,
  // What the toast says, as a key of the register and its values; null when none shows.
  toast: null,

  activeRootAlias() {
    if (this.roots.length > 0) return this.params.root || this.roots[0];
    return "";
  },

  activeRootName() {
    return this.activeRootAlias() || this.rootName || "";
  },

  rpcCtx() {
    return { token: this.params.token || "", root: this.activeRootAlias() };
  },

  // The titles of the things of the root shown; the title of the root itself also names it in the selector. The one
  // writer of `app.titles` besides `switchRoot`, which empties them.
  setTitles(titles) {
    this.titles = titles || {};
    const own = this.titles["."];
    if (typeof own === "string" && own && this.roots.length > 1) this.rootTitles[this.activeRootAlias()] = own;
  },

  addPendingEdit(edit) {
    this.lastWrite = null;
    this.pendingEdits.push(edit);
  },

  removePendingEdit(index) {
    this.pendingEdits.splice(index, 1);
    if (this.pendingEdits.length === 0) this.stagedExtension = null;
  },

  // Removes these edit objects, by identity: an edit removed meanwhile is simply no longer there.
  removePendingEdits(edits) {
    const gone = new Set(edits);
    this.pendingEdits = this.pendingEdits.filter((ed) => !gone.has(ed));
    if (this.pendingEdits.length === 0) this.stagedExtension = null;
  },

  clearPendingEdits() {
    this.pendingEdits = [];
    this.stagedExtension = null;
    this.extensionProposal = null;
  },

  // The edits an extension proposed join the active change only when the person keeps them.
  acceptExtensionProposal() {
    if (!this.extensionProposal) return;
    this.stagedExtension = this.extensionProposal.ext;
    this.pendingEdits.push(...this.extensionProposal.edits);
    this.extensionProposal = null;
  },

  discardExtensionProposal() {
    this.extensionProposal = null;
  },

  // The edits of the active change with those an extension proposes, as the tab `Change` counts them.
  draftCount() {
    return this.pendingEdits.length + (this.extensionProposal ? this.extensionProposal.edits.length : 0);
  }
});

// A baseline starts for a root: no digest yet, nothing seen to change, and nothing remembered of the state before.
export function startBaseline(root) {
  app.baseline = { root, digest: null, changed: false };
  app.seenDescriptions.clear();
  app.deliveredFacts = { key: null, value: null };
  app.thingFacts = { key: null, value: null };
}

export function restartBaseline() {
  startBaseline(app.baseline.root);
}

// The writers of the baseline digest: a write that committed sets the state after and nothing is changed any more
// (`setBaselineDigest`); the first answer of a root gives its digest and leaves what was seen (`adoptBaselineDigest`).
// No other module assigns `app.baseline.digest`, and a unit test holds the source to that.
export function setBaselineDigest(digest) {
  app.baseline.digest = digest || null;
  app.baseline.changed = false;
}

export function adoptBaselineDigest(digest) {
  app.baseline.digest = digest || null;
}

export function getBaselineDigest() {
  return app.baseline.digest;
}

// Two answers that disagree (a count and its list, read by two calls) mean that the folder changed between them.
export function markFolderChanged() {
  app.baseline.changed = true;
}

export function isFolderChanged() {
  return app.baseline.changed;
}

// Everything held for the root shown goes when another root is shown.
export function switchRoot(alias) {
  startBaseline(alias);
  app.titles = {};
  app.latestCheck = null;
  app.cachedThings = [];
  app.lastWrite = null;
}

export function resetScreenCalls() {
  app.screenCalls = [];
}

export function getScreenCalls() {
  return app.screenCalls.slice();
}
