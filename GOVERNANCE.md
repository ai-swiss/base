<!-- fr-synced: 49efc67a718cb9103e3e5fce41bcca3c0d3f51ba -->

# Governance

**English** · [Français](GOVERNANCE.fr.md) (authoritative)

This document describes who decides what in BASE, how decisions are made, and how responsibility widens. It follows the honesty rule that applies to the rest of the project: describe what is, without embellishment.

## Current state, unvarnished

BASE was created by **Charles-Édouard Bardyn** (Chief Scientific Officer, VP, and cofounder of [AI Swiss](https://a-i.swiss), an independent Swiss nonprofit association) and its maintenance rests today on one person. The "bus factor" (how many people the project can lose before it stops) is therefore 1: this is the foremost risk to the project's longevity, and this document exists to organize its reduction. Two guarantees already protect continuity:

- **Everything normative is text and verified by automated suites.** The specifications (`specs/`), the conformance and verification suites (`suite/`, `test/`), and the release checklist ([`RELEASING.md`](RELEASING.md)) make the project something a competent person can take over, with no oral knowledge required.
- **The license is irrevocable.** The code and the two suites of the standard are under Apache-2.0, the text of the standard and the content under CC BY 4.0 ([LICENSING.md](LICENSING.md)): no one, AI Swiss included, can close off what has been published, and everyone remains free to fork (to create their own independent copy of the project, under another name).

## The stewardship of AI Swiss

AI Suisse (AI Swiss), an association under articles 60 and following of the Swiss Civil Code, Neuchâtel, IDE CHE-338.248.751, provides stewardship of BASE as part of its public-interest mission to advance AI literacy: it publishes BASE under a written license from its author, who keeps the copyright ([LICENSING.md](LICENSING.md)), it holds the names "BASE", "BASE 2.0" and "BASE Studio" for this project ([TRADEMARKS.md](TRADEMARKS.md)), it is the sole editor of the standard, and it keeps the project neutral with respect to models and providers. No exclusive partnership will tie the people or organizations that adopt BASE to a platform. That is what a nonprofit association can guarantee, where a commercial player could not.

BASE names no successor, and this choice is deliberate. If AI Swiss could no longer provide this stewardship, it commits to announcing so publicly and without delay. Continuity therefore rests on reversibility: open licenses (Apache-2.0, CC BY 4.0), a core with no dependencies, and files that belong to you. Adopting BASE locks no one in; anyone, institution or individual, can take up the project and carry it forward.

## Roles

| Role | Who | Responsibility |
| ---- | --- | -------------- |
| Maintainer | Charles-Édouard Bardyn | Reviewing and merging contributions, publishing releases, final arbitration in case of disagreement. |
| Deputy | Stéphane Fallet | Publishing a correction when the maintainer cannot. No role in arbitration. |
| Stewardship | AI Swiss | Editing the standard and publishing its editions; guaranteeing the consistency of the specification and the stability of the public surface ([`specs/format.md`](specs/format.md), [`RELEASING.md`](RELEASING.md)); holding the author's license and the names; neutral, nonprofit institutional hosting. |
| Partner | [Innovaud](https://innovaud.ch) | Seeding the use cases for small and medium-sized businesses; no decision-making role over the code or the specification. |
| Contributors | You | Issues, fixes, translations, examples, feedback from use. |

## How decisions are made

1. **Small decisions** (fix, clarification, example) are settled in the pull request, under the maintainer's review.
2. **Public surface decisions** (format, CLI commands, MCP tools, schemas, module contracts) go through the specifications: a change to `specs/format.md` or `specs/program.md` in the same contribution, and a line in the `CHANGELOG`. What is not in the specs is not a commitment.
3. **Directions** (what the project refuses to become) are framed by the [MANIFESTO](MANIFESTO.md) and the "What the project deliberately avoids" section of [CONTRIBUTING](CONTRIBUTING.md). Calling them into question takes a public discussion before any patch.

In case of persistent disagreement, the maintainer arbitrates and records the reason. Disagreement remains legitimate, and forking remains a right.

## The standard and its editor

The format names an editor of the standard ([`specs/format.md`](specs/format.md), section 3.10): the person or body who rules, in writing in the record of an issue, when a vector and the text disagree, and whose readers write the expected output of every vector. **AI Swiss is the sole editor of the standard named "BASE 2.0".** Today the maintainer does this work for AI Swiss.

Three things follow, and they are how AI Swiss keeps the standard one standard while its files stay open.

- **Only AI Swiss publishes an edition.** An edition of BASE 2.0 is the set of files that AI Swiss published under that name, at a tag of the repository `ai-swiss/base`: the text of `specs/` and the two suites, whose digests the `MANIFEST` of each suite lists. The licenses let anyone copy, translate and adapt these files ([LICENSING.md](LICENSING.md)). A changed text or a changed suite is not an edition of BASE and takes another name ([TRADEMARKS.md](TRADEMARKS.md)).
- **Conformance is a claim against a published edition.** A program may be called conformant to BASE 2.0 only if it passes the suites published for the edition it names, in the terms of [Conformance](docs/conformance.md#who-may-claim-conformance). AI Swiss certifies no program. One program passes the suites today, the reference program that AI Swiss publishes; no program written independently has passed them in full, and the conformance page says so.
- **The editor writes the text.** To propose a change of the format, open an issue in the project's tracker that names the clause and gives a small folder that shows the case; a defect of a vector is reported the same way. A change of the format comes in a new issue (edition) of the standard: the text of `specs/format.md`, a vector for the point, and a line in the table of changes of that edition and in the `CHANGELOG`. Until then, the vectors of the current edition stand. Where a sentence or a vector is taken from a contribution, the terms of [CONTRIBUTING.md](CONTRIBUTING.md#the-terms-of-a-contribution) apply to it.

## Licenses and patents

- **Who decides.** A change of the license of a file is decided by the committee of AI Swiss, on the maintainer's proposal, and is written in `REUSE.toml`, in [LICENSING.md](LICENSING.md) and in the `CHANGELOG`. It reaches what is published after it. What was published before stays under the license it was published under.
- **What the association can change.** The author of BASE licensed it to the association in writing: the association may publish it under the licenses of this project, and under later versions of them that it chooses for its own editions. For any other license it asks the author. For what another person contributed, it has the licenses that person gave ([CONTRIBUTING.md](CONTRIBUTING.md#the-terms-of-a-contribution)) and asks that person for any other.
- **Patents.** Neither the author nor AI Swiss has filed a patent application on BASE or made a patent promise for the text of the standard, which comes with no patent licence ([LICENSING.md](LICENSING.md#patents)). The program and the two suites carry the patent clause of the Apache License 2.0.

## Becoming a co-maintainer

The project is actively looking to widen its maintenance. The path is gradual and based on demonstrated trust:

1. several quality contributions already merged (code with its tests, or documentation held to the same standard);
2. useful reviews of other people's contributions;
3. a proposal from the maintainer, then review and merge rights over a given scope (MCP, Studio, docs, translations);
4. eventually, shared release rights.

No step has a fixed duration. The criterion is simple: does the person protect the project's invariants (documentary honesty, zero dependencies in the core, sobriety) without having to be reminded?

## Toward shared governance

BASE is today maintained by one person, under the stewardship of AI Swiss; this concentration is acknowledged and clearly named. The project is designed to open up, and its purpose is concrete: to serve as a common foundation for AI Swiss workshops and training courses, including those run in partnership with Innovaud. An online community will accompany this rollout, to ask questions and share feedback from use (a platform is being considered with Innovaud).

As contributors and co-maintainers commit for the long term, decision-making will be shared and amending the specification will go through a public discussion. No structure is built before there are people to carry it. Open licenses and the written specification guarantee reversibility and the right to fork, while active maintenance remains dependent on its contributors.

## Releases and security

- A version is released by following [`RELEASING.md`](RELEASING.md), from start to finish, from a clean state. No exceptions. There is no fixed cadence: a version comes out when a set of stable, verified changes justifies it, never on a calendar.
- Vulnerabilities are reported privately through [SECURITY.md](SECURITY.md). Security fixes take priority over everything else.

## Changes to this document

This document will change when reality changes, not before. Adding a co-maintainer, changing the stewardship, the editor of the standard or a license, or modifying the decision process goes through a visible pull request, accompanied by a `CHANGELOG` line.

---

BASE is a framework backed by [AI Swiss](https://a-i.swiss). Use cases in partnership with [Innovaud](https://innovaud.ch).
