#!/usr/bin/env python3
# Copyright 2026 Charles-Edouard Bardyn and contributors
"""A second build of Annex D of specs/program.md, in Python 3 and its standard library.

It is written from the annex and not from contrib/find-bm25f.mjs. test/test-contrib.mjs
gives it the ten vectors of D.6 on standard input, as a JSON array of {id, facts,
request, allKinds}, and compares what it prints, [{id, found, fused}], with the build in
JavaScript: the same lines and the same values of `fused`, so that the annex, and not
one runtime, is what decides an answer.

It runs under Python 3.9 and later: the request terms that reached a document are a set,
where a mask would need int.bit_count() of 3.10 to be counted. fold() decomposes with
the Unicode tables of the Python that runs it (Unicode 13.0 for 3.9, 16.0 from 3.14),
while D.2.1 names Unicode 16.0.0. Decompositions never change once a character is
assigned (the stability policy of Unicode normalization), so the two builds agree on
every character that Python knows; one assigned after its version is left as it is here
and decomposed by the JavaScript build. The vectors of D.6 hold no such character.

    python3 test/annex-d.py < cases.json
"""

from __future__ import annotations

import json
import re
import sys
import unicodedata
from typing import NamedTuple

# The four fields of a document (D.1): its address, its names, its text, its part.
FIELDS = 4
FIELD_WEIGHT = (40000, 30000, 22000, 10000)
FIELD_B = (30, 50, 50, 75)
HUB_STEPS = (1024, 861, 724, 609)
# A fanout from this number on gives no hub weight (D.5).
HUB_FANOUT_LIMIT = 4096
COMBINING_FIRST = "\u0300"
COMBINING_LAST = "\u036f"
WORD = re.compile("[a-z0-9]+")
EXACT_SCORE = 200000
REQUEST_TERMS = 30
STEM_LENGTH = 4
GRAM_TERM_LENGTH = 3
CONTAIN_GRAMS = 6
SIMILAR_LEAST = 480
SIMILAR_TERMS = 4
CHANNEL_TOP = 100
FOUND = 5


class Doc(NamedTuple):
    """A document of D.1: a part, or an object of a part."""

    address: str
    kind: str
    part: str | None
    desc: str | None


class Facts(NamedTuple):
    """The lines of a facts text that Annex D reads, its documents in address order."""

    docs: list[Doc]
    part_titles: dict[str, str]
    fields: dict[str, list[tuple[str, str]]]
    metas: dict[str, list[tuple[str, str]]]
    uses: list[tuple[str, str]]
    delivered: list[tuple[str, str]]
    not_offered: set[str]


class Links(NamedTuple):
    """The links of D.1, by document: who uses it, its ways of working, its rules."""

    used_by: list[set[int]]
    ways_of: list[set[int]]
    rules_of: list[set[int]]


def text_at(row: list[object], i: int) -> str:
    """Return the text at a place of a line of facts, which must hold one."""
    value = row[i]
    if not isinstance(value, str):
        msg = f"facts line {row!r}: no text at {i}"
        raise TypeError(msg)
    return value


def optional_text_at(row: list[object], i: int) -> str | None:
    """Return the text at a place of a line of facts, or None where it holds null."""
    return None if row[i] is None else text_at(row, i)


def fold(text: str) -> str:
    """Fold a text as D.2.1 does: NFKD, no mark U+0300 to U+036F, ASCII lower case."""
    return "".join(
        ch.lower() if "A" <= ch <= "Z" else ch
        for ch in unicodedata.normalize("NFKD", text)
        if not COMBINING_FIRST <= ch <= COMBINING_LAST
    )


def tokenize(text: str) -> list[str]:
    """Return the tokens of a text: its folded runs of ASCII letters and digits."""
    return WORD.findall(fold(text))


def ilog2(x: int) -> int:
    """Return log2(x) in 1024ths, linear between two powers of 2."""
    if x <= 1:
        return 0
    k = x.bit_length() - 1
    return (k - 1) * 1024 + ((x << 10) >> k)


def idf(n: int, df: int) -> int:
    """Return the weight of a term held by df of n documents (D.3)."""
    num = n - df + 1
    den = df + 1
    if num <= den:
        return 0
    return ilog2(num) - ilog2(den)


def stem(q: str, t: str) -> bool:
    """Tell whether a vocabulary term t shares a long enough prefix with q (D.3)."""
    m = min(len(q), len(t))
    if q == t or m < STEM_LENGTH:
        return False
    lcp = next((i for i in range(m) if q[i] != t[i]), m)
    return lcp >= STEM_LENGTH and (lcp == m or lcp * 4 >= m * 3)


def grams(t: str) -> set[str]:
    """Return the trigrams of a term padded by a space at each end (D.4)."""
    p = " " + t + " "
    return {p[i : i + 3] for i in range(len(p) - 2)}


def hub(fanout: int) -> int:
    """Return the weight a link passes through a rule of this fanout (D.5)."""
    if fanout >= HUB_FANOUT_LIMIT:
        return 0
    q = max(0, (fanout**4).bit_length() - 5)
    return HUB_STEPS[q % 4] >> (q // 4)


def read_row(facts: Facts, row: list[object]) -> None:
    """Add a line of facts to what Annex D reads of them."""
    kind = text_at(row, 0)
    if kind == "part":
        address = text_at(row, 1)
        facts.part_titles[address] = optional_text_at(row, 3) or ""
        facts.docs.append(Doc(address, "part", address, None))
    elif kind == "object":
        doc = Doc(
            text_at(row, 1),
            text_at(row, 2),
            optional_text_at(row, 3),
            optional_text_at(row, 7),
        )
        facts.docs.append(doc)
    elif kind in {"field", "meta"}:
        pairs = facts.fields if kind == "field" else facts.metas
        pair = (text_at(row, 2), optional_text_at(row, 3) or "")
        pairs.setdefault(text_at(row, 1), []).append(pair)
    elif kind in {"uses", "delivered"}:
        edges = facts.uses if kind == "uses" else facts.delivered
        edges.append((text_at(row, 1), text_at(row, 2)))
    elif kind == "not-offered":
        facts.not_offered.add(text_at(row, 1))


def parse_facts(text: str) -> Facts:
    """Read a facts text, a JSON array per line, its documents in UTF-8 byte order."""
    facts = Facts([], {}, {}, {}, [], [], set())
    for line in text.splitlines():
        if not line:
            continue
        row = json.loads(line)
        if not isinstance(row, list):
            msg = f"facts line {line!r} is no JSON array"
            raise TypeError(msg)
        read_row(facts, row)
    facts.docs.sort(key=lambda d: d.address.encode())
    return facts


def fields_of(facts: Facts, doc: Doc) -> list[list[str]]:
    """Return the tokens of the four fields of a document (D.1)."""
    pairs = facts.fields.get(doc.address, [])
    title = next((val for tok, val in pairs if tok == "title"), None)
    names = [val for tok, val in pairs if tok in {"title", "Names"}]
    metas = [text for pair in facts.metas.get(doc.address, []) for text in pair]
    text = tokenize(doc.desc) if doc.desc is not None else []
    if title is not None and title != doc.desc:
        text += tokenize(title)
    part_title = "" if doc.part is None else facts.part_titles.get(doc.part, "")
    return [
        tokenize(doc.address),
        [tok for name in names + metas for tok in tokenize(name)],
        text,
        tokenize(part_title),
    ]


def is_table(facts: Facts, doc: Doc) -> bool:
    """Tell whether a document is a table: an information object with a Table field."""
    pairs = facts.fields.get(doc.address, [])
    return doc.kind == "information" and any(tok == "Table" for tok, _ in pairs)


def used_target(
    thing: str,
    at: dict[str, int],
    tables: list[tuple[str, int]],
) -> int | None:
    """Return the document a uses line names, or the longest table or tool it is in."""
    if thing in at:
        return at[thing]
    holders = [(addr, d) for addr, d in tables if thing.startswith(addr + "[")]
    return max(holders, key=lambda h: len(h[0]))[1] if holders else None


def links_of(facts: Facts) -> Links:
    """Return the links of the documents (D.1); a rule's ways of working alone count."""
    docs = facts.docs
    at = {doc.address: d for d, doc in enumerate(docs)}
    links = Links([set() for _ in docs], [set() for _ in docs], [set() for _ in docs])
    tables = [
        (doc.address, d)
        for d, doc in enumerate(docs)
        if doc.kind == "tool" or is_table(facts, doc)
    ]
    for way, thing in facts.uses:
        w = at.get(way)
        s = used_target(thing, at, tables) if w is not None else None
        if w is not None and s is not None:
            links.used_by[s].add(w)
    for rule, way in facts.delivered:
        r = at.get(rule)
        w = at.get(way)
        if r is not None and w is not None and docs[w].kind == "way":
            links.ways_of[r].add(w)
            links.rules_of[w].add(r)
    return links


class Channel:
    """The scores of one channel and, by document, the request terms that reached it."""

    def __init__(self, n: int) -> None:
        """Start every document at zero, reached by no term."""
        self.score = [0] * n
        self.reached: list[set[int]] = [set() for _ in range(n)]

    def add(self, d: int, value: int, term: int) -> None:
        """Add the value a request term gives a document."""
        self.score[d] += value
        self.reached[d].add(term)

    def ranked(self) -> list[int]:
        """Return the first documents of a positive score, best first (D.5)."""
        held = [d for d, s in enumerate(self.score) if s > 0]
        return sorted(held, key=lambda d: (-self.score[d], d))[:CHANNEL_TOP]


class Index:
    """The four fields of each document and the vocabulary they make (D.1, D.2)."""

    def __init__(self, facts: Facts) -> None:
        """Count every token of every field of every document."""
        n = len(facts.docs)
        self.lengths = [[0] * n for _ in range(FIELDS)]
        self.tf: dict[str, dict[int, list[int]]] = {}
        totals = [0] * FIELDS
        for d, doc in enumerate(facts.docs):
            for f, tokens in enumerate(fields_of(facts, doc)):
                self.lengths[f][d] = len(tokens)
                totals[f] += len(tokens)
                for tok in tokens:
                    self.tf.setdefault(tok, {}).setdefault(d, [0] * FIELDS)[f] += 1
        self.n = n
        self.avgdl100 = [max(10, (total * 100) // n) for total in totals]
        self.vocab = sorted(self.tf, key=lambda t: t.encode())
        self.position = {t: v for v, t in enumerate(self.vocab)}
        self.idf = [idf(n, len(self.tf[t])) for t in self.vocab]
        self.grams = [grams(t) for t in self.vocab]

    def bm25(self, channel: Channel, v: int, mult: int, term: int) -> None:
        """Add to channel A what vocabulary term v gives each document that holds it."""
        for d, counts in self.tf[self.vocab[v]].items():
            pseudo = 0
            for f in range(FIELDS):
                if counts[f] > 0:
                    norm = (100 - FIELD_B[f]) + (
                        FIELD_B[f] * self.lengths[f][d] * 100
                    ) // self.avgdl100[f]
                    pseudo += (counts[f] * FIELD_WEIGHT[f]) // norm
            sat = (pseudo * 1024) // (pseudo + 150)
            channel.add(d, (self.idf[v] * sat * mult) // 4096, term)

    def channel_a(self, terms: list[str], exact: int | None) -> tuple[Channel, int]:
        """Return channel A (D.3) and the number of informative request terms."""
        channel = Channel(self.n)
        if exact is not None:
            channel.score[exact] = EXACT_SCORE
        informative = 0
        for i, term in enumerate(terms):
            v = self.position.get(term)
            if v is None or self.idf[v] > 0:
                informative += 1
            if v is not None and self.idf[v] > 0:
                self.bm25(channel, v, 4, i)
            for w, t in enumerate(self.vocab):
                if stem(term, t) and self.idf[w] > 0:
                    self.bm25(channel, w, 3, i)
        return channel, informative or max(1, len(terms))

    def similar(self, term: str) -> list[tuple[int, int]]:
        """Return the vocabulary terms nearest a request term by trigrams (D.4)."""
        qg = grams(term)
        found = [(similarity(qg, vg), v) for v, vg in enumerate(self.grams)]
        near = [(sim, v) for sim, v in found if sim >= SIMILAR_LEAST]
        return sorted(near, key=lambda x: (-x[0], x[1]))[:SIMILAR_TERMS]

    def channel_b(self, terms: list[str]) -> Channel:
        """Return channel B (D.4): the trigrams of each request term."""
        channel = Channel(self.n)
        for i, term in enumerate(terms):
            if len(term) < GRAM_TERM_LENGTH:
                continue
            for sim, v in self.similar(term):
                if self.idf[v] <= 0:
                    continue
                weight = (self.idf[v] * sim) // 1000
                for d, counts in self.tf[self.vocab[v]].items():
                    channel.add(d, weight * boost(counts), i)
        return channel


def similarity(qg: set[str], vg: set[str]) -> int:
    """Return the likeness of two sets of trigrams in thousandths, 0 if none shared."""
    inter = len(qg & vg)
    if inter == 0:
        return 0
    dice = (inter * 2000) // (len(qg) + len(vg))
    contains = len(vg) >= CONTAIN_GRAMS and len(qg) > len(vg)
    return max(dice, (inter * 1000) // len(vg) if contains else 0)


def boost(counts: list[int]) -> int:
    """Return the weight of the first field that holds a term: 4, 3, 2, else 1 (D.4)."""
    return next((FIELDS - f for f in range(FIELDS - 1) if counts[f] > 0), 1)


def fuse(a: Channel, b: Channel, exact: int | None, informative: int) -> dict[int, int]:
    """Return the two channels together, each rank scaled by its coverage (D.5)."""
    fused: dict[int, int] = {}
    for i, d in enumerate(a.ranked()):
        cov = informative if d == exact else len(a.reached[d])
        scale = min(100, (cov * 100) // informative)
        fused[d] = fused.get(d, 0) + ((60000000 // (61 + i)) * scale) // 100
    for i, d in enumerate(b.ranked()):
        scale = min(100, (len(b.reached[d]) * 100) // informative)
        fused[d] = fused.get(d, 0) + ((51000000 // (61 + i)) * scale) // 100
    return fused


def offers_of(links: Links, seed: int, base: int) -> list[tuple[int, int]]:
    """Return what a seed offers each document it links to, in the order of D.5."""
    offers = [(t, base) for t in links.used_by[seed]]
    ways = links.ways_of[seed]
    if ways:
        add = (base * hub(len(ways))) // 1024
        offers += [(t, add) for t in ways]
    for r in links.rules_of[seed]:
        passed = (base * hub(len(links.ways_of[r]))) // 1024
        offers.append((r, passed))
        offers += [(t, passed // 2) for t in links.ways_of[r] if t != seed]
    return offers


def spread(fused: dict[int, int], links: Links) -> None:
    """Add to the fused scores what the two best documents pass by their links (D.5)."""
    seeds = sorted(fused, key=lambda d: (-fused[d], d))[:2]
    gain: dict[int, int] = {}
    for j, seed in enumerate(seeds):
        top = fused[seed]
        base = (top // 100) * (25 if j == 0 else 18)
        least = top // 25
        for t, add in offers_of(links, seed, base):
            if add >= least and add > gain.get(t, 0):
                gain[t] = add
    for t, g in gain.items():
        cur = fused.get(t, 0)
        fused[t] = cur + g // 4 if cur > g else g + cur // 4


def score_and_find(
    facts_text: str,
    request: str,
    *,
    all_kinds: bool,
) -> tuple[list[str], dict[str, int]]:
    """Return the addresses found for a request and the fused score of each document."""
    facts = parse_facts(facts_text)
    docs = facts.docs
    if not docs:
        return [], {}
    index = Index(facts)
    wanted = fold(request).strip("\t\n\r ")
    exact = next((d for d, doc in enumerate(docs) if fold(doc.address) == wanted), None)
    terms = list(dict.fromkeys(tokenize(request)))[:REQUEST_TERMS]
    a, informative = index.channel_a(terms, exact)
    fused = fuse(a, index.channel_b(terms), exact, informative)
    if exact is None and fused:
        spread(fused, links_of(facts))
    ranked = sorted(fused, key=lambda d: (-fused[d], d))
    if not all_kinds:
        # A way of working marked (followed only) is scored as any other and never
        # offered: the not-offered lines name it.
        ranked = [
            d
            for d in ranked
            if docs[d].kind == "way" and docs[d].address not in facts.not_offered
        ]
    found = [docs[d].address for d in ranked[:FOUND]]
    return found, {docs[d].address: v for d, v in fused.items()}


def answer(case: dict[str, object]) -> dict[str, object]:
    """Return the answer to one vector of D.6."""
    facts, request = case["facts"], case["request"]
    if not isinstance(facts, str) or not isinstance(request, str):
        msg = f"case {case.get('id')!r}: facts and request are texts"
        raise TypeError(msg)
    found, fused = score_and_find(facts, request, all_kinds=bool(case["allKinds"]))
    return {"id": case["id"], "found": found, "fused": fused}


def main() -> None:
    """Answer the vectors read on standard input."""
    cases = json.loads(sys.stdin.read())
    if not isinstance(cases, list):
        msg = "the input is no JSON array of cases"
        raise TypeError(msg)
    sys.stdout.write(json.dumps([answer(case) for case in cases]))


if __name__ == "__main__":
    main()
