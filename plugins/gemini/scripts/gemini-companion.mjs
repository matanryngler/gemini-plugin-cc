import { spawn } from 'node:child_process';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { loadState, saveState, upsertJob, resolveStateDir } from './lib/state.mjs';
import { runGemini, getGeminiStatus, extractSessionId } from './lib/gemini-cli.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const [command, ...rawArgs] = process.argv.slice(2);

/**
 * Main dispatcher for the gemini-companion script.
 */
async function main() {
  const cwd = process.cwd();
  const state = loadState(cwd);

  if (command === 'setup') {
    if (rawArgs.includes('--enable-review-gate')) {
      state.config.reviewGateEnabled = true;
      saveState(cwd, state);
      console.log('Review gate enabled.');
    } else if (rawArgs.includes('--disable-review-gate')) {
      state.config.reviewGateEnabled = false;
      saveState(cwd, state);
      console.log('Review gate disabled.');
    }

    const isAvailable = getGeminiStatus();
    if (isAvailable) {
      console.log('Gemini CLI is available and configured.');
      process.exit(0);
    } else {
      console.error('Gemini CLI is NOT available. Please install it with: npm install -g @google/gemini-cli');
      process.exit(1);
    }
  } else if (command === 'status') {
    const jobId = rawArgs[0];
    if (jobId) {
      const job = state.jobs.find(j => j.id === jobId);
      if (job) {
        console.log(`Job ID: ${job.id}`);
        console.log(`Status: ${job.status}`);
        console.log(`Started: ${job.startedAt}`);
        if (job.completedAt) console.log(`Completed: ${job.completedAt}`);
        if (job.exitCode !== undefined) console.log(`Exit Code: ${job.exitCode}`);
        if (job.error) console.log(`Error: ${job.error}`);
        console.log(`Log File: ${job.logFile}`);
      } else {
        console.error(`Job ${jobId} not found.`);
      }
    } else {
      console.log('Recent Jobs:');
      const recentJobs = state.jobs
        .sort((a, b) => new Date(b.startedAt) - new Date(a.startedAt))
        .slice(0, 10);
      if (recentJobs.length === 0) {
        console.log('No jobs found.');
      } else {
        recentJobs.forEach(job => {
          console.log(`- ${job.id} [${job.status}] (${job.startedAt})`);
        });
      }
    }
    process.exit(0);
  } else if (command === 'result') {
    const jobId = rawArgs[0];
    if (!jobId) {
      console.error('Usage: gemini-companion result <job-id>');
      process.exit(1);
    }
    const job = state.jobs.find(j => j.id === jobId);
    if (!job) {
      console.error(`Job ${jobId} not found.`);
      process.exit(1);
    }
    if (fs.existsSync(job.logFile)) {
      console.log(fs.readFileSync(job.logFile, 'utf8'));
    } else {
      console.error(`Log file not found: ${job.logFile}`);
    }
    process.exit(0);
  } else if (command === 'cancel') {
    const jobId = rawArgs[0];
    if (!jobId) {
      console.error('Usage: gemini-companion cancel <job-id>');
      process.exit(1);
    }
    const job = state.jobs.find(j => j.id === jobId);
    if (!job) {
      console.error(`Job ${jobId} not found.`);
      process.exit(1);
    }
    if (job.status === 'running' && job.pid) {
      try {
        process.kill(job.pid, 'SIGTERM');
        upsertJob(cwd, { id: jobId, status: 'cancelled', completedAt: new Date().toISOString() });
        console.log(`Job ${jobId} cancelled.`);
      } catch (err) {
        console.error(`Failed to cancel job: ${err.message}`);
      }
    } else {
      console.log(`Job ${jobId} is not running (status: ${job.status}).`);
    }
    process.exit(0);
  } else if (command === 'task') {
    // task <action> [...options]
    // action: review | rescue
    const [action, ...args] = rawArgs;
    
    if (!action) {
      console.error('Usage: gemini-companion task <review|rescue> [...options]');
      process.exit(1);
    }

    let useBackground = false;
    let useResume = false;
    let baseBranch = null;
    const additionalArgs = [];

    for (let i = 0; i < args.length; i++) {
      const arg = args[i];
      if (arg === '--background') {
        useBackground = true;
      } else if (arg === '--resume') {
        useResume = true;
      } else if (arg === '--base') {
        const nextArg = args[i + 1];
        if (nextArg && !nextArg.startsWith('-')) {
          baseBranch = nextArg;
          i++;
        } else {
          console.error('Error: --base requires a branch name.');
          process.exit(1);
        }
      } else {
        additionalArgs.push(arg);
      }
    }

    const geminiArgs = [action];
    if (baseBranch) {
      geminiArgs.push('--base', baseBranch);
    }
    geminiArgs.push(...additionalArgs);

    const sessionId = useResume ? state.lastSessionId : null;

    if (useBackground) {
      const jobId = `${action}-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
      const stateDir = resolveStateDir(cwd);
      const workerPath = path.join(__dirname, 'worker.mjs');
      
      const logFile = path.join(stateDir, `${jobId}.log`);
      const logFd = fs.openSync(logFile, 'a');

      // We need to pass arguments carefully to the worker
      const workerArgs = [workerPath, jobId, cwd, ...geminiArgs];
      if (sessionId && !geminiArgs.includes('-r') && !geminiArgs.includes('--session-id')) {
        workerArgs.push('-r', sessionId);
      }

      const child = spawn(process.execPath, workerArgs, {
        detached: true,
        stdio: ['ignore', logFd, logFd]
      });

      child.unref();

      console.log(`Background task started. Job ID: ${jobId}`);
      console.log(`Log file: ${logFile}`);
      console.log(`To view logs: tail -f "${logFile}"`);
      process.exit(0);
    } else {
      const result = await runGemini(geminiArgs, { cwd, sessionId });
      if (result.stdout) process.stdout.write(result.stdout);
      if (result.stderr) process.stderr.write(result.stderr);
      
      const newSessionId = extractSessionId(result.stdout);
      if (newSessionId) {
        state.lastSessionId = newSessionId;
        saveState(cwd, state);
        console.log(`Captured new Session ID: ${newSessionId}`);
      }

      if (result.error) {
        console.error('Error executing Gemini:', result.error.message);
      }
      
      process.exit(result.status ?? (result.error ? 1 : 0));
    }
  } else {
    console.error(`Unknown command: ${command}`);
    process.exit(1);
  }
}

main().catch((err) => {
  console.error('Companion fatal error:', err);
  process.exit(1);
});
