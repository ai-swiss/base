# BASE Manifesto

> This is a translation. The [French version](MANIFESTO.fr.md) is authoritative. Also available: [Deutsch](MANIFESTO.de.md) · [Italiano](MANIFESTO.it.md).
<!-- fr-synced: 4e293c9c00cc18a4b89fd3c0b97e2cc202cb274d -->

**Owning the structure of your expertise, in the age of AI.**

---

> "Transparency is the precondition for responsibility when the consequences are real. An organization must be able to see, in plain language and in one place, what its AI-assisted ways of working are instructed to do."
>
> Charles-Édouard Bardyn, AI Swiss

Generative AI changes a great deal. Yet it still does not know what you know. A model masters countless domains, but it knows neither your clients nor the history of your files. It is unaware of your constraints, and nothing tells it what risk you accept or how you make the call. A raw model keeps no memory from one session to the next; and when an assistant offers built-in memory, it retains what the tool selects, whereas a written method preserves what you have chosen to designate and review. The language that drives it is underspecified, which gives it flexibility and makes it fragile. With no written instructions, it improvises. Once those instructions are scattered across several interfaces, nobody can maintain them any more.

SaaS platforms have trained a reflex: lock this collaboration inside closed spaces. Each agent is configured there by hand. Instructions and permissions are spread over several screens, and it is up to you to remember which agent to pick. Drafts pile up without anyone knowing what guided them. You can no longer say what was verified or what can be reused. Which part remains under human responsibility becomes unclear. In the end, AI adds to the mental load of the people who use it.

BASE takes the opposite path.

The tipping point is simple. Text keeps getting cheaper to produce. Checking it still takes time and attention. In most lines of work, no external tool does that check for you, the way a compiler does for code. A person has to spot the errors and correct them. That person also has to judge whether the response serves their intent, with a level of scrutiny proportionate to the risk they accept. The rest of this manifesto follows from that observation: people must remain **able to verify** over time, without being overwhelmed.

## What we hold to be true

1. **The durable value lies in the structure of your expertise.** Models and platforms change fast. The files where you describe your methods and record your decisions must belong to you.
2. **Text is authoritative.** Everything is written in Markdown. Any editor can read these files, and Git tracks their history. No proprietary database stands in the way of taking them with you or auditing them.
3. **Verification costs more than generation.** Every AI output remains a hypothesis until a person has checked it. A good structure makes that check lighter. A structure that makes it heavier is badly designed.
4. **A guarantee is only real if it is enforced.** An instruction is a text, and only a cooperative model follows it. A mechanism is enforced by the deterministic program (on the command line, as an MCP server or in BASE Studio). BASE keeps the two apart and documents the boundary between them.
5. **The important decision stays human and visible.** Explicit preview witnesses and capability grants, backed by the approval gates of the harness or server, leave people in charge. Versioned records keep the memory of what was done.
6. **Sovereignty is proven in the details.** BASE's local core does not call any remote service by itself. The only exceptions are the explicit Git package calls `check --behind` and a `fetch` edit, which query a declared remote. Data can nevertheless leave through an AI tool or an optional module you connect; BASE does not filter egress to a model or an API and governs only the calls that go through it (effect grants, module secret scrubbing). Complementary to data sovereignty without ever replacing it, cognitive sovereignty rests on a concrete fact: your reference files belong to you. They stay readable and portable, and you can switch tools without losing them. This sovereignty plays out **around the models**, in the freedom to organize your thinking and to work with them your own way.
7. **What matters must stay visible.** You should never have to dig to reach what is essential. BASE shows first what needs verifying or deciding. It points to the next step, and help is one word away. Each buried item weakens verification a little.

## What we do not promise

BASE does not make AI infallible. It does not replace security tooling (IAM, DLP) or legal archiving, and a large organization keeps its own governance. BASE works with the model and interface you choose, whoever the provider. It does not claim that everything should be automated. Nor does it credit AI with guaranteed intent or understanding. Each limit is set out on the [limits page](docs/limits.md).

BASE promises little and relies on a **demanding method**. That method structures the collaboration between people and AI so that the work can be checked and can last. BASE's strength comes from this structure and its safeguards. You work in iterations and bring the model back on course when it drifts. It has to explain what it is doing. A person stays present at the points that matter and validates according to the accepted risk.

To keep that verification light without depending on the internals of an AI harness, BASE moves everything that can be computed exactly out of the model. As soon as a harness can work with text and run a command in a terminal or call an MCP server, it exposes a computer on which a deterministic reference machine computes delivered rules, checked tables, lookup, change previews, and effect checks outside its internal mechanics. Human attention can then stay on meaning and on the choices that commit you, while obedience to prose still rests with the model and asking the person before writing or acting belongs to the harness or the server's permissions. Wherever those mechanics could be tested without tying the format to a vendor, BASE 2.0 proceeded by hypotheses and measurements until gains levelled off on its test corpora ([evidence record](docs/evidence.md#5-reference-measurements-private-archive)), leaving the ground open for anyone to measure and carry this approach further across other harnesses and models.

## Why it matters, at every scale

The same principles serve a freelancer and, at larger scale, a team or a whole public administration. Progress comes from **structuring the relationship** with AI. Judgment stays with people. You write down what the system must know and set bounds on what it may do. The decisions that commit you stay visible. You can then move forward with AI **without depending on a single platform**. The structure of your work follows you from one tool to the next.

In a multilingual country, language matters too. Business content is written in the language of your choice. The structural keywords exist in English, French, German and Italian, and a folder gives the same facts in each, which keeps it portable; a few words of the format have one form only, in English. The framework's documentation is maintained in French and English. Its translations form a commons that anyone can enrich.

---

BASE is an open commons, stewarded by [AI Swiss](https://a-i.swiss). The code is licensed under Apache-2.0, the documentation and resources under CC BY 4.0. You are free to adapt it and take it wherever you like.

*Write down what matters and how you work: your structure belongs to you, and the decisions that commit you go through a person.*
