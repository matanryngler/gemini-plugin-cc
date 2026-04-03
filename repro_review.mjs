import fs from 'node:fs';
import path from 'node:path';
import { loadState, saveState, resolveStateDir } from './plugins/gemini/scripts/lib/state.mjs';

const mockCwd = process.cwd();
const stateDir = resolveStateDir(mockCwd);
const stateFile = path.join(stateDir, 'state.json');

console.log('Testing malformed JSON...');
fs.writeFileSync(stateFile, '{ malformed: json '); // Intentionally malformed
try {
  loadState(mockCwd);
  console.log('FAIL: loadState did not throw on malformed JSON (or handled it silently)');
} catch (e) {
  console.log('PASS: loadState threw on malformed JSON:', e.message);
}

console.log('\nTesting non-atomic save (simulated)...');
// This is harder to test without actual crashes, but we can check the implementation.
// We've already seen it uses writeFileSync directly.

// Clean up
if (fs.existsSync(stateFile)) fs.unlinkSync(stateFile);
