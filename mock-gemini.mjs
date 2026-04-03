#!/usr/bin/env node
import fs from 'node:fs';

const args = process.argv.slice(2);
if (args.includes('--version')) {
  process.stdout.write('mock-gemini 1.0.0\n');
  process.exit(0);
}

// Read from stdin if it's not a TTY
let input = '';
if (!process.stdin.isTTY) {
    try {
        input = fs.readFileSync(0, 'utf8');
    } catch (err) {}
}

if (input.toUpperCase().includes('BLOCK')) {
    process.stdout.write('BLOCK: Regression detected.\n');
} else {
    process.stdout.write('ALLOW\n');
}
process.exit(0);
