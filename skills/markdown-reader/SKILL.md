---
name: markdown-reader
description: Inspect Markdown structure before reading or editing. Use for Markdown-heavy work where headings, section ranges, anchors, links, tasks, tables, code blocks, math blocks, or line-aware chunking matter.
---

# Markdown Reader

Use this skill when a task requires substantial reading, auditing, or editing of Markdown files. Prefer Markdown-aware structure commands whenever headings, sections, anchors, links, tasks, tables, code blocks, math blocks, or line ranges matter.

## Core Workflow

1. Locate candidate files from repo context or with `rg --files -g '*.md'`. Use `rg -n` for cross-file keyword searches when the relevant file or section is unknown.
2. Switch to `mdread` once a Markdown file is in scope: run `mdread outline <file>` for heading structure, or `mdread index <file>` when links, tasks, tables, code blocks, math blocks, or frontmatter matter.
3. If `rg -n` found a match line, use `mdread outline <file>` or `mdread chunks <file>` to understand the containing Markdown section before editing.
4. Read the smallest relevant section with `mdread section <file> --heading <text-or-slug>` before editing.
5. After changing headings or links, run `mdread anchors <file>`.
6. For long documents, use `mdread chunks <file> --target-lines 120` to choose bounded reading ranges.

The bundled CLI lives in `scripts/mdread.mjs` inside this skill. If `mdread` is not on `PATH`, run it as:

```sh
node ~/.codex/skills/markdown-reader/scripts/mdread.mjs outline path/to/file.md
```

If the CLI reports missing npm dependencies, run `npm install` in the skill directory.

When developing from the source repo, run it from the skill directory:

```sh
node scripts/mdread.mjs outline path/to/file.md
```

## Commands

```sh
mdread outline <file> [--json] [--max-depth N]
mdread section <file> --heading <text-or-slug> [--nth N] [--json]
mdread index <file> [--json]
mdread anchors <file> [--json]
mdread chunks <file> [--target-lines 120] [--include-content] [--json]
```

Use `--json` when feeding output into another command or when exact fields matter. Human-readable output is optimized for quick orientation.

## Tool Interaction

- Use `mdread` as the Markdown parser for selected files. Prefer it over regex or raw line slicing for heading boundaries, section ranges, anchors, links, tables, tasks, fenced code, and math.
- Use `rg --files` and `rg -n` when you need file discovery or fast text search across many files. After `rg` identifies a file or line, you can use `mdread` to interpret the Markdown structure around it.
- Use `sed`, `nl`, or raw file reads only for small arbitrary line windows, exact-text confirmation, or non-Markdown context. Do not use them to infer Markdown heading ranges, anchors, or whether a fake heading is inside code/math.
- Use `mdq` only if it is installed and an ad hoc Markdown element query is faster than a `mdread` command.
- Use `markdownlint-cli2` for linting and structural hygiene checks; do not run auto-fixing tools unless explicitly asked.
- Use `pandoc` for conversion or unusual dialect fallback, not as the first line-range parser.

## Editing Discipline

Before editing a Markdown file, identify the exact heading section and line range. Avoid broad rewrites unless the user asks for restructuring. If a document contains fenced code blocks, math blocks, or examples with fake headings, trust `mdread` over regex-only heading searches.
