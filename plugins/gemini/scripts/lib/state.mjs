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
  const jobsDir = path.join(stateDir, 'jobs');
  if (!fs.existsSync(jobsDir)) {
    fs.mkdirSync(jobsDir, { recursive: true });
  }
  return stateDir;
}

/**
 * Resolves the path to an individual job file.
 *
 * @param {string} cwd - The current working directory.
 * @param {string} jobId - The job identifier.
 * @returns {string} The absolute path to the job file.
 */
export function resolveJobFile(cwd, jobId) {
  const stateDir = resolveStateDir(cwd);
  return path.join(stateDir, 'jobs', `${jobId}.json`);
}

/**
 * Loads the state from state.json in the resolved directory,
 * aggregating all individual job files into the jobs array.
 *
 * @param {string} cwd - The current working directory.
 * @returns {object} The loaded state.
 */
export function loadState(cwd) {
  const defaultState = { config: {}, jobs: [], lastSessionId: null };
  const stateDir = resolveStateDir(cwd);
  const stateFile = path.join(stateDir, 'state.json');
  
  let state = { ...defaultState };
  if (fs.existsSync(stateFile)) {
    try {
      const data = fs.readFileSync(stateFile, 'utf8');
      state = { ...state, ...JSON.parse(data) };
    } catch (err) {
      // ignore
    }
  }

  // Aggregate individual job files
  const jobsDir = path.join(stateDir, 'jobs');
  const jobs = [];
  if (fs.existsSync(jobsDir)) {
    try {
      const files = fs.readdirSync(jobsDir);
      for (const file of files) {
        if (file.endsWith('.json')) {
          try {
            const jobData = JSON.parse(fs.readFileSync(path.join(jobsDir, file), 'utf8'));
            jobs.push(jobData);
          } catch (err) {
            // ignore malformed files
          }
        }
      }
    } catch (err) {
      // ignore readdir errors
    }
  }

  // If we have individual jobs, they take precedence over any jobs array in state.json
  if (jobs.length > 0) {
    state.jobs = jobs;
  }

  return state;
}

/**
 * Saves the state to state.json, excluding the jobs array to avoid race conditions.
 *
 * @param {string} cwd - The current working directory.
 * @param {object} state - The state object to save.
 */
export function saveState(cwd, state) {
  const { jobs, ...rest } = state;
  const stateDir = resolveStateDir(cwd);
  const stateFile = path.join(stateDir, 'state.json');
  const tempFile = path.join(stateDir, `state.json.${Date.now()}.tmp`);
  
  fs.writeFileSync(tempFile, JSON.stringify(rest, null, 2));
  fs.renameSync(tempFile, stateFile);
}

/**
 * Updates or adds a job to its individual job file.
 *
 * @param {string} cwd - The current working directory.
 * @param {object} job - The job object to upsert.
 */
export function upsertJob(cwd, job) {
  const jobFile = resolveJobFile(cwd, job.id);
  let currentJob = {};
  
  if (fs.existsSync(jobFile)) {
    try {
      currentJob = JSON.parse(fs.readFileSync(jobFile, 'utf8'));
    } catch (err) {
      // ignore
    }
  }
  
  const updatedJob = { ...currentJob, ...job };
  fs.writeFileSync(jobFile, JSON.stringify(updatedJob, null, 2));
}
