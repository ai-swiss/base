// Browser client of the offline reference portal, docs/mechanisms.html.
//
// Inputs, and nothing else: the two functions of the Markdown reader of Studio, `markdownBlocks` and
// `inlineTokens`, which scripts/build-catalogs.mjs defines in front of this file, inside the one function that
// holds both; and the JSON of the element `#data` (the two catalogs, their French tables, the embedded
// documents and their pairs, the interface strings of scripts/portal-strings.json).
//
// The fragment of the address says which view is shown: every navigation is a link to a fragment, so a view can
// be bookmarked and the back button works. Filters and the language are kept in memory. A filter redraws the
// results under it and leaves its own field in place. No network, no storage.

const DATA = JSON.parse(document.getElementById('data').textContent);

// Every attribute this file writes is delimited by double quotes; the single quote is escaped as well so that
// the function stays safe if one is ever written with single quotes.
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// The catalogs write a command or a file name between backticks: drawn as code, everything else as text. An option
// (`--expect`) is kept on one line: a break after its two hyphens would read as two words.
const codeHtml = (text) => esc(text).replace(/--[A-Za-z][\w-]*/g, (opt) => '<span class="nobr">' + opt + '</span>');
const rich = (s) => String(s ?? '').split('`').map((part, i) => (i % 2 === 1 ? '<code>' + codeHtml(part) + '</code>' : esc(part))).join('');

const VIEWS = ['overview', 'ask', 'mechanisms', 'simulations', 'guides'];
const SUBVIEWS = ['all', 'lanes', 'flows', 'map'];

const pillarById = new Map(DATA.pillars.map((p) => [p.id, p]));
const mechById = new Map(DATA.mechanisms.map((m) => [m.id, m]));
const simById = new Map(DATA.simulations.map((s) => [s.id, s]));
const personaById = new Map(DATA.personas.map((p) => [p.id, p]));
const stageById = new Map(DATA.stages.map((s) => [s.id, s]));
const levelById = new Map(DATA.guaranteeLevels.map((g) => [g.id, g]));
const natureById = new Map(DATA.natures.map((n) => [n.id, n]));
const docByPath = new Map(DATA.docs.map((d) => [d.path, d]));

function initialLanguage() {
  const asked = new URLSearchParams(location.search).get('lang');
  if (asked === 'fr' || asked === 'en') return asked;
  for (const tag of navigator.languages || [navigator.language || 'en']) {
    const low = String(tag).toLowerCase();
    if (low.startsWith('fr')) return 'fr';
    if (low.startsWith('en')) return 'en';
  }
  return 'en';
}

// The build refuses an empty simulation catalog, so the first simulation exists.
const state = {
  lang: initialLanguage(),
  view: 'mechanisms',
  sub: 'all',
  mechId: '',
  flowId: DATA.simulations[0].id,
  simId: '',
  docPath: '',
  pillar: '',
  mechQuery: '',
  persona: '',
  simQuery: '',
  mapDoor: '',
  mapQuery: '',
};

// ---------------------------------------------------------------------------
// Words: the interface strings, and the French of the catalogs. The build has checked that both languages hold
// the same keys and that every French text of the catalogs exists.

function t(key, vars) {
  const text = DATA.strings[state.lang][key];
  if (text === undefined) throw new Error('portal: no interface string "' + key + '" (scripts/portal-strings.json)');
  return vars ? text.replace(/\{(\w+)\}/g, (whole, name) => String(vars[name])) : text;
}

// A count in its form for one or for any other number: the key names a pair `<key>.one` and `<key>.other`.
const count = (key, n, vars) => t(key + (n === 1 ? '.one' : '.other'), { n, ...vars });

const french = () => state.lang === 'fr';
const mechText = (m, key) => (french() ? DATA.fr.mechanisms[m.id][key] : m[key]);
const simText = (s, key) => (french() ? DATA.fr.simulations[s.id][key] : s[key]);
// What a simulation verifies at tier 0, or why it verifies nothing there: it is decided in conversation alone.
const simChecks = (/** @type {{ id: string, assertions: string[] }} */ s) => (s.assertions.length > 0 ? simText(s, 'assertions') : [simText(s, 'no_tier0')]);
const pillarText = (p, key) => (french() ? DATA.fr.pillars[p.id][key] : p[key]);
const primitiveText = (p, key) => (french() ? DATA.fr.primitives[p.id][key] : p[key]);
const personaName = (p) => (french() ? DATA.fr.personas[p.id].name : p.name);
const roleText = (r, key) => (french() ? DATA.fr.roles[r.id][key] : r[key]);
const sectionTitle = (s) => (french() ? DATA.fr.sections[s.key] : s.title);
const stageName = (id) => (french() ? DATA.fr.stages[id].name : stageById.get(id).name);
const doorName = (id) => (french() ? DATA.fr.doors[id].short : id);
const natureName = (id) => (french() ? DATA.fr.natures[id].label : id);
const levelName = (id) => (french() ? DATA.fr.guaranteeLevels[id].label : id);
const doorText = (d, key) => (french() ? DATA.fr.doors[d.id][key] : d[key]);
const tierText = (tier, key) => (french() ? DATA.fr.tiers[String(tier.id)][key] : tier[key]);
const quoted = (html) => (french() ? '«' + html + '»' : '“' + html + '”');
const doorsLine = (ids) => ids.map(doorName).join(' · ');
const docInLanguage = (path) => {
  const doc = docByPath.get(path);
  return doc.lang === state.lang ? doc : docByPath.get(DATA.docPairs[path]) || doc;
};

// ---------------------------------------------------------------------------
// Small pieces of HTML shared by the views.

// The text font has no arrow and no magnifier: they are drawn.
const ICONS = {
  arrowRight: 'M3 8h10M9 4l4 4-4 4',
  arrowLeft: 'M13 8H3M7 4 3 8l4 4',
  search: 'M7 12A5 5 0 1 0 7 2a5 5 0 0 0 0 10ZM14 14l-3.3-3.3',
};
const icon = (name) => '<svg class="icon" viewBox="0 0 16 16" width="16" height="16" aria-hidden="true" focusable="false"><path d="' + ICONS[name] + '"/></svg>';

const href = (fragment) => '#' + encodeURI(fragment);

// A guarantee level and a nature are drawn with the outline their catalog entry names: dashed for what a
// model reads, solid for what the program computes, none (`plain`) for what is only reported.
const outlinePill = (label, outline) => '<span class="pill' + (outline === 'dashed' ? ' pill--dashed' : outline === 'plain' ? ' pill--quiet' : '') + '">' + esc(label) + '</span>';
// The level of a mechanism leads to the view that says what each level guarantees.
const levelPill = (m) => {
  const outline = levelById.get(m.guarantee_level).outline;
  return '<a class="pill pill--link' + (outline === 'dashed' ? ' pill--dashed' : outline === 'plain' ? ' pill--quiet' : '') + '" href="' + href('mechanisms/lanes') + '">' + esc(levelName(m.guarantee_level)) + '</a>';
};
const naturePill = (m) => outlinePill(natureName(m.nature), natureById.get(m.nature).outline);
const quietPill = (label) => '<span class="pill pill--quiet">' + esc(label) + '</span>';

const copyButton = (text, label) => '<button type="button" class="btn btn--sm" data-copy="' + esc(text) + '">' + esc(label || t('copy')) + '</button>';

function chips(group, label, options) {
  return '<div class="chips" role="group" aria-label="' + esc(label) + '">' + options.map(([value, text]) =>
    '<button type="button" class="chip" data-choose="' + group + '" data-value="' + esc(value) + '" aria-pressed="' + String(state[group] === value) + '">' + esc(text) + '</button>').join('') + '</div>';
}

function filterField(key, label, placeholder) {
  return '<label class="filter"><span class="visually-hidden">' + esc(label) + '</span>' + icon('search') +
    '<input type="search" class="filter__input" data-filter="' + key + '" value="' + esc(state[key]) + '" placeholder="' + esc(placeholder) + '" autocomplete="off" spellcheck="false"></label>';
}

const RESULTS = '<p class="status" id="results-status" role="status"></p><div id="results"></div>';

// What the labels of the cards mean: the doors with the summaries of the catalog, the guarantee levels with a link
// to the view that explains them, what a dashed outline says, and for the simulations the tiers.
function legend({ tiers } = {}) {
  const doors = DATA.doors.map((d) => '<dt>' + esc(doorName(d.id)) + '</dt><dd>' + rich(doorText(d, 'summary')) + '</dd>').join('');
  const levels = DATA.guaranteeLevels.map((g) => '<dt><a href="' + href('mechanisms/lanes') + '">' + esc(levelName(g.id)) + '</a></dt><dd>' + rich(french() ? DATA.fr.guaranteeLevels[g.id].summary : g.summary) + '</dd>').join('');
  const tierRows = tiers ? DATA.tiers.map((tier) => '<dt>' + esc(tierText(tier, 'name')) + '</dt><dd>' + esc(tierText(tier, 'cost')) + '</dd>').join('') : '';
  return '<details class="legend"><summary>' + esc(t('legendTitle')) + '</summary>' +
    (tiers ? '<p class="label">' + esc(t('legendTiers')) + '</p><dl class="legend__list">' + tierRows + '</dl>' : '') +
    '<p class="label">' + esc(t('legendDoors')) + '</p><dl class="legend__list">' + doors + '</dl>' +
    '<p class="label">' + esc(t('legendLevels')) + '</p><dl class="legend__list">' + levels + '</dl>' +
    '<p class="note">' + esc(t('legendDashed')) + '</p></details>';
}

function subviewTabs() {
  return '<nav class="subtabs" aria-label="' + esc(t('subviews')) + '">' + SUBVIEWS.map((sub) =>
    '<a class="subtab" href="' + href(sub === 'all' ? 'mechanisms' : 'mechanisms/' + sub) + '"' + (state.sub === sub ? ' aria-current="page"' : '') + '>' + esc(t('sub.' + sub)) + '</a>').join('') + '</nav>';
}

// A list of destinations beside an article: a column of links on a wide window, one select on a narrow one.
function sideNav(label, groups) {
  const column = groups.map((g) => '<p class="rail__group">' + esc(g.label) + '</p><ul class="rail__list">' + g.items.map((it) =>
    '<li><a class="rail__link" href="' + href(it.fragment) + '"' + (it.current ? ' aria-current="page"' : '') + '>' + esc(it.label) + '</a></li>').join('') + '</ul>').join('');
  const options = groups.map((g) => '<optgroup label="' + esc(g.label) + '">' + g.items.map((it) =>
    '<option value="' + esc(it.fragment) + '"' + (it.current ? ' selected' : '') + '>' + esc(it.label) + '</option>').join('') + '</optgroup>').join('');
  return '<nav class="rail" aria-label="' + esc(label) + '">' + column + '</nav>' +
    '<label class="rail-select"><span class="rail-select__label">' + esc(label) + '</span><select class="select" data-goto>' + options + '</select></label>';
}

// ---------------------------------------------------------------------------
// The embedded documents, read by the Markdown reader of Studio.

// Where a link of a document leads inside the portal: another embedded document, one of the two catalogs, or
// nowhere (a file of the repository that the portal does not carry).
function linkTarget(fromPath, target) {
  const clean = String(target || '').split('#')[0];
  if (!clean || /^[a-z]+:/i.test(clean)) return null;
  const parts = fromPath.split('/').slice(0, -1);
  for (const seg of clean.split('/')) {
    if (!seg || seg === '.') continue;
    if (seg === '..') parts.pop();
    else parts.push(seg);
  }
  const resolved = parts.join('/');
  if (resolved === 'docs/mechanisms.html' || resolved === 'docs/mechanisms.md') return 'mechanisms';
  if (resolved === 'docs/simulations.html' || resolved === 'docs/simulations.md') return 'simulations';
  return docByPath.has(resolved) ? resolved : null;
}

function inlineHtml(tokens, docPath) {
  return tokens.map((tok) => {
    if (tok.type === 'code') return '<code>' + codeHtml(tok.text) + '</code>';
    if (tok.type === 'strong') return '<strong>' + inlineHtml(tok.children, docPath) + '</strong>';
    if (tok.type === 'em') return '<em>' + inlineHtml(tok.children, docPath) + '</em>';
    if (tok.type === 'link') {
      const inner = inlineHtml(tok.children, docPath);
      const inside = linkTarget(docPath, tok.href);
      if (inside) return '<a href="' + href(inside) + '">' + inner + '</a>';
      if (/^https?:/i.test(tok.href)) return '<a href="' + esc(tok.href) + '" target="_blank" rel="noopener noreferrer">' + inner + '</a>';
      return '<span class="repo-path">' + inner + '</span>';
    }
    return esc(tok.text);
  }).join('');
}

// The reader names the title of a page `h2` and the levels under it `h3` and `h4`, as the drawer of Studio
// needs them. Here the title of the document takes the level `top` (1 when the document is the page, 2 when it
// follows other sections) and the levels under it follow.
function documentHtml(doc, top) {
  const inline = (text) => inlineHtml(inlineTokens(text), doc.path);
  let titled = false;
  return '<div class="prose">' + markdownBlocks(doc.raw).map((b) => {
    if (b.type === 'pre') return '<pre tabindex="0" role="region" aria-label="' + esc(t('codeBlock')) + '">' + esc(b.text) + '</pre>';
    if (b.type === 'table') {
      return '<div class="table-frame" tabindex="0" role="region" aria-label="' + esc(t('table')) + '"><table><thead><tr>' +
        b.header.map((h) => '<th scope="col">' + inline(h) + '</th>').join('') + '</tr></thead><tbody>' +
        b.rows.map((r) => '<tr>' + r.map((c) => '<td>' + inline(c) + '</td>').join('') + '</tr>').join('') + '</tbody></table></div>';
    }
    if (b.type === 'ul' || b.type === 'ol') return '<' + b.type + '>' + b.items.map((it) => '<li>' + inline(it) + '</li>').join('') + '</' + b.type + '>';
    if (b.type === 'quote') return '<blockquote>' + inline(b.text) + '</blockquote>';
    if (b.type === 'names') return '<p class="note">' + esc(t('otherNames')) + ' ' + esc(b.items.join(', ')) + '</p>';
    let level = 0;
    if (b.type === 'h2' && !titled) { level = top; titled = true; }
    else if (b.type === 'h2' || b.type === 'h3') level = top + 1;
    else if (b.type === 'h4') level = top + 2;
    const tag = level ? 'h' + level : 'p';
    return '<' + tag + '>' + inline(b.text) + '</' + tag + '>';
  }).join('') + '</div>';
}

// ---------------------------------------------------------------------------
// The views. Each returns { frame } and, when it has a filter, { results } that returns the text of the status
// line and the HTML of the region under the filter.

function overviewView() {
  const doc = docInLanguage('docs/overview.md');
  const layers = [1, 2, 3, 4].map((n) =>
    '<li class="layer"><p class="layer__name">' + esc(t('layer.' + n + '.name')) + '</p><p class="layer__text">' + rich(t('layer.' + n + '.text')) + '</p></li>').join('');
  const primitives = DATA.primitives.map((p) =>
    '<li class="card"><h3 class="card__title">' + esc(primitiveText(p, 'name')) + '</h3><p class="card__text">' + rich(primitiveText(p, 'summary')) + '</p></li>').join('');
  return {
    frame: () =>
      '<p class="eyebrow">' + esc(t('overviewEyebrow')) + '</p><h1 class="page-title">' + esc(t('overviewTitle')) + '</h1><p class="lead">' + esc(t('overviewLead', { n: DATA.primitives.length })) + '</p>' +
      '<section class="block" aria-labelledby="layers-title"><h2 id="layers-title" class="section-title">' + esc(t('layersTitle')) + '</h2><ol class="layers">' + layers + '</ol></section>' +
      '<section class="block" aria-labelledby="primitives-title"><h2 id="primitives-title" class="section-title">' + esc(t('primitivesTitle', { n: DATA.primitives.length })) + '</h2><ul class="cards">' + primitives + '</ul></section>' +
      '<article class="article">' + documentHtml(doc, 2) + '</article>',
  };
}

function askView() {
  const cards = DATA.roles.map((r) => {
    const guides = r.docs.map((path) => {
      const doc = docInLanguage(path);
      return '<li><a class="ref" href="' + href(doc.path) + '">' + esc(doc.title) + '</a></li>';
    }).join('');
    const mechanisms = r.mechanisms.map((id) => '<li><a class="ref" href="' + href(id) + '">' + esc(mechText(mechById.get(id), 'name')) + '</a></li>').join('');
    return '<article class="card">' +
      '<div class="card__top">' + quietPill(roleText(r, 'badge')) + '</div>' +
      '<h2 class="card__title">' + esc(roleText(r, 'title')) + '</h2>' +
      '<p class="card__text">' + rich(roleText(r, 'summary')) + '</p>' +
      '<div class="snippet"><code class="snippet__text">' + esc(roleText(r, 'prompt')) + '</code>' + copyButton(roleText(r, 'prompt')) + '</div>' +
      '<p class="card__label">' + esc(t('askGuides')) + '</p><ul class="refs">' + guides + '</ul>' +
      '<p class="card__label">' + esc(t('askMechanisms')) + '</p><ul class="refs">' + mechanisms + '</ul>' +
      '</article>';
  }).join('');
  return {
    frame: () =>
      '<p class="eyebrow">' + esc(t('askEyebrow')) + '</p><h1 class="page-title">' + esc(t('askTitle')) + '</h1><p class="lead">' + esc(t('askLead')) + '</p>' +
      '<div class="cards cards--2">' + cards + '</div>',
  };
}

const mechHaystack = (m) => [m.id, m.name, m.tagline, m.what, m.why, m.user_says, m.base_does, ...['name', 'tagline', 'what', 'why', 'user_says', 'base_does'].map((key) => DATA.fr.mechanisms[m.id][key])].join(' ').toLowerCase();

function mechanismCard(m) {
  return '<li class="card">' +
    '<div class="card__top">' + levelPill(m) + '<span class="card__aside">' + esc(doorsLine(m.doors)) + '</span></div>' +
    '<h3 class="card__title"><a href="' + href(m.id) + '">' + esc(mechText(m, 'name')) + '</a></h3>' +
    '<p class="card__text">' + rich(mechText(m, 'tagline')) + '</p>' +
    '<p class="card__quote">' + quoted(rich(mechText(m, 'user_says'))) + '</p>' +
    '<p class="card__foot"><a class="link" href="' + href(m.id) + '" tabindex="-1" aria-hidden="true">' + esc(t('readMechanism')) + icon('arrowRight') + '</a></p>' +
    '</li>';
}

function mechanismListView() {
  const pillarOptions = [['', t('allPillars', { n: DATA.mechanisms.length })], ...DATA.pillars.map((p) => [p.id, pillarText(p, 'short_name')])];
  return {
    frame: () =>
      subviewTabs() +
      '<p class="eyebrow">' + esc(t('catalogEyebrow')) + '</p>' +
      '<h1 class="page-title">' + esc(t('catalogTitle', { mechanisms: DATA.mechanisms.length, pillars: DATA.pillars.length })) + '</h1>' +
      '<p class="note">' + t('framingHtml') + '</p>' + legend() +
      '<div class="filters">' + filterField('mechQuery', t('filterMechanisms'), t('filterMechanismsHint')) + chips('pillar', t('filterByPillar'), pillarOptions) + '</div>' +
      RESULTS,
    results() {
      const q = state.mechQuery.trim().toLowerCase();
      const found = DATA.mechanisms.filter((m) => (!state.pillar || m.pillar === state.pillar) && (!q || mechHaystack(m).includes(q)));
      const sections = DATA.pillars.map((p) => {
        const items = found.filter((m) => m.pillar === p.id);
        if (!items.length) return '';
        return '<section class="group" aria-labelledby="pillar-' + esc(p.id) + '">' +
          '<div class="group__head"><h2 id="pillar-' + esc(p.id) + '" class="section-title">' + p.order + '. ' + esc(pillarText(p, 'name')) + ' <span class="count">' + esc(count('mechanismCount', items.length)) + '</span></h2>' +
          '<p class="group__text">' + rich(pillarText(p, 'summary')) + '</p></div>' +
          '<ul class="cards">' + items.map(mechanismCard).join('') + '</ul></section>';
      }).join('');
      return {
        status: t('shownMechanisms', { n: found.length, total: DATA.mechanisms.length }),
        html: sections || '<p class="empty">' + esc(t('noMechanism')) + '</p>',
      };
    },
  };
}

function mechanismView(m) {
  const index = DATA.mechanisms.indexOf(m);
  const previous = DATA.mechanisms[index - 1];
  const next = DATA.mechanisms[index + 1];
  const pillar = pillarById.get(m.pillar);
  const sims = DATA.simulations.filter((s) => s.mechanisms.includes(m.id));
  // `base_does` is shown lower, beside the example it explains.
  const sections = DATA.sections.filter((s) => s.key !== 'base_does').map((s) => {
    if (s.key === 'user_says') {
      return '<div class="callout"><div><h2 class="label">' + esc(sectionTitle(s)) + '</h2><p>' + quoted(rich(mechText(m, s.key))) + '</p></div>' + copyButton(mechText(m, s.key)) + '</div>';
    }
    return '<section class="article__section"><h2 class="label">' + esc(sectionTitle(s)) + '</h2><p>' + rich(mechText(m, s.key)) + '</p></section>';
  }).join('');
  const technical = DATA.sections.find((s) => s.key === 'base_does');
  return {
    frame: () =>
      '<nav class="article-nav" aria-label="' + esc(t('mechanismNav')) + '">' +
      '<a class="link" href="' + href('mechanisms') + '">' + icon('arrowLeft') + esc(t('backToAll', { n: DATA.mechanisms.length })) + '</a>' +
      '<span class="article-nav__steps">' +
      (previous ? '<a class="link link--quiet" href="' + href(previous.id) + '">' + icon('arrowLeft') + esc(mechText(previous, 'name')) + '</a>' : '') +
      (next ? '<a class="link link--quiet" href="' + href(next.id) + '">' + esc(mechText(next, 'name')) + icon('arrowRight') + '</a>' : '') +
      '</span></nav>' +
      '<article class="article article--entry">' +
      '<header class="article__head"><p class="eyebrow">' + esc(pillarText(pillar, 'name')) + '</p>' +
      '<h1 class="page-title">' + esc(mechText(m, 'name')) + '</h1>' +
      '<p class="lead">' + rich(mechText(m, 'tagline')) + '</p>' +
      '<p class="pills">' + levelPill(m) + naturePill(m) + quietPill(doorsLine(m.doors)) + '</p></header>' +
      sections +
      '<div class="bounds">' +
      '<section class="bound bound--holds"><h2 class="label">' + esc(t('guarantee')) + '</h2><p>' + rich(mechText(m, 'guarantee')) + '</p></section>' +
      '<section class="bound bound--limit"><h2 class="label">' + esc(t('limit')) + '</h2><p>' + rich(mechText(m, 'limit')) + '</p></section>' +
      '</div>' +
      '<section class="article__section"><h2 class="label">' + esc(sectionTitle(technical)) + '</h2><p>' + rich(mechText(m, 'base_does')) + '</p></section>' +
      '<section class="article__section article__section--wide"><h2 class="label">' + esc(t('example')) + ' · ' + esc(mechText(m, 'example_title')) + '</h2>' +
      '<pre tabindex="0" role="region" aria-label="' + esc(t('example') + ': ' + mechText(m, 'example_title')) + '">' + esc(m.example_code) + '</pre></section>' +
      '<section class="article__section article__section--wide"><h2 class="label">' + esc(t('verifiedBy', { n: sims.length })) + '</h2>' +
      (sims.length
        ? '<ul class="refs">' + sims.map((s) => '<li><a class="ref" href="' + href(s.id) + '"><span class="ref__id">' + esc(s.id) + '</span> ' + rich(simText(s, 'title')) + '</a></li>').join('') + '</ul>'
        : '<p class="note">' + t('verifiedBySuiteHtml') + '</p>') +
      '</section></article>',
  };
}

function lanesView() {
  const lanes = DATA.guaranteeLevels.map((level) => {
    const items = DATA.mechanisms.filter((m) => m.guarantee_level === level.id);
    return '<section class="lane" aria-labelledby="lane-' + esc(level.id) + '">' +
      '<h2 id="lane-' + esc(level.id) + '" class="lane__title">' + esc(t('lane.' + level.id + '.title')) + ' <span class="count">' + items.length + '</span></h2>' +
      '<p class="lane__text">' + rich(t('lane.' + level.id + '.text')) + '</p>' +
      '<ul class="lane__list">' + items.map((m) => '<li><a class="row-link" href="' + href(m.id) + '"><strong>' + esc(mechText(m, 'name')) + '</strong><span>' + rich(mechText(m, 'tagline')) + '</span></a></li>').join('') + '</ul></section>';
  }).join('');
  return {
    frame: () =>
      subviewTabs() +
      '<p class="eyebrow">' + esc(t('lanesEyebrow')) + '</p><h1 class="page-title">' + esc(t('lanesTitle', { n: DATA.guaranteeLevels.length })) + '</h1><p class="lead">' + esc(t('lanesLead')) + '</p>' +
      '<div class="lanes">' + lanes + '</div>',
  };
}

function flowsView() {
  const sim = simById.get(state.flowId);
  const groups = DATA.stages.map((st) => ({
    label: stageName(st.id),
    items: DATA.simulations.filter((s) => s.stage === st.id).map((s) => ({ fragment: 'mechanisms/flows/' + s.id, label: s.id + ' · ' + simText(s, 'title').replace(/`/g, ''), current: s === sim })),
  })).filter((g) => g.items.length);
  const steps = sim.mechanisms.map((id) => {
    const m = mechById.get(id);
    return '<li class="step"><div class="step__head"><a class="step__name" href="' + href(m.id) + '">' + esc(mechText(m, 'name')) + '</a>' + levelPill(m) + '</div><p class="step__text">' + rich(mechText(m, 'tagline')) + '</p></li>';
  }).join('');
  return {
    frame: () =>
      subviewTabs() +
      '<p class="eyebrow">' + esc(t('flowsEyebrow')) + '</p><h1 class="page-title">' + esc(t('flowsTitle')) + '</h1><p class="lead">' + esc(t('flowsLead', { n: DATA.simulations.length })) + '</p>' +
      '<div class="with-rail">' + sideNav(t('chooseFlow'), groups) +
      '<article class="article">' +
      '<header class="article__head"><p class="eyebrow">' + esc(sim.id) + ' · ' + esc(stageName(sim.stage)) + '</p>' +
      '<h2 class="article__title">' + rich(simText(sim, 'title')) + '</h2>' +
      '<p class="pills">' + quietPill(doorName(sim.door) + ' · ' + [].concat(sim.surface).join(' + ')) + '</p></header>' +
      '<div class="callout"><div><h3 class="label">' + esc(t('userGoal')) + '</h3><p>' + quoted(rich(simText(sim, 'user_goal'))) + '</p></div></div>' +
      '<section class="article__section"><h3 class="label">' + esc(t('flowSteps', { n: sim.mechanisms.length })) + '</h3><ol class="steps">' + steps + '</ol></section>' +
      '<section class="article__section"><h3 class="label">' + esc(t('flowOutcomes')) + '</h3><ul class="checks">' + simChecks(sim).map((a) => '<li>' + rich(a) + '</li>').join('') + '</ul></section>' +
      '</article></div>',
  };
}

function mapView() {
  const doorOptions = [['', t('allDoors', { n: DATA.doors.length })], ...DATA.doors.map((d) => [d.id, doorName(d.id)])];
  return {
    frame: () =>
      subviewTabs() +
      '<p class="eyebrow">' + esc(t('mapEyebrow')) + '</p><h1 class="page-title">' + esc(t('mapTitle')) + '</h1><p class="lead">' + t('mapLeadHtml') + '</p>' +
      '<div class="filters">' + filterField('mapQuery', t('filterMap'), t('filterMapHint')) + chips('mapDoor', t('filterByDoor'), doorOptions) + '</div>' +
      RESULTS,
    results() {
      const q = state.mapQuery.trim().toLowerCase();
      const filtering = Boolean(state.mapDoor || q);
      const lit = new Set(DATA.mechanisms.filter((m) => (!state.mapDoor || m.doors.includes(state.mapDoor)) && (!q || mechHaystack(m).includes(q))).map((m) => m.id));
      const board = DATA.pillars.map((p) => {
        const items = DATA.mechanisms.filter((m) => m.pillar === p.id);
        const n = items.filter((m) => lit.has(m.id)).length;
        return '<section class="stage" aria-labelledby="stage-' + esc(p.id) + '">' +
          '<div class="stage__head"><h2 id="stage-' + esc(p.id) + '" class="stage__title">' + p.order + '. ' + esc(pillarText(p, 'name')) + '</h2>' +
          '<span class="stage__count">' + esc(filtering ? t('mapLit', { n, total: items.length }) : count('mechanismCount', items.length)) + '</span></div>' +
          '<ul class="stations">' + items.map((m) => '<li><a class="station' + (!filtering ? '' : lit.has(m.id) ? ' station--lit' : ' station--dim') + '" href="' + href(m.id) + '">' + esc(mechText(m, 'name')) + '</a></li>').join('') + '</ul></section>';
      }).join('');
      return { status: filtering ? t('shownMechanisms', { n: lit.size, total: DATA.mechanisms.length }) : '', html: board };
    },
  };
}

function simulationsView() {
  const personaOptions = [['', t('allPersonas', { n: DATA.simulations.length })], ...DATA.personas.map((p) => [p.id, personaName(p)])];
  const haystack = (s) => [s.id, s.title, s.user_goal, s.door, ...[].concat(s.surface), ...s.assertions, ...s.mechanisms, DATA.fr.simulations[s.id].title, DATA.fr.simulations[s.id].user_goal, ...DATA.fr.simulations[s.id].assertions].join(' ').toLowerCase();
  return {
    frame: () =>
      '<p class="eyebrow">' + esc(t('simsEyebrow')) + '</p>' +
      '<h1 class="page-title">' + esc(t('simsTitle', { simulations: DATA.simulations.length, personas: DATA.personas.length })) + '</h1>' +
      '<p class="lead">' + t('simsLeadHtml') + '</p>' + legend({ tiers: true }) +
      '<div class="commands"><pre tabindex="0" role="region" aria-label="' + esc(t('simsCommands')) + '">' + esc(t('simsCommandLines')) + '</pre>' + copyButton(t('simsCommandLines')) + '</div>' +
      '<div class="filters">' + filterField('simQuery', t('filterSims'), t('filterSimsHint')) + chips('persona', t('filterByPersona'), personaOptions) + '</div>' +
      RESULTS,
    results() {
      const q = state.simQuery.trim().toLowerCase();
      const found = DATA.simulations.filter((s) => (!state.persona || s.persona === state.persona) && (!q || haystack(s).includes(q)));
      const cards = found.map((s) =>
        '<li class="card' + (s.id === state.simId ? ' card--current' : '') + '" id="' + esc(s.id) + '" tabindex="-1">' +
        '<div class="card__top">' + quietPill(s.id + ' · ' + doorName(s.door)) + '<span class="card__aside">' + esc(personaName(personaById.get(s.persona))) + '</span></div>' +
        '<h2 class="card__title">' + rich(simText(s, 'title')) + '</h2>' +
        '<p class="card__text"><strong>' + esc(t('goal')) + '</strong> ' + rich(simText(s, 'user_goal')) + '</p>' +
        // On a narrow window the checks fold under their count, so that a card shows its title, persona and goal.
        '<details class="card__checks"' + (wide.matches ? ' open' : '') + '><summary>' + esc(count('checks', s.assertions.length)) + '</summary>' +
        '<ul class="checks">' + simChecks(s).map((a) => '<li>' + rich(a) + '</li>').join('') + '</ul></details>' +
        '<p class="card__label">' + esc(t('simMechanisms')) + '</p>' +
        '<ul class="refs">' + s.mechanisms.map((id) => '<li><a class="ref" href="' + href(id) + '">' + esc(mechText(mechById.get(id), 'name')) + '</a></li>').join('') + '</ul>' +
        '<p class="card__foot"><a class="link" href="' + href('mechanisms/flows/' + s.id) + '">' + esc(t('readFlow')) + icon('arrowRight') + '</a></p>' +
        '</li>').join('');
      return {
        status: t('shownSims', { n: found.length, total: DATA.simulations.length }),
        html: cards ? '<ul class="cards cards--2">' + cards + '</ul>' : '<p class="empty">' + esc(t('noSimulation')) + '</p>',
      };
    },
  };
}

function guidesView() {
  const doc = docInLanguage(state.docPath || 'docs/overview.md');
  const groups = DATA.tracks.map((track) => ({
    label: t('track.' + track),
    items: DATA.docs.filter((d) => d.lang === state.lang && d.track === track).map((d) => ({ fragment: d.path, label: d.title, current: d === doc })),
  })).filter((g) => g.items.length);
  const next = doc.next.filter((path) => docByPath.has(path)).map((path) => '<li><a class="link" href="' + href(path) + '">' + esc(docByPath.get(path).title) + icon('arrowRight') + '</a></li>').join('');
  return {
    frame: () =>
      '<div class="with-rail">' + sideNav(t('guidesNav'), groups) +
      '<article class="article">' +
      '<div class="article__meta"><span class="article__facts">' + quietPill(t('track.' + doc.track)) + (doc.audience ? '<span class="card__aside">' + esc(doc.audience) + '</span>' : '') + '<code>' + esc(doc.path) + '</code></span>' +
      '<button type="button" class="btn btn--sm" data-copy-doc="' + esc(doc.path) + '">' + esc(t('copyMarkdown')) + '</button></div>' +
      documentHtml(doc, 1) +
      (next ? '<nav class="article__next" aria-label="' + esc(t('readNext')) + '"><p class="label">' + esc(t('readNext')) + '</p><ul class="next-list">' + next + '</ul></nav>' : '') +
      '</article></div>',
  };
}

function currentView() {
  if (state.view === 'overview') return overviewView();
  if (state.view === 'ask') return askView();
  if (state.view === 'simulations') return simulationsView();
  if (state.view === 'guides') return guidesView();
  if (state.mechId) return mechanismView(mechById.get(state.mechId));
  if (state.sub === 'lanes') return lanesView();
  if (state.sub === 'flows') return flowsView();
  if (state.sub === 'map') return mapView();
  return mechanismListView();
}

// ---------------------------------------------------------------------------
// Drawing. The header, the palette and the footer are in the page as built: their words are set from the
// attributes `data-t` (text), `data-t-label` (aria-label), `data-t-title` and `data-t-placeholder`. The view is
// drawn inside #portal-root.

const root = document.getElementById('portal-root');
const main = document.getElementById('content');
let shown = null;

const mac = /Mac|iPhone|iPad/.test(navigator.platform || '');
const wide = window.matchMedia('(min-width: 640px)');
const routeStatus = document.getElementById('route-status');
const darkSystem = window.matchMedia('(prefers-color-scheme: dark)');
const askedTheme = new URLSearchParams(location.search).get('theme');
if (askedTheme === 'dark' || askedTheme === 'light') document.documentElement.setAttribute('data-theme', askedTheme);
// The theme chosen with the two buttons, or the one of the system while nothing is chosen.
const theme = () => document.documentElement.getAttribute('data-theme') || (darkSystem.matches ? 'dark' : 'light');

function drawChrome() {
  document.documentElement.lang = state.lang;
  document.title = t('pageTitle');
  for (const el of document.querySelectorAll('[data-t]')) el.textContent = t(el.dataset.t);
  for (const el of document.querySelectorAll('[data-t-label]')) el.setAttribute('aria-label', t(el.dataset.tLabel));
  for (const el of document.querySelectorAll('[data-t-title]')) el.title = t(el.dataset.tTitle);
  for (const el of document.querySelectorAll('[data-t-placeholder]')) el.placeholder = t(el.dataset.tPlaceholder);
  for (const el of document.querySelectorAll('[data-doc]')) el.setAttribute('href', href(docInLanguage(el.dataset.doc).path));
  for (const el of document.querySelectorAll('[data-view]')) {
    if (el.dataset.view === state.view) el.setAttribute('aria-current', 'page');
    else el.removeAttribute('aria-current');
  }
  for (const el of document.querySelectorAll('[data-lang]')) el.setAttribute('aria-pressed', String(el.dataset.lang === state.lang));
  for (const el of document.querySelectorAll('[data-theme-choice]')) el.setAttribute('aria-pressed', String(el.dataset.themeChoice === theme()));
}

function drawResults() {
  const { status, html } = shown.results();
  document.getElementById('results-status').textContent = status;
  document.getElementById('results').innerHTML = html;
}

function draw() {
  drawChrome();
  shown = currentView();
  root.innerHTML = shown.frame();
  if (shown.results) drawResults();
  // The fragment this content was drawn for: the address changes one task before the view does.
  root.dataset.drawnFor = location.hash;
}

// ---------------------------------------------------------------------------
// The fragment of the address. A fragment that names nothing known, or that cannot be decoded, changes nothing.

function routeOf(hash) {
  let raw;
  try {
    raw = decodeURIComponent(hash.replace(/^#/, '')).trim();
  } catch {
    return null;
  }
  if (raw === '') return { view: 'mechanisms' };
  if (raw === 'en' || raw === 'fr') return { lang: raw };
  if (VIEWS.includes(raw)) return { view: raw };
  const [first, sub, flowId, ...rest] = raw.split('/');
  if (first === 'mechanisms' && SUBVIEWS.includes(sub) && rest.length === 0 && (flowId === undefined || (sub === 'flows' && simById.has(flowId)))) {
    return { view: 'mechanisms', sub, flowId };
  }
  if (mechById.has(raw)) return { view: 'mechanisms', mechId: raw };
  if (simById.has(raw)) return { view: 'simulations', simId: raw };
  if (docByPath.has(raw)) return { view: 'guides', docPath: raw, lang: docByPath.get(raw).lang };
  return null;
}

function follow(route) {
  if (route.lang) state.lang = route.lang;
  if (!route.view) return;
  state.view = route.view;
  state.sub = route.sub || 'all';
  state.mechId = route.mechId || '';
  state.simId = route.simId || '';
  if (route.flowId) state.flowId = route.flowId;
  if (route.docPath) state.docPath = route.docPath;
  // A simulation named by the address is shown whatever the filters said before.
  if (route.simId) { state.persona = ''; state.simQuery = ''; }
}

function settle() {
  const card = state.simId && document.getElementById(state.simId);
  if (card) {
    card.scrollIntoView({ block: 'start' });
    card.focus({ preventScroll: true });
    return;
  }
  window.scrollTo(0, 0);
  // The link that was followed is gone with the view it was in: the keyboard goes on from the new content.
  if (document.activeElement === document.body) main.focus({ preventScroll: true });
}

// The skip link moves the focus and leaves the address alone, since the fragment names the view.
document.querySelector('[data-skip]').addEventListener('click', (ev) => {
  ev.preventDefault();
  main.focus();
});

window.addEventListener('hashchange', () => {
  const route = routeOf(location.hash);
  // An address that names nothing leaves the view in place and says so in the status line.
  routeStatus.textContent = route ? '' : t('noSuchPage', { fragment: location.hash });
  if (!route) return;
  follow(route);
  draw();
  if (route.view) settle();
});

// ---------------------------------------------------------------------------
// Controls of the header: language and theme.

document.addEventListener('click', (ev) => {
  const langButton = ev.target.closest('[data-lang]');
  if (langButton && langButton.dataset.lang !== state.lang) {
    const lang = langButton.dataset.lang;
    const hash = decodeURI(location.hash.slice(1));
    const pair = state.view === 'guides' && DATA.docPairs[state.docPath];
    if (pair && docByPath.get(pair).lang === lang) {
      // The document shown has a twin in the language asked: the address follows.
      state.docPath = pair;
      history.replaceState(null, '', href(pair));
    } else if (hash === 'en' || hash === 'fr') {
      history.replaceState(null, '', location.pathname + location.search);
    }
    state.lang = lang;
    draw();
    return;
  }
  const themeButton = ev.target.closest('[data-theme-choice]');
  if (themeButton) {
    document.documentElement.setAttribute('data-theme', themeButton.dataset.themeChoice);
    drawChrome();
  }
});
darkSystem.addEventListener('change', drawChrome);

// ---------------------------------------------------------------------------
// Controls of a view: filters, choices, the select of a narrow window, copy.

root.addEventListener('input', (ev) => {
  const field = ev.target.closest('[data-filter]');
  if (!field) return;
  state[field.dataset.filter] = field.value;
  drawResults();
});

root.addEventListener('change', (ev) => {
  const select = ev.target.closest('[data-goto]');
  if (select) location.hash = href(select.value);
});

function copy(text, button) {
  const label = button.textContent;
  const say = (key, ms) => {
    button.textContent = t(key);
    setTimeout(() => { if (button.isConnected) button.textContent = label; }, ms);
  };
  if (!navigator.clipboard || !navigator.clipboard.writeText) {
    say('copyFailed', 5000);
    return;
  }
  navigator.clipboard.writeText(text).then(() => say('copied', 1500), () => say('copyFailed', 5000));
}

root.addEventListener('click', (ev) => {
  const choice = ev.target.closest('[data-choose]');
  if (choice) {
    state[choice.dataset.choose] = choice.dataset.value;
    for (const other of root.querySelectorAll('[data-choose="' + choice.dataset.choose + '"]')) other.setAttribute('aria-pressed', String(other === choice));
    drawResults();
    return;
  }
  const copyText = ev.target.closest('[data-copy]');
  if (copyText) {
    copy(copyText.dataset.copy, copyText);
    return;
  }
  const copyDoc = ev.target.closest('[data-copy-doc]');
  if (copyDoc) copy(docByPath.get(copyDoc.dataset.copyDoc).raw, copyDoc);
});

// ---------------------------------------------------------------------------
// The palette: a field and a list of destinations. The focus stays in the field; the arrows move the active
// option, Enter follows it, Escape closes. Closing gives the focus back to the control that had it.

const palette = document.getElementById('palette');
const paletteInput = document.getElementById('palette-input');
const paletteList = document.getElementById('palette-list');
const paletteStatus = document.getElementById('palette-status');
const paletteClose = document.getElementById('palette-close');
const behindPalette = [...document.querySelectorAll('[data-behind-palette]')];
const PALETTE_MAX = 40;
let paletteHits = [];
let paletteActive = -1;
let paletteOpener = null;
// The text of a document is long: its searchable form is made once.
const docHaystacks = new Map();
const docHaystack = (d) => {
  if (!docHaystacks.has(d.path)) docHaystacks.set(d.path, (d.title + ' ' + d.path + ' ' + d.raw).toLowerCase());
  return docHaystacks.get(d.path);
};

// The words around the first place a document holds the words asked, on one line, so that a hit says why it is one.
function excerpt(d, q) {
  if (!q) return '';
  const at = d.raw.toLowerCase().indexOf(q);
  if (at < 0) return '';
  const from = Math.max(0, d.raw.lastIndexOf(' ', Math.max(0, at - 40)) + 1);
  const text = d.raw.slice(from, at + q.length + 60).replace(/[#*`|>_[\]]+/g, ' ').replace(/\s+/g, ' ').trim();
  return (from > 0 ? '...' : '') + text + '...';
}

function setActiveHit(index) {
  paletteActive = index;
  [...paletteList.children].forEach((option, i) => option.setAttribute('aria-selected', String(i === index)));
  if (index === -1) {
    paletteInput.removeAttribute('aria-activedescendant');
    return;
  }
  paletteInput.setAttribute('aria-activedescendant', 'palette-hit-' + index);
  paletteList.children[index].scrollIntoView({ block: 'nearest' });
}

function drawPalette() {
  const q = paletteInput.value.trim().toLowerCase();
  const all = [
    ...DATA.mechanisms.filter((m) => !q || mechHaystack(m).includes(q)).map((m) => ({ fragment: m.id, label: mechText(m, 'name'), kind: t('kindMechanism') })),
    ...DATA.simulations.filter((s) => !q || [s.id, s.title, s.user_goal, DATA.fr.simulations[s.id].title, DATA.fr.simulations[s.id].user_goal].join(' ').toLowerCase().includes(q)).map((s) => ({ fragment: s.id, label: s.id + ' · ' + simText(s, 'title').replace(/`/g, ''), kind: t('kindSimulation') })),
    ...DATA.docs.filter((d) => d.lang === state.lang && (!q || docHaystack(d).includes(q))).map((d) => ({ fragment: d.path, label: d.title, kind: t('kindGuide'), excerpt: excerpt(d, q) })),
  ];
  // An entry whose name holds the words comes before one that only mentions them.
  const named = (hit) => (q && hit.label.toLowerCase().includes(q) ? 0 : 1);
  all.sort((a, b) => named(a) - named(b));
  paletteHits = all.slice(0, PALETTE_MAX);
  paletteList.innerHTML = paletteHits.map((hit, i) =>
    '<li class="palette__hit" role="option" id="palette-hit-' + i + '" data-hit="' + i + '" aria-selected="false"><span class="palette__label">' + esc(hit.label) +
    (hit.excerpt && !hit.label.toLowerCase().includes(q) ? '<span class="palette__excerpt">' + esc(hit.excerpt) + '</span>' : '') + '</span><span class="palette__kind">' + esc(hit.kind) + '</span></li>').join('');
  paletteStatus.textContent = all.length === 0 ? t('paletteEmpty') : all.length > PALETTE_MAX ? t('paletteMore', { n: PALETTE_MAX, total: all.length }) : count('paletteCount', all.length);
  setActiveHit(paletteHits.length ? 0 : -1);
}

function openPalette() {
  if (!palette.hidden) return;
  paletteOpener = document.activeElement;
  palette.hidden = false;
  for (const el of behindPalette) el.inert = true;
  document.documentElement.setAttribute('data-palette', 'open');
  paletteInput.value = '';
  paletteInput.setAttribute('aria-expanded', 'true');
  drawPalette();
  paletteInput.focus();
}

function closePalette({ restoreFocus }) {
  if (palette.hidden) return;
  palette.hidden = true;
  for (const el of behindPalette) el.inert = false;
  document.documentElement.removeAttribute('data-palette');
  paletteInput.setAttribute('aria-expanded', 'false');
  if (restoreFocus && paletteOpener && paletteOpener.isConnected) paletteOpener.focus();
  // A hidden field keeps the focus until the next frame: it is released now, so that the destination can take it.
  else if (palette.contains(document.activeElement)) document.activeElement.blur();
  paletteOpener = null;
}

function followHit(index) {
  const hit = paletteHits[index];
  if (!hit) return;
  // The destination takes the focus, not the control that opened the palette.
  closePalette({ restoreFocus: false });
  if (location.hash === href(hit.fragment)) settle();
  else location.hash = href(hit.fragment);
}

document.getElementById('palette-open').addEventListener('click', openPalette);
paletteClose.addEventListener('click', () => closePalette({ restoreFocus: true }));
palette.addEventListener('mousedown', (ev) => { if (ev.target === palette) closePalette({ restoreFocus: true }); });
paletteInput.addEventListener('input', drawPalette);
paletteList.addEventListener('click', (ev) => {
  const option = ev.target.closest('[data-hit]');
  if (option) followHit(Number(option.dataset.hit));
});
paletteList.addEventListener('mousemove', (ev) => {
  const option = ev.target.closest('[data-hit]');
  if (option && Number(option.dataset.hit) !== paletteActive) setActiveHit(Number(option.dataset.hit));
});

document.addEventListener('keydown', (ev) => {
  if ((ev.metaKey || ev.ctrlKey) && !ev.altKey && !ev.shiftKey && ev.key.toLowerCase() === 'k') {
    ev.preventDefault();
    openPalette();
    return;
  }
  if (palette.hidden) return;
  const last = paletteHits.length - 1;
  if (ev.key === 'Escape') {
    ev.preventDefault();
    closePalette({ restoreFocus: true });
  } else if (ev.key === 'Tab') {
    // Two stops inside the dialog, the field and the close button; Tab goes from one to the other.
    ev.preventDefault();
    (document.activeElement === paletteInput ? paletteClose : paletteInput).focus();
  } else if (document.activeElement !== paletteInput || last < 0) {
    return;
  } else if (ev.key === 'ArrowDown') {
    ev.preventDefault();
    setActiveHit(paletteActive === last ? 0 : paletteActive + 1);
  } else if (ev.key === 'ArrowUp') {
    ev.preventDefault();
    setActiveHit(paletteActive <= 0 ? last : paletteActive - 1);
  } else if (ev.key === 'Home' && ev.ctrlKey) {
    ev.preventDefault();
    setActiveHit(0);
  } else if (ev.key === 'End' && ev.ctrlKey) {
    ev.preventDefault();
    setActiveHit(last);
  } else if (ev.key === 'Enter') {
    ev.preventDefault();
    followHit(paletteActive);
  }
});

// ---------------------------------------------------------------------------
// First drawing.

for (const el of document.querySelectorAll('[data-icon]')) el.innerHTML = icon(el.dataset.icon);
document.getElementById('palette-key').textContent = mac ? '⌘K' : 'Ctrl K';
const firstRoute = routeOf(location.hash);
if (firstRoute) follow(firstRoute);
draw();
if (state.simId) settle();
