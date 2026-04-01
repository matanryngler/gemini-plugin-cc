import { spawnSync } from 'node:child_process';

/**
 * Executes the `gemini` command with the provided arguments.
 * 
 * @param {string[]} args - The arguments to pass to the `gemini` command.
 * @param {Object} options - Execution options.
 * @param {string} [options.sessionId] - Optional session ID to add with `-r <id>`.
 * @param {string} [options.cwd] - The current working directory for the command.
 * @param {Object} [options.env] - Optional environment variables.
 * @returns {Object} The result of the execution, including status, stdout, stderr, and error.
 */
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

/**
 * Checks if the `gemini` command is available by running `gemini --version`.
 * 
 * @returns {boolean} True if the `gemini` command is available and returns a 0 exit code.
 */
export function getGeminiStatus() {
  const result = spawnSync('gemini', ['--version'], { encoding: 'utf8' });
  return result.status === 0;
}
