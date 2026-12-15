# Releasing BASE

BASE 2.0 ships as a single self-contained, reproducible executable (`dist/base.mjs`), the converter of 1.5.3 folders (`dist/base-from-1.mjs`), their SHA-256 checksums (`dist/SHA256SUMS`), and a snapshot of the sources (`base.zip`). A release is a tagged commit of this repository; tags are written `v<version>` (`v2.0.0`).

## Release artefacts

- `dist/base.mjs`: standalone Node.js 22+ ES module with all normative data, Unicode tables, kernels, `guide.edits`, and compiled `studio.html` embedded.
- `dist/base-from-1.mjs`: standalone Node.js 22+ ES module that converts a folder of 1.5.3 into a new folder of the format 2.0 (`specs/program.md`, section 9).
- `dist/SHA256SUMS`: exact SHA-256 digests of `dist/base-from-1.mjs` and `dist/base.mjs`. The `SHA256SUMS` attached to a GitHub Release holds these two lines plus lines for `base.zip`, `NOTICE` and the three embedded licence texts (`Apache-2.0.txt`, `OFL-1.1.txt`, `Unicode-3.0.txt`), seven lines in total, added when the release is prepared: the committed file cannot hold the digest of a snapshot that contains it.
- `suite/`: normative conformance suite with `suite/MANIFEST` (in the repository and in `base.zip`; not in the npm package).
- `base.zip`: a snapshot of the tagged commit made with `git archive`. Its name and its top folder `base/` are the same at every release, so `https://github.com/ai-swiss/base/releases/latest/download/base.zip` always gives the latest release.

## Procedure

Each step starts only when the one before it holds.

1. **Prepare on a release branch.** The release is made on its own branch, never directly on `main`. The version is written in `package.json`, in `src/core/version.mjs` (`PROGRAM_VERSION`, and `ISSUE` when the edition (issue) of the format changes), in `ui/studio/src/rpc.js` (`clientInfo`), and in both version fields of `package-lock.json` (its top-level `version` and `packages[""].version`; `npm install --package-lock-only` rewrites them), in the title of the entry of `CHANGELOG.md` and of `CHANGELOG.fr.md`, which also gets the date of publication in place of `unreleased` / `non publiée`. `npm run test:docs` fails while one of these places says another number. Then rebuild: `npm run build && npm run build:catalogs`.
2. **Commit on the release branch.** One commit holds the release, generated files included.
3. **Pass the gate on that commit.** On a clean working tree, every check must exit `0`:

   ```bash
   npm run check:all
   node test/t12/pairs.mjs
   node test/t12/exhaustive.mjs
   node test/consent/release.mjs --log "$TMPDIR/release-consent.log"
   node test/consent/volume-exfat.mjs
   ```

   `check:all` is the gate, `scripts/gate.mjs`: it plays the steps of the jobs `verify` and `rules` of `.github/workflows/ci.yml`, read from that file, in their order ([DEVELOPING.md, One command before pushing](DEVELOPING.md#one-command-before-pushing)), `npm run check:rules` among them, which needs the tools of `rules/tools.json` (`node scripts/check-rules.mjs --print-install` lists them) and exits `2` naming a tool that is missing. Once every step has passed it writes the receipt of the tree of the commit; a dirty tree gets none. A correction made to pass a check is a new commit, and the gate runs again on it. The two runs of `test/t12` are the evidence for property T12 (a repair elsewhere never changes what a sound way of working or part is given): 10,000 pairs (S, S') of each unit kind on the reference reader, with a fresh seed that the first line prints, and the exhaustive search on the Datalog annex up to its bound. `check:all` runs only a seeded sample of both (`test/t12/cases.mjs`); the workflow `.github/workflows/t12.yml` runs them whole every week. A failure prints its seed and the command that replays it. Write the seed and the closing `T12 PAIRS` and `T12 EXHAUSTIVE` lines in the notes of the release. `test/consent/release.mjs` runs the model checker of the layer under consent at its release bounds and fails when any enumeration was capped (about 19 minutes: 205 runs in 1,122 s on the machine that measured it); `test/consent/volume-exfat.mjs` makes a real exFAT volume and checks that `keep` refuses there before any write while lookups still work (on Linux it needs `exfatprogs` and `sudo -n mount`); the job `consent` of `.github/workflows/t12.yml` runs both every week on Ubuntu. Write their closing lines in the notes of the release too.

   Measure the latency of the gateway unit (`contrib/gateway/`) and publish it with the release: `node contrib/gateway/latency.mjs --calls 200` prints p50, p95 and the maximum in milliseconds of one lookup, straight to the server and through the gateway, with the machine, the Node version and the number of calls. Write its lines in the notes of the release.

   Check the harness mappings against their vendors. An assistant with web access reads again the `source` of each row of `suite-interface/harness-settings.tsv` and `data/harness-drafts.tsv`, says what differs, and a person confirms each row before its `verified` day moves; a row whose meaning changed is corrected in the same commit. Play the real-harness checks of `scripts/real-harness-settings.mjs` for Claude Code and Cursor on the release candidate, the acts of the profile and, with `--models`, each case of the reading model of each surface whose harness is on the PATH (`src/core/settings/surfaces/`), and write each result as a reading of `data/readings.tsv`; name in the column `version` of `data/harness-drafts.tsv` the version of each harness the readings were taken on. A case whose reading fails is a model that reads the settings otherwise than the harness: correct the model and the drafts, and play it again. Then `node scripts/check-settings-fresh.mjs --day <day of the release>` must exit `0`: it fails while a row was checked more than ninety days before that day, and while a case of a played model has no passing reading on the version the drafts name, or only one older than ninety days. The program fetches nothing; this step is the only place where the mapping meets the current documentation and the harness itself.

   Then verify by hand:
   - `git status` is clean and no private working note or `.temp/` file is tracked;
   - `CHANGELOG.md` and `CHANGELOG.fr.md` hold the entry of the release, with its exact version and date, in the same order of entries;
   - `docs/evidence.md` and `docs/fr/preuves.md` match the measured test counts, and `npm run build:repro -- --check-committed` confirms `dist/SHA256SUMS` matches the release commit.
4. **Back up privately.** Push the release branch to the project's private preparation repository, and to no other remote.
5. **Name the candidate, then wait for the maintainer's go-ahead.** The commit is named to the maintainer with the line that `node scripts/gate.mjs --receipt <commit>` prints: no commit is a candidate without the receipt of its tree, and that command exits `1` for a commit whose tree has none. Nothing reaches the public repository, a GitHub Release, or the npm registry before the maintainer explicitly signs off on this commit. Note on patent disclosure (irreversible step): making this repository public is a public disclosure, after which no patent application can be filed on what it discloses; the project's decision is to file no patent.
6. **Publish.** Merge the release branch into `main`, sign the release tag (`git tag -s v2.0.0`), and push `main` and the tag to `origin` (`github.com/ai-swiss/base`). The push of the tag starts the workflow `.github/workflows/release-assets.yml`. Note on executable signing: GitHub Release tags and provenance attestations verify source origin and SHA-256 checksums, not OS code-signing certificates (Authenticode or Apple notarization); IT teams running application allowlisting can verify Node.js plus the standalone `dist/base.mjs` against `dist/SHA256SUMS`. Before it creates or attaches anything, the workflow checks three things, and stops at the first that fails:
   - the tag names a commit of `main`;
   - the CI workflow (`.github/workflows/ci.yml`) passed on that commit, pushed to `main`. CI starts with the push of `main`, so the release workflow waits for it, for up to one hour; when CI ends without success, or has not passed within the hour, the run fails and names the commit;
   - the committed programs are the reproducible build of the tag (`npm run build:repro -- --check-committed`).

   It then makes `base.zip` with `git archive`, writes the `SHA256SUMS` of the release (the two committed lines plus `base.zip`, `NOTICE` and the three embedded licence texts), checks the eight files against it, creates the GitHub Release of the tag as a draft, and attaches the eight files: `base.mjs`, `base-from-1.mjs`, `SHA256SUMS`, `base.zip`, `NOTICE` and the three licence texts the programs embed (`Apache-2.0.txt`, `OFL-1.1.txt`, `Unicode-3.0.txt`). If a check fails, it creates and attaches nothing, and the release before stays the latest one, with its files. It can be run again by hand for an existing tag (input `tag`), for example once CI has passed: the files of a draft are replaced, and a published release only receives the files it lacks. A file of a published release is never replaced: when one differs from what the run built, the run fails and attaches nothing, and the maintainer compares the two by hand. When the run is green, write the notes of the draft from the entry of the changelog and publish it: the release is public only with its eight files, so the address of `base.zip` above never answers 404. Publish to npm (`npm publish`, package `@ai-swiss/base`) only when the go-ahead names it.
7. **Check the published release.** On a fresh clone (`git clone https://github.com/ai-swiss/base`), run the three commands of the [60-second demo](docs/demo-60-seconds.md). Check that the GitHub Release holds its eight files, and verify the downloaded artefacts as below. Open the `START-HERE.md` and `START-HERE.fr.md` addresses on the repository that `README.md` and `README.fr.md` give to paste to an assistant, and check that both pages are served.

## Verifying a downloaded artefact

In the folder that holds the files downloaded from the GitHub Release (`base.mjs`, `base-from-1.mjs`, `base.zip`, or some of them) and its `SHA256SUMS`, check every file that is there; `--ignore-missing` leaves out the lines of the files not downloaded, and the command fails if none of them is there:

```bash
sha256sum --ignore-missing -c SHA256SUMS           # Linux
shasum -a 256 --ignore-missing -c SHA256SUMS       # macOS
node base.mjs version
```

When `base.mjs` runs alone outside the npm package or an unpacked `base.zip`, `version` prints `guide: missing` and `guide edits: missing` because the unpacked guide folder is not beside it; the core commands and `node base.mjs data guide.edits` still work without it.

In PowerShell (Windows), compare the digest that this prints with the line of the file in `SHA256SUMS`:

```powershell
(Get-FileHash base.mjs -Algorithm SHA256).Hash.ToLower()
```

In `dist/` of a clone, `dist/SHA256SUMS` lists the two programs only, and the same commands apply.
