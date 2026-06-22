---
name: markdown-reader
description: Inspect Markdown structure before reading or editing. Use for Markdown-heavy work where headings, section ranges, anchors, links, tasks, tables, code blocks, math blocks, or line-aware chunking matter.
---

# Markdown Reader

Use this skill when a task requires substantial reading, auditing, or editing of Markdown files. Prefer Markdown-aware structure commands whenever headings, sections, anchors, links, tasks, tables, code blocks, math blocks, or line ranges matter.

## Tool Uses

- Use `rg --files -g '*.md'` to list Markdown files when the relevant file is unknown.
- Use `rg -n '<pattern>' -g '*.md'` to find keyword occurrences across Markdown files.
- Use `mdread outline <file>` to inspect heading hierarchy and section line ranges.
- Use `mdread section <file> --heading <text-or-slug>` to extract one section by heading text, slug, or anchor.
- Use `mdread index <file>` to inventory links, tasks, tables, code blocks, math blocks, and frontmatter.
- Use `mdread anchors <file>` to check duplicate heading slugs and unresolved same-file anchor links.
- Use `mdread chunks <file> --target-lines 120` to split long Markdown into section-aware ranges.
- Use `sed`, `nl`, or raw file reads for small arbitrary line windows, exact-text confirmation, or non-Markdown context.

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
- Use `rg --files` and `rg -n` for file discovery or fast text search across many files. Use `mdread` for Markdown structure around a selected file or line.
- Use `sed`, `nl`, or raw file reads only for small arbitrary line windows, exact-text confirmation, or non-Markdown context. Do not use them to infer Markdown heading ranges, anchors, or whether a fake heading is inside code/math.
- Use `mdq` only if it is installed and an ad hoc Markdown element query is faster than a `mdread` command.
- Use `markdownlint-cli2` for linting and structural hygiene checks; do not run auto-fixing tools unless explicitly asked.
- Use `pandoc` for conversion or unusual dialect fallback, not as the first line-range parser.

## Editing Discipline

Before editing a Markdown file, identify the exact heading section and line range. Avoid broad rewrites unless the user asks for restructuring. If a document contains fenced code blocks, math blocks, or examples with fake headings, trust `mdread` over regex-only heading searches.
