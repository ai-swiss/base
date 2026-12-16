// The fixed shell of the page, built once at boot: the top bar, the main region with its banners, its screen and
// its list of commands, the drawer and the dialogs. Each part is a region drawn alone (render.js); the shell
// itself is never drawn again.
//
//   a.skip-link
//   header              region "chrome"
//   main#main
//     div#banners       region "banners"
//     div#screen        region "screen"    (a screen declares its own regions inside it)
//     div#commands      region "commands"
//   aside#drawer        region "drawer"    (the guide, or the frame of a thing-drawer extension beside a Thing)
//   div#overlays        regions "bridge", "sheet", "ask", "palette"
//   div#toast           region "toast"     (role status: what it holds is said when it changes)

import { renderBanners } from "./banners.js";
import { renderChrome } from "./chrome.js";
import { el } from "./dom.js";
import { t } from "./messages.js";
import { declareRegions, defineRegion } from "./render.js";
import { app } from "./state.js";
import { renderAiBridgeDialog } from "./components/ai-bridge.js";
import { renderAskDialog } from "./components/ask-dialog.js";
import { renderCommandsDisclosure } from "./components/call-details.js";
import { renderConfirmSheet } from "./components/confirm-sheet.js";
import { renderGuideDrawer } from "./components/guide-drawer.js";
import { renderCommandPalette } from "./components/palette.js";
import { renderToast } from "./components/toast.js";
import { renderThingDrawer } from "./screens/thing-drawer.js";

declareRegions("chrome", "banners", "screen", "commands", "drawer", "bridge", "sheet", "ask", "palette", "toast");

function skipLink() {
  return el(
    "a",
    {
      class: "skip-link",
      href: "#main",
      // The link moves the focus to the main region without touching the fragment, which holds the route.
      onClick: (ev) => {
        ev.preventDefault();
        const main = document.getElementById("main");
        main.focus();
        main.scrollIntoView();
      }
    },
    t("S.chrome.skip_to_main")
  );
}

// Builds the shell inside `root` and defines its regions. `drawScreen` returns what the screen region holds.
export function buildShell(root, drawScreen) {
  const header = el("header", { class: "chrome-header", "data-el": "chrome-header" });
  const banners = el("div", { id: "banners" });
  const screen = el("div", { id: "screen" });
  const commands = el("div", { id: "commands" });
  const drawer = el("aside", { id: "drawer" });
  const overlay = (name) => el("div", { "data-region": name });
  const hosts = { bridge: overlay("bridge"), sheet: overlay("sheet"), ask: overlay("ask"), palette: overlay("palette") };
  const toast = el("div", { id: "toast", class: "toast-region", role: "status", "aria-live": "polite" });
  const skip = skipLink();

  defineRegion("chrome", header, () => renderChrome(app));
  defineRegion("banners", banners, () => renderBanners(app));
  defineRegion("screen", screen, drawScreen);
  // The list stays unfolded across a redraw when the person had unfolded it.
  defineRegion("commands", commands, () => renderCommandsDisclosure(Boolean(commands.firstChild && commands.firstChild.open)));
  // One drawer at a time: the guide opens on Page 0 only, the drawer of an extension on a Thing only.
  defineRegion("drawer", drawer, () => (app.guideOpen ? renderGuideDrawer(app.guideOpen, app) : renderThingDrawer(app)));
  defineRegion("bridge", hosts.bridge, () => renderAiBridgeDialog(app.aiBridge, app));
  // No frame of an extension is in the document while the sheet is: openConfirmSheet (overlays.js) unmounts them
  // before the sheet is drawn, so the draw only draws.
  defineRegion("sheet", hosts.sheet, () => renderConfirmSheet(app.confirmSheet, app));
  defineRegion("ask", hosts.ask, () => renderAskDialog(app.askDialog));
  defineRegion("palette", hosts.palette, () => renderCommandPalette(app.palette, app));
  defineRegion("toast", toast, () => renderToast(app.toast));

  root.replaceChildren(
    skip,
    header,
    el("main", { class: "studio-main main-content", "data-el": "main-content", id: "main", tabIndex: "-1" }, banners, screen, commands),
    drawer,
    el("div", { id: "overlays" }, hosts.bridge, hosts.sheet, hosts.ask, hosts.palette),
    toast
  );
  // The words of the skip link follow the language of the page.
  return { relabel: () => { skip.textContent = t("S.chrome.skip_to_main"); } };
}
