# Roadmap

## Make it actually runnable

- [ ] Pull a model and do a real end-to-end test — the REPL, planner, and workers have never been run against a live LLM
- [ ] Fix any runtime issues that only surface with a real model (context size, streaming edge cases, grammar-constrained JSON reliability)

## Robustness

- [ ] `actNode` retry after interrupt reuses the same `toolCalls` without re-mapping — if the step needs a different approach on retry, it won't adapt
- [ ] `WorkerPool.executeAndWait` has no timeout — a hung tool call will block forever
- [ ] `runCommandTool` has a 30s timeout but long-running commands (e.g. `pnpm install`) will fail silently

## Missing features

- [ ] `ca model pull` — add a progress bar for downloads
- [ ] `ca index --watch` — continuous re-indexing as files change
- [ ] `worker_agent` tool — allow the main agent to spawn sub-agents for parallel workstreams
- [ ] Conversation memory — after a plan runs to END, the next REPL message currently starts fresh with no memory of previous turns

## Developer experience

- [ ] `--model` flag on `ca` to override the configured model at runtime
- [ ] `ca config set <key> <value>` for easier config management without manual JSON editing
- [ ] Publish to npm so users can `pnpm add -g ca` without cloning the repo
