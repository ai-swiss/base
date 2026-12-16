// Small pages that each break one rule of the look that lib/invariants.mjs holds on every screen (lookBreaches), and
// one page that breaks none. J17 plays them: a rule that never fires, or fires on a sound page, would let the sweep
// pass or fail for nothing.

const HEAD = '<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Rule</title><style>:root { --action: #0c0c0c; } body { margin: 16px; font: 16px/1.4 sans-serif; } .filled { background: var(--action); color: #fff; } .quiet { background: #fff; color: #b3261e; border: 1px solid #b3261e; }</style></head><body>';
const page = (body) => HEAD + body + '</body></html>\n';

// name -> [the page, at 390 px wide; the one breach it must give, or null for none]
export const LOOK_PAGES = {
  sound: [page('<p>A sentence that wraps as words do, at any width of the window.</p><button class="filled">One action</button>'), null],
  wrap: [page('<div style="width: 18px; overflow-wrap: anywhere">reception#confirm</div><p>A sentence that wraps as words do.</p>'), /^text wrapped letter by letter: "reception#confirm"/],
  cut: [page('<div style="width: 200px; overflow-x: auto"><table><tr><td style="min-width: 170px">A value</td><td><button>Try this</button></td></tr></table></div>'), /^a control is cut by the edge of its box: button "Try this"/],
  ask: [page('<div role="dialog" aria-modal="true"><p>Leave the editor?</p><button class="filled" data-el="ask-dialog-yes">Leave</button><button class="quiet" data-el="ask-dialog-keep">Keep editing</button></div>'), /^the ask dialog fills its destructive answer/],
  field: [page('<div data-el="try-panel"><ul>' + '<li style="height: 120px">A mode of Try</li>'.repeat(8) + '</ul><input type="text" aria-label="Request"></div>'), /^the field of the task is below the first screen at 390 px/],
};
