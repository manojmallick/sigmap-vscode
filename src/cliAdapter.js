'use strict';

const { execFile } = require('child_process');

const DEFAULT_TIMEOUT_MS = 45_000;
const MAX_BUFFER_BYTES = 8 * 1024 * 1024;

/** Build the process invocation shared by SigMap CLI operations. */
function buildInvocation(runner, args, nodePath = process.execPath) {
  if (!runner || !runner.path || !Array.isArray(args)) return null;
  if (runner.type === 'script') return { command: nodePath, args: [runner.path, ...args] };
  if (runner.type === 'command') return { command: runner.path, args: [...args] };
  return null;
}

/** Run one CLI operation. JSON on stdout is retained even when the CLI exits non-zero. */
function execute(root, runner, args, timeoutMs = DEFAULT_TIMEOUT_MS) {
  const invocation = buildInvocation(runner, args);
  if (!root || !invocation) return Promise.resolve({ ok: false, exitCode: null, data: null, stdout: '', stderr: 'SigMap CLI is unavailable.' });

  return new Promise(resolve => {
    try {
      execFile(invocation.command, invocation.args, {
        cwd: root,
        timeout: timeoutMs,
        maxBuffer: MAX_BUFFER_BYTES,
        windowsHide: true,
      }, (err, stdout, stderr) => {
        const output = String(stdout || '').replace(/^\uFEFF/, '').trim();
        let data = null;
        try { data = output ? JSON.parse(output) : null; } catch (_) {}
        const exitCode = !err ? 0 : (Number.isInteger(err.code) ? err.code : null);
        const expectsJson = args.includes('--json');
        const errorDetail = String(stderr || '').trim() ||
          (err && err.message ? String(err.message) : output);
        const error = data !== null || (!expectsJson && exitCode === 0)
          ? ''
          : 'SigMap returned no valid JSON (exit ' + (exitCode == null ? 'unknown' : exitCode) + ')' +
            (errorDetail ? ': ' + errorDetail.slice(0, 2000) : '.');
        resolve({
          ok: exitCode === 0 && (!expectsJson || data !== null),
          exitCode,
          data,
          stdout: String(stdout || ''),
          stderr: String(stderr || '').trim(),
          error,
        });
      });
    } catch (err) {
      resolve({ ok: false, exitCode: null, data: null, stdout: '', stderr: '', error: err.message });
    }
  });
}

module.exports = { DEFAULT_TIMEOUT_MS, buildInvocation, execute };
