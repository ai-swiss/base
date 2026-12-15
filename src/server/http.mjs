// The server over HTTP for the Studio, on a loopback address or a Unix socket alone: the headers of every answer, the
// token that every request which reads the folder must carry, the page, the documents and the extensions it serves
// (program §4.5, The local port; §5, The Studio). The network route is a gateway in front of such a bind, never the
// server itself (CONCEPTION 4.2, The HTTP door).

import { randomBytes } from 'node:crypto';
import { chmodSync, existsSync } from 'node:fs';
import { createServer } from 'node:http';
import { join } from 'node:path';
import { readRegularUtf8 } from '../core/fsport.mjs';
import { getData, getGuideEntry, listGuideEntries } from '../core/data.mjs';
import { RefusalError } from '../core/envelope.mjs';
import { fillMessage } from '../core/messages.mjs';
import { checkUnicodeSupport } from '../core/sources.mjs';
import { stopSubprocesses } from '../core/subprocess.mjs';
import { AUDIT_STDERR } from './audit.mjs';
import { clearStaleSocket, assertPrivateFolder, parseHttpBind } from './bind.mjs';
import { createCallGate, nextTurn, written } from './calls.mjs';
import { createMcpCore } from './core.mjs';
import { answerDraftCall, MAX_DRAFT_BYTES } from './drafts.mjs';
import { answerExtCall, buildStudioConfigPayload, pageDigests, readBody, timingSafeStrEq } from './http-helpers.mjs';

export { pageDigests };

/** The calls of each server started here, which its end stops (serveUntilEnd). */
const callsOf = new WeakMap();

/** Bounds of the local HTTP door (X231): connection cap, in-flight call cap, and socket timeouts. */
const MAX_HTTP_CONNECTIONS = 64;
const MAX_IN_FLIGHT_CALLS = 64;
const HEADERS_TIMEOUT_MS = 10_000;
const REQUEST_TIMEOUT_MS = 30_000;
const KEEP_ALIVE_TIMEOUT_MS = 5_000;
/** The longest body of `POST /mcp` and `POST /ext-call` (program §4.5). */
const MAX_HTTP_BODY_BYTES = 16 * 1024 * 1024;

/**
 * Run the server until its end (program §4.5): SIGINT or SIGTERM; on Windows, where no other process can send a signal
 * that a handler sees, also SIGBREAK (Ctrl+Break) and the closing of the IPC channel of a Node parent that started it
 * with one (`subprocess.disconnect()`, the way Node documents for ending a child cleanly). At the end no call starts
 * any more and each call not started is answered 503; the processes the calls under way started are stopped, and each
 * call under way answers, a write completing as it would have; then the server stops listening and closes the open
 * connections (a page left open keeps one), so the process exits instead of living on with the port and the token,
 * the handler having replaced the default end of the signal.
 * @param {import('node:http').Server} httpServer
 */
export async function serveUntilEnd(httpServer) {
  const calls = callsOf.get(httpServer);
  if (!calls) throw new TypeError('serveUntilEnd expects a server returned by startHttpServer');
  const signals = process.platform === 'win32' ? ['SIGINT', 'SIGTERM', 'SIGBREAK'] : ['SIGINT', 'SIGTERM'];
  // The handler stays until the server has ended: a second signal while a call is under way meets it, and is spent on
  // nothing, where the default end of the signal would cut that call between its steps.
  /** @type {() => void} */
  let onEnd = () => {};
  const ended = /** @type {Promise<void>} */ (new Promise((resolveDone) => { onEnd = () => resolveDone(); }));
  for (const signal of signals) process.on(signal, onEnd);
  if (process.channel) process.once('disconnect', onEnd);
  try {
    await ended;
    await endServing(httpServer, calls);
  } finally {
    for (const signal of signals) process.off(signal, onEnd);
    process.off('disconnect', onEnd);
  }
}

/**
 * The end of a server once it is told to end: no call starts, the processes of the calls under way are stopped, each
 * call under way answers, then the listener and every connection close.
 * @param {import('node:http').Server} httpServer @param {{ stop: () => void, drained: () => Promise<void> }} calls
 */
async function endServing(httpServer, calls) {
  calls.stop();
  const releaseSubprocesses = stopSubprocesses();
  try {
    // A channel still open would keep the process alive once the server is closed.
    if (process.connected && typeof process.disconnect === 'function') process.disconnect();
    // Before the listener closes, and with it each connection that holds no request, two turns: the first reads the
    // requests that came with the signal and accepts the connections that waited, the second reads theirs. Each is
    // admitted, and refused.
    await nextTurn();
    await nextTurn();
    const closed = /** @type {Promise<void>} */ (new Promise((resolveClosed) => httpServer.close(() => resolveClosed())));
    await calls.drained();
    httpServer.closeAllConnections();
    await closed;
  } finally {
    releaseSubprocesses();
  }
}

/**
 * Start the server on its bind and return it once it listens: the address of the Studio, with its token, is then
 * printed on standard error, or on standard output under `--audit -`, and nowhere else.
 *
 * @param {number | string | import('./bind.mjs').HttpBind} bindOrPort
 * @param {Record<string, any>} opts
 * @returns {Promise<import('node:http').Server>}
 */
export async function startHttpServer(bindOrPort, opts) {
  checkUnicodeSupport();
  const bind = typeof bindOrPort === 'object' && bindOrPort !== null ? bindOrPort : parseHttpBind(bindOrPort);
  if (bind.kind === 'socket') {
    assertPrivateFolder(bind.path);
    await clearStaleSocket(bind.path);
  }
  const core = createMcpCore(opts);
  await core.started();
  const token = randomBytes(32).toString('base64url');
  const expectedAuth = `Bearer ${token}`;
  // On a socket no Host names the server: the test is not made, and only a request with no Origin is answered.
  const expectedHost = bind.kind === 'port' ? bind.shown : null;
  const expectedOrigin = bind.kind === 'port' ? `http://${bind.shown}` : null;
  const subjectHeader = typeof opts.subjectHeader === 'string' ? opts.subjectHeader.toLowerCase() : null;

  const studioHtml = getData('studio.html');
  const studioDigests = pageDigests(studioHtml);
  // The page of the Studio is built with one script and one style: another is a defect of the build, never a page.
  if (studioDigests.tooMany !== null) {
    throw new Error(`data/studio.html holds more than one ${studioDigests.tooMany}; run npm run build`);
  }
  const studioScriptHash = studioDigests.script;
  const studioStyleHash = studioDigests.style;
  const hasExtensions = (opts.config.studio_extensions || []).length > 0;
  const frameSrc = hasExtensions ? "'self'" : "'none'";
  const studioCsp = [
    "default-src 'none'",
    studioScriptHash ? `script-src 'sha256-${studioScriptHash}'` : "script-src 'none'",
    studioStyleHash ? `style-src 'sha256-${studioStyleHash}'` : "style-src 'none'",
    "connect-src 'self'",
    "font-src data:",
    `frame-src ${frameSrc}`,
    "base-uri 'none'",
    "form-action 'none'",
    "frame-ancestors 'none'",
  ].join('; ');

  const stdHeaders = {
    'Content-Security-Policy': studioCsp,
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'no-referrer',
    'Cache-Control': 'no-store',
  };

  // The page of each extension is the text the configuration read when the server started (config.mjs), and its
  // policy is made from the digests of its one script and its one style: a page changed later is not served until the
  // server starts again. A page that holds two scripts or two styles refuses the start (R07), naming the extension.
  const extMap = new Map();
  for (const ext of opts.config.studio_extensions || []) {
    // A configuration loaded by config.mjs carries the page it read; one built in memory names only the file.
    let html = ext.page;
    if (html === undefined) {
      try {
        html = readRegularUtf8(ext.file);
      } catch {
        throw new RefusalError('R07', 'file not read', ext.file);
      }
    }
    const { script: sHash, style: cHash, tooMany } = pageDigests(html);
    if (tooMany !== null) {
      const where = `${opts.config.path ?? ext.file} studio_extensions[${ext.id}].file`;
      throw new RefusalError('R07', 'type', `${where}: more than one ${tooMany}`);
    }
    const cspParts = ['sandbox allow-scripts', "default-src 'none'"];
    if (sHash) cspParts.push(`script-src 'sha256-${sHash}'`);
    if (cHash) cspParts.push(`style-src 'sha256-${cHash}'`);
    // Only the page of the Studio, which has the same origin, may frame an extension: no other page can.
    cspParts.push("font-src data:", "connect-src 'none'", "base-uri 'none'", "form-action 'none'", "frame-ancestors 'self'");
    extMap.set(ext.id, {
      ext,
      html,
      csp: cspParts.join('; '),
    });
  }

  const studioConfigJson = buildStudioConfigPayload(opts.config);
  const FORBIDDEN_BODY = 'Forbidden. This server answers only the page whose address it printed when it was started. Nothing of the folder was read.\n';
  const UNAUTHORIZED_BODY = 'Unauthorized. This server answers only the page whose address, with its token, it printed when it was started. Nothing of the folder was read.\n';
  // A browser opened on `localhost` instead of the printed loopback address is told that address, and nothing else.
  const localhostHost = bind.kind === 'port' ? `localhost:${bind.port}` : null;
  const LOCALHOST_BODY = `Forbidden. This server answers only at http://${bind.shown}/, the address it printed when it was started. Nothing of the folder was read.\n`;
  const NO_SUBJECT_BODY = subjectHeader === null ? null : `Forbidden. This server names the person of each call by the header ${opts.subjectHeader}, which this request lacks. Nothing was run and nothing of the folder was read.\n`;

  const docsSaidMissing = new Set();
  const calls = createCallGate({ maxInFlight: MAX_IN_FLIGHT_CALLS });
  const server = createServer(async (req, res) => {
    // A 404 has no body. Every 403 has the same fixed sentence, which reads nothing of the folder, so that a person
    // who opens a protected address in a browser is told why instead of seeing an empty page (program §4.5, The
    // local port, The requests).
    const endEmpty = (status, extraHeaders = {}) => {
      if (res.headersSent) return;
      if (status === 403) return endText(403, FORBIDDEN_BODY, extraHeaders);
      if (status === 401) return endText(401, UNAUTHORIZED_BODY, { 'WWW-Authenticate': 'Bearer', ...extraHeaders });
      res.writeHead(status, { ...stdHeaders, ...extraHeaders });
      res.end();
    };
    /** An answer of one JSON value, written with no space outside a string. @param {number} status @param {any} value */
    const endJson = (status, value) => {
      if (res.headersSent) return;
      res.writeHead(status, { ...stdHeaders, 'Content-Type': 'application/json' });
      res.end(JSON.stringify(value));
    };
    /** An answer with a fixed sentence that names nothing of the folder. @param {number} status @param {string} text */
    const endText = (status, text, extraHeaders = {}) => {
      if (res.headersSent) return;
      res.writeHead(status, { ...stdHeaders, 'Content-Type': 'text/plain; charset=utf-8', ...extraHeaders });
      res.end(text);
    };

    try {
      // The tests are made in this order, and the first that fits answers: a request from another host or another
      // origin never reaches a handler that reads the folder (program §4.5, The local port, The requests).
      // A `Host` that is not this server's.
      if (expectedHost !== null && req.headers.host !== expectedHost) return req.headers.host === localhostHost ? endText(403, LOCALHOST_BODY) : endEmpty(403);
      // An `Origin` that is not this server's.
      if (req.headers.origin !== undefined && req.headers.origin !== expectedOrigin) return endEmpty(403);
      // A preflight request: the server answers no other origin, so it grants none.
      if (req.method === 'OPTIONS') return endEmpty(403);

      const url = req.url || '';
      if (url.includes('?')) return endEmpty(404);

      // `GET /`: the page of the Studio, which holds nothing of the folder and needs no token.
      if (req.method === 'GET' && url === '/') {
        res.writeHead(200, { ...stdHeaders, 'Content-Type': 'text/html; charset=utf-8' });
        res.end(studioHtml);
        return;
      }

      // `GET /ext/<id>/`: the page of an extension, served with the policy made for it.
      if (req.method === 'GET' && url.startsWith('/ext/') && url.endsWith('/')) {
        const id = url.slice(5, -1);
        if (!id.includes('/') && extMap.has(id)) {
          const entry = extMap.get(id);
          res.writeHead(200, { ...stdHeaders, 'Content-Security-Policy': entry.csp, 'Content-Type': 'text/html; charset=utf-8' });
          res.end(entry.html);
          return;
        }
        return endEmpty(404);
      }

      // Everything else that is answered needs the token, compared over its whole length: the calls of tools, the
      // calls of extensions, the configuration of the Studio, the drafts under .proposed/, and the documents.
      if (url === '/mcp' || url === '/ext-call' || url === '/studio-config' || url === '/draft' || url === '/docs' || url.startsWith('/docs/')) {
        const auth = req.headers.authorization || '';
        if (!timingSafeStrEq(auth, expectedAuth)) return endEmpty(401);

        if (url === '/docs' || url.startsWith('/docs/')) {
          if (req.method !== 'GET') return endEmpty(404);
          const docsMap = new Map();
          const docsList = [];
          const addDoc = (id, title, lang, group, readFn) => {
            docsMap.set(id, { id, title, lang, group, readFn });
            docsList.push({ id, title, lang, group });
          };
          // The documents of the repository, read from beside the program when it runs from a clone or a package.
          const basePkgDir = opts.packageDir;
          const repoDocs = [
            ['en/co-thinking', 'Human-AI Co-Thinking', 'en', 'docs', 'docs/co-thinking.md'],
            ['en/discovery', 'Discovery (Zero Install)', 'en', 'docs', 'docs/discovery.md'],
            ['en/demo-60-seconds', '60-Second Demo', 'en', 'docs', 'docs/demo-60-seconds.md'],
            ['en/quickstart', '15-Minute Quickstart', 'en', 'docs', 'docs/quickstart.md'],
            ['en/overview', 'Overview & Rationale', 'en', 'docs', 'docs/overview.md'],
            ['en/foundations', 'Scientific Foundations', 'en', 'docs', 'docs/foundations.md'],
            ['en/kernel-and-shaping', 'Kernel & Shaping', 'en', 'docs', 'docs/kernel-and-shaping.md'],
            ['en/glossary', 'Glossary', 'en', 'docs', 'docs/glossary.md'],
            ['en/standard', 'The Standard in One Page', 'en', 'docs', 'docs/standard.md'],
            ['en/positioning', 'Positioning', 'en', 'docs', 'docs/positioning.md'],
            ['en/scaling', 'Scaling to Enterprise AI', 'en', 'docs', 'docs/scaling.md'],
            ['en/team', 'Working as a Team', 'en', 'docs', 'docs/team.md'],
            ['en/trust', 'Trust, DPIA & Pilot', 'en', 'docs', 'docs/trust.md'],
            ['en/limits', 'Limits & Open Questions', 'en', 'docs', 'docs/limits.md'],
            ['en/conformance', 'Conformance Guide', 'en', 'docs', 'docs/conformance.md'],
            ['en/evidence', 'Evidence Record', 'en', 'docs', 'docs/evidence.md'],
            ['en/mechanisms', 'Catalog of Mechanisms', 'en', 'docs', 'docs/mechanisms.md'],
            ['en/cli-reference', 'CLI Reference', 'en', 'docs', 'docs/cli-reference.md'],
            ['fr/co-pensee', 'Co-pensée humain-IA', 'fr', 'docs', 'docs/fr/co-pensee.md'],
            ['fr/decouverte', 'Découverte (sans installation)', 'fr', 'docs', 'docs/fr/decouverte.md'],
            ['fr/demo-60-secondes', 'Démo en 60 secondes', 'fr', 'docs', 'docs/fr/demo-60-secondes.md'],
            ['fr/demarrage-rapide', 'Démarrage rapide (15 min)', 'fr', 'docs', 'docs/fr/demarrage-rapide.md'],
            ['fr/vue-d-ensemble', "Vue d'ensemble et principes", 'fr', 'docs', 'docs/fr/vue-d-ensemble.md'],
            ['fr/fondements', 'Fondements scientifiques', 'fr', 'docs', 'docs/fr/fondements.md'],
            ['fr/noyau-et-faconnage', 'Noyau et façonnage', 'fr', 'docs', 'docs/fr/noyau-et-faconnage.md'],
            ['fr/glossaire', 'Glossaire', 'fr', 'docs', 'docs/fr/glossaire.md'],
            ['fr/le-standard', 'Le standard en une page', 'fr', 'docs', 'docs/fr/le-standard.md'],
            ['fr/positionnement', 'Positionnement', 'fr', 'docs', 'docs/fr/positionnement.md'],
            ['fr/echelle-entreprise', "Passer à l'échelle entreprise", 'fr', 'docs', 'docs/fr/echelle-entreprise.md'],
            ['fr/equipe', 'Travailler en équipe', 'fr', 'docs', 'docs/fr/equipe.md'],
            ['fr/confiance-et-donnees', 'Confiance, AIPD et pilote', 'fr', 'docs', 'docs/fr/confiance-et-donnees.md'],
            ['fr/limites', 'Limites et questions ouvertes', 'fr', 'docs', 'docs/fr/limites.md'],
            ['fr/conformite', 'Guide de conformité', 'fr', 'docs', 'docs/fr/conformite.md'],
            ['fr/preuves', 'Registre de preuves', 'fr', 'docs', 'docs/fr/preuves.md'],
            ['fr/reference-cli', 'Référence de la ligne de commande', 'fr', 'docs', 'docs/fr/reference-cli.md'],
          ];
          // A program copied alone has none of these pages, and lists none. A clone or a package that has some
          // and lacks others is incomplete: the server says which on its standard error, once each.
          const present = repoDocs.filter(([, , , , rel]) => existsSync(join(basePkgDir, rel)));
          for (const [id, title, lang, group, rel] of present) {
            const abs = join(basePkgDir, rel);
            addDoc(id, title, lang, group, () => readRegularUtf8(abs));
          }
          if (present.length > 0) {
            for (const [, , , , rel] of repoDocs) {
              if (present.some((d) => d[4] === rel) || docsSaidMissing.has(rel)) continue;
              docsSaidMissing.add(rel);
              process.stderr.write(`studio: docs: ${rel} is missing beside the program, and is not listed\n`);
            }
          }
          // The pages of the guide are data of the program, so they are listed also when it runs alone. A page under
          // `templates/` is a form to copy into a folder, not a page to read, and a page with no `# ` heading is no
          // document (the examples file of the guide, a list of sentences): both are left out. The title is the first
          // `# ` heading of the page.
          for (const entry of listGuideEntries()) {
            if (!entry.name.endsWith('.md') || entry.name.includes('/templates/')) continue;
            const text = getGuideEntry(entry.name) || '';
            const heading = /^# (.+)$/m.exec(text);
            if (!heading) continue;
            const title = heading[1].trim();
            addDoc(entry.name, title, 'en', 'guide', () => getGuideEntry(entry.name) || '');
          }
          if (url === '/docs') {
            res.writeHead(200, { ...stdHeaders, 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ docs: docsList }));
            return;
          }
          let docId;
          try {
            docId = decodeURIComponent(url.slice(6));
          } catch {
            return endEmpty(404);
          }
          const hit = docsMap.get(docId);
          if (!hit) return endEmpty(404);
          let docText;
          try {
            docText = hit.readFn();
          } catch (err) {
            process.stderr.write(`studio: docs: ${hit.id} could not be read: ${err.message}\n`);
            return endEmpty(404);
          }
          res.writeHead(200, { ...stdHeaders, 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ id: hit.id, title: hit.title, lang: hit.lang, group: hit.group, text: docText }));
          return;
        }

        if (url === '/studio-config') {
          if (req.method !== 'GET') return endEmpty(404);
          res.writeHead(200, { ...stdHeaders, 'Content-Type': 'application/json' });
          res.end(studioConfigJson);
          return;
        }

        const isDraft = url === '/draft';
        if (isDraft ? req.method !== 'GET' && req.method !== 'POST' : req.method !== 'POST') return endEmpty(404);
        // Under `--subject-header` every call names its person: one that does not is refused before its body is read,
        // and the record of a call under that option never holds a call of nobody.
        const subjectValue = subjectHeader === null ? undefined : req.headers[subjectHeader];
        const subject = typeof subjectValue === 'string' && subjectValue !== '' ? subjectValue : null;
        if (NO_SUBJECT_BODY !== null && subject === null) return endText(403, NO_SUBJECT_BODY);
        if (req.method === 'POST') {
          const mediaType = String(req.headers['content-type'] || '').split(';')[0].trim().toLowerCase();
          // The status names the cause to whoever writes a client: the media type, not a permission.
          if (mediaType !== 'application/json') return endEmpty(415);
        }

        const maxBody = isDraft ? MAX_DRAFT_BYTES : MAX_HTTP_BODY_BYTES;
        const body = req.method === 'POST' ? await readBody(req, maxBody) : Buffer.alloc(0);
        if (body === null) return endEmpty(413);
        const bodyStr = body.toString('utf8');
        const refuse = () => {
          endEmpty(503, { Connection: 'close' });
          return written(res, calls);
        };
        return await calls.run(async () => {
          try {
            await answerPost(url, bodyStr, req, res, endEmpty, endJson, subject);
          } catch (err) {
            process.stderr.write(`studio: 500: ${req.method} ${req.url}: ${err instanceof Error && err.stack ? err.stack : String(err)}\n`);
            if (!res.headersSent) endEmpty(500);
            else res.destroy();
          }
          await written(res, calls);
        }, refuse);
      }

      return endEmpty(404);
    } catch (err) {
      // A defect of the server: the request gets 500 and no word of the folder, the person who started it the cause.
      process.stderr.write(`studio: 500: ${req.method} ${req.url}: ${err && err.stack ? err.stack : String(err)}\n`);
      if (!res.headersSent) endEmpty(500);
      else res.destroy();
    }
  });
  callsOf.set(server, calls);

  /**
   * A call of a tool (`/mcp`), of the drafts of the Studio (`/draft`) or of the backend of an extension (`/ext-call`),
   * answered on `res`.
   * @param {string} url @param {string} bodyStr @param {import('node:http').IncomingMessage} req
   * @param {import('node:http').ServerResponse} res @param {(status: number) => void} endEmpty
   */
  async function answerPost(url, bodyStr, req, res, endEmpty, endJson, subject) {
    if (url === '/draft') return answerDraftRequest(req, bodyStr, endJson, subject);
    if (url === '/mcp') {
      const { isNotification, response, status } = await core.handleJsonRpc(bodyStr, { headers: req.headers, subject });
      if (isNotification) {
        res.writeHead(202, stdHeaders);
        res.end();
        return;
      }
      res.writeHead(status ?? 200, { ...stdHeaders, 'Content-Type': 'application/json' });
      res.end(JSON.stringify(response));
      return;
    }
    return answerExtCall({ bodyStr, extMap, opts, subject, endEmpty, endJson });
  }

  /**
   * A request of `/draft`, answered with its lines in the audit record (drafts.mjs).
   * @param {import('node:http').IncomingMessage} req @param {string} bodyStr @param {(status: number, value: any) => void} endJson
   * @param {string | null} subject
   */
  async function answerDraftRequest(req, bodyStr, endJson, subject) {
    const folderHeader = req.headers['x-base-folder'];
    const answer = await answerDraftCall({ method: /** @type {string} */ (req.method), bodyStr, folderHeader: Array.isArray(folderHeader) ? folderHeader.join(',') : folderHeader, opts, subject });
    return endJson(answer.status, answer.body);
  }

  server.maxConnections = MAX_HTTP_CONNECTIONS;
  server.headersTimeout = HEADERS_TIMEOUT_MS;
  server.requestTimeout = REQUEST_TIMEOUT_MS;
  server.keepAliveTimeout = KEEP_ALIVE_TIMEOUT_MS;
  const openSockets = new Set();
  server.on('connection', (socket) => {
    if (openSockets.size >= MAX_HTTP_CONNECTIONS) {
      socket.destroy();
      return;
    }
    openSockets.add(socket);
    socket.once('close', () => openSockets.delete(socket));
  });

  await new Promise((resolvePromise, rejectPromise) => {
    // A port that another program holds is the usual cause: the refusal then carries the hint that names the way
    // on. Any other error of the listener carries no hint; the code the system gave (EACCES, EADDRNOTAVAIL) is
    // written on the standard error, so that the person who started the server reads it.
    const onStartError = (e) => {
      if (!(e && e.code === 'EADDRINUSE')) process.stderr.write(`studio: ${bind.shown} cannot be taken: ${(e && e.code) || String(e)}\n`);
      rejectPromise(new RefusalError('R04', 'not read', bind.shown, {
        result: { hint: e && e.code === 'EADDRINUSE' ? fillMessage(opts.catalog.get('hint serve port')) : null },
      }));
    };
    server.once('error', onStartError);
    const listening = () => {
      // An error of the server once it listens is no error of its start: it is written on the standard error, and
      // the listener of the start, which could no longer refuse anything, is taken away so that it swallows none.
      server.off('error', onStartError);
      server.on('error', (e) => process.stderr.write(`studio: error of the server: ${(e && e.stack) || String(e)}\n`));
      if (bind.kind === 'socket') {
        // The socket is made with the mode the process gives files; it is narrowed to its owner before anything is
        // printed, so no address is handed out while another user could connect.
        chmodSync(bind.path, 0o600);
      }
      let address = `http://${bind.shown}/`;
      if (bind.kind === 'socket') address = `unix:${bind.path}`;
      else if (bind.kind === 'pipe') address = `pipe:${bind.path}`;
      // Under `--audit -` standard error carries the record to whoever forwards it, so the token goes to standard
      // output instead and never reaches the store of the record.
      const tokenStream = opts.audit?.file === AUDIT_STDERR ? process.stdout : process.stderr;
      tokenStream.write(`studio: ${address}#token=${token}\n`);
      if (opts.config?.path) process.stderr.write(`config: ${opts.config.path}\n`);
      resolvePromise();
    };
    if (bind.kind === 'socket') server.listen(bind.path, listening);
    else if (bind.kind === 'pipe') server.listen({ path: bind.path, readableAll: false, writableAll: false }, listening);
    else server.listen(bind.port, bind.host, listening);
  });

  return server;
}
