import { spawn } from 'node:child_process';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { loadState, resolveStateDir } from './lib/state.mjs';
import { runGemini, getGeminiStatus } from './lib/gemini-cli.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const [command, ...rawArgs] = process.argv.slice(2);

/**
 * Main dispatcher for the gemini-companion script.
 */
async function main() {
  const cwd = process.cwd();
  const state = loadState(cwd);

  if (command === 'setup') {
    const isAvailable = getGeminiStatus();
    if (isAvailable) {
      console.log('Gemini CLI is available and configured.');
      process.exit(0);
    } else {
      console.error('Gemini CLI is NOT available. Please install it with: npm install -g @google/gemini-cli');
      process.exit(1);
    }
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
      if (args[i] === '--background') {
        useBackground = true;
      } else if (args[i] === '--resume') {
        useResume = true;
      } else if (args[i] === '--base') {
        baseBranch = args[++i];
      } else {
        additionalArgs.push(args[i]);
      }
    }

    const geminiArgs = [action];
    if (baseBranch) {
      geminiArgs.push('--base', baseBranch);
    }
    geminiArgs.push(...additionalArgs);

    const sessionId = useResume ? state.lastSessionId : null;

    if (useBackground) {
      const jobId = `${action}-${Date.now()}`;
      const stateDir = resolveStateDir(cwd);
      const workerPath = path.join(__dirname, 'worker.mjs');
      
      const out = fs.openSync(path.join(stateDir, `${jobId}.out`), 'a');
      const err = fs.openSync(path.join(stateDir, `${jobId}.err`), 'a');

      // We need to pass arguments carefully to the worker
      const workerArgs = [workerPath, jobId, cwd, ...geminiArgs];
      if (sessionId && !geminiArgs.includes('-r') && !geminiArgs.includes('--session-id')) {
        workerArgs.push('-r', sessionId);
      }

      const child = spawn(process.execPath, workerArgs, {
        detached: true,
        stdio: ['ignore', out, err]
      });

      child.unref();

      console.log(`Background task started. Job ID: ${jobId}`);
      console.log(`Log file: ${path.join(stateDir, `${jobId}.log`)}`);
      process.exit(0);
    } else {
      const result = await runGemini(geminiArgs, { cwd, sessionId });
      if (result.stdout) process.stdout.write(result.stdout);
      if (result.stderr) process.stderr.write(result.stderr);
      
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
