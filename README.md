# Markdown Reader Skill

A publishable Agent/Codex skill for line-aware Markdown inspection. It bundles `mdread`, a small CLI that parses Markdown into an AST and reports headings, sections, anchors, links, tasks, tables, code blocks, math blocks, and reading chunks with source line ranges.

The skill is designed for agents that need to edit Markdown safely: inspect structure first, read the smallest relevant section, edit narrowly, then verify anchors and document shape.

## Install for development

```sh
cd skills/markdown-reader
npm install
npm test
```

## Use the CLI

```sh
node scripts/mdread.mjs outline README.md
node scripts/mdread.mjs section README.md --heading "Usage"
node scripts/mdread.mjs index README.md --json
node scripts/mdread.mjs anchors README.md
node scripts/mdread.mjs chunks README.md --target-lines 120
```

If installed or linked as an npm package, the binary name is `mdread`:

```sh
mdread outline README.md
```

## Install in Codex

Copy `skills/markdown-reader` into your Codex skills directory, usually `~/.codex/skills/markdown-reader`, install the local Node dependencies, then restart Codex.

```sh
cp -R skills/markdown-reader ~/.codex/skills/markdown-reader
cd ~/.codex/skills/markdown-reader
npm install
```

## Tooling approach

The bundled CLI uses Node.js, unified, remark, and mdast because that stack provides typed Markdown nodes with source positions. Optional companion tools such as `rg`, `mdq`, `glow`, `markdownlint-cli2`, and `pandoc` are useful in some workflows but are not required.
