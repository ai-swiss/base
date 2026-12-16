---
track: start
audience: "practitioners, educators, team leads, researchers"
role: guide
next: "docs/discovery.md, docs/overview.md, docs/foundations.md"
---
# Human-AI Co-Thinking: Framework and Principles

*Version française: [docs/fr/co-pensee.md](fr/co-pensee.md)*

*Many regulatory and ethical frameworks govern AI use (data protection laws, institutional guidelines, professional codes of conduct). Human-AI co-thinking does not replace them: it gives operational principles, drawn from the scientific fields cited below, to work rigorously within them, keeping human agency at the center.*

## 1. What human-AI co-thinking is

**Human-AI co-thinking** is a framework of principles for human-AI communication and collaboration, developed by AI Swiss. It draws on information theory, cybernetics, computer science, and the cognitive sciences, the fields that study reliable communication and joint reasoning between entities with asymmetric cognitive profiles. The word science on this page belongs to those fields; the framework is a set of principles built on them.

A prompting trick or a mechanical delegation loop (`input -> processing -> output`) gives only a partial picture of it. Co-thinking shifts from communicating *through* AI, consulted as an oracle, to communicating *with* AI, engaged as a non-human thinking partner: **AI enters the human's loop**, and the person no longer only validates at the end of an automated pipeline.

The need for co-thinking follows from a foundational engineering reality: **reliability is built**, and building it requires error detection (verification) and correction. Generative AI inverts classical computing: where traditional software gave guaranteed accuracy at the cost of rigid programming, language models offer near-free generation of plausible text at the cost of reliability. Every AI output is therefore a **hypothesis to be tested**, never a conclusion to be accepted. Accepting unchecked claims compounds into **verification debt**, an epistemic liability of untested assumptions that collapses when work confronts scrutiny or reality. Because models and vendor interfaces change every few months, durable AI literacy in schools, universities, and organizations cannot rest on transient model habits or prompt recipes: it rests on the science of human-AI interaction and on structuring information so claims remain verifiable.

### Three verification regimes, and why humans remain indispensable

Reliability in human-AI work is **systemic**: it depends on the whole arrangement around the model. Verification divides into three distinct regimes:

1. **Formal and deterministic verification (machine-guaranteed):** mathematics, code execution, schema rules, range completeness, exact diffs, and capability checks, where dedicated algorithms provide strict guarantees.
2. **Protocol and structural scaffolding:** explicit step-by-step ways of working, scoped standing rules, source citations, and abstention conditions that bound drift across multi-step work without claiming mathematical certainty over natural language.
3. **Intentional, embodied, and reality verification (exclusively human):** personal voice, lived empathy, moral intuition, alignment with unstated intent, and causal testing against physical, social, and institutional reality. Because a language model learns statistical patterns over text without embodied experience or access to a person's mind, only the human can perform this verification.

Yet being indispensable does not make humans naturally reliable verifiers (Bainbridge, 1983; Parasuraman & Manzey, 2010). Automating routine generation leaves the human to catch subtle exceptions while attentional reallocation induces *automation complacency* and *automation bias*, even among experienced practitioners: fluent prose triggers unwarranted trust (**the appearance trap**), effortless answers suppress critical scrutiny (**the ease trap**), and vendor marketing invites deference (**the hype trap**). Human-AI co-thinking counters those vulnerabilities through **structured epistemic friction** and explicit method.

## 2. Four scientific foundations

Human-AI co-thinking specializes universal laws of collaboration and cognition across four foundations:

| Foundation | Core question | Underlying scientific laws |
| --- | --- | --- |
| **1. Deciding** | *When should we use AI, and when abstain?* | Personal identity (voice, vision, values), embodied humanity (empathy, moral judgment), learning goals, and net risk/cost/alternative balance cannot be outsourced. |
| **2. Compensating** | *How do we offset AI's structural limits?* | Prompting and alignment training methods (for example Constitutional AI, Bai et al., 2022) shape probabilities. The position of this framework is that they do not guarantee compliance on every turn, while human monitors remain vulnerable to automation complacency and bias (Bainbridge, 1983; Parasuraman & Manzey, 2010). Reliable work therefore pairs **structured human judgment** with **dedicated deterministic tools**. |
| **3. Collaborating** | *What makes joint reasoning across distinct cognitions reliable?* | **Information theory** (Shannon, 1948: reliable transmission over a noisy channel requires encoding and error correction; by analogy, an intent that is never put into words cannot reach the other party); **Conversational grounding** (Clark & Brennan, 1991: joint action requires coordinating both *content* and *process* by actively maintaining *common ground* across asymmetric partners and media constraints, or *collaborative empathy*); **Cybernetics & requisite variety** (Wiener, 1948; Ashby, 1956: open-loop processes drift without error-correcting feedback, and a regulator's variety must match the variety of task states and disturbances it governs); **Goal specification** (Locke & Latham, 1990: performance rises with specific, explicit objectives and constraints, and degrades under vague ones). |
| **4. Growing** | *How do we preserve human learning and intuition?* | **Producing and learning are distinct processes.** Effortful generation, struggle, and error correction build durable mastery and transfer (*desirable difficulties*, Bjork & Bjork, 2011), whereas uncalibrated cognitive offloading weakens internal retention, inflates illusions of unaided knowledge, and induces skill decay (Risko & Gilbert, 2016). Co-thinking separates *production mode* from *learning mode*, and extends beyond solitary dyads (*one human, one AI*) to **multi-entity co-thinking** where AI can structure human-to-human collaboration without replacing social judgment, supporting co-agency (OECD, 2019). |

Across all four foundations, **responsibility is shared among three actors**:
- **The person or practitioner** applies the foundations day to day: deciding when to abstain, verifying claims against reality, structuring dialogue, and preserving effort where mastery matters.
- **The educator, trainer, or team lead** acts as the **architect of learning and working conditions**: modeling critical verification and calibrating progressive scaffolding (from conceptual preparation without AI, through constrained behavioral frames, to autonomous metacognitive practice) so AI supports inquiry without short-circuiting human effort.
- **The tool designer** builds systems that **serve the four foundations**: making data and model boundaries visible, pairing probabilistic models with deterministic checks and natural human checkpoints, and separating production shortcuts from learning scaffolding, without aiming at frictionless engagement.

## 3. The 14 principles of human-AI co-thinking

These 14 operational principles are organized into five categories: bearing your responsibility, knowing your reliability constraints, knowing how to interact, avoiding common traps, and prioritizing method over tools.

### I. Bear your responsibility

1. **Be yourself where it counts.** Tasks that require your unique personal identity (your voice, style, vision, or values, such as strategic vision, teaching philosophy, therapeutic approach, or architectural signature) must be driven by you. *Ask yourself: Does this task require what makes me uniquely me?*
2. **Be human where it counts.** Tasks that require universal embodied human experience (empathy, lived understanding, moral intuition, such as conflict mediation, sensitive counseling, or ethical evaluation) must be driven by a human. *Ask yourself: Can this really be done without knowing what it feels like to experience the world as a human?*
3. **Use AI efficiently.** Once you decide to use AI, structure your requests, verify outputs, and avoid using AI for tasks it cannot perform reliably, minimizing wasted iterations and vague back-and-forth. *Ask yourself: Am I using AI in a focused, productive way, or wasting time and resources?*
4. **Verify against reality.** Language models simulate, predict, and hypothesize, without a grounded causal loop in the physical, social, or institutional world. Only humans can perform real-world tests that turn a plausible prediction into a confirmed fact.
5. **Evaluate risks, costs, and alternatives.** Generative AI is not always the right choice. Before each use, weigh **risks** (confidentiality, bias, intellectual property, authenticity, data sovereignty, regulatory compliance), **costs** (energy, money, prompting and verification time, quality trade-offs, cognitive dependency), and **alternatives** (deterministic algorithms, specialized tools, checklists and processes, or human expertise alone; see [Kernel and Shaping](kernel-and-shaping.md) and [Trust Guide](trust.md)). *Ask yourself: Does generative AI offer a net benefit here, or would another approach serve better?*

### II. Know your reliability constraints

6. **Be mindful of inherent task complexity.** Tasks that require scanning multiple documents, holding intermediate state, or following multi-step dependencies cannot be "guessed" reliably in a single pass. AI or not, inherent computational complexity requires proportional steps, structure, and working memory.
7. **Turn to dedicated algorithms for guarantees.** Language models fundamentally cannot provide strict guarantees. For exactness, turn to deterministic verifiers, calculators, search engines, compilers, checked decision tables (`Table:`), and typed tools (`Tool:`) ([Overview: Mechanism, Harness, or Instruction](overview.md#mechanism-harness-or-instruction)).

### III. Know how to interact

8. **Treat human-AI communication as an essential complex skill.** The "perfect single prompt" is a myth. Sustained, adaptive multi-step communication matters: calibrating check frequency to risk and developing a sixth sense for cognitive dissonances where non-human pattern completion diverges from human understanding.
9. **Provide the knowledge that matters most.** Do not let AI fill its context window through vague heuristics and shallow guesses. Structure your knowledge at the right grain (extracted requirements, recorded decisions, concise rules, addressable `#headings`) so what matters stays coherent and findable months later.
10. **Shape how AI works.** Do not accept default personas or opaque default workflows. Specify explicitly *what* steps to follow, *when* to ask or abstain, and *which* sources and tools to use (`AGENTS.md`, `SKILL.md`, proposition and decision sheets; see [Kernel and Shaping](kernel-and-shaping.md)).

### IV. Avoid the common traps

11. **Don't fall for the ease trap.** Asking AI is effortless; obtaining reliable, defensible work requires upfront specification, productive epistemic friction, and ownership of the process rather than unverified "vibe working".
12. **Don't fall for the appearance trap.** AI outputs look polished and assured by construction. Surface fluency never implies factual accuracy, valid citations, or sound reasoning.
13. **Don't fall for the hype trap.** Decode vendor claims from first principles of probabilistic sequence completion ([Limits](limits.md), [Evidence Record](evidence.md)):
    - *"Our model doesn't hallucinate"*: hallucination is intrinsic to probabilistic completion; verification is always required.
    - *"Our model is trained on your data"*: fine-tuning or retrieval may reduce some errors, never eliminate hallucination.
    - *"Our model is fully secure"*: indirect prompt injection is intrinsic when instructions and untrusted text share one context; security boundaries outside the model are always required.

### V. Method over tools

14. **Don't let the tool dictate the process.** Most AI products are not designed to help you uphold Principles 1 to 13, optimizing instead for frictionless engagement. Actively resist tool-led interaction patterns: put your method first, use tools that serve your method, and design tools that raise the bar.

## 4. How BASE 2.0 serves human-AI co-thinking

BASE 2.0 was built directly from Principle 14: giving individuals, educators, teams, and institutions an open, plain-text substrate where **human method governs the tools** ([BASE Manifesto](../MANIFESTO.md), [Scientific Foundations](foundations.md)):

- **Method owned in plain text (Principles 9, 10, 14):** your parts (`AGENTS.md`), ways of working (`SKILL.md`), standing rules, checked tables, and decision records live in ordinary UTF-8 Markdown files under Git, portable across assistants and vendors.
- **Dedicated algorithms outside the model and harness (Principles 6, 7, 13):** as soon as an assistant has a terminal or MCP connection, `dist/base.mjs` computes folder validity (`check`), exact rule delivery and token-budgeted task bundles (`at --pack`), gap-free and overlap-free decision tables (`Table:`), change-impact previews (`change`, `change --from`), cryptographic preview witnesses, and ungranted side-effect blocks (`Effect:`) deterministically.
- **Productive epistemic friction and human agency (Principles 1 to 5, 8, 11, 12):** operational kernels and the shaping guide that ships with the program (`base -C <guide> find <words>`) keep AI in the human's loop through one-question-at-a-time dialogue, explicit abstention when nothing fits, local proposition and decision sheets for multi-option choices, and in BASE Studio an optional **Co-thinker** drawer (`contrib/studio-cothinker/`) with no write access that can only read and propose diffs for human review.

## 5. References

- Ashby, W. R. (1956). *An Introduction to Cybernetics*. Chapman & Hall.
- Bai, Y., Kadavath, S., Kundu, S., et al. (2022). Constitutional AI: Harmlessness from AI feedback. *arXiv:2212.08073*.
- Bainbridge, L. (1983). Ironies of automation. *Automatica*, 19(6), 775-779.
- Bjork, E. L., & Bjork, R. A. (2011). Making things hard on yourself, but in a good way: Creating desirable difficulties to enhance learning. In M. A. Gernsbacher et al. (Eds.), *Psychology and the Real World* (pp. 56-64). Worth Publishers.
- Clark, H. H., & Brennan, S. E. (1991). Grounding in communication. In L. B. Resnick, J. M. Levine, & S. D. Teasley (Eds.), *Perspectives on Socially Shared Cognition* (pp. 127-149). American Psychological Association.
- Locke, E. A., & Latham, G. P. (1990). *A Theory of Goal Setting and Task Performance*. Prentice Hall.
- OECD. (2019). *OECD Future of Education and Skills 2030: OECD Learning Compass 2030*. OECD Publishing.
- Parasuraman, R., & Manzey, D. H. (2010). Complacency and bias in human use of automation: An attentional integration. *Human Factors*, 52(3), 381-410.
- Risko, E. F., & Gilbert, S. J. (2016). Cognitive offloading. *Trends in Cognitive Sciences*, 20(9), 676-688.
- Shannon, C. E. (1948). A mathematical theory of communication. *Bell System Technical Journal*, 27(3), 379-423; 27(4), 623-656.
- Wiener, N. (1948). *Cybernetics: Or Control and Communication in the Animal and the Machine*. MIT Press / John Wiley & Sons.

Next: [10-Minute Discovery](discovery.md) · [Overview and Rationale](overview.md) · [Scientific Foundations](foundations.md)
