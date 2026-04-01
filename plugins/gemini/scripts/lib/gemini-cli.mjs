import { spawn, spawnSync } from 'node:child_process';

/**
 * Executes the `gemini` command with the provided arguments.
 * 
 * @param {string[]} args - The arguments to pass to the `gemini` command.
 * @param {Object} options - Execution options.
 * @param {string} [options.sessionId] - Optional session ID to add with `-r <id>`.
 * @param {string} [options.cwd] - The current working directory for the command.
 * @param {Object} [options.env] - Optional environment variables.
 * @returns {Promise<Object>} The result of the execution, including status, stdout, stderr, and error.
 */
export function runGemini(args, options = {}) {
  return new Promise((resolve) => {
    const finalArgs = [...args];
    // Only append sessionId if it doesn't already exist in args as -r or --session-id
    if (options.sessionId && !finalArgs.includes('-r') && !finalArgs.includes('--session-id')) {
      finalArgs.push('-r', options.sessionId);
    }
    
    const child = spawn('gemini', finalArgs, {
      cwd: options.cwd,
      env: { ...process.env, ...options.env }
    });

    let stdout = '';
    let stderr = '';
    let error = null;

    child.stdout.on('data', (data) => {
      stdout += data.toString();
    });

    child.stderr.on('data', (data) => {
      stderr += data.toString();
    });

    child.on('error', (err) => {
      error = err;
    });

    child.on('close', (code) => {
      resolve({
        status: code,
        stdout,
        stderr,
        error
      });
    });
  });
}

/**
 * Checks if the `gemini` command is available by running `gemini --version`.
 * 
 * @returns {boolean} True if the `gemini` command is available and returns a 0 exit code.
 */
export function getGeminiStatus() {
  const result = spawnSync('gemini', ['--version'], { encoding: 'utf8' });
  return result.status === 0;
}
