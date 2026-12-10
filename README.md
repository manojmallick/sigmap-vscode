<div align="center">

# SigMap — VS Code Extension

### Zero-dependency AI context engine for VS Code, Cursor, and VSCodium

[![VS Marketplace](https://img.shields.io/visual-studio-marketplace/v/manojmallick.sigmap?color=7c6af7&label=VS%20Marketplace&logo=visual-studio-code)](https://marketplace.visualstudio.com/items?itemName=manojmallick.sigmap)
[![Open VSX](https://img.shields.io/open-vsx/v/manojmallick/sigmap?color=a251e3&label=Open%20VSX&logo=vscodium)](https://open-vsx.org/extension/manojmallick/sigmap)
[![Installs](https://img.shields.io/visual-studio-marketplace/i/manojmallick.sigmap?color=blue&logo=visual-studio-code)](https://marketplace.visualstudio.com/items?itemName=manojmallick.sigmap)
[![Rating](https://img.shields.io/visual-studio-marketplace/r/manojmallick.sigmap?color=brightgreen)](https://marketplace.visualstudio.com/items?itemName=manojmallick.sigmap)
[![Release](https://img.shields.io/github/v/release/manojmallick/sigmap-vscode?color=7c6af7&label=release)](https://github.com/manojmallick/sigmap-vscode/releases)
[![License: MIT](https://img.shields.io/badge/license-MIT-green)](LICENSE)
[![Node ≥18](https://img.shields.io/badge/node-%E2%89%A518-brightgreen?logo=node.js)](https://nodejs.org)

**80.4% retrieval hit@5 · 95.3% average token reduction · 38 languages · Zero npm deps**

</div>

---

## What is SigMap?

SigMap extracts a compact **signature map** of your entire codebase — function names, class hierarchies, exported types, interfaces — and writes it to `.github/copilot-instructions.md` automatically.

Every AI coding assistant (GitHub Copilot, Claude, Cursor, Windsurf, Gemini, Codex) reads that file as its **first-message context**. Without it, the AI starts knowing nothing about your project. With SigMap, it starts with everything.

```
Before SigMap: "I don't know your codebase — can you share some files?"
After SigMap:  "I can see your AuthService, UserRepository, 47 API routes…"
```

**The 21-repository benchmark averages 95.3% fewer tokens while keeping compact, queryable code signatures across 38 languages.**

---

## What's new in v5.0

- **SigMap Workbench** — Ask, Changes, Explore, Health, and Verify sections in one panel
- **Diff review** — review the working tree (staged, unstaged, and untracked files), staged files only, or a branch against a chosen base
- **Architecture explorer** — browse module summaries and key files from the SigMap architecture map
- **Workspace health** — review doctor checks, health score, and CLI version; regenerate or open context and copy the MCP command
- **Editor actions** — ask about a selection, explain a file, inspect impact, and verify Markdown plans or answers
- **Multi-root workspaces** — select the project root used by each Workbench operation
- Requires SigMap CLI v8.90.0 or later for the complete Workbench

---

## Features

### SigMap Workbench

Open **SigMap: Open Workbench** to query code, review changes, browse the architecture map, inspect workspace health, and verify a plan or AI answer. Choose the active project root in multi-root workspaces. Verification findings appear in the Workbench and the VS Code Problems panel, with diagnostics placed on the cited line in the plan or answer.

Ask ranks indexed signatures and paths; include a code symbol or file name to surface the matching signature preview.

The editor context menu also includes **Ask About Selection**, **Explain Current File**, **Show File Impact**, **Verify Plan**, and **Verify AI Answer**.

### Live health grade in the status bar

| Grade | Status bar | Meaning |
|:---:|---|---|
| **A** | `sm: ✔ A 2h ago` | Fresh — AI has full context |
| **B** | `sm: ℹ B 6h ago` | Good |
| **C** | `sm: ⚠ C 1d ago` | Stale — regenerate soon |
| **D** | `sm: ✖ D 3d ago` | Very stale — regenerate now |

Click the status bar item for **instant regeneration**.

### Other features

- **Auto-regeneration** — checks on startup and every 60 seconds
- **Stale notifications** — pop-up with one-click Regenerate after 24 h
- **Secret scanning** — AWS keys, tokens, DB strings auto-redacted before writing
- **MCP server** — SigMap MCP tools exposed over stdio JSON-RPC for Claude / Cursor / Copilot
- **One-command context** — `SigMap: Regenerate Context` from the Command Palette

---

## Installation

### VS Code Marketplace (recommended)

Search **"SigMap"** in the Extensions panel, or:

```
ext install manojmallick.sigmap
```

### Open VSX (VSCodium / Gitpod / Windsurf)

[open-vsx.org/extension/manojmallick/sigmap](https://open-vsx.org/extension/manojmallick/sigmap)

### Manual (.vsix)

Download `sigmap-X.Y.Z.vsix` from [Releases](https://github.com/manojmallick/sigmap-vscode/releases), then:

```
Extensions: Install from VSIX…
```

---

## Quick start

```bash
# 1. Install the CLI
npm install -g sigmap

# 2. In VS Code: Ctrl+Shift+P → SigMap: Regenerate Context
# Or run directly:
npx sigmap
```

Then use the full workflow:

```bash
sigmap ask "where is auth handled?"   # query-focused context
sigmap validate                        # check coverage
sigmap judge                           # score answer groundedness
sigmap --watch                         # auto-regenerate on save
```

---

## Requirements

| Requirement | Details |
|---|---|
| **VS Code** | 1.85.0 or higher |
| **Node.js** | 18 or higher |
| **SigMap CLI** | `npm install -g sigmap` · `npm install sigmap` · `npx sigmap` · or standalone binary |

---

## Language support

TypeScript · JavaScript · Python · Go · Rust · Java · C# · C/C++ · Ruby · PHP · Swift · Dart · Kotlin · Scala · Vue · Svelte · CSS/SCSS · GraphQL · SQL · Terraform · Protobuf · Markdown · TOML · XML · Properties · Dockerfile · and more.

---

## Commands

| Command | Description |
|---|---|
| SigMap: Regenerate Context | Run SigMap in the workspace |
| SigMap: Open Context File | Open the generated context file |
| SigMap: Open Workbench | Open Ask, Changes, Explore, Health, and Verify |
| SigMap: Ask About Selection | Rank files related to selected code |
| SigMap: Explain Current File | Explain the active file using the index |
| SigMap: Show File Impact | Show files affected by changing the active file |
| SigMap: Verify Plan / Verify AI Answer | Check a Markdown file against the indexed project |

### CLI reference

The Workbench uses the machine-readable doctor, health, query, review-pr, wiki, verify-plan, and verify commands from SigMap CLI v8.90.0 or later. In **Changes**, choose **Working tree** to include staged, unstaged, and non-ignored untracked files; **Staged only** reviews the index; **Branch vs base** reviews committed changes against the selected ref.

```bash
sigmap                    # generate once
sigmap ask "<query>"      # ranked context for a specific task
sigmap validate           # check coverage health
sigmap judge              # groundedness score for an AI answer
sigmap --watch            # auto-regenerate on file changes
sigmap --health           # 0–100 health score
sigmap --mcp              # start MCP server (22 tools by default)
sigmap --diff             # context for changed files only
```

---

## MCP server

Works with Claude Code, Cursor, and Copilot agent mode via the SigMap MCP server (registered with one click by this extension). The core exposes 22 tools by default; the exact set follows the installed CLI profile. Key tools:

| Tool | Description |
|---|---|
| `read_context` | Full or per-module signature map |
| `search_signatures` | Keyword search across all signatures |
| `get_map` | Import graph, class hierarchy, or route table |
| `query_context` | Graph-boosted ranked file retrieval |
| `create_checkpoint` | Session checkpoint with git state |
| `get_routing` | Model routing hints (fast/balanced/powerful) |
| `explain_file` | Signatures, imports, and callers for a file |
| `list_modules` | All modules sorted by token count |
| `get_impact` | Blast-radius BFS for a changed file |

…plus 11 more (`squeeze_output`, `get_method_impact`, memory/session tools, …) — see the [docs](https://manojmallick.github.io/sigmap/) for the full list.

---

## Development and tests

```bash
npm test             # Jest, runs the tests in test/
npm run test:watch   # re-run on change
```

## Benchmark

| Metric | Value |
|---|---:|
| Retrieval hit@5 | **80.4%** (105 tasks / 18 repos) |
| Honest grep-agent baseline | 45.6% → **92.8%** (2.04× lift) |
| Overall token reduction | **95.3%** (average across 21 repos) |
| Prompt reduction | **44.4%** (2.84 → 1.58 prompts/task) |
| Task success proxy | **61.9%** |
| Languages | **38** |

Benchmark ID: `sigmap-v8.90-main` · Date: 2026-12-09

---

## Token reduction by repo

| Repo | Language | Reduction |
|---|---|---:|
| express | JavaScript | **98.7%** |
| flask | Python | **96.0%** |
| gin | Go | **96.7%** |
| spring-petclinic | Java | **99.2%** |
| rails | Ruby | **99.5%** |
| rust-analyzer | Rust | **99.8%** |
| abseil-cpp | C++ | **99.7%** |
| laravel | PHP | **99.6%** |
| vue-core | Vue | **97.8%** |

---

## Settings

| Setting | Default | Description |
|---|---|---|
| `sigmap.scriptPath` | `""` | Absolute path to `gen-context.js`. Leave empty to auto-detect. |
| sigmap.reviewBaseRef | Empty | Optional Git base ref used by Changes in Branch vs base mode. Empty uses the CLI default. |

---

## Troubleshooting

**Status bar shows `sm: no context`**  
→ Run `SigMap: Regenerate Context`. Check Node 18+: `node --version`

**"command not found"**  
→ `npm install -g sigmap` or set `sigmap.scriptPath` in settings

**Copilot not using the context**  
→ File must be at `.github/copilot-instructions.md` in the workspace root

**Want to exclude files?**  
→ Create `.contextignore` (gitignore syntax) in your project root

---

## AI tool integration

| Tool | How |
|---|---|
| **GitHub Copilot** | Reads `.github/copilot-instructions.md` automatically |
| **Claude / Claude Code** | Add `"outputs": ["claude"]` to config → writes `CLAUDE.md` |
| **Cursor** | Add `"outputs": ["cursor"]` → writes `.cursorrules` |
| **Windsurf** | Add `"outputs": ["windsurf"]` → writes `.windsurfrules` |
| **MCP (Claude/Cursor/Copilot)** | `sigmap --mcp` — 22 tools by default over stdio JSON-RPC (one-click registration via this extension) |

---

## Links

| | |
|---|---|
| 📖 Docs | [manojmallick.github.io/sigmap](https://manojmallick.github.io/sigmap/) |
| 🔌 JetBrains plugin | [github.com/manojmallick/sigmap-jetbrains](https://github.com/manojmallick/sigmap-jetbrains) |
| 🖥 CLI / core | [github.com/manojmallick/sigmap](https://github.com/manojmallick/sigmap) |
| 📦 npm | [npmjs.com/package/sigmap](https://www.npmjs.com/package/sigmap) |
| 🟣 Open VSX | [open-vsx.org/extension/manojmallick/sigmap](https://open-vsx.org/extension/manojmallick/sigmap) |
| 🐛 Issues | [github.com/manojmallick/sigmap-vscode/issues](https://github.com/manojmallick/sigmap-vscode/issues) |

---

<div align="center">

MIT © 2026 [Manoj Mallick](https://github.com/manojmallick) · Made in Amsterdam 🇳🇱

*SigMap for daily always-on context · Repomix for deep one-off sessions — use both.*

</div>
