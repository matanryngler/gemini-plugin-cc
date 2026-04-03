import fs from 'node:fs';
import path from 'node:path';
import { runGemini, extractSessionId } from './lib/gemini-cli.mjs';
import { upsertJob, resolveStateDir, loadState, saveState } from './lib/state.mjs';

/**
 * Background worker script that runs a Gemini CLI command and updates the job status.
 * Usage: node worker.mjs <jobId> <cwd> <...geminiArgs>
 */
async function main() {
  const [jobId, cwd, ...geminiArgs] = process.argv.slice(2);

  if (!jobId || !cwd) {
    console.error('Usage: node worker.mjs <jobId> <cwd> <...geminiArgs>');
    process.exit(1);
  }

  const logFile = path.join(resolveStateDir(cwd), `${jobId}.log`);

  // Update status to running
  upsertJob(cwd, {
    id: jobId,
    status: 'running',
    logFile,
    pid: process.pid,
    startedAt: new Date().toISOString()
  });

  console.log(`Starting background task: gemini ${geminiArgs.join(' ')}`);

  try {
    // Execute Gemini CLI. We use 'pipe' to capture output and extract session ID,
    // then manually write it back to stdout/stderr (which are redirected to logFile by the parent).
    const result = await runGemini(geminiArgs, { cwd, stdio: 'pipe' });

    if (result.stdout) process.stdout.write(result.stdout);
    if (result.stderr) process.stderr.write(result.stderr);

    // Extract and update session ID
    const newSessionId = extractSessionId(result.stdout);
    if (newSessionId) {
      const state = loadState(cwd);
      state.lastSessionId = newSessionId;
      saveState(cwd, state);
      console.log(`Captured new Session ID: ${newSessionId}`);
    }

    // Update status to completed or failed
    upsertJob(cwd, {
      id: jobId,
      status: result.status === 0 ? 'completed' : 'failed',
      completedAt: new Date().toISOString(),
      exitCode: result.status
    });
    
    if (result.status === 0) {
      console.log(`Background task ${jobId} completed successfully.`);
    } else {
      console.error(`Background task ${jobId} failed with exit code ${result.status}.`);
    }
  } catch (error) {
    console.error(`Worker error: ${error.stack || error.message || String(error)}`);
    upsertJob(cwd, {
      id: jobId,
      status: 'failed',
      completedAt: new Date().toISOString(),
      error: error.message
    });
  }
}

main().catch((err) => {
  console.error('Worker fatal error:', err);
  process.exit(1);
});
