# Design Spec: Gemini Plugin for Claude Code (gemini-plugin-cc)

**Date:** 2026-04-01  
**Status:** Draft  
**Author:** Gemini CLI  

---

## 1. Overview
The `gemini-plugin-cc` is a Claude Code extension that enables users to delegate tasks and code reviews to Gemini via the `gemini-cli`. It aims for feature parity with the `codex-plugin-cc`, providing a stateful, backgroundable interface for Gemini-powered developer assistance.

## 2. Architecture

### 2.1 Component Diagram
```text
[ Claude Code ] <--> [ Plugin Commands/Hooks ]
                          |
                          v
               [ gemini-companion.mjs ] <--> [ State (JSON/Logs) ]
                          |
                          v
                   [ gemini-cli ]
```

### 2.2 Core Components
- **`gemini-companion.mjs`**: The central bridge script. It parses slash-command arguments, manages Gemini sessions, and orchestrates background jobs.
- **`state.mjs`**: A utility library for managing workspace-specific state (JSON) and job logs in a local directory (e.g., `.gemini-plugin-cc/`).
- **`gemini-cli`**: The underlying backend, invoked in headless mode (`-p`) to perform reviews and tasks.

## 3. Detailed Design

### 3.1 Session-Aware Task Runner
To maintain context between tasks (e.g., following up on a "rescue" attempt), the bridge will:
1.  Store the `sessionId` of the latest Gemini task in the workspace state.
2.  When a user runs `/gemini:rescue --resume`, the bridge will invoke `gemini -r <latest_id> -p "..."`.
3.  If no session exists or `--fresh` is passed, a new session is started.

### 3.2 Background Job Management
For long-running tasks (like multi-file reviews), the plugin will support a background mode:
1.  **Launch**: `gemini-companion.mjs` spawns a detached Node.js process (`task-worker`).
2.  **Execution**: The worker runs the `gemini` command, piping all output to a job-specific `.log` file and updating a `.json` status record.
3.  **Polling**: `/gemini:status` reads the `.json` files to show progress and metadata.
4.  **Retrieval**: `/gemini:result` displays the contents of the `.log` file once the job is `completed`.
5.  **Cancellation**: `/gemini:cancel` kills the process group associated with the `job-id`.

### 3.3 Slash Commands
- **`/gemini:setup`**: Detects `gemini-cli`, guides login, and toggles the Review Gate.
- **`/gemini:review`**: Runs `gemini -p "review changes..."`. Supports `--base <ref>` and `--background`.
- **`/gemini:rescue`**: General-purpose task delegation. Maps to `gemini -p "<prompt>"`.
- **`/gemini:status [job-id]`**: Shows a table of active/recent jobs.
- **`/gemini:result [job-id]`**: Shows the output of a finished job.
- **`/gemini:cancel [job-id]`**: Terminates an active job.

### 3.4 Review Gate (Stop Hook)
- **Trigger**: Claude Code `Stop` hook.
- **Logic**: If enabled, the hook captures the last assistant message and runs a Gemini task: `"Perform an adversarial review of these changes and the AI's explanation. Does it introduce regressions or miss edge cases?"`.
- **Enforcement**: If Gemini returns a `BLOCK` verdict, the hook signals Claude Code to prevent the session from ending, displaying the findings to the user.

## 4. Implementation Plan (High-Level)
1.  Scaffold plugin structure (manifests, package.json).
2.  Implement `state.mjs` for workspace-local storage.
3.  Implement `gemini-companion.mjs` with basic task/review subcommands.
4.  Implement the background worker and job tracking.
5.  Add hooks for session lifecycle and the Review Gate.
6.  Verify with integration tests using a mock Gemini CLI.

## 5. Success Criteria
- [ ] `/gemini:setup` correctly reports CLI and auth status.
- [ ] `/gemini:review` produces a grounded review of local git changes.
- [ ] `/gemini:rescue --resume` successfully continues a previous Gemini thread.
- [ ] Background jobs run to completion and results are retrievable via `/gemini:result`.
- [ ] The Review Gate blocks "unsafe" session stops when enabled.
