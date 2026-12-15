// Local HTTPS smart-HTTP Git server for tests, using an ephemeral self-signed ECDSA P-256 X.509 v3 certificate
// (IP SAN 127.0.0.1) generated purely with node:crypto and served over 127.0.0.1 in a dedicated child process.
// Running the server in its own Node child process guarantees instant responses even while the caller is blocked
// inside `spawnSync` (`runBase` / `runNode`). It also serves the `.tar.gz` archive of a tag at the address the program
// derives where git is absent (`<repo>/archive/refs/tags/<tag>.tar.gz`). The program's git reads the configuration of
// HOME and no GIT_* variable, so the server trusts its CA there under a key of its own address only
// (`http.https://127.0.0.1:<port>/.sslCAInfo`), and only in the private home of the test harness; a child that fetches
// the archive with the runtime is given the CA by `NODE_EXTRA_CA_CERTS`.

import { fork, spawn, spawnSync } from 'node:child_process';
import { createSign, generateKeyPairSync, randomBytes } from 'node:crypto';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import https from 'node:https';
import { tmpdir, userInfo } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { resolveProgram } from '../../src/core/programs.mjs';

const SELF = fileURLToPath(import.meta.url);
const GIT_BIN = resolveProgram('git').path ?? 'git';

/** Minimal ASN.1 DER encoder for generating a valid self-signed X.509 v3 certificate for 127.0.0.1. @param {number} n */
function derLen(n) {
  if (n < 128) return Buffer.from([n]);
  const bytes = [];
  for (let v = n; v > 0; v >>= 8) bytes.unshift(v & 0xff);
  return Buffer.from([0x80 | bytes.length, ...bytes]);
}
const derTag = (/** @type {number} */ tag, /** @type {Buffer} */ body) => Buffer.concat([Buffer.from([tag]), derLen(body.length), body]);
const derSeq = (/** @type {Buffer[]} */ ...items) => derTag(0x30, Buffer.concat(items));
const derSet = (/** @type {Buffer[]} */ ...items) => derTag(0x31, Buffer.concat(items));
const derInt = (/** @type {Buffer | number} */ buf) => {
  let b = Buffer.isBuffer(buf) ? buf : Buffer.from([buf]);
  while (b.length > 1 && b[0] === 0 && (b[1] & 0x80) === 0) b = b.subarray(1);
  if (b[0] & 0x80) b = Buffer.concat([Buffer.from([0]), b]);
  return derTag(0x02, b);
};
const derBitStr = (/** @type {Buffer} */ buf) => derTag(0x03, Buffer.concat([Buffer.from([0]), buf]));
const derOctStr = (/** @type {Buffer} */ buf) => derTag(0x04, buf);
const derOid = (/** @type {number[]} */ nums) => {
  const out = [nums[0] * 40 + nums[1]];
  for (let i = 2; i < nums.length; i++) {
    let v = nums[i];
    const enc = [v & 0x7f];
    while ((v >>= 7) > 0) enc.unshift((v & 0x7f) | 0x80);
    out.push(...enc);
  }
  return derTag(0x06, Buffer.from(out));
};
const derUtf8 = (/** @type {string} */ s) => derTag(0x0c, Buffer.from(s, 'utf8'));
const derUtc = (/** @type {Date} */ d) => derTag(0x17, Buffer.from(d.toISOString().replace(/[-:T]/g, '').slice(2, 14) + 'Z', 'ascii'));
const derCtx = (/** @type {number} */ n, /** @type {Buffer} */ body) => derTag(0xa0 | n, body);

/** Generate an ephemeral self-signed ECDSA P-256 certificate valid for IP 127.0.0.1 (CA:TRUE). */
function generateLoopbackCert() {
  const { privateKey, publicKey } = generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
  const spki = publicKey.export({ type: 'spki', format: 'der' });
  const keyPem = privateKey.export({ type: 'pkcs8', format: 'pem' }).toString();
  const serial = randomBytes(8);
  serial[0] &= 0x7f;
  serial[0] |= 0x01;
  const algId = derSeq(derOid([1, 2, 840, 10045, 4, 3, 2])); // ecdsa-with-SHA256
  const dn = derSeq(derSet(derSeq(derOid([2, 5, 4, 3]), derUtf8('127.0.0.1'))));
  const now = new Date(Date.now() - 3600_000);
  const later = new Date(Date.now() + 86400_000 * 30);
  const basicConstraints = derSeq(derOid([2, 5, 29, 19]), Buffer.from([0x01, 0x01, 0xff]), derOctStr(derSeq(Buffer.from([0x01, 0x01, 0xff]))));
  const sanIp = derTag(0x87, Buffer.from([127, 0, 0, 1])); // iPAddress = 127.0.0.1
  const san = derSeq(derOid([2, 5, 29, 17]), derOctStr(derSeq(sanIp)));
  const tbs = derSeq(
    derCtx(0, derInt(2)), // v3
    derInt(serial),
    algId,
    dn,
    derSeq(derUtc(now), derUtc(later)),
    dn,
    spki,
    derCtx(3, derSeq(basicConstraints, san)),
  );
  const signer = createSign('SHA256');
  signer.update(tbs);
  const sig = signer.sign(privateKey);
  const certDer = derSeq(tbs, algId, derBitStr(sig));
  const b64 = certDer.toString('base64').replace(/.{1,64}/g, '$&\n');
  return { keyPem, certPem: `-----BEGIN CERTIFICATE-----\n${b64}-----END CERTIFICATE-----\n` };
}

/** Git pkt-line framing helper. @param {string} s */
function pktLine(s) {
  return Buffer.from((s.length + 4).toString(16).padStart(4, '0') + s, 'utf8');
}

// Worker entrypoint: runs the HTTPS smart-HTTP server in an independent event loop.
if (process.argv.includes('--worker')) {
  const certDir = mkdtempSync(join(tmpdir(), 'base-git-https-'));
  const { keyPem, certPem } = generateLoopbackCert();
  const caFile = join(certDir, 'ca.pem');
  writeFileSync(caFile, certPem, { mode: 0o600 });
  /** @type {Map<string, string>} */
  const map = new Map();

  const server = https.createServer({ key: keyPem, cert: certPem }, (req, res) => {
    const parsed = new URL(req.url || '/', 'https://127.0.0.1');
    const arc = /^\/([^/]+?)(?:\.git)?\/archive\/refs\/tags\/(.+)\.tar\.gz$/.exec(parsed.pathname);
    if (arc && req.method === 'GET' && map.has(arc[1])) {
      const tag = arc[2].split('/').map(decodeURIComponent).join('/');
      const prefix = `${arc[1]}-${tag.replace(/\//g, '-')}/`;
      const arcDir = /** @type {string} */ (map.get(arc[1]));
      const r = spawnSync(GIT_BIN, ['-C', arcDir, 'archive', '--format=tar.gz', `--prefix=${prefix}`, '--end-of-options', `refs/tags/${tag}`], { maxBuffer: 64 * 1024 * 1024 });
      if (r.error || r.status !== 0) {
        res.writeHead(404);
        res.end('no such tag');
        return;
      }
      res.writeHead(200, { 'Content-Type': 'application/gzip' });
      res.end(r.stdout);
      return;
    }
    const m = /^\/([^/]+?)(?:\.git)?\/(info\/refs|git-upload-pack)$/.exec(parsed.pathname);
    if (!m || !map.has(m[1])) {
      res.writeHead(404);
      res.end('not found');
      return;
    }
    const repoDir = /** @type {string} */ (map.get(m[1]));
    if (req.method === 'GET' && m[2] === 'info/refs' && parsed.searchParams.get('service') === 'git-upload-pack') {
      const r = spawnSync(GIT_BIN, ['upload-pack', '--stateless-rpc', '--advertise-refs', repoDir], { maxBuffer: 64 * 1024 * 1024 });
      if (r.error || r.status !== 0) {
        res.writeHead(500);
        res.end(r.stderr || 'upload-pack failed');
        return;
      }
      res.writeHead(200, { 'Content-Type': 'application/x-git-upload-pack-advertisement', 'Cache-Control': 'no-cache' });
      res.end(Buffer.concat([pktLine('# service=git-upload-pack\n'), Buffer.from('0000'), r.stdout]));
      return;
    }
    if (req.method === 'POST' && m[2] === 'git-upload-pack') {
      /** @type {Buffer[]} */
      const chunks = [];
      req.on('data', (c) => chunks.push(c));
      req.on('end', () => {
        const child = spawn(GIT_BIN, ['upload-pack', '--stateless-rpc', repoDir]);
        /** @type {Buffer[]} */
        const out = [];
        child.stdout.on('data', (/** @type {Buffer} */ c) => out.push(c));
        child.on('close', (/** @type {number | null} */ code) => {
          if (code !== 0) {
            res.writeHead(500);
            res.end('upload-pack failed');
            return;
          }
          res.writeHead(200, { 'Content-Type': 'application/x-git-upload-pack-result', 'Cache-Control': 'no-cache' });
          res.end(Buffer.concat(out));
        });
        child.stdin.end(Buffer.concat(chunks));
      });
      return;
    }
    res.writeHead(405);
    res.end('method not allowed');
  });

  process.on('message', (/** @type {any} */ msg) => {
    if (!msg || typeof msg !== 'object') return;
    if (msg.type === 'mount') {
      map.set(msg.name, msg.dir);
      process.send?.({ type: 'mounted', name: msg.name });
    } else if (msg.type === 'close') {
      server.close(() => {
        rmSync(certDir, { recursive: true, force: true });
        process.exit(0);
      });
    }
  });
  process.on('disconnect', () => {
    rmSync(certDir, { recursive: true, force: true });
    process.exit(0);
  });

  server.listen(0, '127.0.0.1', () => {
    const addr = /** @type {import('node:net').AddressInfo} */ (server.address());
    process.send?.({ type: 'ready', port: addr.port, caFile });
  });
}

/**
 * The private home of the test harness (scripts/lib/private-home.mjs usePrivateHome), whose `.gitconfig` the server may
 * write: never the account's own home, which a case started by hand without the harness would otherwise edit.
 * @returns {string}
 */
function privateHome() {
  const home = process.env.BASE_TEST_HOME;
  if (!home || process.env.HOME !== home || home === userInfo().homedir) {
    throw new Error('startGitHttpsServer writes the git configuration of HOME: run it under the private home of test/lib/harness.mjs (useHermeticGit)');
  }
  return home;
}

/**
 * Start a local HTTPS smart-HTTP Git server in a dedicated worker child process serving `repos` (`{ [name]: repoPath }`).
 * Sets `http.https://127.0.0.1:<port>/.sslCAInfo` in the private home's `.gitconfig`, a key no other server and no
 * setting of the person shares, so `git fetch https://127.0.0.1:<port>/...` validates TLS against the ephemeral CA;
 * `close` removes that key alone. Each mount resolves once the worker holds it.
 * @param {Record<string, string>} repos
 */
export async function startGitHttpsServer(repos) {
  const gitConfigFile = join(privateHome(), '.gitconfig');
  const worker = fork(SELF, ['--worker'], { stdio: ['ignore', 'ignore', 'inherit', 'ipc'] });
  /** @type {{ port: number, caFile: string }} */
  const ready = await new Promise((resolveReady, rejectReady) => {
    const onExit = (/** @type {number | null} */ code) => rejectReady(new Error(`git-https worker exited early (${code})`));
    worker.once('exit', onExit);
    worker.once('error', rejectReady);
    worker.once('message', (/** @type {any} */ msg) => {
      worker.off('exit', onExit);
      if (msg?.type === 'ready') resolveReady({ port: msg.port, caFile: msg.caFile });
      else rejectReady(new Error(`unexpected worker message: ${JSON.stringify(msg)}`));
    });
  });
  const origin = `https://127.0.0.1:${ready.port}`;
  const caKey = `http.${origin}/.sslCAInfo`;

  /** @type {Map<string, () => void>} */
  const waiting = new Map();
  worker.on('message', (/** @type {any} */ msg) => {
    if (msg?.type === 'mounted') waiting.get(msg.name)?.();
  });
  /** Mount one repository and resolve once the worker holds it. @param {string} name @param {string} dir */
  const mount = (name, dir) => new Promise((resolveMount, rejectMount) => {
    const onExit = (/** @type {number | null} */ code) => rejectMount(new Error(`git-https worker exited before mounting ${name} (${code})`));
    worker.once('exit', onExit);
    waiting.set(name, () => {
      waiting.delete(name);
      worker.off('exit', onExit);
      resolveMount(`${origin}/${name}.git`);
    });
    worker.send({ type: 'mount', name, dir });
  });

  for (const [name, dir] of Object.entries(repos)) await mount(name, dir);

  const cfgSet = spawnSync(GIT_BIN, ['config', '--file', gitConfigFile, caKey, ready.caFile], { encoding: 'utf8' });
  if (cfgSet.error || cfgSet.status !== 0) {
    worker.kill();
    throw new Error(`failed to set ${caKey} in ${gitConfigFile}: ${cfgSet.stderr || cfgSet.error?.message}`);
  }
  // When system git selects Schannel (Git for Windows default), Schannel ignores PEM sslCAInfo files; select
  // OpenSSL in the test harness's private gitconfig alone so local ephemeral CA TLS verification runs natively.
  const sysEnv = { ...process.env };
  delete sysEnv.GIT_CONFIG_NOSYSTEM;
  delete sysEnv.GIT_CONFIG_GLOBAL;
  const backendCheck = spawnSync(GIT_BIN, ['config', '--get', 'http.sslbackend'], { encoding: 'utf8', env: sysEnv });
  const forcedOpenssl = backendCheck.status === 0 && backendCheck.stdout.trim().toLowerCase() === 'schannel';
  if (forcedOpenssl) {
    const bSet = spawnSync(GIT_BIN, ['config', '--file', gitConfigFile, 'http.sslBackend', 'openssl'], { encoding: 'utf8' });
    if (bSet.error || bSet.status !== 0) {
      worker.kill();
      throw new Error(`failed to set http.sslBackend in ${gitConfigFile}: ${bSet.stderr || bSet.error?.message}`);
    }
  }

  return {
    origin,
    caFile: ready.caFile,
    /** The configuration key this server set, by which a case checks that nothing else was touched. */
    caKey,
    /** Register or update a named repository path; resolves to its URL once the worker holds it. @param {string} name @param {string} dir */
    mount,
    /** Return the `https://127.0.0.1:<port>/<name>.git` URL for a registered repository. @param {string} name */
    url(name) {
      return `${origin}/${name}.git`;
    },
    async close() {
      const done = new Promise((r) => worker.once('exit', () => r(undefined)));
      if (worker.connected) worker.send({ type: 'close' });
      const timer = setTimeout(() => worker.kill(), 3000);
      await done;
      clearTimeout(timer);
      const unset = spawnSync(GIT_BIN, ['config', '--file', gitConfigFile, '--unset', caKey], { encoding: 'utf8' });
      if (unset.error || (unset.status !== 0 && unset.status !== 5)) throw new Error(`failed to unset ${caKey} in ${gitConfigFile}: ${unset.stderr || unset.error?.message}`);
      if (forcedOpenssl) spawnSync(GIT_BIN, ['config', '--file', gitConfigFile, '--unset', 'http.sslBackend'], { encoding: 'utf8' });
    },
  };
}
