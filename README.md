# ca

An open-source coding agent CLI that runs entirely on your local machine.
Built on [LangGraph](https://github.com/langchain-ai/langgraphjs), [node-llama-cpp](https://github.com/withcatai/node-llama-cpp), and [LanceDB](https://lancedb.github.io/lancedb/).

## Features

- **Local inference** — runs GGUF models via node-llama-cpp with Metal GPU acceleration on macOS
- **Plan-first** — generates a structured, grouped implementation plan and waits for your approval before executing anything
- **Worker execution** — approved plan steps run in Node.js worker threads; each group runs in its own worker
- **Semantic codebase search** — project files are embedded via [fastembed](https://github.com/Anush008/fastembed-js) and stored in LanceDB for fast similarity search
- **Command history** — previous commands are stored in LanceDB with embeddings; Ctrl+R searches them
- **Rich model management** — browse GGUF models on HuggingFace, download with quantization selection, and configure per-project

## Prerequisites

- **Node.js >= 22**
- **pnpm**
- **macOS** (Metal GPU acceleration) — Linux/Windows work but run on CPU
- A GGUF model (see [Quickstart](#quickstart))
- Optional: a [Tavily](https://tavily.com) API key for web search

## Installation

```sh
git clone https://github.com/your-org/ca.git
cd ca
pnpm install
pnpm build
npm link   # or: pnpm add -g .
```

## Running locally without installing

Use `pnpm dev` to run any `ca` command directly from the source tree via `tsx`, without a build or `npm link`:

```sh
# Equivalent to: ca <args>
pnpm dev              # start the REPL
pnpm dev init         # ca init
pnpm dev model list   # ca model list
pnpm dev model pull Qwen/Qwen2.5-Coder-7B-Instruct-GGUF
pnpm dev index        # ca index
pnpm dev index --full
pnpm dev plan list
pnpm dev plan show <id>
```

To run `ca` against a **different project directory**, use `--prefix` to point pnpm at the `ca` repo while your shell is in the target project:

```sh
cd /path/to/your/project
pnpm --prefix /path/to/ca dev init
pnpm --prefix /path/to/ca dev index
pnpm --prefix /path/to/ca dev        # start REPL
```

## Quickstart

### 1. Initialize your project

```sh
cd /path/to/your/project
ca init
```

This creates `.ca/` with the following layout and updates `.gitignore`:

```
.ca/
  config.json      # project config (commit this)
  plans/           # generated plan files (commit these)
  index/           # LanceDB vector data (gitignored)
  history          # command history (gitignored)
```

### 2. Pull a model

```sh
# Browse available GGUF models on HuggingFace
ca model list

# Pull one (you will be prompted to choose a quantization)
ca model pull Qwen/Qwen2.5-Coder-7B-Instruct-GGUF
```

Models are stored in `~/.ca/models/<org>/<name>/`.

To use a HuggingFace token (for gated models):

```sh
# Add to ~/.ca/config.json
{
  "defaultModel": "Qwen/Qwen2.5-Coder-7B-Instruct-GGUF",
  "huggingfaceToken": "hf_..."
}
```

### 3. Configure the model for your project

Edit `.ca/config.json`:

```json
{
  "model": "Qwen/Qwen2.5-Coder-7B-Instruct-GGUF"
}
```

Or set a global default in `~/.ca/config.json`:

```json
{
  "defaultModel": "Qwen/Qwen2.5-Coder-7B-Instruct-GGUF"
}
```

### 4. Index your project

```sh
ca index
```

This scans your source files, embeds them, and stores them in LanceDB for codebase search.
Run `ca index --full` to force a complete re-index.

### 5. Start coding

```sh
ca
```

You will see a `> ` prompt. Describe your task:

```
> Add a /health endpoint to the Express app that returns { status: "ok" }
```

ca will:
1. Generate a structured plan grouped by parallelism
2. Print the plan and wait for your approval (`Approve this plan? [y/n]:`)
3. Execute the approved plan step by step in worker threads
4. Print a summary of what was done

**Multi-line input:** press `Shift+Enter` to insert a newline.
**History navigation:** `Up`/`Down` arrows cycle through previous commands.
**Reverse search:** `Ctrl+R` enters reverse-i-search mode; type to filter, `Ctrl+R` again to cycle matches, `Enter` to select, `Escape` to cancel.
**Exit:** `Ctrl+C` or `Ctrl+D`.

## Command reference

| Command | Description |
|---|---|
| `ca` | Start the interactive REPL |
| `ca init` | Initialize `.ca/` layout and update `.gitignore` |
| `ca index` | Index the project (incremental by default) |
| `ca index --full` | Force full re-index |
| `ca model list` | List GGUF models available on HuggingFace |
| `ca model pull <name>` | Download a model (prompts for quantization) |
| `ca plan list` | List plans for the current project |
| `ca plan show <id>` | Print a plan file (supports partial name match) |

## Configuration

### Global (`~/.ca/config.json`)

| Field | Description |
|---|---|
| `defaultModel` | Default model ID (`org/name`) if no project model is set |
| `huggingfaceToken` | HuggingFace access token for private/gated models |
| `tavilyApiKey` | Tavily API key for web search |

### Project (`.ca/config.json`)

| Field | Default | Description |
|---|---|---|
| `model` | — | Model ID for this project (overrides global default) |
| `embeddingModel` | `fast-all-MiniLM-L6-v2` | fastembed model name for indexing |
| `indexIgnore` | `["node_modules",".git","dist"]` | Directories to skip during indexing |

## Plan format

Plans are saved as markdown in `.ca/plans/` and use this format:

```markdown
# Add /health endpoint

## Group 1 (parallel)
- [ ] Read src/app.ts to understand the Express setup
- [ ] Search codebase for existing route patterns

## Group 2 (sequential, after group 1)
- [ ] Write the /health route to src/routes/health.ts
- [ ] Register the route in src/app.ts
- [ ] Run tests
```

Steps within a group run in parallel (one worker per group). Groups run sequentially.
Markers: `[ ]` pending, `[x]` done, `[!]` failed, `[~]` skipped.

If a step fails, ca interrupts and asks: `[retry/skip/abort]`.

## Development

```sh
pnpm dev        # run CLI via tsx (no build needed)
pnpm typecheck  # type-check without emitting
pnpm test       # run vitest suite
pnpm build      # compile to dist/
```

## License

MIT
