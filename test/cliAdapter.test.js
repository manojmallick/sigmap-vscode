'use strict';

jest.mock('child_process');

const { execFile } = require('child_process');
const { buildInvocation, execute } = require('../src/cliAdapter');

describe('SigMap CLI adapter', () => {
  beforeEach(() => jest.clearAllMocks());

  test('runs script installs through Node and binaries directly', () => {
    expect(buildInvocation({ type: 'script', path: '/ws/gen-context.js' }, ['doctor', '--json']))
      .toEqual({ command: process.execPath, args: ['/ws/gen-context.js', 'doctor', '--json'] });
    expect(buildInvocation({ type: 'command', path: '/bin/sigmap' }, ['--health', '--json']))
      .toEqual({ command: '/bin/sigmap', args: ['--health', '--json'] });
  });

  test('parses JSON output from successful CLI commands', async () => {
    execFile.mockImplementation((_command, _args, _options, callback) => callback(null, '{"ok":true}', ''));
    await expect(execute('/workspace', { type: 'command', path: '/bin/sigmap' }, ['doctor', '--json']))
      .resolves.toMatchObject({ ok: true, exitCode: 0, data: { ok: true } });
  });

  test('preserves structured findings when a CLI command exits with findings', async () => {
    const error = Object.assign(new Error('exit 1'), { code: 1 });
    execFile.mockImplementation((_command, _args, _options, callback) => callback(error, '{"findings":[1]}', ''));
    await expect(execute('/workspace', { type: 'command', path: '/bin/sigmap' }, ['review-pr', '--json']))
      .resolves.toMatchObject({ ok: false, exitCode: 1, data: { findings: [1] } });
  });

  test('returns a useful result for missing CLI and malformed JSON', async () => {
    await expect(execute('/workspace', null, ['doctor', '--json']))
      .resolves.toMatchObject({ ok: false, data: null });
    execFile.mockImplementation((_command, _args, _options, callback) => callback(null, 'not json', ''));
    await expect(execute('/workspace', { type: 'command', path: '/bin/sigmap' }, ['doctor', '--json']))
      .resolves.toMatchObject({ ok: false, data: null, error: 'SigMap returned no valid JSON (exit 0): not json' });
  });
});
