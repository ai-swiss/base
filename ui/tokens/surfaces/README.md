# Surfaces on the shared tokens

One JSON file per surface that draws with `ui/tokens/`. The file name is the surface name, one of
the names listed in `SURFACES` in `ui/tokens/build-tokens.mjs`.

```json
{ "file": "contrib/studio-cothinker/panel.html", "mode": "marker", "fonts": true }
```

- `file`: the file that carries the stylesheet, as a path from the repository root.
- `mode`: `inline` when a build script writes the file and puts `tokensCss()` in front of the
  surface's own CSS; `marker` when the file is kept by hand and holds a copy between
  `/* tokens:begin */` and `/* tokens:end */`, refreshed by
  `node ui/tokens/build-tokens.mjs --write <file>`.
- `fonts`: whether the surface embeds the text font (it also needs `font-src data:` in its CSP).

`node test/test-tokens.mjs` checks every surface declared here: the file carries exactly
`tokensCss()`, and the CSS of its `<style>` elements takes every colour, font size, weight and
duration from a token. With `--all` it also fails until every expected surface is declared.
