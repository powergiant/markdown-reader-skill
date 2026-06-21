---
name: markdown-reader
description: Inspect Markdown structure before reading or editing. Use for Markdown-heavy work where headings, section ranges, anchors, links, tasks, tables, code blocks, math blocks, or line-aware chunking matter.
---

# Markdown Reader

Use this skill when a task requires substantial reading, auditing, or editing of Markdown files. Prefer Markdown-aware structure commands before raw text slicing so edits stay scoped to the correct section.

## Core Workflow

1. Locate candidate files with `rg --files -g '*.md'` or repo-specific context.
2. Run `mdread outline <file>` for heading structure, or `mdread index <file>` when links, tasks, tables, code blocks, or frontmatter matter.
3. Read the smallest relevant section with `mdread section <file> --heading <text-or-slug>` before editing.
4. After changing headings or links, run `mdread anchors <file>`.
5. For long documents, use `mdread chunks <file> --target-lines 120` to choose bounded reading ranges.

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

## Tool Selection

- Use `mdread` for Markdown structure, source line ranges, section extraction, anchor checks, and chunking.
- Use `rg` for fast raw text search, especially for keywords, stale names, or repeated phrases.
- Use `mdq` only if it is installed and an ad hoc Markdown element query is faster than a `mdread` command.
- Use `glow` only for human terminal preview.
- Use `markdownlint-cli2` for linting and structural hygiene checks; do not run auto-fixing tools unless explicitly asked.
- Use `pandoc` for conversion or unusual dialect fallback, not as the first line-range parser.

## Editing Discipline

Before editing a Markdown file, identify the exact heading section and line range. Avoid broad rewrites unless the user asks for restructuring. If a document contains fenced code blocks, math blocks, or examples with fake headings, trust `mdread` over regex-only heading searches.
