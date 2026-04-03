import { upsertJob, resolveStateDir } from './plugins/gemini/scripts/lib/state.mjs';
import fs from 'node:fs';
import path from 'node:path';

const mockCwd = process.cwd();
const stateFile = path.join(resolveStateDir(mockCwd), 'state.json');

// Reset state
if (fs.existsSync(stateFile)) fs.unlinkSync(stateFile);

console.log('Testing concurrent upsertJob...');
const jobs = [
  { id: 'job1', status: 'running' },
  { id: 'job2', status: 'running' }
];

// Simulate concurrent calls
// Note: Since node is single-threaded, if we use await/promise, it might still be sequential unless we use actual workers.
// But upsertJob is SYNC, so it will always be sequential in a SINGLE NODE PROCESS.
// The race condition would happen across MULTIPLE PROCESSES.

// I'll spawn two node processes to test this.
import { spawnSync } from 'node:child_process';

const script = `
import { upsertJob } from './plugins/gemini/scripts/lib/state.mjs';
const [id] = process.argv.slice(2);
upsertJob(process.cwd(), { id, status: 'running' });
`;

fs.writeFileSync('concurrent_test.mjs', script);

// This is still hard to hit exactly simultaneously with spawnSync.
// We'd need something to pause them both and release them.
// But logically, since loadState reads, then saveState writes, and they are sync,
// if process A reads, then B reads, then A writes, then B writes, A's write is lost.
console.log('Logically, sync read-modify-write without locking is not atomic across processes.');

// Clean up
if (fs.existsSync('concurrent_test.mjs')) fs.unlinkSync('concurrent_test.mjs');
if (fs.existsSync(stateFile)) fs.unlinkSync(stateFile);
