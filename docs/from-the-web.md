---
track: start
audience: "everyone"
role: guide
next: "docs/without-the-program.md, docs/team.md, docs/limits.md"
---
# Using BASE from the web

*Version française: [docs/fr/depuis-le-web.md](fr/depuis-le-web.md)*

This page is for a person who talks with an assistant on a website, such as claude.ai or ChatGPT, and keeps a BASE folder on a computer. In the web conversation you read and propose. You write the folder afterwards, on your own machine, with the `base` program.

## What the web conversation sees

The website sees only what you give it: the files you attach and the text you paste. It cannot open a folder on your computer, and it cannot run the `base` program.

1. Attach the files the work needs: the `AGENTS.md` at the root of the folder, the `AGENTS.md` of the part you work in, and the `SKILL.md` and the tables of the way of working. For a new folder, attach `START-HERE.md` alone.
2. Paste the kernel, the fixed text that tells the assistant how a BASE folder works. On your machine, `base connect claude-web` (or `base connect chatgpt`) prints it with its length, and writes nothing.
3. Paste with it the block of [Using BASE without the program](without-the-program.md). The kernel is written for an assistant that reads the folder and has the program; the block tells it that this conversation has neither.
4. Ask your question, or ask for a change. The assistant shows the exact text it proposes. Nothing is written anywhere yet.

## Writing the change on your machine

A change enters your folder only once the program writes it, after your yes.

1. Save the text the assistant proposed under `.proposed/` at the root of your folder, named after the file it replaces: `.proposed/AGENTS.md.txt` for `AGENTS.md`.
2. In a terminal opened in the folder, run `base change --put AGENTS.md=.proposed/AGENTS.md.txt`. The program prints what the change would do, and a witness, a code that starts with `v3:`.
3. Read that print. If it shows what you want, run `base keep <witness> --put AGENTS.md=.proposed/AGENTS.md.txt` with the witness of that print: the change is then written.

An assistant with a terminal on your machine, such as Claude Code or Codex CLI, can take these steps for you: it shows you the print and runs `base keep` after your yes ([Working as a Team](team.md)).

## Why there is no tunnel

A tunnel would link a folder on your computer to an address on the web, so that a website could reach it. Anyone who has that address could then read the folder. BASE does not expose a folder to anyone whose identity was not verified. The `base` program talks to an assistant on its standard input, or listens on a loopback address of your own machine, such as `127.0.0.1`, or on a private socket, and never on another address. A reach from another machine goes through a gateway put in front of it.

## For an organization

An organization can open a shared folder to its people, each with a verified identity. Its IT team plugs that access in with the tools of the organization, at the points BASE already offers:

- **The gateway unit, `contrib/gateway/`.** It starts `base serve` read-only on a private bind, lets in only a client whose identity it verified, and forwards the calls of the assistant alone. Its [README](../contrib/gateway/README.md) names the four duties of a gateway that replaces it, for an IT team that verifies identities another way.
- **The private socket.** `base serve --http <path of a socket>` listens on a socket that only the account of the gateway can enter, so the gateway is the one way to the server.
- **The subject header.** `--subject-header <name>` names the header that carries the person the gateway verified. A request without it is refused, and nothing of the folder is read.
- **The audit record.** `--audit <file>` appends one line for each call, with that person as its `subject`. `--pin <digest>` binds the server to one state of the folder.

The server behind the gateway has neither `--write` nor `--run`: people read and propose through it, and the person who keeps the folder writes the changes with the program, after a yes.

## What has not been measured

No conversation on claude.ai or ChatGPT has been measured with BASE ([Limits](limits.md#17-web-conversations-reach-no-folder)). The limit against which `base connect` measures the kernel is a figure of the program; what each website keeps has not been checked.
