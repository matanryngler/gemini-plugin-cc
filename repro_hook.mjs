import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { createHash } from 'node:crypto';

const cwd = process.cwd();
const hash = createHash('sha256').update(cwd).digest('hex').slice(0, 12);
const stateDir = path.join(os.homedir(), '.gemini-plugin-cc', hash);
const stateFile = path.join(stateDir, 'state.json');

// Ensure state dir exists
if (!fs.existsSync(stateDir)) {
    fs.mkdirSync(stateDir, { recursive: true });
}

// Enable the gate in state
const state = { config: { reviewGateEnabled: true } };
fs.writeFileSync(stateFile, JSON.stringify(state));

const hookScript = path.join(cwd, 'plugins/gemini/scripts/stop-review-gate.mjs');
const mockGemini = path.join(cwd, 'mock-gemini.mjs');

function runHook(input) {
    const res = spawnSync('node', [hookScript], {
        input: JSON.stringify(input),
        env: { ...process.env, PATH: `${cwd}:${process.env.PATH}` },
        cwd: cwd,
        encoding: 'utf8'
    });
    return {
        status: res.status,
        stdout: res.stdout,
        stderr: res.stderr
    };
}

// Case 1: Normal ALLOW
console.log('Test 1: Normal ALLOW');
console.log(runHook({ last_assistant_message: 'Safe change' }));

// Case 2: BLOCK
console.log('\nTest 2: BLOCK');
console.log(runHook({ last_assistant_message: 'BLOCK this please' }));

// Case 3: Lowercase block (should it block?)
console.log('\nTest 3: lowercase block');
console.log(runHook({ last_assistant_message: 'block this please' }));

// Case 4: Missing message
console.log('\nTest 4: Missing message');
console.log(runHook({ }));

// Case 5: Large message
console.log('\nTest 5: Large message');
const largeMessage = 'A'.repeat(250000) + ' BLOCK'; 
console.log(runHook({ last_assistant_message: largeMessage }));
