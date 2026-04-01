import { spawnSync } from 'node:child_process';

/**
 * Resolves the absolute path to the root of the git repository.
 * Falls back to the provided directory if git is not available or not in a repo.
 *
 * @param {string} [cwd=process.cwd()] - The directory to start the search from.
 * @returns {string} The resolved workspace root.
 */
export function resolveWorkspaceRoot(cwd = process.cwd()) {
  try {
    const result = spawnSync('git', ['rev-parse', '--show-toplevel'], {
      cwd,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'], // Avoid noise from stderr
      timeout: 2000
    });

    if (result.status === 0 && result.stdout) {
      return result.stdout.trim();
    }
  } catch (error) {
    // Silently fallback if spawn fails (e.g. git not installed)
  }

  return cwd;
}
