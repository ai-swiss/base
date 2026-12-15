// The portal, docs/mechanisms.html, and the forwarding page docs/simulations.html, as text; and the checks of what
// goes into them: the interface strings of scripts/portal-strings.json and the code put inside a <script> element.

export const VIEW_TABS = ['overview', 'ask', 'mechanisms', 'simulations', 'guides'];
export const FOOTER_DOCS = ['overview', 'co-thinking', 'foundations', 'standard', 'evidence', 'limits'];

export const escapeHtml = (text) => String(text).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

/**
 * The code that goes raw inside a <script> element (HTML, 13.2.5.4 and after). A `</script` ends the element. A
 * `<!--` alone changes nothing, but followed by a `<script` it makes the browser skip the next `</script>`, so the
 * page swallows what follows. Each is refused with the file that holds it. `sources` is [[file, text]].
 */
export function scriptGuardProblems(sources) {
  const problems = [];
  for (const [file, text] of sources) {
    if (/<\/script/i.test(text)) problems.push(`${file}: holds "</script", which would end the <script> element of docs/mechanisms.html; write it as "<\\/script"`);
    if (/<!--/.test(text) && /<script/i.test(text)) problems.push(`${file}: holds "<!--" and "<script", which make the browser read past the end of the <script> element of docs/mechanisms.html; split one of them ("<" + "script")`);
  }
  return problems;
}

// The keys the client reads, by how it reads them: t('key'), say('key') and count('key', n), whose key names a pair
// `key.one` and `key.other`.
function clientKeys(clientSource) {
  const literal = new Set([...clientSource.matchAll(/\b(?:t|say)\('([^']+)'/g)].map((m) => m[1]));
  const counted = new Set([...clientSource.matchAll(/\bcount\('([^']+)'/g)].map((m) => m[1]));
  return { literal, counted };
}

/**
 * scripts/portal-strings.json: one table, two languages. `usedKeys` are the keys the page as built reads, `data`
 * names the families the catalogs fill (one lane per guarantee level, one group per track), `checkText` returns the
 * typographic problems of a French text.
 */
export function stringsProblems(strings, clientSource, usedKeys, data, checkText) {
  const where = 'scripts/portal-strings.json';
  const problems = [];
  const placeholders = (value) => [...String(value).matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join(',');
  for (const key of new Set([...Object.keys(strings.en), ...Object.keys(strings.fr)])) {
    const en = strings.en[key];
    const fr = strings.fr[key];
    if (typeof en !== 'string' || en.trim() === '') { problems.push(`${where}: en."${key}" is missing or empty`); continue; }
    problems.push(...checkText(`${where} fr."${key}"`, fr));
    if (typeof fr !== 'string') continue;
    if (placeholders(en) !== placeholders(fr)) problems.push(`${where}: "${key}" does not name the same {values} in both languages`);
    // The commands name their placeholders between angle brackets (`<runs-dir>`); the client draws them as text.
    if (!key.endsWith('Html') && key !== 'simsCommandLines' && /[<>]/.test(en + fr)) problems.push(`${where}: "${key}" holds markup; only a key that ends with "Html" is drawn as HTML`);
  }
  const { literal, counted } = clientKeys(clientSource);
  const families = [...literal].filter((key) => key.endsWith('.'));
  for (const key of literal) {
    if (!key.endsWith('.') && !(key in strings.en)) problems.push(`scripts/portal-client.js reads the interface string "${key}", which ${where} does not hold`);
  }
  for (const key of counted) {
    for (const form of ['one', 'other']) {
      if (!(`${key}.${form}` in strings.en)) problems.push(`${where}: "${key}.${form}" is missing (scripts/portal-client.js counts with "${key}": one form for 1, one for any other number)`);
    }
  }
  for (const key of Object.keys(strings.en)) {
    const read = literal.has(key) || usedKeys.has(key) || families.some((family) => key.startsWith(family)) || counted.has(key.replace(/\.(?:one|other)$/, ''));
    if (!read) problems.push(`${where}: nothing reads "${key}"; remove it`);
  }
  for (const level of data.guaranteeLevels) {
    for (const part of ['title', 'text']) {
      if (!(`lane.${level.id}.${part}` in strings.en)) problems.push(`${where}: "lane.${level.id}.${part}" is missing (one per guarantee level of docs/mechanisms.json)`);
    }
  }
  for (const track of data.tracks) {
    if (!(`track.${track}` in strings.en)) problems.push(`${where}: "track.${track}" is missing (one per group of guides)`);
  }
  return problems;
}

/**
 * The commands the simulations view prints: each `--persona <id>` names a persona of simulations/catalog.json and
 * each `-C <folder>` a folder of the repository.
 */
export function commandProblems(strings, personaIds, folderExists) {
  const problems = [];
  for (const lang of ['en', 'fr']) {
    const text = strings[lang].simsCommandLines || '';
    for (const m of text.matchAll(/--persona (\S+)/g)) {
      if (!personaIds.has(m[1])) problems.push(`scripts/portal-strings.json ${lang}."simsCommandLines": persona "${m[1]}" is not in simulations/catalog.json`);
    }
    for (const m of text.matchAll(/ -C (\S+)/g)) {
      if (!folderExists(m[1])) problems.push(`scripts/portal-strings.json ${lang}."simsCommandLines": folder "${m[1]}" does not exist in the repository`);
    }
  }
  return problems;
}

/**
 * docs/mechanisms.html. Returns the page and the keys of the interface strings it reads, which stringsProblems
 * takes so that a key read only by the page as built is not taken as unread.
 */
export function portalPage({ strings, css, payload, script, logos }) {
  const usedKeys = new Set();
  // The English of a key, for the page as built; the client sets the words again in the language of the reader.
  const english = (key) => {
    if (typeof strings.en[key] !== 'string') throw new Error(`build-catalogs: the page uses the interface string "${key}", which scripts/portal-strings.json does not hold`);
    usedKeys.add(key);
    return key.endsWith('Html') ? strings.en[key] : escapeHtml(strings.en[key]);
  };
  const words = (key) => `data-t="${key}">${english(key)}`;
  const ariaLabel = (key) => `data-t-label="${key}" aria-label="${english(key)}"`;
  const brandMark = logos.map((logo) => `<img class="site-header__logo site-header__logo--${logo.theme}" src="${logo.dataUri}" alt="AI Swiss" width="${logo.cssWidth}" height="${logo.cssHeight}">`).join('');
  const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${english('pageTitle')}</title>
<style>${css}</style>
</head>
<body>
<a class="skip-link" href="#content" data-skip ${words('skip')}</a>
<header class="site-header" data-behind-palette>
  <div class="container site-header__bar">
    <a class="brand" href="#overview" data-t-title="home" title="${english('home')}">
      ${brandMark}
      <span class="brand__divider" aria-hidden="true"></span>
      <span class="brand__product">BASE 2.0</span>
    </a>
    <nav class="tabs" ${ariaLabel('sections')}>
${VIEW_TABS.map((view) => `      <a class="tab" href="#${view}" data-view="${view}" ${words(`tab.${view}`)}</a>`).join('\n')}
    </nav>
    <div class="tools">
      <button type="button" class="search-trigger" id="palette-open" aria-haspopup="dialog">
        <span class="search-trigger__icon" data-icon="search"></span>
        <span class="search-trigger__label" ${words('search')}</span>
        <kbd id="palette-key" aria-hidden="true"></kbd>
      </button>
      <div class="seg tools__language" role="group" ${ariaLabel('language')}>
        <button type="button" class="seg__item" data-lang="en" lang="en" aria-pressed="true">EN</button>
        <button type="button" class="seg__item" data-lang="fr" lang="fr" aria-pressed="false">FR</button>
      </div>
      <div class="seg tools__theme" role="group" ${ariaLabel('theme')}>
        <button type="button" class="seg__item" data-theme-choice="light" aria-pressed="false" ${words('themeLight')}</button>
        <button type="button" class="seg__item" data-theme-choice="dark" aria-pressed="false" ${words('themeDark')}</button>
      </div>
    </div>
  </div>
</header>

<main id="content" class="container page" tabindex="-1" data-behind-palette>
  <p class="status status--route" id="route-status" role="status"></p>
  <div id="portal-root">
    <p class="note">${english('framingHtml')}</p>
    <noscript><p class="note">${english('noscript')}</p><p class="note" lang="fr">${escapeHtml(strings.fr.noscript)}</p></noscript>
  </div>
</main>

<div class="palette" id="palette" hidden>
  <div class="palette__dialog" role="dialog" aria-modal="true" ${ariaLabel('paletteLabel')}>
    <div class="palette__head">
      <span class="palette__icon" data-icon="search"></span>
      <input type="text" class="palette__input" id="palette-input" role="combobox" aria-expanded="false" aria-controls="palette-list" aria-autocomplete="list" ${ariaLabel('paletteLabel')} data-t-placeholder="paletteHint" placeholder="${english('paletteHint')}" autocomplete="off" spellcheck="false">
      <button type="button" class="btn btn--sm" id="palette-close" ${words('paletteClose')}</button>
    </div>
    <ul class="palette__list" id="palette-list" role="listbox" ${ariaLabel('paletteResults')}></ul>
    <div class="palette__foot">
      <p class="palette__status" id="palette-status" role="status"></p>
      <p class="palette__keys" ${words('paletteKeys')}</p>
    </div>
  </div>
</div>

<footer class="site-footer" data-behind-palette>
  <div class="container site-footer__in">
    <div class="site-footer__brand">
      ${brandMark}
      <p ${words('footer')}</p>
    </div>
    <nav ${ariaLabel('footerLinks')}>
      <ul class="site-footer__links">
${FOOTER_DOCS.map((name) => `        <li><a href="#docs/${name}.md" data-doc="docs/${name}.md" ${words(`footer.${name}`)}</a></li>`).join('\n')}
      </ul>
    </nav>
  </div>
</footer>

<script id="data" type="application/json">${payload}</script>
<script>
${script}
</script>
</body>
</html>
`;
  return { html, usedKeys };
}

const FORWARD_CSS = `
.forward {
  max-width: var(--measure);
  margin: 0 auto;
  padding: var(--space-16) var(--gutter);
}

.forward p {
  margin-top: var(--space-3);
  color: var(--ink-soft);
}

.forward a {
  font-weight: var(--weight-semibold);
}
`;

/**
 * docs/simulations.html: the simulations are a view of the portal. This page keeps the address working: it sends the
 * reader there with the fragment and the query it was given, and shows a link when scripts are off.
 */
export function forwardPage(tokens) {
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>BASE 2.0: Persona Simulations · AI Swiss</title>
<style>${tokens}${FORWARD_CSS}</style>
</head>
<body>
<main class="forward">
  <h1>BASE 2.0: persona simulations</h1>
  <p>The simulations are a view of the reference portal. <a id="forward-link" href="mechanisms.html#simulations">Open the simulations</a></p>
  <p lang="fr">Les simulations sont une vue du portail de référence. <a href="mechanisms.html?lang=fr#simulations">Ouvrir les simulations</a></p>
</main>
<script>
location.replace('mechanisms.html' + location.search + (location.hash.length > 1 ? location.hash : '#simulations'));
</script>
</body>
</html>
`;
}
