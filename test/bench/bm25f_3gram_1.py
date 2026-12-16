#!/usr/bin/env python3
# Copyright 2026 Charles-Edouard Bardyn and contributors
"""A second build of the finders of the bm25f-3gram-1 family, in Python 3.

It builds src/ops/find/bm25f-3gram-1.mjs again with the standard library only, so that
their order, entries, met_nothing and near words are those of the rules and not of one
runtime: test/bench/parity-find.mjs hands it raw text and compares its answers with the
JavaScript build.

It reads raw text only: per thing its address, its title and Names: texts, its when
value, its text lines and its example lines; per request the raw string; per finder its
options. It cuts the words itself from the tables of the program's data/ folder (chars,
casefold, decomp, ccc, compose, sfold.tsv), with its own NFD, NFC and NFKC, joins digit
groups and reads prefix words. Every value is a whole number.

    python3 -I test/bench/bm25f_3gram_1.py <data dir> < payload.json > answers.json
"""

from __future__ import annotations

import bisect
import json
import re
import sys
from pathlib import Path
from typing import Any, TypedDict

# ---------------------------------------------------------------- the tables

# The rows of compose.txt that compose a pair: the pair, its composite, the comment.
COMPOSE_ROW = 4
# The columns of sfold.tsv; a row whose sixth is empty, or absent, is a range of it.
SFOLD_COLUMNS = 6
# Hangul syllables are composed and decomposed by arithmetic (Unicode, section 3.12).
S_BASE, L_BASE, V_BASE, T_BASE = 0xAC00, 0x1100, 0x1161, 0x11A7
L_COUNT, V_COUNT, T_COUNT = 19, 21, 28
N_COUNT = V_COUNT * T_COUNT
S_COUNT = L_COUNT * N_COUNT
# The classes that a word is made of: letters, marks, numbers.
WORD_CLASSES = ("L", "M", "N")
ASCII_GAPS = re.compile(r"[^0-9a-z]+")


def table(path: str) -> list[list[str]]:
    """Return the rows of a table of data/, its header line left out."""
    text = Path(path).read_text(encoding="utf-8")
    lines = [line.rstrip("\n") for line in text.split("\n") if line.strip() != ""]
    if not lines or not lines[0].startswith("#"):
        msg = f"{path} does not start with its header line"
        raise ValueError(msg)
    return [line.split(" ") for line in lines[1:]]


def cp(t: str) -> int:
    """Return the code point a table writes in hexadecimal."""
    return int(t, 16)


class Identity:
    """The character tables: classes, case folding, decompositions and compositions."""

    def __init__(self, data: str) -> None:
        """Read the tables of the data folder."""
        self.ranges: list[tuple[int, int, str]] = []
        for c in table(f"{data}/chars.txt"):
            a, b = c[0].split("..")
            self.ranges.append((cp(a), cp(b), c[1]))
        self.ranges.sort()
        self.starts = [r[0] for r in self.ranges]
        self.fold_map = {
            cp(c[0]): "".join(chr(cp(x)) for x in c[1:-1])
            for c in table(f"{data}/casefold.txt")
        }
        self.decomp = {
            cp(c[0]): (c[1] == "compatibility", [cp(x) for x in c[2:-1]])
            for c in table(f"{data}/decomp.txt")
        }
        self.ccc: dict[int, int] = {}
        for c in table(f"{data}/ccc.txt"):
            a, b = c[0].split("..")
            self.ccc.update(dict.fromkeys(range(cp(a), cp(b) + 1), int(c[1])))
        self.pairs = {
            (cp(c[0]), cp(c[1])): cp(c[2])
            for c in table(f"{data}/compose.txt")
            if len(c) == COMPOSE_ROW
        }
        self.full_c: dict[int, list[int]] = {}
        self.full_k: dict[int, list[int]] = {}

    def class_of(self, x: int) -> str:
        """Return the class of a code point, U where no range holds it."""
        i = bisect.bisect_right(self.starts, x) - 1
        if i >= 0 and self.ranges[i][0] <= x <= self.ranges[i][1]:
            return self.ranges[i][2]
        return "U"

    def full(self, x: int, *, compat: bool) -> list[int]:
        """Return the full decomposition of a code point, canonical or compatible."""
        memo = self.full_k if compat else self.full_c
        if x in memo:
            return memo[x]
        d = self.decomp.get(x)
        if d is None or (d[0] and not compat):
            out = [x]
        else:
            out = [y for z in d[1] for y in self.full(z, compat=compat)]
        memo[x] = out
        return out

    def decompose(self, s: str, *, compat: bool) -> list[int]:
        """Return the code points of a text decomposed, in canonical order."""
        out: list[int] = []
        for ch in s:
            x = ord(ch)
            si = x - S_BASE
            if 0 <= si < S_COUNT:
                out += [L_BASE + si // N_COUNT, V_BASE + (si % N_COUNT) // T_COUNT]
                if si % T_COUNT:
                    out.append(T_BASE + si % T_COUNT)
            else:
                out += self.full(x, compat=compat)
        return self.canonical_order(out)

    def canonical_order(self, out: list[int]) -> list[int]:
        """Sort each run of code points of a combining class other than 0, stably."""
        i = 0
        while i < len(out):
            if self.ccc.get(out[i], 0) == 0:
                i += 1
                continue
            j = i + 1
            while j < len(out) and self.ccc.get(out[j], 0) != 0:
                j += 1
            out[i:j] = sorted(out[i:j], key=lambda y: self.ccc.get(y, 0))
            i = j
        return out

    def compose_pair(self, a: int, b: int) -> int:
        """Return the composite of a pair of code points, or -1 where it has none."""
        li, vi = a - L_BASE, b - V_BASE
        if 0 <= li < L_COUNT and 0 <= vi < V_COUNT:
            return S_BASE + (li * V_COUNT + vi) * T_COUNT
        si, ti = a - S_BASE, b - T_BASE
        if 0 <= si < S_COUNT and si % T_COUNT == 0 and 0 < ti < T_COUNT:
            return a + ti
        return self.pairs.get((a, b), -1)

    def composed(self, s: str, *, compat: bool) -> str:
        """Return a text decomposed then composed again: NFC, or NFKC."""
        if s.isascii():
            return s
        out: list[int] = []
        starter, last = -1, 0
        for x in self.decompose(s, compat=compat):
            c = self.ccc.get(x, 0)
            blocked = last == 0 or last >= c
            if starter >= 0 and (starter == len(out) - 1 or not blocked):
                y = self.compose_pair(out[starter], x)
                if y >= 0:
                    out[starter] = y
                    continue
            if c == 0:
                starter = len(out)
            out.append(x)
            last = c
        return "".join(chr(y) for y in out)

    def nfd(self, s: str) -> str:
        """Return the NFD of a text."""
        if s.isascii():
            return s
        return "".join(chr(y) for y in self.decompose(s, compat=False))

    def nfc(self, s: str) -> str:
        """Return the NFC of a text."""
        return self.composed(s, compat=False)

    def nfkc(self, s: str) -> str:
        """Return the NFKC of a text."""
        return self.composed(s, compat=True)

    def fold(self, s: str) -> str:
        """Return a text case folded, between two NFKC."""
        if s.isascii():
            return s.lower()
        folded = "".join(self.fold_map.get(ord(ch), ch) for ch in self.nfkc(s))
        return self.nfkc(folded)


# A space, a no-break space, a narrow no-break space, a thin space or an apostrophe
# between digits, before a group of three.
DIGIT_GROUP = re.compile(
    r"(?<=\d)[ \u00a0\u202f\u2009'\u2019](?=\d{3}(?!\w))",
    re.ASCII,
)


def join_digit_groups(t: str) -> str:
    """Return a text with the separators of its digit groups taken out."""
    return DIGIT_GROUP.sub("", t)


def stretch_words(stretch: list[str], *, nospace: bool) -> list[str]:
    """Return the words of a stretch: whole, or each pair in a script with no space."""
    if not stretch:
        return []
    if not nospace:
        return ["".join(stretch)]
    if len(stretch) == 1:
        return [stretch[0]]
    return [stretch[i] + stretch[i + 1] for i in range(len(stretch) - 1)]


class RequestWord(TypedDict):
    """A word of a request: the folded word, whether it is a prefix, and its label."""

    word: str
    prefix: bool
    label: str


class Fold:
    """The folding and the cutting into words of the finders."""

    def __init__(self, data: str) -> None:
        """Read the tables of the data folder and the ranges of sfold.tsv."""
        self.identity = Identity(data)
        text = Path(data, "sfold.tsv").read_text(encoding="utf-8")
        rows = [line.split("\t") for line in text.split("\n")[2:] if line]
        self.sranges = [
            (cp(c[0]), cp(c[1]), c[2])
            for c in rows
            if len(c) < SFOLD_COLUMNS or c[5] == ""
        ]

    def range_class(self, x: int) -> str | None:
        """Return the class sfold.tsv gives a code point, or None."""
        for a, b, c in self.sranges:
            if a <= x <= b:
                return c
        return None

    def is_nospace(self, x: int) -> bool:
        """Tell whether a code point is of a script written with no space."""
        return self.range_class(x) == "nospace"

    def sfold(self, s: str) -> str:
        """Return a text folded, the marks after a letter that strips them taken out."""
        f = self.identity.fold(s)
        if f.isascii():
            return f
        out: list[str] = []
        strips = False
        for ch in self.identity.nfd(f):
            x = ord(ch)
            if self.identity.class_of(x) == "M":
                if not strips:
                    out.append(ch)
                continue
            strips = self.range_class(x) == "strip"
            out.append(ch)
        return self.identity.nfc("".join(out))

    def words_of_folded(self, f: str) -> list[str]:
        """Return the words of a folded text."""
        if f.isascii():
            return [w for w in ASCII_GAPS.split(f) if w]
        words: list[str] = []
        stretch: list[str] = []
        nospace = False
        for ch in f:
            x = ord(ch)
            c = self.identity.class_of(x)
            if c not in WORD_CLASSES:
                words += stretch_words(stretch, nospace=nospace)
                stretch = []
                continue
            n = nospace if (c == "M" and stretch) else self.is_nospace(x)
            if stretch and n != nospace:
                words += stretch_words(stretch, nospace=nospace)
                stretch = []
            nospace = n
            stretch.append(ch)
        return words + stretch_words(stretch, nospace=nospace)

    def words(self, s: str) -> list[str]:
        """Return the words of a text, and those of its digit groups joined."""
        if not s:
            return []
        ws = self.words_of_folded(self.sfold(s))
        j = join_digit_groups(s)
        if j == s:
            return ws
        return ws + [w for w in self.words_of_folded(self.sfold(j)) if w not in ws]

    def request(self, raw: str) -> list[RequestWord]:
        """Return the words of a request, a piece that ends with * read as a prefix."""
        out: list[RequestWord] = []
        seen: set[str] = set()
        for piece in [p for p in join_digit_groups(raw).split(" ") if p != ""]:
            pre = piece.endswith("*")
            ws = self.words(piece[:-1] if pre else piece)
            if pre and not ws:
                msg = f"refused: {piece}"
                raise ValueError(msg)
            for i, w in enumerate(ws):
                p = pre and i == len(ws) - 1
                label = w + "*" if p else w
                if label in seen:
                    continue
                seen.add(label)
                out.append({"word": w, "prefix": p, "label": label})
        if not out:
            msg = f"refused: {raw}"
            raise ValueError(msg)
        return out


# ---------------------------------------------------------------- the engine

FIELD_W = (300, 200, 200, 100)
FIELD_B = (30, 50, 50, 75)
SAT_K = 12000
RRF_K = 60
BM25_RRF_W = 60_000_000
TRI_RRF_W = 40_000_000
TOP_CUT = 100
ENTRY_FIELDS = ("title", "when", "text")
GRAM_LENGTH = 3
STEM_LENGTH = 4

Hit = tuple[str, str]
Entry = list[Any]


def b8(s: str) -> bytes:
    """Return the UTF-8 bytes of a text, the order of every sort."""
    return s.encode("utf-8")


def ilog2(x: int) -> int:
    """Return the base 2 logarithm of x in 1024ths, its fraction linear."""
    if x <= 1:
        return 0
    k = x.bit_length() - 1
    p = 1 << k
    return k * 1024 + ((x - p) * 1024) // p


def idf_of(df: int, n: int) -> int:
    """Return the weight of a word held by df of n things, at least 1."""
    if df <= 0 or n <= 0:
        return 0
    num, den = 2 * n + 2, 2 * df + 1
    if num <= den:
        return 1
    return max(ilog2(num) - ilog2(den), 1)


def trigrams(w: str) -> list[str]:
    """Return the trigrams of a word padded by a space at each end."""
    s = " " + w + " "
    return [s[i : i + 3] for i in range(len(s) - 2)]


def prefix_stem(q: str, t: str) -> bool:
    """Tell whether a word t shares a long enough prefix with q."""
    if q == t or len(q) < STEM_LENGTH or len(t) < STEM_LENGTH:
        return False
    m = min(len(q), len(t))
    lcp = 0
    while lcp < m and q[lcp] == t[lcp]:
        lcp += 1
    return lcp >= STEM_LENGTH and (lcp == m or lcp * 4 >= m * 3)


def likeness(a: set[str], b: set[str]) -> int:
    """Return the Dice likeness of two sets of grams in thousandths."""
    total = len(a) + len(b)
    return 0 if total == 0 else (2000 * len(a & b)) // total


def literal_how(rw: RequestWord, tw: str) -> str | None:
    """Return how a request word meets a word of a thing: = or *, else None."""
    if rw["prefix"]:
        return "*" if tw.startswith(rw["word"]) else None
    return "=" if tw == rw["word"] else None


def literal_entry(rw: RequestWord, th: dict[str, Any]) -> Entry | None:
    """Return the entry of the first word of a thing that a request word meets."""
    for f in ENTRY_FIELDS:
        for tw in th["words"][f]:
            h = literal_how(rw, tw)
            if h:
                return [rw["label"], h, tw, f, None]
    for ex in th["examples"]:
        for tw in ex["words"]:
            h = literal_how(rw, tw)
            if h:
                return [rw["label"], h, tw, "example", ex["line"]]
    return None


def fused_ranks(s1: dict[int, int], s2: dict[int, int]) -> dict[int, int]:
    """Return the reciprocal ranks of the two channels, summed by thing."""
    fused: dict[int, int] = {}
    for scores, weight in ((s1, BM25_RRF_W), (s2, TRI_RRF_W)):
        ranked = sorted(scores.items(), key=lambda kv: (-kv[1], kv[0]))[:TOP_CUT]
        for i, (d, _) in enumerate(ranked):
            fused[d] = fused.get(d, 0) + weight // (RRF_K + 1 + i)
    return fused


class Engine:
    """One finder of the family over the things of one folder.

    Its options are neighbourRows, address and nearWords.
    """

    def __init__(
        self,
        fold: Fold,
        things: list[dict[str, Any]],
        options: dict[str, Any],
    ) -> None:
        """Index the words and the grams of every thing."""
        self.T = things
        self.neighbour_rows = bool(options["neighbourRows"])
        self.address = bool(options["address"])
        self.near = options["nearWords"]
        n = self.N = len(things)
        self.fold = fold
        self.dl = [[0] * n for _ in range(4)]
        self.post: dict[str, dict[int, list[int]]] = {}
        self.gdl = [0] * n
        self.gpost: dict[str, dict[int, int]] = {}
        gtot = 0
        pool: set[str] = set()
        for d, t in enumerate(things):
            words = t["words"]
            addr = t["addr"] if self.address else []
            exw = [w for ex in t["examples"] for w in ex["words"]]
            fields = [words["title"] + t["addr"], words["when"], exw, words["text"]]
            for f, ws in enumerate(fields):
                self.dl[f][d] += len(ws)
                for w in ws:
                    self.post.setdefault(w, {}).setdefault(d, [0, 0, 0, 0])[f] += 1
            pool.update(words["title"] + words["when"] + words["text"] + exw + addr)
            gram_words = words["title"] + addr + words["when"] + exw
            gs = [g for w in gram_words for g in self.grams(w)]
            self.gdl[d] = len(gs)
            gtot += len(gs)
            counts: dict[str, int] = {}
            for g in gs:
                counts[g] = counts.get(g, 0) + 1
            for g, tf in counts.items():
                self.gpost.setdefault(g, {})[d] = tf
        self.avg = [max(10, (sum(dl) * 100) // n) if n else 100 for dl in self.dl]
        self.vocab = sorted(self.post, key=b8)
        self.idf = {w: idf_of(len(self.post[w]), n) for w in self.vocab}
        self.gavg = max(10, (gtot * 100) // n) if n else 100
        self.gidf = {g: idf_of(len(p), n) for g, p in self.gpost.items()}
        self.near_by_gram: dict[str, list[str]] = {}
        for w in sorted(pool, key=b8):
            for g in set(self.grams(w)):
                self.near_by_gram.setdefault(g, []).append(w)

    def grams(self, w: str) -> list[str]:
        """Return the grams of a word: itself in a script with no space, or trigrams."""
        if any(self.fold.is_nospace(ord(c)) for c in w):
            return [w]
        return trigrams(w) if len(w) >= GRAM_LENGTH else []

    def field_holding(
        self,
        th: dict[str, Any],
        w: str,
    ) -> tuple[str, str | None] | None:
        """Return the field of a thing that holds a word, and its example line."""
        for f in ENTRY_FIELDS:
            if w in th["words"][f]:
                return (f, None)
        for ex in th["examples"]:
            if w in ex["words"]:
                return ("example", ex["line"])
        if self.address and w in th["addr"]:
            return ("address", None)
        return None

    def gram_entry(self, req: list[RequestWord], th: dict[str, Any]) -> Entry | None:
        """Return the entry of the word of a thing with most grams of a request word."""
        rg = [set(self.grams(rw["word"])) for rw in req]

        def best(cands: list[tuple[str, str, str | None]]) -> Entry | None:
            top, entry = 0, None
            for i, rw in enumerate(req):
                for w, f, line in cands:
                    n = sum(1 for g in set(self.grams(w)) if g in rg[i])
                    if n > top:
                        top, entry = n, [rw["label"], "~", w, f, line]
            return entry

        in_fields: list[tuple[str, str, str | None]] = [
            (w, f, None) for f in ENTRY_FIELDS for w in th["words"][f]
        ]
        in_fields += [
            (w, "example", ex["line"]) for ex in th["examples"] for w in ex["words"]
        ]
        e = best(in_fields)
        if e is not None:
            return e
        return best([(w, "address", None) for w in th["addr"]] if self.address else [])

    def reach_entry(
        self,
        req: list[RequestWord],
        th: dict[str, Any],
        hits: list[Hit | None],
    ) -> Entry | None:
        """Return the entry of a thing that a stem or a term reached, else by grams."""
        for hit in hits:
            at = self.field_holding(th, hit[1]) if hit else None
            if hit and at:
                return [hit[0], "~", hit[1], at[0], at[1]]
        return self.gram_entry(req, th) if self.neighbour_rows else None

    def near_words(self, word: str) -> list[str]:
        """Return the words of the folder near a word by grams, nearest first."""
        mine = set(self.grams(word))
        seen: set[str] = set()
        scored: list[tuple[str, int]] = []
        for g in mine:
            for w in self.near_by_gram.get(g, []):
                if w in seen or w == word:
                    continue
                seen.add(w)
                like = likeness(mine, set(self.grams(w)))
                if like >= self.near["min"]:
                    scored.append((w, like))
        scored.sort(key=lambda s: (-s[1], b8(s[0])))
        return [w for w, _ in scored[: self.near["most"]]]

    def matches(self, rw: RequestWord) -> list[tuple[str, int, bool]]:
        """Return the terms a request word reaches, their weight and whether by stem."""
        q = rw["word"]
        if rw["prefix"]:
            return [(v, 4, False) for v in self.vocab if v.startswith(q)]
        exact = [(q, 4, False)] if q in self.post else []
        stems = [(v, 3, True) for v in self.vocab if v != q and prefix_stem(q, v)]
        return exact + stems

    def saturated(self, tfs: list[int], d: int) -> int:
        """Return the saturated weight of a term's counts in the fields of thing d."""
        pseudo = 0
        for f in range(4):
            if tfs[f] == 0:
                continue
            den = 100 - FIELD_B[f] + (FIELD_B[f] * self.dl[f][d] * 100) // self.avg[f]
            pseudo += (tfs[f] * FIELD_W[f] * 100) // den
        return (pseudo * 1024) // (pseudo + SAT_K)

    def term_scores(
        self,
        req: list[RequestWord],
    ) -> tuple[dict[int, int], dict[int, Hit], dict[int, Hit]]:
        """Return the first channel by thing, and the first stem and term to hit it."""
        s1: dict[int, int] = {}
        stem: dict[int, Hit] = {}
        term_hit: dict[int, Hit] = {}
        for rw in req:
            for term, mult, is_stem in self.matches(rw):
                wi = self.idf[term]
                hit = (rw["label"], term)
                for d, tfs in self.post[term].items():
                    s1[d] = s1.get(d, 0) + (wi * self.saturated(tfs, d) * mult) // 4096
                    if is_stem:
                        stem.setdefault(d, hit)
                    term_hit.setdefault(d, hit)
        return s1, stem, term_hit

    def gram_scores(self, req: list[RequestWord]) -> dict[int, int]:
        """Return the second channel by thing: the grams of the request words."""
        s2: dict[int, int] = {}
        for g in {g for rw in req for g in self.grams(rw["word"])}:
            p = self.gpost.get(g)
            if not p:
                continue
            wi = self.gidf[g]
            for d, tf in p.items():
                norm = 25 + (75 * self.gdl[d] * 100) // self.gavg
                gain = (wi * tf * 2_200_000) // (tf * 10000 + 120 * norm)
                s2[d] = s2.get(d, 0) + gain
        return s2

    def rows(
        self,
        req: list[RequestWord],
        fused: dict[int, int],
        hits: tuple[dict[int, Hit], dict[int, Hit]],
    ) -> tuple[list[tuple[int, str, list[Entry]]], set[str]]:
        """Return the rows of the things found, best first, and the labels met."""
        stem, term_hit = hits
        rows: list[tuple[int, str, list[Entry]]] = []
        met: set[str] = set()
        for d, th in enumerate(self.T):
            matched = []
            for rw in req:
                e = literal_entry(rw, th)
                if e:
                    matched.append(e)
                    met.add(rw["label"])
            sc = fused.get(d)
            if not matched and sc is None:
                continue
            if not matched:
                entry = self.reach_entry(req, th, [stem.get(d), term_hit.get(d)])
                if entry is None:
                    continue
                matched.append(entry)
            rows.append((sc or 0, th["address"], matched))
        rows.sort(key=lambda r: (-r[0], b8(r[1])))
        return rows, met

    def answer(self, req: list[RequestWord]) -> dict[str, Any]:
        """Return the rows, the words met by nothing and the near words of a request."""
        s1, stem, term_hit = self.term_scores(req)
        fused = fused_ranks(s1, self.gram_scores(req))
        rows, met = self.rows(req, fused, (stem, term_hit))
        out: dict[str, Any] = {
            "rows": [[a, m] for _, a, m in rows],
            "met_nothing": [rw["label"] for rw in req if rw["label"] not in met],
        }
        if self.near:
            out["near_words"] = [
                {"word": rw["label"], "folder_word": w}
                for rw in req
                if not rw["prefix"] and rw["label"] not in met
                for w in self.near_words(rw["word"])
            ]
        return out


def cut_things(fold: Fold, things: list[dict[str, Any]]) -> None:
    """Cut the words of every field of every thing."""
    for t in things:
        t["words"] = {
            "title": [w for s in t["titleTexts"] for w in fold.words(s)],
            "when": [] if t["when"] is None else fold.words(t["when"]),
            "text": [w for line in t["textLines"] for w in fold.words(line)],
        }
        for ex in t["examples"]:
            ex["words"] = fold.words(ex["text"])
        t["addr"] = fold.words(t["address"])


def words_of(thing: dict[str, Any]) -> dict[str, Any]:
    """Return the words of every field of a thing, as the answer gives them."""
    words = thing["words"]
    return {
        "address": thing["address"],
        "title": words["title"],
        "when": words["when"],
        "text": words["text"],
        "examples": [ex["words"] for ex in thing["examples"]],
    }


def main() -> None:
    """Answer every request of every folder for every finder of the payload."""
    fold = Fold(sys.argv[1])
    payload = json.load(sys.stdin)
    out = []
    for folder in payload["folders"]:
        cut_things(fold, folder["things"])
        words = [words_of(t) for t in folder["things"]]
        finders = []
        for finder in payload["finders"]:
            eng = Engine(fold, folder["things"], finder["options"])
            answers = []
            for q in folder["queries"]:
                req = fold.request(q)
                labels = [r["label"] for r in req]
                answers.append({"request": labels, **eng.answer(req)})
            finders.append({"name": finder["name"], "answers": answers})
        out.append({"name": folder["name"], "words": words, "finders": finders})
    json.dump(out, sys.stdout, ensure_ascii=False)


if __name__ == "__main__":
    main()
