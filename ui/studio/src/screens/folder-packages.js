// The zone `Mounted packages` of the Folder: each package with its tag and where it is mounted, `Renew` for one
// that is behind, `Check for updates`, and the form `Bring in a package`. Renew and the form stage an edit in the
// active change; the form keeps what is typed in the state of the screen, so its fields never redraw.

import { actionButton } from "../actions.js";
import { el } from "../dom.js";
import { t } from "../messages.js";
import { declareRegions, invalidate, region } from "../render.js";
import { renderHelpTip } from "../components/help-tip.js";
import { renderRefusalBox } from "../components/refusal.js";
import { offeredAction, stageRepair } from "./folder-actions.js";
import { packagesOf } from "./folder-model.js";

declareRegions("folder.packages");

function toggleBringForm(state) {
  state.bringPkgOpen = !state.bringPkgOpen;
  invalidate("folder.packages");
}

function renderHead(state, app) {
  const check = offeredAction(state, app, "check-updates");
  return el(
    "div",
    { class: "zone-head" },
    el("div", { class: "row-inline title-row" }, el("h2", {}, t("S.folder.packages")), renderHelpTip("S.help.packages")),
    el(
      "div",
      { class: "row-actions" },
      check ? actionButton(check, { "data-el": "folder-btn-check-updates" }) : null,
      app.tools.has("run")
        ? el("button", { type: "button", class: "btn", "data-el": "folder-btn-bring-pkg", onClick: () => toggleBringForm(state) }, t("S.folder.bring_package"))
        : null
    )
  );
}

function renderPackageRow(p, app) {
  const renew = () =>
    stageRepair([{ op: "fetch", where: p.package, repo: p.repository, tag: p.newest, folder: p.folder && p.folder !== "." ? p.folder : undefined }], app);
  return el(
    "li",
    { class: "pkg-row" },
    el("span", { class: "pkg-name" }, p.package || ""),
    el("span", { class: "mono muted" }, [p.tag, p.mounted_in === "." ? t("S.folder.pkg_mounted_root") : p.mounted_in ? t("S.folder.pkg_mounted_in", { part: p.mounted_in }) : ""].filter(Boolean).join(" · ")),
    p.behind === "yes" && app.tools.has("run") ? el("button", { type: "button", class: "btn", "data-el": "folder-btn-renew-pkg", onClick: renew }, t("S.folder.renew")) : null
  );
}

// `required`: without a repository nothing is fetched, and the browser says the field is needed, never a press
// that does nothing.
function packageField(labelKey, state, key, required) {
  return el(
    "label",
    { class: "field-label" },
    el("span", {}, t(labelKey)),
    el("input", {
      type: "text",
      class: "input",
      required,
      value: state[key],
      onInput: (ev) => {
        state[key] = ev.target.value;
      }
    })
  );
}

function renderBringForm(state, app) {
  const submit = (ev) => {
    ev.preventDefault();
    if (!state.bringPkgRepo.trim()) return;
    const edit = {
      op: "fetch",
      where: state.bringPkgPath.trim() || undefined,
      repo: state.bringPkgRepo.trim(),
      tag: state.bringPkgTag.trim() || undefined,
      folder: state.bringPkgFolder.trim() || undefined
    };
    stageRepair([edit], app);
  };
  return el(
    "form",
    { class: "inline-form", "data-el": "folder-bring-pkg-form", onSubmit: submit },
    packageField("S.folder.pkg_path", state, "bringPkgPath", false),
    packageField("S.folder.pkg_repo", state, "bringPkgRepo", true),
    packageField("S.folder.pkg_tag", state, "bringPkgTag", false),
    packageField("S.folder.pkg_folder", state, "bringPkgFolder", false),
    el("button", { type: "submit", class: "btn" }, t("S.folder.pkg_stage"))
  );
}

function renderPackagesBody(state, app) {
  const pkgs = packagesOf(state);
  return [
    renderHead(state, app),
    state.packagesError ? renderRefusalBox(state.packagesError, app) : null,
    pkgs.length > 0 ? el("ul", { class: "pkg-list" }, pkgs.map((p) => renderPackageRow(p, app))) : null,
    state.bringPkgOpen ? renderBringForm(state, app) : null
  ];
}

// The zone is drawn when the folder mounts a package or the page can fetch one.
export function renderPackages(state, app) {
  if (packagesOf(state).length === 0 && !app.tools.has("run") && !state.packagesError) return null;
  return region("folder.packages", el("section", { class: "zone card", "data-el": "folder-packages" }), () => renderPackagesBody(state, app));
}
