#!/usr/bin/env node
// A person's approval of one call that writes or runs, checked before it reaches `base serve`. An approval is a
// signature over the operation, its subject (the witness of what the person was shown: the `v3:` witness of a
// `change` for `keep`, the `r3:` run witness for `run`; or the digest of the call's arguments for every other call),
// the signer's name, a random nonce and an expiry. The relay forwards a gated call
// only with an approval that verifies, and each nonce once: consumed nonces are written to the audit log before the
// call is forwarded and read back at start, so a restart does not let an approval run again.
//
//   node contrib/attest-relay.mjs --sign   --op <op> (--expect <witness> | --arguments <json>) --key <pem-file>
//                                         [--signer <name>] [--valid-for <s>]
//   node contrib/attest-relay.mjs --verify --op <op> (--expect <witness> | --arguments <json>) --token <json|file>
//                                         (--pubkey <pem-file> | --allowed-signers <file>) [--rp-id <id>] [--origin <url>]
//   node contrib/attest-relay.mjs --serve  --upstream <http://127.0.0.1:port> --audit-log <file>
//                                         (--pubkey <pem-file> | --allowed-signers <file>)
//                                         [--port <n>] [--rp-id <id>] [--origin <url>] [--timeout <s>]
//
// The variable BASE_UPSTREAM_TOKEN, when set, holds the token of the upstream `base serve --http`, which the relay
// then sends itself. The relay draws a token of its own at start, prints it once on standard error
// (`attest-relay: token=<token>`), and answers 401 to every request without `Authorization: Bearer <that token>`, so
// that another local process, of any user, cannot borrow the server's token through it. Without the variable the
// client sends the server's token itself and the relay passes it on.
//
// Three kinds of signature, with no dependency: `crypto` (an Ed25519 or ECDSA P-256 key), `webauthn` (a passkey
// assertion, with User Presence and User Verification required) and `ssh` (`ssh-keygen -Y verify` against an
// allowed_signers file). A client gives the approval in `params._meta.attestation` of the call, or in the header
// `x-base-attestation` (the token in base64) when it cannot add to the call.
//
// Invariants: the relay listens on 127.0.0.1 and forwards to a loopback upstream only; it checks `Host` and `Origin`
// as `base serve --http` does, takes one JSON-RPC object as `application/json` up to 1 MiB, and serves /mcp alone.
// Every `tools/call` is gated except the read-only tools named below, so a tool the relay does not know is gated; a
// `change` whose edit lines hold a `fetch` contacts a host, and is gated on its arguments.

import { spawnSync } from "node:child_process";
import {
  createHash,
  createPrivateKey,
  createPublicKey,
  randomBytes,
  sign as cryptoSign,
  timingSafeEqual,
  verify as cryptoVerify,
} from "node:crypto";
import { appendFileSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import http from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { DEFAULT_TIMEOUT_SECONDS, fail, readWords, runMain, timeoutSeconds, wholeNumber } from "./lib/cli.mjs";
import { isLoopbackHost } from "./lib/net.mjs";
import { programEnv, programFault, resolveProgram } from "./lib/program.mjs";

const MODULE_NAME = "attest-relay";
const ATTEST_DOMAIN = "base.attest.v2";
const AUDIT_SCHEMA = "base.attest-log.v2";
// Records of the first form of approval, whose payload had no nonce. Such an approval never verifies under the
// domain above, so its record holds nothing the relay must remember.
const AUDIT_SCHEMA_WITHOUT_NONCE = "base.attest-log.v1";
const SSH_NAMESPACE = "base-witness@a-i.swiss";
const ARGUMENTS_SUBJECT_RE = /^args:sha256:[0-9a-f]{64}$/;
const NONCE_RE = /^[0-9a-f]{32}$/;
const NOT_AFTER_RE = /^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}Z$/;
// A signer name sits on one line of the signed payload: printable, no line break, bounded.
const SIGNER_RE = /^[^\u0000-\u001f\u007f]{1,200}$/;
const OP_RE = /^[A-Za-z0-9_-]{1,64}$/;
const MAX_BODY_BYTES = 1048576;
// An approval lasts 15 minutes unless the signer says otherwise, and never more than a day: the relay refuses an
// expiry further away, so no approval outlives a day of audit log.
const DEFAULT_VALIDITY_SECONDS = 900;
const MAX_VALIDITY_SECONDS = 86400;
// ssh-keygen gets its input whole and asks nothing; a limit still ends a verification that hangs. It is started by
// its absolute path, found in the fixed entries of PATH (lib/program.mjs), never in the current directory, where a
// file could stand in for the verifier and accept every signature.
const SSH_KEYGEN_TIMEOUT_MS = 30000;

// The tools of `base serve` that read only, in every call. Every other tool name needs an approval: a tool the server
// gains later, a folder tool of `--expose-tools`, and a name the server no longer offers are gated until named here.
const READ_ONLY_TOOLS = new Set(["facts", "at", "find", "why", "check", "runs"]);
// `change` prints and writes nothing, except that a `fetch` line among its edits contacts a host: such a call is
// gated on its arguments, and so is a call whose edits the relay cannot read as edit lines.
const FETCHING_TOOL = "change";
// The gated tools whose call carries the witness of what the person was shown, the member that holds it and its form:
// their approval covers that witness, and a call of them without one is refused.
const WITNESS_TOOLS = {
  keep: { member: "witness", re: /^v3:[0-9a-f]{64}$/, what: "witness of change", shape: "v3: and 64 hexadecimal digits", missing: "the witness its change printed: call change first" },
  run: { member: "expect", re: /^r3:[0-9a-f]{64}$/, what: "run witness", shape: "r3: and 64 hexadecimal digits", missing: "the witness of a preview: preview first" },
};

/** True when `value` is the witness `op` carries. @param {string} op @param {string} value */
function isWitnessOf(op, value) {
  return Object.hasOwn(WITNESS_TOOLS, op) && WITNESS_TOOLS[/** @type {keyof typeof WITNESS_TOOLS} */ (op)].re.test(value);
}

/** True when a `tools/call` of `name` may need an approval: every tool that is not read-only in every call. @param {unknown} name */
export function isGatedToolName(name) {
  return typeof name === "string" && !READ_ONLY_TOOLS.has(name);
}

/** True when the edits of a `change` hold a line `fetch`, or cannot be read as edit lines (one JSON array a line). */
/** @param {unknown} edits */
function editsMayFetch(edits) {
  if (edits === undefined || edits === null) return false;
  if (typeof edits !== "string") return true;
  for (const line of edits.split("\n")) {
    if (line.trim() === "") continue;
    let edit;
    try {
      edit = JSON.parse(line);
    } catch {
      return true;
    }
    if (!Array.isArray(edit) || edit[0] === "fetch") return true;
  }
  return false;
}

/** True when this `tools/call` needs an approval. @param {unknown} name @param {any} args */
function isGatedCall(name, args) {
  if (!isGatedToolName(name)) return false;
  if (name !== FETCHING_TOOL) return true;
  return !args || typeof args !== "object" || Array.isArray(args) || editsMayFetch(args.edits);
}

/** @param {unknown} value @returns {string} */
function canonicalJson(value) {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(",")}]`;
  if (value && typeof value === "object") {
    const rec = /** @type {Record<string, unknown>} */ (value);
    const keys = Object.keys(rec).sort();
    return `{${keys.map((k) => `${JSON.stringify(k)}:${canonicalJson(rec[k])}`).join(",")}}`;
  }
  return JSON.stringify(value);
}

/**
 * What an approval of a call covers: for `keep` and `run`, the witness the call carries (`arguments.witness`,
 * `arguments.expect`), which they must carry; for every other call, `args:sha256:<hex>` of the arguments. Returns
 * `{ subject }` or `{ reason }`.
 */
export function approvalSubject(op, args) {
  if (!args || typeof args !== "object" || Array.isArray(args)) return { reason: "the call has no arguments object" };
  if (Object.hasOwn(WITNESS_TOOLS, op)) {
    const { member, re, what, shape, missing } = WITNESS_TOOLS[/** @type {keyof typeof WITNESS_TOOLS} */ (op)];
    if (!Object.hasOwn(args, member)) return { reason: `${op} needs arguments.${member}, ${missing}` };
    if (typeof args[member] !== "string" || !re.test(args[member])) {
      return { reason: `arguments.${member} is not a ${what} (${shape}): ${String(args[member])}` };
    }
    return { subject: args[member] };
  }
  return { subject: `args:sha256:${createHash("sha256").update(canonicalJson(args), "utf8").digest("hex")}` };
}

function isoSeconds(ms) {
  return new Date(ms).toISOString().replace(/\.[0-9]{3}Z$/, "Z");
}

// The bytes a person signs: a domain of its own, so a signature made for another purpose never verifies here. Every
// part is checked before it is written, one per line, so no part can carry another.
function canonicalAttestPayload({ op, expect, signer, nonce, notAfter }) {
  if (typeof op !== "string" || !OP_RE.test(op) || !isGatedToolName(op)) throw new Error(`unsupported attested operation: ${op}`);
  if (typeof expect !== "string" || !(isWitnessOf(op, expect) || ARGUMENTS_SUBJECT_RE.test(expect))) {
    throw new Error(`invalid subject (the witness ${op} takes, or args:sha256:<hex>): ${expect}`);
  }
  if (typeof signer !== "string" || !SIGNER_RE.test(signer)) throw new Error("invalid signer name (1 to 200 characters, one line)");
  if (typeof nonce !== "string" || !NONCE_RE.test(nonce)) throw new Error("invalid nonce (32 lowercase hexadecimal digits)");
  if (typeof notAfter !== "string" || !NOT_AFTER_RE.test(notAfter) || Number.isNaN(Date.parse(notAfter))) {
    throw new Error("invalid not_after (YYYY-MM-DDTHH:MM:SSZ)");
  }
  return `${ATTEST_DOMAIN}\n${op}\n${expect}\n${signer}\n${nonce}\n${notAfter}\n`;
}

/** The payload a passkey page or an ssh signer signs for `token`'s fields (the challenge of a passkey is its SHA-256). */
export function attestPayloadOf(token) {
  return canonicalAttestPayload({ op: token.op, expect: token.expect, signer: token.signer, nonce: token.nonce, notAfter: token.not_after });
}

// A key the relay accepts: Ed25519, or ECDSA on P-256 (verified with SHA-256). Any other key is refused when it is
// read, before a token is seen, so a key of another kind never reaches a verification with the wrong digest.
function checkedKey(key, what) {
  const type = key.asymmetricKeyType;
  if (type === "ed25519") return key;
  if (type === "ec" && key.asymmetricKeyDetails?.namedCurve === "prime256v1") return key;
  const curve = key.asymmetricKeyDetails?.namedCurve ? ` (${key.asymmetricKeyDetails.namedCurve})` : "";
  throw new Error(`${what} is ${type}${curve}; only Ed25519 and ECDSA P-256 keys are accepted`);
}

/** The public key of `pem`, checked to be Ed25519 or ECDSA P-256; throws otherwise. */
export function readVerifyKey(pem) {
  return checkedKey(createPublicKey(pem), "the public key");
}

function verifyWithKey(pub, data, signature) {
  return pub.asymmetricKeyType === "ed25519" ? cryptoVerify(null, data, pub, signature) : cryptoVerify("sha256", data, pub, signature);
}

function keyFingerprint(pub) {
  return "sha256:" + createHash("sha256").update(pub.export({ type: "spki", format: "der" })).digest("hex");
}

/**
 * A `crypto` approval of `op` on `expect` (a witness, or the subject `approvalSubject` gives for the call's
 * arguments), with a fresh nonce, valid for `validForSeconds` from `now`.
 */
export function signWitnessCrypto({
  op,
  expect,
  privateKeyPem,
  signer = "local-signer",
  validForSeconds = DEFAULT_VALIDITY_SECONDS,
  now = Date.now(),
}) {
  const priv = checkedKey(createPrivateKey(privateKeyPem), "the private key");
  const token = {
    scheme: "crypto",
    key_type: priv.asymmetricKeyType,
    signer,
    op,
    expect,
    nonce: randomBytes(16).toString("hex"),
    not_after: isoSeconds(now + validForSeconds * 1000),
  };
  const payload = Buffer.from(attestPayloadOf(token), "utf8");
  const sig = priv.asymmetricKeyType === "ed25519" ? cryptoSign(null, payload, priv) : cryptoSign("sha256", payload, priv);
  return { ...token, signature: sig.toString("base64") };
}

function verifyCrypto(token, payloadBuf, pub) {
  if (!pub) return { ok: false, reason: "no public key configured for crypto scheme" };
  if (typeof token.signature !== "string" || token.signature.length === 0) return { ok: false, reason: "missing signature" };
  const sigBuf = Buffer.from(token.signature, "base64");
  if (!verifyWithKey(pub, payloadBuf, sigBuf)) return { ok: false, reason: "cryptographic signature verification failed" };
  return { ok: true, key: keyFingerprint(pub), receipt: "sha256:" + createHash("sha256").update(sigBuf).digest("hex") };
}

function verifyWebauthn(token, payloadBuf, pub, { rpId, origin }) {
  if (!pub) return { ok: false, reason: "no public key configured for webauthn scheme" };
  const authData = Buffer.from(String(token.authenticatorData || ""), "base64url");
  const clientDataRaw = Buffer.from(String(token.clientDataJSON || ""), "base64url");
  const sigBuf = Buffer.from(String(token.signature || ""), "base64url");
  if (authData.length < 37) return { ok: false, reason: "authenticatorData shorter than 37 bytes" };
  const flags = authData[32];
  if ((flags & 0x01) === 0) return { ok: false, reason: "WebAuthn User Presence (UP) bit not set" };
  if ((flags & 0x04) === 0) return { ok: false, reason: "WebAuthn User Verification (UV) bit not set" };

  let clientData;
  try {
    clientData = JSON.parse(clientDataRaw.toString("utf8"));
  } catch {
    return { ok: false, reason: "clientDataJSON is not JSON" };
  }
  if (clientData?.type !== "webauthn.get") return { ok: false, reason: `unexpected WebAuthn type: ${clientData?.type}` };
  const expectedChallenge = createHash("sha256").update(payloadBuf).digest("base64url");
  if (clientData.challenge !== expectedChallenge) {
    return { ok: false, reason: "WebAuthn challenge does not match the digest of the approval payload" };
  }
  if (rpId !== null && !authData.subarray(0, 32).equals(createHash("sha256").update(rpId, "utf8").digest())) {
    return { ok: false, reason: `WebAuthn rpIdHash does not match the relying party ${rpId}` };
  }
  if (origin !== null && clientData.origin !== origin) {
    return { ok: false, reason: `WebAuthn origin ${clientData.origin} is not ${origin}` };
  }
  const signedData = Buffer.concat([authData, createHash("sha256").update(clientDataRaw).digest()]);
  if (!verifyWithKey(pub, signedData, sigBuf)) return { ok: false, reason: "WebAuthn assertion signature invalid" };
  return { ok: true, key: keyFingerprint(pub), receipt: "sha256:" + createHash("sha256").update(sigBuf).digest("hex") };
}

function verifySsh(token, payloadBuf, allowedSignersPath) {
  if (!allowedSignersPath) return { ok: false, reason: "no --allowed-signers file configured for ssh scheme" };
  if (typeof token.signature !== "string" || !token.signature.includes("BEGIN SSH SIGNATURE")) {
    return { ok: false, reason: "missing OpenSSH signature armor" };
  }
  const keygen = resolveProgram("ssh-keygen", null);
  if (keygen.path === null) return { ok: false, reason: `ssh-keygen could not start: ${programFault("ssh-keygen", keygen)}` };
  const scratch = mkdtempSync(join(tmpdir(), "base-ssh-verify-"));
  try {
    const sigFile = join(scratch, "witness.sig");
    writeFileSync(sigFile, token.signature.endsWith("\n") ? token.signature : token.signature + "\n", "utf8");
    const res = spawnSync(
      keygen.path,
      ["-Y", "verify", "-f", allowedSignersPath, "-I", token.signer, "-n", SSH_NAMESPACE, "-s", sigFile],
      { input: payloadBuf, encoding: "utf8", env: programEnv(process.env, null), timeout: SSH_KEYGEN_TIMEOUT_MS, killSignal: "SIGKILL" },
    );
    if (res.error?.code === "ETIMEDOUT") {
      return { ok: false, reason: `ssh-keygen gave no answer within ${SSH_KEYGEN_TIMEOUT_MS / 1000} s` };
    }
    if (res.error) return { ok: false, reason: `ssh-keygen could not start: ${res.error.message}` };
    if (res.status !== 0) {
      // A verifier that ends without a word (on Windows, one started without SystemRoot) is still named by its exit.
      const said = (res.stderr || res.stdout || "").trim() || `exit ${res.status ?? res.signal}, nothing printed`;
      return { ok: false, reason: `ssh-keygen verify rejected signature: ${said}` };
    }
    return { ok: true, key: `principal:${token.signer}`, receipt: "sha256:" + createHash("sha256").update(token.signature, "utf8").digest("hex") };
  } finally {
    rmSync(scratch, { recursive: true, force: true });
  }
}

/**
 * Verifies one approval against the operation and the subject it must cover, at the time `now`. `publicKey` (a
 * `KeyObject` of `readVerifyKey`) or `publicKeyPem` serves `crypto` and `webauthn`; `allowedSignersPath` serves
 * `ssh`. `rpId` and `origin`, when given, are the WebAuthn relying party and page origin every passkey assertion
 * must carry; when they are not given, the public key alone binds the credential: a relying party named by the token
 * itself is the sender's word and is not read. The verdict carries the nonce, which the caller must consume once.
 */
export function verifyAttestationToken(
  token,
  {
    expectedOp,
    expectedWitness,
    publicKey = null,
    publicKeyPem = null,
    allowedSignersPath = null,
    rpId = null,
    origin = null,
    now = Date.now(),
  },
) {
  if (!token || typeof token !== "object" || Array.isArray(token)) {
    return { ok: false, reason: "missing or malformed attestation token" };
  }
  if (token.op !== expectedOp) return { ok: false, reason: `token operation mismatch (${token.op} !== ${expectedOp})` };
  if (token.expect !== expectedWitness) return { ok: false, reason: "token witness does not match requested expect witness" };
  let payloadBuf;
  try {
    payloadBuf = Buffer.from(attestPayloadOf(token), "utf8");
  } catch (err) {
    return { ok: false, reason: err.message };
  }
  const notAfterMs = Date.parse(token.not_after);
  if (notAfterMs <= now) return { ok: false, reason: `approval expired at ${token.not_after}` };
  if (notAfterMs - now > MAX_VALIDITY_SECONDS * 1000) {
    return { ok: false, reason: `approval valid until ${token.not_after}, more than ${MAX_VALIDITY_SECONDS} s ahead` };
  }

  let pub = publicKey;
  let verdict;
  try {
    if (!pub && publicKeyPem) pub = readVerifyKey(publicKeyPem);
    if (token.scheme === "crypto") verdict = verifyCrypto(token, payloadBuf, pub);
    else if (token.scheme === "webauthn") verdict = verifyWebauthn(token, payloadBuf, pub, { rpId, origin });
    else if (token.scheme === "ssh") verdict = verifySsh(token, payloadBuf, allowedSignersPath);
    else return { ok: false, reason: `unsupported attestation scheme: ${token.scheme}` };
  } catch (err) {
    return { ok: false, reason: `${token.scheme} error: ${err.message}` };
  }
  if (!verdict.ok) return verdict;
  return { ...verdict, scheme: token.scheme, signer: token.signer, nonce: token.nonce, not_after: token.not_after };
}

/**
 * The nonces the audit log at `path` records as consumed. A file that does not exist yet records none. A line that
 * is not an approval record stops the relay: it would otherwise start with a part of its memory missing.
 */
export function readConsumedNonces(path) {
  let text;
  try {
    text = readFileSync(path, "utf8");
  } catch (err) {
    if (err.code === "ENOENT") return new Set();
    throw Object.assign(new Error(`audit log ${path} not read: ${err.message}`), { code: "BASE_AUDIT_LOG" });
  }
  const nonces = new Set();
  const lines = text.split("\n");
  for (let i = 0; i < lines.length; i++) {
    if (lines[i].trim() === "") continue;
    let entry = null;
    try {
      entry = JSON.parse(lines[i]);
    } catch {
      // Reported below with the line number.
    }
    if (entry?.schema === AUDIT_SCHEMA && typeof entry.nonce === "string" && NONCE_RE.test(entry.nonce)) {
      nonces.add(entry.nonce);
    } else if (entry?.schema !== AUDIT_SCHEMA_WITHOUT_NONCE) {
      throw Object.assign(
        new Error(`audit log ${path} line ${i + 1} is not an approval record of ${AUDIT_SCHEMA}; repair the line or move the file aside`),
        { code: "BASE_AUDIT_LOG" },
      );
    }
  }
  return nonces;
}

function answerJson(res, status, body) {
  res.writeHead(status, { "Content-Type": "application/json; charset=utf-8" });
  res.end(JSON.stringify(body));
}

// The loopback rules of `base serve --http`, before the body is read: an exact `Host`, an `Origin` that is absent,
// `null` or this relay, the path /mcp, POST and JSON. Returns true when the request may go on.
function passesLoopbackRules(req, res, expectedHost) {
  const refuse = (status, error) => {
    answerJson(res, status, { error });
    req.destroy();
    return false;
  };
  if (req.headers.host !== expectedHost) return refuse(403, "forbidden Host header");
  const requestOrigin = req.headers.origin;
  if (requestOrigin !== undefined && requestOrigin !== `http://${expectedHost}` && requestOrigin !== "null") {
    return refuse(403, "forbidden Origin header");
  }
  if (req.url !== "/mcp") return refuse(404, "this relay serves /mcp only");
  if (req.method !== "POST") return refuse(405, "POST required");
  if (!String(req.headers["content-type"] || "").toLowerCase().startsWith("application/json")) {
    return refuse(415, "Content-Type: application/json required");
  }
  return true;
}

// The body, up to the limit; null when the request was answered (too large).
function readBody(req, res) {
  return new Promise((resolve) => {
    const chunks = [];
    let total = 0;
    let over = false;
    req.on("data", (c) => {
      if (over) return;
      total += c.length;
      if (total > MAX_BODY_BYTES) {
        over = true;
        answerJson(res, 413, { error: "request body exceeds 1 MiB limit" });
        req.destroy();
        resolve(null);
        return;
      }
      chunks.push(c);
    });
    req.on("end", () => {
      if (!over) resolve(Buffer.concat(chunks));
    });
  });
}

// The approval a call carries: in `params._meta.attestation`, or base64 JSON in the header `x-base-attestation`.
function approvalOfCall(rpc, req) {
  const inCall = rpc.params?._meta?.attestation;
  if (inCall) return inCall;
  const header = req.headers["x-base-attestation"];
  if (!header) return null;
  try {
    return JSON.parse(Buffer.from(String(header), "base64").toString("utf8"));
  } catch {
    return null;
  }
}

/**
 * The values of a call in the order of the tool's inputs, read as Part 1 I.5.10 reads them: a value is
 * `<name>=<value>` where the text before its first `=` is the name of an input, or a value alone for a tool of one
 * input. A value alone for a tool of several inputs, a value given twice or a missing value is null: the server would
 * refuse the call (R01 `form` or `missing`), so no witness is printed for it.
 * @param {string[]} names the input names, in the order of the `Input:` lines @param {unknown} words
 */
function orderToolValues(names, words) {
  if (!Array.isArray(words) || !words.every((w) => typeof w === "string")) return null;
  const given = new Map();
  for (const w of words) {
    const eq = w.indexOf("=");
    const named = eq !== -1 && names.includes(w.slice(0, eq));
    let name = null;
    if (named) name = w.slice(0, eq);
    else if (names.length === 1) name = names[0];
    if (name === null || given.has(name)) return null;
    given.set(name, named ? w.slice(eq + 1) : w);
  }
  return names.every((n) => given.has(n)) ? names.map((n) => given.get(n)) : null;
}

/**
 * d(t) of Part 1 I.6.3 from the `facts` lines of the server, or null if they lack a line it needs. The relay runs
 * from the package, which ships `dist/base.mjs` and no module of `src/`, so the formula is written here a second time;
 * test/cases/contrib-modules.mjs holds it equal to `src/core` on tools of every form.
 */
function digestToolFromFacts(/** @type {any[]} */ factsLines, /** @type {string} */ address) {
  const obj = factsLines.find((r) => Array.isArray(r) && r[0] === "object" && r[1] === address && r[2] === "tool");
  const sectionDigest = obj?.[8];
  if (typeof sectionDigest !== "string" || !/^sha256:[0-9a-f]{64}$/.test(sectionDigest)) return null;
  const fileDigests = new Map();
  for (const r of factsLines) {
    if (Array.isArray(r) && r[0] === "file" && typeof r[1] === "string" && typeof r[4] === "string") fileDigests.set(r[1], r[4]);
  }
  const closurePaths = [...new Set(
    factsLines.filter((r) => Array.isArray(r) && r[0] === "edge" && r[1] === address && (r[2] === "runs" || r[2] === "beside")).map((r) => r[3])
  )].sort((a, b) => Buffer.compare(Buffer.from(a), Buffer.from(b)));
  const hash = createHash("sha256");
  hash.update(`tool ${address}\n${sectionDigest.slice(7)}  section\n`);
  for (const p of closurePaths) {
    const fd = fileDigests.get(p);
    if (!fd || !/^sha256:[0-9a-f]{64}$/.test(fd)) return null;
    hash.update(`${fd.slice(7)}  ${p}\n`);
  }
  return `sha256:${hash.digest("hex")}`;
}

/**
 * The preview and `r3:` run witness of a call, with the formula of Part 1 I.6.3, so that the signed witness binds the
 * tool's bytes d(t) and its values. The input names are the server's (`at`), never parsed here a second time.
 * @param {any[]} factsLines @param {string[]} inputNames @param {{ address: string, values?: string[] }} req
 */
export function computeRunPreview(factsLines, inputNames, { address, values = [] }) {
  if (!Array.isArray(factsLines) || typeof address !== "string" || !Array.isArray(inputNames)) return null;
  const digest = digestToolFromFacts(factsLines, address);
  if (digest === null) return null;
  const fields = factsLines.filter((r) => Array.isArray(r) && r[0] === "field" && r[1] === address);
  const ordered = orderToolValues(inputNames, values);
  if (ordered === null) return null;
  const c64 = createHash("sha256").update(JSON.stringify(["run", address, ordered, []]), "utf8").digest("hex");
  const witnessHex = createHash("sha256").update(`run\n${digest}\n${c64}\n`, "utf8").digest("hex");
  const witness = `r3:${witnessHex}`;
  const effect = fields.find((r) => r[2] === "Effect")?.[3] ?? "no Effect: line (unknown)";
  const script = fields.find((r) => r[2] === "Script")?.[3] ?? null;
  return { tool: address, effect, script, digest, inputs: inputNames.map((n, i) => [n, ordered[i]]), witness };
}

/**
 * Ask the upstream server, by two read-only calls, for the facts and the input names of a tool, and compute the
 * preview of a run from them without running it; null when either answer lacks what the preview needs.
 * @param {URL} upstreamMcpUrl @param {Record<string, string>} headers @param {any} args @param {number} timeoutSec
 */
async function fetchRunPreview(upstreamMcpUrl, headers, args, timeoutSec) {
  const folder = typeof args.folder === "string" ? { folder: args.folder } : {};
  const read = async (/** @type {string} */ name, /** @type {object} */ toolArgs) => {
    const upRes = await fetch(upstreamMcpUrl, {
      method: "POST",
      headers,
      body: JSON.stringify({ jsonrpc: "2.0", id: "relay-preview", method: "tools/call", params: { name, arguments: { ...toolArgs, ...folder } } }),
      signal: AbortSignal.timeout(timeoutSec * 1000),
    });
    if (!upRes.ok) return null;
    return (await upRes.json())?.result?.structuredContent?.result ?? null;
  };
  try {
    const facts = await read("facts", { relations: ["object", "field", "edge", "file"] });
    const at = await read("at", { address: args.address });
    const tool = Array.isArray(at?.tools) ? at.tools.find((/** @type {any} */ t) => t?.address === args.address) : null;
    if (!tool || !Array.isArray(tool.inputs)) return null;
    const names = tool.inputs.map((/** @type {any} */ i) => i?.name);
    if (!names.every((/** @type {unknown} */ n) => typeof n === "string")) return null;
    return computeRunPreview(facts?.lines, names, { address: args.address, values: Array.isArray(args.values) ? args.values : [] });
  } catch {
    return null;
  }
}

/**
 * Starts the relay in front of `upstreamUrl`; resolves with its URL, its `token` (the one its clients must send, null
 * without `upstreamToken`) and a `close`.
 * @param {{ upstreamUrl: string, upstreamToken?: string | null, listenPort?: number, publicKeyPem?: string | null,
 *   allowedSignersPath?: string | null, auditLogPath: string, rpId?: string | null, origin?: string | null,
 *   timeoutSeconds?: number }} options
 */
export async function startAttestRelayServer({
  upstreamUrl,
  upstreamToken = null,
  listenPort = 0,
  publicKeyPem = null,
  allowedSignersPath = null,
  auditLogPath,
  rpId = null,
  origin = null,
  timeoutSeconds = DEFAULT_TIMEOUT_SECONDS,
}) {
  const parsedUp = new URL(upstreamUrl);
  if (!isLoopbackHost(parsedUp.hostname)) {
    throw new Error("upstream URL must be loopback (127.0.0.1, localhost, or ::1)");
  }
  if (!auditLogPath) {
    throw new Error("an audit log is required: consumed approvals are kept there, so that a restart does not let one run again");
  }
  // `base serve --http` accepts the `Host` 127.0.0.1:<port> only, so every loopback name is sent as that address.
  parsedUp.hostname = "127.0.0.1";
  // The relay speaks MCP and nothing else: whatever else the upstream serves is not reachable through it.
  const upstreamMcpUrl = new URL("/mcp", parsedUp);
  const publicKey = publicKeyPem ? readVerifyKey(publicKeyPem) : null;

  // The nonce of every approval already used, this run and every earlier one. The signature is no part of the key:
  // a second valid signature over the same payload can be derived from a first one without the private key (ECDSA
  // `s` to `n - s`, another DER encoding), and it carries the same nonce.
  const consumedNonces = readConsumedNonces(auditLogPath);
  let boundPort = listenPort;
  // A relay that holds the server's token sends it for whoever passes `Host` and `Origin`: its clients must then hold
  // a token of the relay's own, else any local process would call the server with the token it never received.
  const clientToken = upstreamToken ? randomBytes(32).toString("base64url") : null;
  const expectedAuth = clientToken === null ? null : Buffer.from(`Bearer ${clientToken}`, "utf8");
  const holdsClientToken = (/** @type {import("node:http").IncomingMessage} */ req) => {
    if (expectedAuth === null) return true;
    const given = Buffer.from(String(req.headers.authorization ?? ""), "utf8");
    return given.length === expectedAuth.length && timingSafeEqual(given, expectedAuth);
  };

  const refuseAttestation = (/** @type {any} */ res, /** @type {number} */ status, /** @type {any} */ id, /** @type {string} */ toolName, /** @type {string} */ reason, /** @type {any} */ data = undefined) =>
    answerJson(res, status, { jsonrpc: "2.0", id, error: { code: -32001, message: `Attestation refused for ${toolName}: ${reason}`, ...(data ? { data } : {}) } });

  // Checks and consumes the approval of a gated call. Synchronous from the check to the record, so two requests
  // that carry the same nonce cannot both pass. Returns true when the call may be forwarded.
  const admitGatedCall = (rpc, req, res) => {
    const toolName = rpc.params.name;
    const id = rpc.id ?? null;
    const subject = approvalSubject(toolName, rpc.params.arguments);
    if (subject.reason) {
      refuseAttestation(res, 403, id, toolName, subject.reason);
      return false;
    }
    const verdict = verifyAttestationToken(approvalOfCall(rpc, req), {
      expectedOp: toolName,
      expectedWitness: subject.subject,
      publicKey,
      allowedSignersPath,
      rpId,
      origin,
    });
    if (!verdict.ok) {
      refuseAttestation(res, 403, id, toolName, verdict.reason);
      return false;
    }
    if (consumedNonces.has(verdict.nonce)) {
      refuseAttestation(res, 403, id, toolName, "this approval was already used (replay refused); sign a new approval");
      return false;
    }
    // The record comes first: an approval that could not be recorded forwards nothing and stays unused.
    const entry = {
      schema: AUDIT_SCHEMA,
      at: new Date().toISOString(),
      op: toolName,
      expect: subject.subject,
      scheme: verdict.scheme,
      signer: verdict.signer,
      key: verdict.key,
      nonce: verdict.nonce,
      not_after: verdict.not_after,
      receipt: verdict.receipt,
    };
    try {
      appendFileSync(auditLogPath, JSON.stringify(entry) + "\n", "utf8");
    } catch (err) {
      refuseAttestation(res, 500, id, toolName, `audit log ${auditLogPath} not written: ${err.message}`);
      return false;
    }
    consumedNonces.add(verdict.nonce);
    return true;
  };

  const upstreamHeaders = (req) => {
    const headers = { "Content-Type": "application/json; charset=utf-8" };
    if (upstreamToken) headers.Authorization = `Bearer ${upstreamToken}`;
    else if (req.headers.authorization) headers.Authorization = req.headers.authorization;
    return headers;
  };

  const forward = async (rawBody, req, res) => {
    const headers = upstreamHeaders(req);
    try {
      const upRes = await fetch(upstreamMcpUrl, {
        method: "POST",
        headers,
        body: rawBody,
        signal: AbortSignal.timeout(timeoutSeconds * 1000),
      });
      const respBuf = Buffer.from(await upRes.arrayBuffer());
      res.writeHead(upRes.status, { "Content-Type": upRes.headers.get("content-type") || "application/json; charset=utf-8" });
      res.end(respBuf);
    } catch (err) {
      if (err.name === "TimeoutError") answerJson(res, 504, { error: `upstream gave no answer within ${timeoutSeconds} s` });
      else answerJson(res, 502, { error: `upstream unreachable: ${err.message}` });
    }
  };

  const isPreviewableRun = (/** @type {any} */ rpc, /** @type {string} */ name, /** @type {any} */ args) =>
    rpc.params?._meta?.preview === true && name === "run" && args && typeof args === "object" && !Array.isArray(args) && typeof args.address === "string" && args.expect === undefined;

  const handleGatedToolsCall = async (/** @type {any} */ rpc, /** @type {any} */ req, /** @type {any} */ res) => {
    const name = rpc.params?.name;
    if (typeof name !== "string") {
      answerJson(res, 400, { jsonrpc: "2.0", id: rpc.id ?? null, error: { code: -32602, message: "params.name must be a string" } });
      return false;
    }
    const args = rpc.params?.arguments;
    if (!isGatedCall(name, args)) return true;
    if (isPreviewableRun(rpc, name, args)) {
      const preview = await fetchRunPreview(upstreamMcpUrl, upstreamHeaders(req), args, timeoutSeconds);
      refuseAttestation(res, 403, rpc.id ?? null, name, approvalSubject(name, args).reason, preview ? { preview } : undefined);
      return false;
    }
    return admitGatedCall(rpc, req, res);
  };

  const parseRpcBody = (/** @type {Buffer} */ rawBody, /** @type {any} */ res) => {
    try {
      const parsed = JSON.parse(rawBody.toString("utf8"), (k, v) => {
        if (k === "__proto__" || k === "constructor" || k === "prototype") throw new Error("forbidden key");
        if (v && typeof v === "object" && !Array.isArray(v)) return Object.assign(Object.create(null), v);
        return v;
      });
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) return parsed;
      answerJson(res, 400, { error: "one JSON-RPC object per request" });
    } catch {
      answerJson(res, 400, { error: "invalid JSON-RPC body" });
    }
    return null;
  };

  const server = http.createServer(async (req, res) => {
    if (!passesLoopbackRules(req, res, `127.0.0.1:${boundPort}`)) return;
    if (!holdsClientToken(req)) {
      res.writeHead(401, { "Content-Type": "application/json; charset=utf-8", "WWW-Authenticate": "Bearer" });
      res.end(JSON.stringify({ error: "the relay token is required: Authorization: Bearer <the token the relay printed>" }));
      req.destroy();
      return;
    }
    const rawBody = await readBody(req, res);
    if (rawBody === null) return;
    const rpc = parseRpcBody(rawBody, res);
    if (!rpc) return;
    if (rpc.method === "tools/call" && !(await handleGatedToolsCall(rpc, req, res))) return;
    await forward(rawBody, req, res);
  });

  return new Promise((resolve, reject) => {
    server.on("error", reject);
    server.listen(listenPort, "127.0.0.1", () => {
      const addr = server.address();
      boundPort = addr.port;
      resolve({
        url: `http://127.0.0.1:${addr.port}`,
        port: addr.port,
        token: clientToken,
        close: () => new Promise((r) => server.close(r)),
      });
    });
  });
}

function parseArgs(argv) {
  const words = readWords(argv, {
    "--sign": "switch",
    "--verify": "switch",
    "--serve": "switch",
    "--op": "value",
    "--expect": "value",
    "--arguments": "value",
    "--key": "value",
    "--pubkey": "value",
    "--allowed-signers": "value",
    "--signer": "value",
    "--valid-for": "value",
    "--token": "value",
    "--upstream": "value",
    "--port": "value",
    "--audit-log": "value",
    "--rp-id": "value",
    "--origin": "value",
    "--timeout": "value",
  });
  const modes = ["sign", "verify", "serve"].filter((m) => words[`--${m}`]);
  if (modes.length > 1) fail(2, "usage", `conflicting modes (--${modes[0]} and --${modes[1]})`);
  if (modes.length === 0) fail(2, "usage", "specify one of --sign, --verify, or --serve");
  const mode = modes[0];
  const only = (word, allowed) => {
    if (words[word] !== undefined && !allowed.includes(mode)) fail(2, "usage", `${word} applies to --${allowed.join(" and --")} only`);
  };
  only("--rp-id", ["verify", "serve"]);
  only("--origin", ["verify", "serve"]);
  only("--timeout", ["serve"]);
  only("--audit-log", ["serve"]);
  only("--valid-for", ["sign"]);
  only("--signer", ["sign"]);
  only("--arguments", ["sign", "verify"]);
  only("--expect", ["sign", "verify"]);
  only("--op", ["sign", "verify"]);
  only("--key", ["sign"]);
  only("--pubkey", ["verify", "serve"]);
  only("--allowed-signers", ["verify", "serve"]);
  only("--token", ["verify"]);
  only("--upstream", ["serve"]);
  only("--port", ["serve"]);
  const op = words["--op"] ?? null;
  if (op !== null && (!OP_RE.test(op) || !isGatedToolName(op))) {
    fail(2, "usage", `invalid --op ${op} (a tool that writes or runs; ${[...READ_ONLY_TOOLS].join(", ")} need no approval, nor ${FETCHING_TOOL} without a fetch line)`);
  }
  if (words["--expect"] !== undefined && words["--arguments"] !== undefined) {
    fail(2, "usage", "give --expect or --arguments, not both");
  }
  let subject = null;
  if (words["--expect"] !== undefined) {
    subject = witnessOption(op, words["--expect"]);
  } else if (words["--arguments"] !== undefined) {
    let args;
    try {
      args = JSON.parse(words["--arguments"]);
    } catch (err) {
      fail(2, "usage", `--arguments is not JSON: ${err.message}`);
    }
    const s = approvalSubject(op, args);
    if (s.reason) fail(2, "usage", s.reason);
    subject = s.subject;
  }
  const signer = words["--signer"] ?? "local-signer";
  if (!SIGNER_RE.test(signer)) fail(2, "usage", "invalid --signer (1 to 200 characters, one line)");
  return {
    mode,
    op,
    subject,
    keyFile: words["--key"] ?? null,
    pubKeyFile: words["--pubkey"] ?? null,
    allowedSigners: words["--allowed-signers"] ?? null,
    signer,
    validForSeconds:
      words["--valid-for"] === undefined
        ? DEFAULT_VALIDITY_SECONDS
        : wholeNumber("--valid-for", words["--valid-for"], { min: 1, max: MAX_VALIDITY_SECONDS }),
    tokenInput: words["--token"] ?? null,
    upstream: words["--upstream"] ?? null,
    upstreamToken: process.env.BASE_UPSTREAM_TOKEN || null,
    port: words["--port"] === undefined ? 0 : wholeNumber("--port", words["--port"], { min: 0, max: 65535 }),
    auditLog: words["--audit-log"] ?? null,
    rpId: words["--rp-id"] ?? null,
    origin: words["--origin"] ?? null,
    timeoutSeconds: timeoutSeconds(words["--timeout"]),
  };
}

// The value of --expect, checked against the witness form of the tool --op names.
/** @param {string | null} op @param {string} value */
function witnessOption(op, value) {
  if (op === null) return value;
  if (!Object.hasOwn(WITNESS_TOOLS, op)) fail(2, "usage", `${op} takes no witness: approve its call with --arguments <json>`);
  const { re, what, shape } = WITNESS_TOOLS[/** @type {keyof typeof WITNESS_TOOLS} */ (op)];
  if (!re.test(value)) fail(2, "usage", `invalid --expect ${value} (${op} takes the ${what}, ${shape})`);
  return value;
}

function readInputFile(path, what) {
  try {
    return readFileSync(path, "utf8");
  } catch (err) {
    fail(2, "input", `${what} ${path} not read: ${err.message}`);
  }
}

function readPublicKeyFile(path) {
  const pem = readInputFile(path, "public key");
  try {
    readVerifyKey(pem);
  } catch (err) {
    fail(2, "input", `public key ${path} not usable: ${err.message}`);
  }
  return pem;
}

function mainSign(opts) {
  if (!opts.op || !opts.subject || !opts.keyFile) {
    fail(2, "usage", "--sign requires --op <tool>, --expect <witness> or --arguments <json>, and --key <pem-file>");
  }
  const pem = readInputFile(opts.keyFile, "private key");
  let signed;
  try {
    signed = signWitnessCrypto({
      op: opts.op,
      expect: opts.subject,
      privateKeyPem: pem,
      signer: opts.signer,
      validForSeconds: opts.validForSeconds,
    });
  } catch (err) {
    fail(2, "input", `private key ${opts.keyFile} not usable: ${err.message}`);
  }
  process.stdout.write(JSON.stringify(signed) + "\n");
}

function mainVerify(opts) {
  if (!opts.op || !opts.subject || !opts.tokenInput || (!opts.pubKeyFile && !opts.allowedSigners)) {
    fail(2, "usage", "--verify requires --op, --expect or --arguments, --token, and --pubkey or --allowed-signers");
  }
  // `--token` takes the token itself (a JSON object) or the path of a file that holds it.
  const inline = opts.tokenInput.trim().startsWith("{");
  const rawTok = inline ? opts.tokenInput : readInputFile(opts.tokenInput, "token file");
  let tok;
  try {
    tok = JSON.parse(rawTok);
  } catch (err) {
    fail(2, "input", `${inline ? "--token value" : `token file ${opts.tokenInput}`} is not JSON: ${err.message}`);
  }
  const verdict = verifyAttestationToken(tok, {
    expectedOp: opts.op,
    expectedWitness: opts.subject,
    publicKeyPem: opts.pubKeyFile ? readPublicKeyFile(opts.pubKeyFile) : null,
    allowedSignersPath: opts.allowedSigners,
    rpId: opts.rpId,
    origin: opts.origin,
  });
  // A rejected approval is the verdict asked for: code 1, not a failure of the module.
  if (!verdict.ok) {
    process.stderr.write(`${MODULE_NAME}: rejected: ${verdict.reason}\n`);
    process.exitCode = 1;
    return;
  }
  process.stdout.write(JSON.stringify(verdict) + "\n");
}

async function mainServe(opts) {
  if (!opts.upstream || !opts.auditLog || (!opts.pubKeyFile && !opts.allowedSigners)) {
    fail(
      2,
      "usage",
      "--serve requires --upstream <http://127.0.0.1:port>, --audit-log <file> (where used approvals are kept), and --pubkey or --allowed-signers",
    );
  }
  const pubPem = opts.pubKeyFile ? readPublicKeyFile(opts.pubKeyFile) : null;
  let relay;
  try {
    relay = await startAttestRelayServer({
      upstreamUrl: opts.upstream,
      upstreamToken: opts.upstreamToken,
      listenPort: opts.port,
      publicKeyPem: pubPem,
      allowedSignersPath: opts.allowedSigners,
      auditLogPath: opts.auditLog,
      rpId: opts.rpId,
      origin: opts.origin,
      timeoutSeconds: opts.timeoutSeconds,
    });
  } catch (err) {
    if (err.code === "BASE_AUDIT_LOG") fail(2, "input", `relay not started: ${err.message}`);
    // A URL that is malformed or not loopback is the caller's word; a port that cannot be bound is the machine's.
    const callersWord = !err.code || err.code === "ERR_INVALID_URL";
    fail(callersWord ? 2 : 3, callersWord ? "usage" : "network", `relay not started: ${err.message}`);
  }
  process.stdout.write(`${relay.url}\n`);
  if (relay.token !== null) process.stderr.write(`${MODULE_NAME}: token=${relay.token}\n`);
  const shutdown = async () => {
    await relay.close();
    process.exit(0);
  };
  process.once("SIGINT", shutdown);
  process.once("SIGTERM", shutdown);
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (opts.mode === "sign") mainSign(opts);
  else if (opts.mode === "verify") mainVerify(opts);
  else await mainServe(opts);
}

runMain(import.meta.url, MODULE_NAME, main);
