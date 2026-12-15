## Summary

<!-- What changes, and why. Link any related issue. -->

## Type

- [ ] Fix
- [ ] Feature
- [ ] Docs
- [ ] Tests or tooling

## Checklist

- [ ] Every commit is signed off under the [Developer Certificate of Origin 1.1](https://developercertificate.org) (DCO): `git commit -s`. By signing off I accept the terms of a contribution written in CONTRIBUTING.md: the license of each file, and both Apache-2.0 and CC BY 4.0 for a change to the standard (`specs/`, `suite/`, `suite-interface/`). The DCO check of the CI refuses a commit without it; `git rebase --signoff` repairs a branch
- [ ] The branch starts from an up-to-date `main` and carries one topic only
- [ ] `npm test` passes
- [ ] `npm run test:conformance` passes
- [ ] `npm run test:docs` passes
- [ ] `npm run build:repro` passes (two builds give the same bytes)
- [ ] Generated files are rebuilt from their source, never edited by hand (DEVELOPING.md lists them)
- [ ] A change of output bytes also changes the specification, the suite, the messages, the docs and Studio that quote it
- [ ] A test, vector, probe or simulation accompanies any change of behaviour
- [ ] An English page and its French pair say the same thing; no em dash or en dash in Markdown or HTML pages (and in French text, no NBSP before punctuation or inside guillemets)

<!-- `npm run check:all` runs every gate at once. See CONTRIBUTING.md and DEVELOPING.md. -->
