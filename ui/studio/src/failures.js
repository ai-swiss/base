// A call that failed, in the words of the page. Anything thrown becomes one of these kinds, so that no failure
// stays in the console alone: `network`, `timeout` (a read that did not answer within its limit, the limit in
// seconds as its code), `denied` (a token or a request the server refuses, 401 or 403), `rpc` (the server answered,
// but no result), and `internal` for an error of the page itself.

import { t } from "./messages.js";

const KINDS = ["network", "timeout", "denied", "rpc"];

export function asFailure(thrown) {
  if (thrown && typeof thrown === "object" && KINDS.includes(thrown.kind)) {
    return { kind: thrown.kind, code: thrown.code === undefined ? "" : thrown.code, message: thrown.message || "" };
  }
  return { kind: "internal", code: "", message: thrown instanceof Error ? thrown.message : String(thrown) };
}

export function failureText(failure) {
  const f = failure || {};
  if (f.kind === "denied") return t("S.chrome.err_403");
  if (f.kind === "network") return t("S.chrome.err_network");
  if (f.kind === "timeout") return t("S.chrome.err_timeout", { s: f.code });
  if (f.kind === "internal") return t("S.chrome.err_internal", { message: f.message || "" });
  return t("S.chrome.err_rpc", { code: f.code || "", message: f.message || "" });
}
