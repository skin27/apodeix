# apodeix

> **Proof of concept.** Apodeix is only a prototype, made to show how philosophy can benefit from computer-aided proofs and artificial intelligence.

Checks whether the conclusions in a philosophical text follow from what the text assumes. Claude finds the arguments and translates them into Lean; only Lean decides whether a step is valid. Analogies, inductions and explanations can't be proven, so Claude weighs those, marked as its opinion. It judges reasoning, never facts.

You paste a text in a small web app that runs on your own computer. The [design](docs/design.md) says what it does and does not do. The words it uses are explained in the [glossary](GLOSSARY.md).

## Setup

You need Node 24, Docker, and access to Claude.

```
npm install
npm run lean:image   # downloads Lean (661 MB) into a Docker image, once
cp .env.example .env # then choose how to reach Claude, see below
```

For Claude, choose one:

- **The API**, the normal route: `ant auth login   # or set ANTHROPIC_API_KEY, ant CLI: https://platform.claude.com/docs/en/cli-sdks-libraries/cli/quickstart`
- **Your own Claude Code login**, for trying this on your own computer: install Claude Code, run `claude auth login`, and set `APODEIX_CLAUDE=claude-code` in `.env`. For the commands below, add `--claude-code` instead. Your plan's limits and [terms](https://code.claude.com/docs/en/legal-and-compliance) apply. The cost shown is then Claude Code's own estimate.

## Use

```
npm start
```

Then open http://localhost:3000. It only answers on this computer. Paste a text, or give the address of a web page to get its article into the text box. Some sites, such as Medium, refuse programs; then copy the whole page in your browser and paste it, and only the article is kept. Most articles are longer than the limit of 3,000 words, so keep the part you want to check. A short text takes about half a minute, an essay of 2,000 words about six minutes. A report can be copied or downloaded as a readable report, or as a formal report with the logic and Lean proofs, for example to give to an AI. Reports are saved in `reports/saved`; delete a file there to forget a text. A check stops asking Claude at the cost limit you set and shows what it found until then.

The same check without the app: `npm run check -- examples/socrates.txt`. Run it without a file name to see its options.

The text you check is sent to Anthropic. The model used, Claude Opus 5.6, requires Anthropic to keep the data for 30 days.

## Why Docker

Checking a Lean file can run code, and that code is written by a language model that has read your text. So Lean runs in a container without network or access to your files. `--unsandboxed-lean` uses the Lean on your own computer instead, for texts you trust.

## Tests

`npm test` uses the Lean on your computer (version 4.37.1, installed with elan) and never calls Claude.

`npm run accept` checks all texts in `examples/` with the real Claude and compares the results with what the [design](docs/design.md) expects. One round costs about $0.70. It takes `--rounds 3` and `--claude-code`.

The Freud text comes from *Dream Psychology*, translated by M. D. Eder, from [Project Gutenberg](https://www.gutenberg.org/ebooks/15489).
