#!/usr/bin/env node
// Claude Code hook -> dsh-pet work-status animations.
// Reads Claude Code hook JSON on stdin, maps it to a pet session event, POSTs it to dsh-pet-standalone.
// Always exits 0 with no output: a missing pet must never block Claude Code.
// Port: DSH_PET_PORT (default 3080, same as dsh-pet-standalone).
// SessionStart: if the pet isn't running, launch dsh-pet-standalone detached (survives the session).
import { spawn } from 'node:child_process';

let raw = '';
for await (const chunk of process.stdin) raw += chunk;

/** @returns {object[]} pet session events to send (zero or more) */
function toEvents(h) {
  const name = h.tool_name === 'AskUserQuestion' ? 'ask_user_question' : h.tool_name;
  switch (h.hook_event_name) {
    case 'UserPromptSubmit':
      return [{ type: 'turn/start' }];
    case 'PreToolUse':
      return [{ type: 'tool/call', data: { name } }];
    case 'PostToolUse':
      return h.tool_name === 'TodoWrite'
        ? [{ type: 'tool/result' }, { type: 'todo/write', data: { todos: h.tool_input?.todos ?? [] } }]
        : [{ type: 'tool/result' }];
    case 'PermissionRequest':
      return [{ type: 'approval/asked' }];
    case 'Stop':
      return [{ type: 'turn/end', data: { reason: { kind: 'completed' } } }];
    case 'StopFailure':
      return [{ type: 'turn/end', data: { reason: { kind: 'error' } } }];
    case 'SessionEnd':
      return [{ type: 'turn/end', data: { reason: { kind: 'aborted' } } }];
    default:
      return [];
  }
}

const port = process.env.DSH_PET_PORT || 3080;

try {
  const hook = JSON.parse(raw);
  if (hook.hook_event_name === 'SessionStart') {
    const up = await fetch(`http://127.0.0.1:${port}/health`, { signal: AbortSignal.timeout(500) }).then(
      (r) => r.ok,
      () => false,
    );
    if (!up) {
      const args = process.env.DSH_PET_PORT ? ['--port', String(port)] : [];
      spawn('dsh-pet-standalone', args, { detached: true, stdio: 'ignore' })
        .on('error', () => {})
        .unref();
    }
  }
  const session = { id: `claude-code:${hook.session_id ?? 'unknown'}` };
  const url = `http://127.0.0.1:${port}/session-event`;
  for (const event of toEvents(hook)) {
    await fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ session, event }),
      signal: AbortSignal.timeout(500),
    });
  }
} catch {
  // ponytail: pet not running / wrong port -> stay silent; hooks must not affect Claude Code
}
process.exit(0);
