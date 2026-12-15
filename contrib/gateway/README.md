# The gateway unit (`contrib/gateway/`)

The unit serves one image of a folder, read-only, to the assistants of many people over the network. `base serve --http` binds a loopback address or a Unix socket only, and every request it answers must carry a token that is random at each start and printed only on its standard error. A gateway that runs apart from the server can never read that token. So the unit ships its own gateway, `gateway.mjs`, which starts the server as its child, reads the token from its `studio:` line, and is the one door to it.

| File | What it is |
| --- | --- |
| [`gateway.mjs`](gateway.mjs) | The TLS gateway. It starts `base serve` on a socket in a fresh private folder (a free loopback port on Windows), authenticates each client by a certificate, and forwards `POST /mcp` with the token and the subject. |
| [`server-child.mjs`](server-child.mjs) | How the gateway starts the server, waits for its `studio:` line within a time limit and ends it. |
| [`Containerfile`](Containerfile) | A container that serves one pinned image of a folder through the gateway, as a user who cannot write the image. |
| [`audit-record.schema.json`](audit-record.schema.json) | The JSON Schema (draft 2020-12) of the five kinds of line of the audit record (program 4.7): the line of a start, of a call, of a call of the backend of an extension, the line written before a writing or running call acts, and the line of a request of the drafts of the Studio. |
| [`latency.mjs`](latency.mjs) | The measure of the latency the gateway adds. |
| [`certs.mjs`](certs.mjs) | Throwaway certificates for a trial, the latency measure and the tests. Never for a gateway that people use. |

## Run it

The gateway takes its own words, then `--`, then the words of `base serve`:

```sh
node contrib/gateway/gateway.mjs --listen 0.0.0.0:8443 \
  --tls-cert gateway-cert.pem --tls-key gateway-key.pem --client-ca client-authority.pem \
  -- -C /data/folder --pin sha256:<digest of the state> --audit /var/log/base/audit.jsonl
```

- `--listen <host>:<port>`: where the gateway listens, with TLS. Port 0 lets the system choose; the gateway prints `gateway: listening on https://<host>:<port>; ...` on its standard error once it listens.
- `--tls-cert`, `--tls-key`: the certificate and the key of the gateway, in PEM.
- `--client-ca <file>`: the authority whose certificates the clients show. A client with no certificate, or with one this authority did not sign, is refused at the handshake.
- `--subject-header <name>` (default `X-Base-Subject`): the header the gateway sets and the server writes as `subject` in the audit record.
- `--base <program>` (default the `dist/base.mjs` beside `contrib/`), `--upstream socket|port` (default `socket`, `port` on Windows), `--start-limit <seconds>` (default 30: the wait for the `studio:` line), `--timeout <seconds>` (default 120: the wait for the answer to one call).

After `--` the unit passes `-C`, `--pin`, `--audit`, `--audit-words`, `--folders`, `--config` and `--lang` to the server, each with its value where it takes one; any other word is refused, exit 2, `--write`, `--write-mode`, `--run`, `--http` and `--subject-header` among them: the unit serves read-only, and the bind and the subject header are its own. A word a later release adds to `serve` is refused until the unit names it. Under `--audit -` the server writes its `studio:` line on standard output, and the unit reads it there and passes it on nowhere.

The gateway ends with 0 on SIGINT or SIGTERM (and when a parent that started it with an IPC channel closes it), ending the server first. It ends with 2 on a word or a file of the operator, and with 3 when the server does not start, prints no `studio:` line within `--start-limit`, or ends while the gateway runs. Each failure is one line on standard error, `gateway: <cause>: <detail>`. The token is never written anywhere.

## Build the container

```sh
docker build -f contrib/gateway/Containerfile -t base-gateway .
docker run --read-only --tmpfs /run/base:mode=1777 -v base-audit:/var/log/base \
  -v /etc/base-gateway:/run/secrets:ro -p 8443:8443 base-gateway
```

Fill the placeholders of the `Containerfile` first, each in `<ANGLE-BRACKETS>`: the digest of the Node 24 slim image (a tag alone can move), the folder to serve, and the digest of its state (`digest` of `base -C <folder> --json check`). The server runs as `nobody`, which can read the image and write only the audit folder and the tmpfs `/run/base` (`TMPDIR`), where the gateway makes the private folder of the server's socket. The start line has `--pin` and `--audit`, and neither `--write` nor `--run`.

## What a request goes through

1. The TLS handshake: the client shows a certificate that `--client-ca` signed, or the connection is refused. Nothing is answered. The listener applies the same connection and socket bounds as the local HTTP server: at most 64 open connections (a 65th is closed before forwarding), 10 s for request headers, 30 s for the full request and body, and 5 s keep-alive.
2. The subject: the one common name of the verified certificate, in printable ASCII. A certificate with no common name, with several, or with another character is answered 403, and nothing reaches the server.
3. The route: only `POST /mcp` is forwarded. Any other method, path or query is answered 404 with no body by the gateway. A body longer than 16 MiB is answered 413.
4. The headers: the gateway removes the subject header, `Authorization`, `Origin`, `Cookie`, `Host` and every header of one connection that the client sent, then sets `Host` (on a port), `Authorization: Bearer <token>` and the subject header itself. A client that sends its own subject header never chooses the subject.
5. The server tests `Host`, `Origin` and the token (program 4.5), answers, and appends the line of the call to the audit record before the answer leaves. No answer longer than `--timeout` is waited for: 504.

## The four duties of a replacement gateway

An operator who authenticates otherwise (single sign-on, a mesh that terminates TLS) replaces `gateway.mjs` and keeps its four duties:

1. **Hold the token.** Start the server itself on a loopback port or a private socket, with `--subject-header` and without `--write` or `--run`, read the token from its `studio:` line, and never print, log or forward it to a client.
2. **Authenticate before forwarding.** Every request names a person the gateway verified; a request whose subject cannot be named is refused at the gateway and never reaches the server.
3. **Set the subject.** Remove any subject header the client sent, with its `Authorization`, `Origin` and `Cookie`, and set the subject header from the verified identity alone.
4. **Forward the calls alone.** Forward `POST /mcp` only, with a bounded body and a time limit; answer everything else at the gateway.

## Behind OAuth 2.1

`gateway.mjs` speaks no OAuth: it authenticates by client certificate, and no part of BASE is an authorisation server or validates an access token. A host that reaches remote MCP servers with OAuth 2.1 (the authorisation of the MCP specification, a resource server described by RFC 9728) needs a replacement gateway in front of the same server. It keeps the four duties above and does this in place of the client certificate:

1. **Publish where the tokens come from.** Answer `GET /.well-known/oauth-protected-resource` with the protected resource metadata of RFC 9728: `resource` is the public address of the gateway's `/mcp`, and `authorization_servers` names the authorisation server of the organisation.
2. **Point to it on a missing or bad token.** A `POST /mcp` without a valid access token is answered 401 with `WWW-Authenticate: Bearer resource_metadata="https://<gateway>/.well-known/oauth-protected-resource"`, and nothing reaches the server.
3. **Validate the token itself.** Check its signature (rejecting `alg: none` and pinning the signing algorithm) or introspect it at the authorisation server, pin the issuer (`iss`) to the organisation's authorisation server, check its expiry, and check that its audience (`aud`) is this resource; a token issued for another resource is refused (no token passthrough). The client's `Authorization` header is then removed: the server receives its own token, `Bearer <token of the studio: line>`, never the client's.
4. **Name the subject from a claim.** Set `X-Base-Subject` (the header given to the server with `--subject-header`) from one claim of the validated token, `sub` or the claim the organisation uses for a person, and remove any subject header the client sent.

Single sign-on proxies (an OpenID Connect proxy, a service mesh with a JWT filter) do these steps by configuration; the gateway still holds the server's token as duty 1 says. The tools stay read-only under any authentication: the scopes of a token grant no write, since the server is started without `--write` and `--run`.

## What it closes, and what it leaves to the operator

It closes: a client with no certificate of the authority; a client that names its own subject; a request for the page of the Studio, its documents or an extension; a server that writes or runs tools; a server reached from another machine without the gateway (it listens on a socket only the gateway's user can enter, or on loopback).

It leaves to the operator: the TLS of the gateway and its certificates, the authority of the clients and the revocation of a certificate, and the name the subject header carries. The server checks nothing of that name and grants nothing by it. The audit record is a hash chain without a key: it shows an accident, not a writer who rewrites the chain, so the audit folder belongs on storage only the operator can write. The tests of the HTTP door do not protect against another program of the same user in the container.

## Measure the latency

```sh
node contrib/gateway/latency.mjs --calls 200
```

It starts one server straight on its private bind and one gateway with throwaway certificates, makes `--calls` calls (default 200) of `find` (words `--words`, default `booking`) on `--folder` (default `examples/mountain-hut`) to each after three calls not counted, over one connection kept alive, and prints p50, p95 and the maximum in milliseconds for both, with the machine, the Node version and N. A release records these numbers.

## The audit record

[`audit-record.schema.json`](audit-record.schema.json) holds one branch per kind of line, its members in the order program 4.7 gives them, each required, no other allowed. It keeps to the keywords `type`, `const`, `enum`, `pattern`, `properties`, `required`, `additionalProperties`, `items`, `oneOf`, `anyOf` and `minimum`, so that a short validator can read it.
