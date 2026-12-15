# Review of French message tables

- texts: `data/messages-fr.tsv` (`sha256` `986a27170ea4976a89919c7c03dc6ef320c928cc9e2e662cd3d81792b43b086f`) and `ui/studio/messages-studio.fr.tsv` (`sha256` `dd6bb09554d6c8866611f4c403cbab92029468620ebc9d499b93484d9deb7fee`)
- English sources: `data/messages-en.tsv` (`sha256` `3bebd22fc945bb207db605e7170e976d0be14ec6337873402a19efb5dcd1b275`) and `ui/studio/messages-studio.en.tsv` (`sha256` `710ad95c1e7c08922bb5f22424680e84bd89dda7537cb88c2ebc3b7768a4c9a8`)
- date: 2026-12-12
- method: every key checked against its English source for `{name}` placeholders and exact byte-for-byte backtick code spans via `ui/studio/build.mjs` (`placeProblems`) and `test/cases/languages.mjs`; French typography and writing rules checked by `npm run test:docs` and Studio terminology checked against `ui/studio/terms.tsv` by `npm run test:studio`.

## Scope verified

1. All program and Studio finding keys align every backtick code span byte for byte and in identical count with English, keeping natural French prose outside code spans and following the Studio terminology register (`ui/studio/terms.tsv`).
2. Harness settings hints (`hint connect settings partly`, `hint connect settings note cursor`) and agreement status lines (`state not-yet-agreed`, `state not-a-waiting-proposal`, `next not-a-waiting-proposal`) match their English semantics and `.proposed/` path references in the second person singular.
3. Symlink-swap refusal (`R05 link on the path`) and cache-directory permission guidance (`hint run unsafe cache`, referencing `docs/fr/limites.md`, section 3) match English semantics and comply with French house rules.

verdict: accepted
