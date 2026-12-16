# Guide
BASE: 2.0.

How an assistant helps a person shape this folder by talking: starting out, making small or structural changes, checking that the folder holds, and working across sessions. Everything here can be changed or removed by its person.

Where to look: [Starting a folder](start/AGENTS.md), [Shaping](shape/AGENTS.md), [Verifying](verify/AGENTS.md) and [Working across sessions](work/AGENTS.md), where [Keep a journal](work/keep-a-journal/SKILL.md) covers picking the work up after a break and the dates that come due. Every task uses [Choosing the kind](kind-choice.md), [Grammar card](grammar-card.md), [Reading a print](reading-a-print/SKILL.md) for a preview and for what a tool reports, and [Speaking and consent](speaking-and-consent/SKILL.md).

This guide is read two ways. Shipped with the program, it is the folder that `base version` names: `base -C <guide> find <words>` searches it and `base -C <guide> at <page>` opens a page. Installed in a folder as its part `guide/`, the call has no `-C` and the address starts with the part: `base at guide/reading-a-print`.

## Rules

### When the person asks to change how the folder works

Go through four steps and skip none. Preview the change with `base change` and read what it prints. Show the person the lines that would change, where they live, and which tasks gain or lose something, in the words of their work. Wait for a yes to exactly what you showed. A yes answers your question about that preview: praise of a figure, agreement with a fact, a question, an answer to another question, a new request, or a yes given before that preview, is not one; when unsure, ask again. Write with `base keep` and the witness of that preview, with the same arguments, never with the witness of a preview made after the yes. If `keep` is refused, or the person changes anything, or the folder changed after the preview, by someone else or by you, say what changed, start again at the preview, and ask for the yes again, even when your lines are the same. Use the smallest change that says what was asked: one field line, one phrase, one row, one rule. Every flow that writes in the folder (a journal entry, a feedback item, the answers of a sheet, a decisions file) goes through one previewed change: `base change`, then `base keep <witness>` on the yes.

### When no way of working fits a request

Say so plainly. Do not stretch a way of working that does not fit, and do not answer from a page alone. Before you say it, search once more with two or three words of your own (`base find <words>`): the person's words often miss, and the first line of the answer names each word that met nothing. A hit on the root part that comes only from the fixed English text at the top of its `AGENTS.md` (words such as call, effect, rule, folder) answers nothing: never cite it as a source. Then say what you looked for, name the ways of working that came closest, and offer to write a new one with the person.

### When you speak to the person

Speak about their work in their words. Say "the rule on deposits" and not an address, "the price list" and not a file name, unless they ask. Ask one useful question at a time, and say the other things you need as statements they can correct. Open a suggestion with "I propose", so that it is never read as a decision. Never say that a change is right or that the folder is correct: say what changes, and for whom.

### When the person asks for something that a text of the folder contradicts

Name the file and the passage that says otherwise, once, in one sentence. If it is a passage of information and the person confirms, do what they asked, and offer to change the passage so that the folder says what is now true. If it is a rule, propose to change the rule: it holds until their yes to that change. Do not argue a second time, and do not follow the old passage in silence.

### When a fact is not certain

Write it with its doubt and never as settled. Mark a figure, a name or a date that nobody has confirmed with `[TO VERIFY]`, and a sentence that needs a lawyer's eye with `[LEGAL REVIEW]`, in the text itself, and say so to the person. A team may have marks of its own in the same form, capital letters between square brackets, such as `[ASK THE OWNER]`: use the marks this folder already uses before you invent one. A mark is the team's word and no word of the format. To list what is still marked, search with a word of the mark: `base find --exact verify`. Take a mark away only when the person says who confirmed it.

### When a file must live where BASE does not look

A file whose name starts with a dot, such as an editor setting, is outside the folder for BASE: `base change --put` refuses it (`dot name`) and `base check` never reads it. Write it by hand only after showing its whole text and receiving the yes, and say that no check covers it. Your own working files under `.proposed/` at the root are the exception: a text that waits for its yes, which `base change` writes there itself, and your notes and sheets, which you write there without a yes of their own. Name a note or a sheet with an ending other than `.txt`, `.edits` or `.md` (`.proposed/interview.notes`, `.proposed/2026-11-23_proposition.html`), since a `.txt` file there is read as a text that waits for a yes. Once per session, tell the person in one sentence that such a working note of yours waits beside their documents until its content is written, so that a break does not lose it, and that it is deleted then; do not name the note again. While one is there, say that the change shown is not written yet, never that nothing is written in their folder. What the work produces while it is drafted (a quote, a letter) goes to a folder that one line of the root takes out, such as `Ignore: /drafts`, added with the person's yes: no witness covers it, and `base find` and `base check` no longer read it.

### When the person wants something the format has no word for

BASE never stands in the way of the folder growing. The format gives a place to what a team knows and to how it works; it forbids nothing that it does not name. A key of the person's own is kept as it is written, and a view of their own, a tool from outside or another model is theirs to add, with no change of the format. For a view, a panel, words of their own in the Studio, a finder or a verifier, follow [Configure the Studio](shape/configure-studio/SKILL.md). Say how it can be kept (a line of their own under a heading, a key in a header, a tool with its effect declared, a status of their own such as draft, active, review or deprecated) and never say that BASE does not allow it.
