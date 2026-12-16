// Throwaway certificates for a trial of the gateway, its latency measure and its tests: a certificate authority, a
// server certificate for 127.0.0.1 and client certificates, P-256 keys made by node:crypto and certificates written
// in DER by hand, so that no openssl command is needed (a Windows machine has none) and no private key is ever
// stored in the repository. They live one day and are meant for this machine alone: an operator's gateway uses the
// certificates of the operator's own authority.

import { generateKeyPairSync, randomBytes, sign } from "node:crypto";

// Object identifiers, as the dotted text of X.690 8.19.
const OID = {
  ecdsaWithSha256: "1.2.840.10045.4.3.2",
  commonName: "2.5.4.3",
  organization: "2.5.4.10",
  basicConstraints: "2.5.29.19",
  keyUsage: "2.5.29.15",
  subjectAltName: "2.5.29.17",
};

/**
 * One DER element: its tag, its length in the short or the long form, its content.
 * @param {number} tag @param {Buffer} content @returns {Buffer}
 */
function der(tag, content) {
  const n = content.length;
  if (n < 0x80) return Buffer.concat([Buffer.from([tag, n]), content]);
  const bytes = [];
  for (let rest = n; rest > 0; rest = Math.floor(rest / 256)) bytes.unshift(rest % 256);
  return Buffer.concat([Buffer.from([tag, 0x80 | bytes.length, ...bytes]), content]);
}

const sequence = (/** @type {Buffer[]} */ items) => der(0x30, Buffer.concat(items));
const set = (/** @type {Buffer[]} */ items) => der(0x31, Buffer.concat(items));
const utf8 = (/** @type {string} */ text) => der(0x0c, Buffer.from(text, "utf8"));
const octets = (/** @type {Buffer} */ bytes) => der(0x04, bytes);
// A BIT STRING whose bits fill whole bytes, or whose last `unused` bits are zero.
const bits = (/** @type {Buffer} */ bytes, unused = 0) => der(0x03, Buffer.concat([Buffer.from([unused]), bytes]));
const explicit = (/** @type {number} */ n, /** @type {Buffer} */ inner) => der(0xa0 + n, inner);
const TRUE = der(0x01, Buffer.from([0xff]));

/** A non-negative INTEGER: a leading zero byte keeps a first byte of 0x80 or more from reading as negative. */
function integer(/** @type {Buffer} */ bytes) {
  return der(0x02, bytes[0] >= 0x80 ? Buffer.concat([Buffer.from([0]), bytes]) : bytes);
}

/** An OBJECT IDENTIFIER from its dotted text. @param {string} dotted */
function oid(dotted) {
  const [a, b, ...rest] = dotted.split(".").map(Number);
  const out = [40 * a + b];
  for (const arc of rest) {
    const groups = [];
    for (let v = arc; ; v = Math.floor(v / 128)) {
      groups.unshift(v % 128);
      if (v < 128) break;
    }
    out.push(...groups.map((g, i) => (i < groups.length - 1 ? g | 0x80 : g)));
  }
  return der(0x06, Buffer.from(out));
}

/** A UTCTime, YYMMDDHHMMSSZ, which X.509 uses for every date before 2050. @param {Date} date */
function utcTime(date) {
  const text = date.toISOString().replace(/[-:T]/g, "").slice(2, 14) + "Z";
  return der(0x17, Buffer.from(text, "ascii"));
}

/**
 * A distinguished name of an organisation and, unless null, a common name.
 * @param {string | null} commonName
 */
function name(commonName) {
  const rdns = [set([sequence([oid(OID.organization), utf8("BASE throwaway")])])];
  if (commonName !== null) rdns.push(set([sequence([oid(OID.commonName), utf8(commonName)])]));
  return sequence(rdns);
}

/** @param {string} id @param {Buffer} value @param {boolean} critical */
function extension(id, value, critical) {
  return sequence([oid(id), ...(critical ? [TRUE] : []), octets(value)]);
}

/**
 * The extensions of a certificate: an authority signs certificates; a server certificate names 127.0.0.1 in its
 * subjectAltName, which a client checks against the address it reached.
 * @param {"authority" | "server" | "client"} role
 */
function extensionsOf(role) {
  if (role === "authority") {
    // keyCertSign and cRLSign: bits 5 and 6 of the first byte, the last bit unused.
    return [extension(OID.basicConstraints, sequence([TRUE]), true), extension(OID.keyUsage, bits(Buffer.from([0x06]), 1), true)];
  }
  const leaf = [extension(OID.basicConstraints, sequence([]), true)];
  if (role === "server") leaf.push(extension(OID.subjectAltName, sequence([der(0x87, Buffer.from([127, 0, 0, 1]))]), false));
  return leaf;
}

/**
 * @typedef {{ cert: string, key: string, keyObject: import("node:crypto").KeyObject, subject: Buffer }} Issued
 *   `cert` and `key` in PEM; `subject` the DER name, which the certificates it signs carry as their issuer
 */

/**
 * One certificate, signed by `issuer`, or by its own key when `issuer` is null.
 * @param {{ commonName: string | null, role: "authority" | "server" | "client", issuer?: Issued | null }} what
 * @returns {Issued}
 */
function issue({ commonName, role, issuer = null }) {
  const { publicKey, privateKey } = generateKeyPairSync("ec", { namedCurve: "prime256v1" });
  const subject = name(commonName);
  const now = Date.now();
  const algorithm = sequence([oid(OID.ecdsaWithSha256)]);
  const serial = randomBytes(12);
  // A positive serial whose first byte is never zero: DER refuses an INTEGER that starts with a needless zero byte.
  serial[0] = (serial[0] & 0x3f) | 0x40;
  const tbs = sequence([
    explicit(0, integer(Buffer.from([2]))),
    integer(serial),
    algorithm,
    issuer ? issuer.subject : subject,
    sequence([utcTime(new Date(now - 3600 * 1000)), utcTime(new Date(now + 24 * 3600 * 1000))]),
    subject,
    publicKey.export({ type: "spki", format: "der" }),
    explicit(3, sequence(extensionsOf(role))),
  ]);
  const signature = sign("sha256", tbs, issuer ? issuer.keyObject : privateKey);
  const certDer = sequence([tbs, algorithm, bits(signature)]);
  const lines = certDer.toString("base64").match(/.{1,64}/g) ?? [];
  return {
    cert: `-----BEGIN CERTIFICATE-----\n${lines.join("\n")}\n-----END CERTIFICATE-----\n`,
    key: String(privateKey.export({ type: "pkcs8", format: "pem" })),
    keyObject: privateKey,
    subject,
  };
}

/**
 * The set a trial needs: an authority, the server certificate it signed for 127.0.0.1, and one client certificate
 * signed by it for each common name of `clients` (null for a certificate that names none).
 * @param {Array<string | null>} clients
 */
export function throwawaySet(clients) {
  const authority = issue({ commonName: "BASE throwaway authority", role: "authority" });
  const server = issue({ commonName: "127.0.0.1", role: "server", issuer: authority });
  return { authority, server, clients: clients.map((commonName) => issue({ commonName, role: "client", issuer: authority })) };
}
