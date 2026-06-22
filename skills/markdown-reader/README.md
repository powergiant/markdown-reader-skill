# Markdown Reader

Line-aware Markdown inspection CLI and Codex skill.

## CLI

```sh
mdread outline README.md
mdread section README.md --heading "Usage"
mdread index README.md --json
mdread anchors README.md
mdread chunks README.md --target-lines 120
```

If running from this package directory without installing the binary:

```sh
node scripts/mdread.mjs outline README.md
```

## Skill

Copy this directory to `~/.codex/skills/markdown-reader`, run `npm install` inside it, then restart Codex.
