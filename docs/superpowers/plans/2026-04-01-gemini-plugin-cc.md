# Gemini Plugin Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Implement a Claude Code plugin that provides feature parity with the Codex plugin, utilizing `gemini-cli` for stateful code reviews, task delegation, and background job management.

**Architecture:** A Node.js bridge script (`gemini-companion.mjs`) manages communication between Claude Code and `gemini-cli`. It uses a local JSON-based state system to track background jobs and Gemini session IDs, ensuring continuity across turns.

**Tech Stack:** Node.js (ESM), `gemini-cli`, Git.

---

### Task 1: Project Scaffolding

**Files:**
- Create: `package.json`
- Create: `.claude-plugin/marketplace.json`
- Create: `plugins/gemini/.claude-plugin/plugin.json`
- Create: `plugins/gemini/scripts/lib/workspace.mjs`

- [ ] **Step 1: Create `package.json` with basic metadata and scripts**

```json
{
  "name": "@google/gemini-plugin-cc",
  "version": "1.0.0",
  "private": true,
  "type": "module",
  "description": "Use Gemini from Claude Code to review code or delegate tasks.",
  "license": "Apache-2.0",
  "engines": {
    "node": ">=18.18.0"
  },
  "devDependencies": {
    "@types/node": "^20.0.0",
    "typescript": "^5.0.0"
  }
}
```

- [ ] **Step 2: Create `.claude-plugin/marketplace.json`**

```json
{
  "name": "google-gemini",
  "owner": {
    "name": "Google"
  },
  "metadata": {
    "description": "Gemini plugins to use in Claude Code for delegation and code review.",
    "version": "1.0.0"
  },
  "plugins": [
    {
      "name": "gemini",
      "description": "Use Gemini from Claude Code to review code or delegate tasks.",
      "version": "1.0.0",
      "author": {
        "name": "Google"
      },
      "source": "./plugins/gemini"
    }
  ]
}
```

- [ ] **Step 3: Create `plugins/gemini/.claude-plugin/plugin.json`**

```json
{
  "name": "gemini",
  "version": "1.0.0",
  "description": "Use Gemini from Claude Code to review code or delegate tasks.",
  "author": {
    "name": "Google"
  }
}
```

- [ ] **Step 4: Create `plugins/gemini/scripts/lib/workspace.mjs` to resolve workspace root**

```javascript
import { spawnSync } from 'node:child_process';
import path from 'node:path';

export function resolveWorkspaceRoot(cwd = process.cwd()) {
  const result = spawnSync('git', ['rev-parse', '--show-toplevel'], {
    cwd,
    encoding: 'utf8'
  });
  if (result.status === 0) {
    return result.stdout.trim();
  }
  return cwd;
}
```

- [ ] **Step 5: Commit scaffolding**

```bash
git add package.json .claude-plugin/marketplace.json plugins/gemini/.claude-plugin/plugin.json plugins/gemini/scripts/lib/workspace.mjs
git commit -m "chore: scaffold gemini plugin structure"
```

---

### Task 2: State Management Utility

**Files:**
- Create: `plugins/gemini/scripts/lib/state.mjs`

- [ ] **Step 1: Implement `state.mjs` to handle workspace-specific persistence**

```javascript
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { resolveWorkspaceRoot } from './workspace.mjs';

export function resolveStateDir(cwd) {
  const root = resolveWorkspaceRoot(cwd);
  const hash = createHash('sha256').update(root).digest('hex').slice(0, 12);
  const stateDir = path.join(process.env.HOME, '.gemini-plugin-cc', hash);
  if (!fs.existsSync(stateDir)) {
    fs.mkdirSync(stateDir, { recursive: true });
  }
  return stateDir;
}

export function loadState(cwd) {
  const stateFile = path.join(resolveStateDir(cwd), 'state.json');
  if (!fs.existsSync(stateFile)) {
    return { config: {}, jobs: [], lastSessionId: null };
  }
  return JSON.parse(fs.readFileSync(stateFile, 'utf8'));
}

export function saveState(cwd, state) {
  const stateFile = path.join(resolveStateDir(cwd), 'state.json');
  fs.writeFileSync(stateFile, JSON.stringify(state, null, 2));
}

export function upsertJob(cwd, job) {
  const state = loadState(cwd);
  const index = state.jobs.findIndex(j => j.id === job.id);
  if (index >= 0) {
    state.jobs[index] = { ...state.jobs[index], ...job };
  } else {
    state.jobs.push(job);
  }
  saveState(cwd, state);
}
```

- [ ] **Step 2: Commit state management**

```bash
git add plugins/gemini/scripts/lib/state.mjs
git commit -m "feat: add state management utility"
```

---

### Task 3: Gemini CLI Wrapper

**Files:**
- Create: `plugins/gemini/scripts/lib/gemini-cli.mjs`

- [ ] **Step 1: Implement `gemini-cli.mjs` for headless execution and session management**

```javascript
import { spawnSync } from 'node:child_process';

export function runGemini(args, options = {}) {
  const finalArgs = [...args];
  if (options.sessionId) {
    finalArgs.push('-r', options.sessionId);
  }
  
  const result = spawnSync('gemini', finalArgs, {
    cwd: options.cwd,
    encoding: 'utf8',
    env: { ...process.env, ...options.env }
  });
  
  return {
    status: result.status,
    stdout: result.stdout,
    stderr: result.stderr,
    error: result.error
  };
}

export function getGeminiStatus() {
  const result = spawnSync('gemini', ['--version'], { encoding: 'utf8' });
  return result.status === 0;
}
```

- [ ] **Step 2: Commit Gemini CLI wrapper**

```bash
git add plugins/gemini/scripts/lib/gemini-cli.mjs
git commit -m "feat: add gemini-cli wrapper"
```

---

### Task 4: Background Worker Implementation

**Files:**
- Create: `plugins/gemini/scripts/worker.mjs`

- [ ] **Step 1: Implement `worker.mjs` to run Gemini tasks in a detached process**

```javascript
import fs from 'node:fs';
import path from 'node:path';
import { runGemini } from './lib/gemini-cli.mjs';
import { upsertJob, resolveStateDir } from './lib/state.mjs';

async function main() {
  const [jobId, cwd, ...geminiArgs] = process.argv.slice(2);
  const logFile = path.join(resolveStateDir(cwd), `${jobId}.log`);
  
  upsertJob(cwd, { id: jobId, status: 'running', logFile });

  const result = runGemini(geminiArgs, { cwd });

  fs.writeFileSync(logFile, result.stdout + (result.stderr || ''));
  
  upsertJob(cwd, { 
    id: jobId, 
    status: result.status === 0 ? 'completed' : 'failed',
    completedAt: new Date().toISOString()
  });
}

main().catch(console.error);
```

- [ ] **Step 2: Commit worker script**

```bash
git add plugins/gemini/scripts/worker.mjs
git commit -m "feat: add background worker script"
```

---

### Task 5: Bridge Script & Slash Commands

**Files:**
- Create: `plugins/gemini/scripts/gemini-companion.mjs`
- Create: `plugins/gemini/commands/setup.md`
- Create: `plugins/gemini/commands/review.md`
- Create: `plugins/gemini/commands/rescue.md`

- [ ] **Step 1: Implement basic `gemini-companion.mjs` dispatcher**

```javascript
import { spawn } from 'node:child_process';
import { loadState, upsertJob } from './lib/state.mjs';
import { runGemini } from './lib/gemini-cli.mjs';

const [command, ...args] = process.argv.slice(2);

if (command === 'setup') {
  // Logic for setup
} else if (command === 'task') {
  // Logic for review/rescue
}
```

- [ ] **Step 2: Add `/gemini:setup` command**

```markdown
---
description: Check gemini-cli status and configure the plugin
---
Run: `node "${CLAUDE_PLUGIN_ROOT}/scripts/gemini-companion.mjs" setup`
```

- [ ] **Step 3: Commit initial commands and bridge**

```bash
git add plugins/gemini/scripts/gemini-companion.mjs plugins/gemini/commands/setup.md
git commit -m "feat: add setup command and companion bridge"
```

---

### Task 6: Review Gate Hook

**Files:**
- Create: `plugins/gemini/hooks/hooks.json`
- Create: `plugins/gemini/scripts/stop-review-gate.mjs`

- [ ] **Step 1: Add the `Stop` hook definition in `hooks.json`**

```json
{
  "hooks": {
    "Stop": [
      {
        "type": "command",
        "command": "node \"${CLAUDE_PLUGIN_ROOT}/scripts/stop-review-gate.mjs\"",
        "timeout": 300
      }
    ]
  }
}
```

- [ ] **Step 2: Implement `stop-review-gate.mjs`**

```javascript
import { loadState } from './lib/state.mjs';
import { runGemini } from './lib/gemini-cli.mjs';

const state = loadState(process.cwd());
if (!state.config.reviewGateEnabled) process.exit(0);

// Capture last message and run gemini -p "adversarial review"
// Exit 1 with message if BLOCK
```

- [ ] **Step 3: Commit hooks**

```bash
git add plugins/gemini/hooks/hooks.json plugins/gemini/scripts/stop-review-gate.mjs
git commit -m "feat: add review gate hook"
```
