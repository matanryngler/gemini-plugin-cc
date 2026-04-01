import fs from 'node:fs';
import path from 'node:path';
import { runGemini } from './lib/gemini-cli.mjs';
import { upsertJob, resolveStateDir } from './lib/state.mjs';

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
    startedAt: new Date().toISOString()
  });

  try {
    // Execute Gemini CLI
    const result = await runGemini(geminiArgs, { cwd });

    // Write results to log file
    const output = (result.stdout || '') + (result.stderr || '');
    fs.writeFileSync(logFile, output);

    // Update status to completed or failed
    upsertJob(cwd, {
      id: jobId,
      status: result.status === 0 ? 'completed' : 'failed',
      completedAt: new Date().toISOString(),
      exitCode: result.status
    });
  } catch (error) {
    fs.writeFileSync(logFile, error.stack || error.message || String(error));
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
