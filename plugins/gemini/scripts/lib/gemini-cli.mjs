import { spawn, spawnSync } from 'node:child_process';

/**
 * Executes the `gemini` command with the provided arguments.
 * 
 * @param {string[]} args - The arguments to pass to the `gemini` command.
 * @param {Object} options - Execution options.
 * @param {string} [options.sessionId] - Optional session ID to add with `-r <id>`.
 * @param {string} [options.cwd] - The current working directory for the command.
 * @param {string} [options.env] - Optional environment variables.
 * @param {string|string[]} [options.stdio] - Optional stdio configuration for spawn.
 * @param {string} [options.input] - Optional input string to pipe to stdin.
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
      env: { ...process.env, ...options.env },
      stdio: options.stdio || 'pipe'
    });

    if (options.input && child.stdin) {
      child.stdin.write(options.input);
      child.stdin.end();
    }


    let stdout = '';
    let stderr = '';
    let error = null;

    if (child.stdout) {
      child.stdout.on('data', (data) => {
        stdout += data.toString();
      });
    }

    if (child.stderr) {
      child.stderr.on('data', (data) => {
        stderr += data.toString();
      });
    }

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
 * Extracts a session ID from Gemini CLI output.
 * 
 * @param {string} stdout - The output to search.
 * @returns {string|null} The extracted session ID or null.
 */
export function extractSessionId(stdout) {
  if (!stdout) return null;
  const match = stdout.match(/Session ID: ([a-zA-Z0-9-]+)/i) || 
                stdout.match(/session: ([a-zA-Z0-9-]+)/i);
  return match ? match[1] : null;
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
