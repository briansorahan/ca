# ca — Coding Agent CLI

## Overview

`ca` is an open-source, locally-run coding agent CLI. It uses [LangGraph](https://github.com/langchain-ai/langgraphjs) to orchestrate an LLM-powered agent that can read and write files, execute shell commands, search the web, perform semantic search over your codebase, and dispatch tasks to background worker agents. All inference runs locally via [node-llama-cpp](https://github.com/withcatai/node-llama-cpp), with GPU acceleration on macOS via Metal.

### Goals

- Fast, local inference with no cloud dependency for the core agent
- First-class support for coding tasks: bug fixes, feature implementation, refactoring, code review, test generation
- A rich CLI for discovering, downloading, and managing local LLM models
- Per-project semantic code indexing with incremental staleness detection
- A planning-first approach to task execution: the agent presents a plan for user approval before executing anything
- Background worker agents for parallelizing independent subtasks

---

## Tech Stack

| Concern | Library |
|---|---|
| Language | TypeScript |
| Package manager | pnpm |
| Agent orchestration | `@langchain/langgraph` |
| Local LLM inference | `node-llama-cpp` (Metal GPU on macOS) |
| Embeddings | `fastembed` with code-optimized ONNX models (configurable) |
| Vector index | `@lancedb/lancedb` |
| Web search | Tavily (`tavily` npm package) |
| CLI framework | `commander` |
| REPL | Node.js `readline` with custom key bindings |
| HuggingFace integration | `@huggingface/hub` |

---

## Architecture

### Agent Roles

`ca` uses two distinct agent roles:

**Main agent (orchestrator)**
- Conducts the interactive REPL session with the user
- Generates plans, annotates them with parallelism groups, and presents them for approval
- Spawns and manages worker agents upon plan approval
- Receives progress events from workers via `postMessage`
- Updates the plan checklist in real time as steps complete
- Surfaces worker errors to the user and decides how to proceed

**Worker agents (executors)**
- Spawned by the main agent, each assigned one or more plan steps
- Run as Node.js `worker_threads` for true parallelism
- Have access to the full tool set
- Send progress and result events back to the main agent via `postMessage`
- Do not interact with the user directly

### High-Level Flow

```
User
  |
  v
REPL (readline, Shift+Enter for newline, Ctrl+R semantic history search)
  |
  v
Main Agent (LangGraph)
  |-- plan node    --> generates plan with parallelism groups
  |                    writes to .ca/plans/<timestamp>-<slug>.md
  |                    presents to user, waits for approval
  |-- act node     --> on approval, spawns worker agents
  |                    monitors progress via postMessage events
  |                    updates plan checklist as steps complete
  |                    handles worker failures
  `-- respond node --> streams summary/results back to user
            |
            v
      Worker Agents (worker_threads)
            |-- read_file / write_file / list_files
            |-- run_command (shell)
            |-- git (status, diff, commit, log)
            |-- search_web (Tavily)
            `-- search_codebase (LanceDB semantic search)
```

### Plan Approval Flow

1. User submits a prompt
2. Main agent generates a plan organized into parallelism groups (see Planning section)
3. Plan is written to `.ca/plans/<YYYYMMDD-HHmmss>-<slug>.md`
4. Main agent displays the plan in the terminal
5. User approves (`y` / Enter) or rejects (`n`) — rejection returns to the prompt
6. On approval, main agent spawns one worker per parallelism group that can run immediately, passing each worker its assigned steps and relevant context (file paths, prior step results, project config)
7. As groups complete, main agent spawns workers for the next available groups
8. Main agent updates the checklist in `.ca/plans/` as steps are checked off

There are no other permission prompts. Once a plan is approved, the agent executes it autonomously, narrating progress as it goes.

### Worker Failure Handling

If a worker fails, the main agent:
1. Marks the failed step(s) in the plan with a failure indicator
2. Surfaces the error and context to the user in the REPL
3. Presents options: retry the step, skip it, or abort the plan

---

## Project Index

On `ca init`, `ca` creates the `.ca/` directory, initializes LanceDB, and appends LanceDB paths to `.gitignore`.

Each file is chunked, embedded using the configured embedding model, and stored in LanceDB along with the file's `mtime` at index time.

### LanceDB Tables

| Table | Contents |
|---|---|
| `files` | file chunks, embeddings, path, mtime |
| `history` | REPL command history entries, embeddings, timestamp |

### Staleness Detection

At the start of each session, `ca` performs a lightweight file tree scan comparing each file's current `mtime` on disk against the `mtime` stored in the `files` table. Stale files are re-embedded and re-indexed. Deleted files are removed from the index.

### Embedding Model

Default: `fast-all-MiniLM-L6-v2` via `fastembed` (ONNX, runs locally, no GPU required, 384 dimensions).

The embedding model is configurable in `.ca/config.json`. Any model ID in fastembed's supported model list can be used.

---

## Planning

Before executing a task, the main agent generates a plan organized into parallelism groups and writes it to `.ca/plans/<YYYYMMDD-HHmmss>-<slug>.md`. The plan is presented to the user for approval before any execution begins. As steps complete, the checklist is updated in place.

### Plan Format

Steps are organized into named groups. Steps within the same group can be executed in parallel. Groups are ordered — a group does not begin until all steps in the preceding group are complete.

```markdown
# Fix: null pointer in user auth flow

## Group 1 (parallel)
- [ ] Read src/auth/login.ts
- [ ] Read src/auth/middleware.ts

## Group 2 (sequential, after group 1)
- [ ] Write fix to src/auth/login.ts
- [ ] Run tests

## Group 3 (sequential, after group 2)
- [ ] Commit changes
```

Steps are checked off as workers complete them. Failed steps are marked with `[!]`.

**Future direction:** Plans will evolve into a structured execution graph (nodes + dependency edges), enabling finer-grained parallelism, richer task state, and better integration with the worker pool.

---

## Model Management

### `ca model list`

Lists models available on HuggingFace filtered to GGUF format. Output includes model name, task type, and pulled status.

```
NAME                                    TASK                PULLED
Qwen/Qwen2.5-Coder-7B-Instruct         text-generation     yes
mistralai/Mistral-7B-Instruct-v0.3     text-generation     -
nomic-ai/nomic-embed-text-v1.5         feature-extraction  -
Xenova/codet5p-110m-embedding          feature-extraction  yes
```

Uses `@huggingface/hub` to query models tagged `gguf`. Pulled status is determined by checking `~/.ca/models/`.

### `ca model pull <name>`

Downloads the specified GGUF model from HuggingFace into `~/.ca/models/<org>/<name>/`. Shows download progress. When multiple GGUF quantization files are available, prompts the user to select one (e.g., Q4_K_M, Q8_0).

---

## CLI Commands

```
ca                        Start the interactive REPL in the current directory
ca init                   Initialize .ca/, LanceDB, and update .gitignore
ca model list             List available GGUF models on HuggingFace
ca model pull <name>      Download a model
ca index                  Re-index the current project (skips up-to-date files)
ca index --full           Force full re-index (ignores mtime cache)
ca plan list              List plans for the current project
ca plan show <id>         Show a specific plan
```

---

## REPL

- **Enter** — submit prompt
- **Shift+Enter** — insert a newline without submitting
- **Up/Down arrows** — navigate command history sequentially
- **Ctrl+R** — semantic reverse search over command history (via LanceDB `history` table)
- History entries are written to the LanceDB `history` table with embeddings and timestamp
- A plain `.ca/history` file is also maintained for readline's native up/down navigation

---

## Directory Layout

### Per-project directory

```
<project root>/
  .ca/
    config.json     # per-project config (active model, embedding model, index settings)
    history         # plain-text history for readline up/down navigation
    index/          # LanceDB files (gitignored)
    plans/          # markdown plan files (committed to git)
      <YYYYMMDD-HHmmss>-<slug>.md
```

`ca init` appends `.ca/index/` to `.gitignore` (creating it if absent).

### Global directory

```
~/.ca/
  config.json       # global config (default model, HuggingFace token, Tavily API key)
  models/           # downloaded GGUF model files
    <org>/
      <model-name>/
        <quantization>.gguf
```

### Per-project config schema (`.ca/config.json`)

```json
{
  "model": "Qwen/Qwen2.5-Coder-7B-Instruct",
  "embeddingModel": "fast-all-MiniLM-L6-v2",
  "indexIgnore": ["node_modules", ".git", "dist"]
}
```

### Global config schema (`~/.ca/config.json`)

```json
{
  "defaultModel": "Qwen/Qwen2.5-Coder-7B-Instruct",
  "huggingfaceToken": "hf_...",
  "tavilyApiKey": "tvly-..."
}
```

---

## Source Layout

```
ca/
  src/
    agent/              # main agent (LangGraph)
      graph.ts          # agent graph (nodes, edges, state type)
      nodes/
        plan.ts         # plan generation + parallelism annotation + user approval
        act.ts          # worker spawning + progress monitoring + checklist updates
        respond.ts
    workers/            # worker agent implementation
      agent.ts          # worker LangGraph graph (runs inside worker_thread)
      pool.ts           # worker lifecycle: spawn, monitor, cancel
      protocol.ts       # postMessage event types (progress, result, error)
    tools/              # agent tools (used by both main and worker agents)
      files.ts          # read_file, write_file, list_files
      shell.ts          # run_command
      git.ts            # status, diff, commit, log
      search.ts         # Tavily web search
      codebase.ts       # LanceDB semantic search
    index/              # project indexing
      scanner.ts        # file tree scan + mtime comparison
      embedder.ts       # fastembed wrapper
      store.ts          # LanceDB read/write (files + history tables)
    models/             # model management
      huggingface.ts    # @huggingface/hub queries
      download.ts       # model download + quantization selection
    repl/               # interactive REPL
      index.ts
      history.ts        # LanceDB history write + Ctrl+R semantic search
    cli/                # commander CLI entry points
      index.ts
      init.ts
      model.ts
      index-cmd.ts
      plan.ts
    config/             # config read/write
      project.ts
      global.ts
  docs/
    INDEX.md            # this file
  package.json
  pnpm-lock.yaml
  tsconfig.json
```

---

## Future Work

- **Execution graph planning** — replace markdown group checklists with a structured DAG, enabling finer-grained parallelism and richer task state
- **`ca model use <name>`** — set the active model for the current project
- **Streaming output** — stream LLM tokens to the terminal as they are generated
- **Context window management** — smart chunking/summarization when codebase context approaches the model's context limit
- **Syntax highlighting** in REPL output
- **Plugin system** — allow users to define and register custom tools
- **Test generation mode** — dedicated agent behavior for generating test suites against existing code
- **Code review mode** — structured feedback on a diff or set of files
