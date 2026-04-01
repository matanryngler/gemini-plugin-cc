import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { createHash } from 'node:crypto';
import { resolveWorkspaceRoot } from './workspace.mjs';

/**
 * Resolves a unique state directory for each workspace using a hash of the root path.
 *
 * @param {string} cwd - The current working directory.
 * @returns {string} The absolute path to the state directory.
 */
export function resolveStateDir(cwd) {
  const root = resolveWorkspaceRoot(cwd);
  const hash = createHash('sha256').update(root).digest('hex').slice(0, 12);
  const stateDir = path.join(os.homedir(), '.gemini-plugin-cc', hash);
  if (!fs.existsSync(stateDir)) {
    fs.mkdirSync(stateDir, { recursive: true });
  }
  return stateDir;
}

/**
 * Loads the state from state.json in the resolved directory.
 *
 * @param {string} cwd - The current working directory.
 * @returns {object} The loaded state.
 */
export function loadState(cwd) {
  const defaultState = { config: {}, jobs: [], lastSessionId: null };
  const stateFile = path.join(resolveStateDir(cwd), 'state.json');
  if (!fs.existsSync(stateFile)) {
    return defaultState;
  }
  try {
    const data = fs.readFileSync(stateFile, 'utf8');
    return JSON.parse(data);
  } catch (err) {
    return defaultState;
  }
}

/**
 * Saves the state to state.json.
 *
 * @param {string} cwd - The current working directory.
 * @param {object} state - The state object to save.
 */
export function saveState(cwd, state) {
  const stateDir = resolveStateDir(cwd);
  const stateFile = path.join(stateDir, 'state.json');
  const tempFile = path.join(stateDir, `state.json.${Date.now()}.tmp`);
  
  fs.writeFileSync(tempFile, JSON.stringify(state, null, 2));
  fs.renameSync(tempFile, stateFile);
}

/**
 * Updates or adds a job to the state's jobs array.
 *
 * @param {string} cwd - The current working directory.
 * @param {object} job - The job object to upsert.
 */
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
