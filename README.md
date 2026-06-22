# Markdown Reader Skill

A publishable Agent/Codex skill for line-aware Markdown inspection. It bundles `mdread`, a small CLI that parses Markdown into an AST and reports headings, sections, anchors, links, tasks, tables, code blocks, math blocks, and reading chunks with source line ranges.

The skill is designed for agents that need to edit Markdown safely: inspect structure first, read the smallest relevant section, edit narrowly, then verify anchors and document shape.

## Motivation

Markdown looks easy to edit because it is plain text, but safe edits usually depend on structure that plain text tools do not understand. A change near the top of a document shifts every later line number, so a line window captured with `sed` or `nl` can become stale after one revision. A search result from `rg` can find the right words, but it does not say where the containing section starts or ends. If an agent edits by remembered line numbers or regex-only heading matches, it can accidentally change the wrong section after nearby content moves.

Markdown also has syntax that deliberately contains Markdown-looking text. A fenced code block, math block, HTML snippet, or example can include `# Heading` without creating a real heading. Duplicate headings can generate different anchors from the visible text. Renaming or moving a heading can break same-file links even when the visible prose still reads correctly. These are structural questions, not just text-search questions.

Standard tools are still valuable: `rg` is the right way to find candidate files and phrases quickly, and `sed`, `nl`, or raw reads are fine for small confirmation windows. `mdread` covers the part those tools cannot: parsing Markdown into headings, section ranges, generated anchors, links, tasks, tables, code blocks, math blocks, frontmatter, and section-aware chunks. The goal is to make edits against the current document structure instead of against stale line numbers or fragile regex assumptions.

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
