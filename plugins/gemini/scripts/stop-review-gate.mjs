import fs from 'node:fs';
import { loadState } from './lib/state.mjs';
import { runGemini } from './lib/gemini-cli.mjs';

/**
 * Standard Claude Code hook input includes 'last_assistant_message'.
 * This script reads it from stdin, runs an adversarial review via Gemini,
 * and blocks the operation if regressions are detected.
 */
async function main() {
  let input = '';
  try {
    input = fs.readFileSync(0, 'utf8');
  } catch (err) {
    // Fail open if stdin fails
    process.exit(0);
  }
  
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
  if (!lastMessage || (typeof lastMessage === 'string' && !lastMessage.trim())) {
    process.exit(0);
  }

  const adversarialPrompt = "Perform an adversarial review of these changes and the AI's explanation. Does it introduce regressions or miss edge cases? Return 'ALLOW' if safe or 'BLOCK: <reason>' if not.";

  // Use stdin (input option) for lastMessage to handle large inputs safely
  const result = await runGemini(['-p', adversarialPrompt], {
    cwd: process.cwd(),
    sessionId: state.lastSessionId,
    input: lastMessage
  });

  if (result.status !== 0) {
    // If Gemini fails, we'll allow to not block development if the tool is down.
    process.exit(0);
  }

  const response = result.stdout.trim();
  // Case-insensitive check for BLOCK
  if (response.toUpperCase().startsWith('BLOCK')) {
    process.stderr.write(response + '\n');
    process.exit(1);
  }

  process.exit(0);
}

main().catch((err) => {
  // Use stderr for internal errors, but fail open to avoid blocking user.
  process.stderr.write(`Review gate error: ${err.message}\n`);
  process.exit(0);
});
