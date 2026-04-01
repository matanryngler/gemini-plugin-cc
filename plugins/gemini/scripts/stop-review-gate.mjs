import fs from 'node:fs';
import { loadState } from './lib/state.mjs';
import { runGemini } from './lib/gemini-cli.mjs';

/**
 * Standard Claude Code hook input includes 'last_assistant_message'.
 * This script reads it from stdin, runs an adversarial review via Gemini,
 * and blocks the operation if regressions are detected.
 */
async function main() {
  const input = fs.readFileSync(0, 'utf8');
  if (!input) {
    process.exit(0);
  }

  let hookInput;
  try {
    hookInput = JSON.parse(input);
  } catch (err) {
    process.exit(0);
  }

  const state = loadState(process.cwd());
  if (!state.config || !state.config.reviewGateEnabled) {
    process.exit(0);
  }

  const lastMessage = hookInput.last_assistant_message;
  if (!lastMessage) {
    process.exit(0);
  }

  const adversarialPrompt = "Perform an adversarial review of these changes and the AI's explanation. Does it introduce regressions or miss edge cases? Return 'ALLOW' if safe or 'BLOCK: <reason>' if not.";

  const result = await runGemini(['-p', adversarialPrompt, lastMessage], {
    cwd: process.cwd(),
    sessionId: state.lastSessionId
  });

  if (result.status !== 0) {
    // If Gemini fails, we should probably allow or at least log.
    // Given it's a gate, we'll allow to not block development if the tool is down.
    process.exit(0);
  }

  const response = result.stdout.trim();
  if (response.startsWith('BLOCK')) {
    process.stderr.write(response + '\n');
    process.exit(1);
  }

  process.exit(0);
}

main().catch((err) => {
  console.error(err);
  process.exit(0); // Fail open on internal errors
});
