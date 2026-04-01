import { spawnSync } from 'node:child_process';
import path from 'node:path';

export function resolveWorkspaceRoot(cwd = process.cwd()) {
  const result = spawnSync('git', ['rev-parse', '--show-toplevel'], {
    cwd,
    encoding: 'utf8'
  });
  if (result.status === 0) {
    return result.stdout.trim();
  }
  return cwd;
}
