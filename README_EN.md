<div align="center">

# ⚡ amux (Agent Multiplexer)

**The `tmux` for AI Coding Agents. Native thread mirroring & bi-directional project sync between OpenAI Codex and Google Antigravity.**

[![GitHub Stars](https://img.shields.io/github/stars/study8677/amux?style=for-the-badge&logo=github&color=gold)](https://github.com/study8677/amux/stargazers)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg?style=for-the-badge)](https://opensource.org/licenses/MIT)
[![Node.js Version](https://img.shields.io/badge/node-%3E%3D22-brightgreen.svg?style=for-the-badge&logo=node.js)](https://nodejs.org)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.0+-blue.svg?style=for-the-badge&logo=typescript)](https://www.typescriptlang.org/)
[![PRs Welcome](https://img.shields.io/badge/PRs-welcome-orange.svg?style=for-the-badge)](https://github.com/study8677/amux/pulls)

**[简体中文](README.md)** · **[English](README_EN.md)** · **[Architecture Spec](docs/architecture.md)**

</div>

---

## 💡 Why amux?

If you frequently juggle between **OpenAI Codex** and **Google Antigravity** during development, you've definitely hit these roadblocks:

- **Split Threads**: You were having an insightful conversation in Antigravity. When you open Codex Desktop, the sidebar is blank. You have to re-explain everything or switch back and forth.
- **Tool Noise & Pollution**: Raw logs contain dozens of exploratory shell calls (`ls`, `cat`, `pwd`), stack traces, and system prompts that waste tokens and confuse the other agent.
- **Project Desync**: Creating or renaming a project on one tool requires repetitive manual setup on the other.

**`amux` solves this with zero friction**:
> When you finish chatting with one agent and open the other, **the entire conversation is already rendered in the sidebar as native message bubbles**. Just click and continue typing!

---

## 🌟 Core Superpowers

### 🔄 1. Bi-directional Native Thread Mirroring (Zero Tool Noise)
- In Antigravity discussing code? Switch to Codex Desktop and find the **entire conversation already waiting for you in the sidebar**!
- **Intelligent Noise Filter**: Strips out noisy exploration commands (`ls`, `cat`, `pwd`), internal trace stacks, and system tags. Keeps only human intent and agent conclusions. Mirrored dialogue intentionally excludes raw tool traces and system metadata, and does **not** recreate tool execution state or shell/runtime state.
- **Safe & Native**: Integrates cleanly through Codex's official `app-server` JSON-RPC protocol (`thread/start` + `thread/inject_items`). Never tampers directly with fragile SQLite databases.

### 🗂 2. Bi-directional Project Alignment
- Discovers project roots across Codex and Antigravity.
- Real-time two-way synchronization for project creation, renaming, and deletion with automated pre-operation backups and a safety circuit breaker (pauses bulk deletions exceeding `maxAutoDeletes`, default 2).

### ⚡ 3. Invisible Background Daemon
- Runs silently with near-zero CPU and memory footprint (< 40MB).
- Listens to active sessions and automatically replicates distilled conversations to the other agent after 3 seconds of inactivity.

---

## 📋 Session Compatibility & Scope

An agent being able to run the installation commands below is separate from its conversations being supported by `amux`'s mirroring feature.

| Combination / Surface | Status | Notes & Evidence |
| --- | --- | --- |
| **Antigravity Desktop (native import, v2.31)** | **Tested (repo-backed)** | Native Antigravity import (`LoadSharedTrajectory`) was verified locally on Antigravity **2.31** (see the local status page notes in [`README.md`](README.md)). |
| **Local Codex Desktop ↔ Google Antigravity Desktop** | **Documented target (not verified across all builds/OSes)** | Documented local desktop workflow reading `~/.codex` (`codex app-server` JSON-RPC) and `~/.gemini/antigravity` (`brain/` + `conversation_summaries.db`) on the same machine. |
| **Antigravity CLI / Codex CLI / Cloud or web sessions / other agents (Cursor, Claude, etc.)** | **Unknown / unverified** | Not tested or covered by current local desktop adapters; do not assume CLI or cloud sessions will mirror. |

> **What is mirrored:** Only cleaned user/assistant dialogue (human intent and agent conclusions). Raw tool traces, shell outputs, and system metadata (`<environment_context>`, `<USER_REQUEST>`, etc.) are stripped, so imported chat text does **not** replay or recreate tool execution state.

---

## ⚡ Quickstart (Let Your AI Agent Install It)

No need to run tedious manual terminal commands! **Copy and paste the snippet below to your active AI agent (Codex / Antigravity / Cursor / Claude)** — note that any agent can run these setup steps, while session mirroring itself only targets the local Codex / Antigravity pairs listed above:

> 🤖 **Prompt for your AI Agent:**
> 
> ```markdown
> Please install and configure amux (Agent Multiplexer) for me:
> 1. Clone https://github.com/study8677/amux locally and run `npm install && npm run build && npm link`
> 2. First run the read-only preview `amux projects list` so I can review detected project pairings before any changes are written
> 3. After I confirm the preview, run `amux projects sync --yes` to align my local Codex and Antigravity projects
> 4. Run `amux daemon start` to launch the background daemon, and report the live status
> ```

---

<details>
<summary>🛠️ <b>Prefer manual installation? Click to expand terminal steps</b></summary>

### 1. Clone & Link
```bash
git clone https://github.com/study8677/amux.git
cd amux
npm install
npm run build
npm link
```

### 2. Preview & Align Projects Across Agents
```bash
# Read-only preview — run this first before any write or background sync
amux projects list

# Apply alignment (automatically backs up existing configs before write)
amux projects sync --yes
```

### 3. Mirror a Conversation Instantly
```bash
amux mirror
```

### 4. Run the Background Daemon (Zero-Touch Mirroring)
```bash
# Start background daemon
amux daemon start

# Check status & logs
amux daemon status
amux daemon log
```

</details>

---

## 🏗 Architecture Pipeline

```text
               ┌────────────────────────────────────────────────────────┐
               │              amux Architecture Pipeline                │
               └────────────────────────────────────────────────────────┘

    ┌──────────────────────────┐                          ┌──────────────────────────┐
    │    Google Antigravity    │                          │       OpenAI Codex       │
    │  - brain/transcript.jsonl│                          │  - sessions/*.jsonl      │
    │  - summaries.db (SQLite) │                          │  - state_5.sqlite        │
    └─────────────┬────────────┘                          └────────────┬─────────────┘
                  │                                                    │
                  ▼                                                    ▼
    ┌────────────────────────────────────────────────────────────────────────────────┐
    │ 1. Collectors & Watchers (ActivityTracker & Chokidar Engine)                  │
    │    - Detects active sessions and project roots across the machine in ms        │
    └───────────────────────────────────────┬────────────────────────────────────────┘
                                            │
                                            ▼
    ┌────────────────────────────────────────────────────────────────────────────────┐
    │ 2. Distillation & Noise Filtration (cleaner.ts)                                │
    │    - Strips <environment_context>, <USER_REQUEST>, and system prompts         │
    │    - Filters out `ls`, `cat`, `grep`, and ephemeral shell traces               │
    │    - Distills high-signal intent and clean agent conclusions                   │
    └───────────────────────────────────────┬────────────────────────────────────────┘
                                            │
                                            ▼
    ┌────────────────────────────────────────────────────────────────────────────────┐
    │ 3. Native Thread Mirroring Engine                                              │
    │    ├─ Codex Injection       : Official `thread/start` + `thread/inject_items`  │
    │    └─ Antigravity Injection : Native `transcript.jsonl` + summaries.db update  │
    └───────────────────────────────────────┬────────────────────────────────────────┘
                                            │
                                            ▼
    ┌────────────────────────────────────────────────────────────────────────────────┐
    │ 4. CLI & Background Supervisor                                                 │
    │    - `amux mirror`   : One-click conversation replication                      │
    │    - `amux projects` : Bi-directional project alignment                        │
    │    - `amux daemon`   : Headless background supervisor for continuous sync      │
    └────────────────────────────────────────────────────────────────────────────────┘
```

---

## 💻 CLI Command Reference

```bash
amux mirror               # Clone current conversation to counterpart agent
amux projects list        # List project pairings across Codex & Antigravity
amux projects sync --yes  # Synchronize project lists bidirectionally
amux daemon start|stop    # Manage background auto-mirroring daemon
amux daemon status        # Check daemon status
amux daemon log           # Tail daemon mirroring logs
```

---

## 🛡 Safety & Reliability First

1. **Non-Invasive Protocol Calls**: amux uses Codex's official internal `app-server` JSON-RPC interface for creating and injecting threads. It never performs raw writes to Codex's master SQLite database while the app is active.
2. **Automatic Snapshots**: Any modification to project definitions creates a timestamped backup in `~/.amux/backups/`.
3. **Delete Circuit Breaker**: If an automated sync detects deletions exceeding `maxAutoDeletes` (default 2), it pauses and demands explicit `--yes --force-delete` user confirmation.

---

## 📄 License

MIT © [study8677](https://github.com/study8677)

---

## 🔗 Links

- [LINUX DO](https://linux.do) - Tech & Open-Source Community
