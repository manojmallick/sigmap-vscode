'use strict';

const {
  normalizeQuery, normalizeDoctor, normalizeReview, normalizeWiki, normalizeVerification, relevantSignature,
  isWorkspaceFile, formatCliVersion, isSupportedCliVersion,
} = require('../src/workbenchModel');

describe('SigMap workbench model', () => {
  test('preserves the query-matched signature supplied by the CLI', () => {
    expect(normalizeQuery({ results: [{ file: 'src/math.js', previewSignature: 'export function multiply(a, b)' }] })[0])
      .toMatchObject({ file: 'src/math.js', previewSignature: 'export function multiply(a, b)' });
  });

  test('normalizes doctor checks for both IDE renderers', () => {
    expect(normalizeDoctor({ checks: [{ id: 'index', label: 'Signature index', status: 'warn', detail: 'stale', fix: 'regenerate' }] }))
      .toEqual([{ id: 'index', label: 'Signature index', status: 'warn', detail: 'stale', fix: 'regenerate' }]);
    expect(normalizeDoctor({})).toEqual([]);
  });

  test('normalizes review findings and summaries', () => {
    expect(normalizeReview({ summary: { findings: 1 }, findings: [{ type: 'missing-tests', file: 'src/a.js', severity: 'warn' }] }))
      .toEqual({
        summary: { findings: 1 },
        findings: [{ id: '0', type: 'missing-tests', file: 'src/a.js', severity: 'warn', message: 'missing-tests' }],
      });
    expect(normalizeReview(null).findings).toEqual([]);
  });

  test('normalizes architecture modules without requiring optional fields', () => {
    expect(normalizeWiki({ name: 'repo', files: 4, modules: [{ name: 'src', files: 3, tokens: 10, keyFiles: ['src/a.js'] }] }))
      .toEqual({ name: 'repo', fileCount: 4, modules: [{ name: 'src', files: 3, tokens: 10, keyFiles: ['src/a.js'] }] });
  });

  test('normalizes verification issues into IDE diagnostics', () => {
    expect(normalizeVerification({ issues: [
      { type: 'missing-file', ref: 'src/nope.ts', line: 4, severity: 'warn' },
      { type: 'fake-file', value: 'src/ghost.ts', location: 'L8', message: 'File is missing' },
      { type: 'fake-symbol', value: 'maybe', line: 9, confidence: 'medium' },
      { type: 'unverified', value: 'unknown', line: 10, confidence: 'low' },
    ] })).toEqual([
      { code: 'missing-file', line: 4, severity: 'warning', message: 'missing-file: src/nope.ts', id: '0' },
      { code: 'fake-file', line: 8, severity: 'error', message: 'File is missing', id: '1' },
      { code: 'fake-symbol', line: 9, severity: 'warning', message: 'fake-symbol: maybe', id: '2' },
      { code: 'unverified', line: 10, severity: 'information', message: 'unverified: unknown', id: '3' },
    ]);
  });

  test('prefers the signature that matches the Ask query and ignores question words', () => {
    const add = 'export function add(a, b)';
    const multiply = 'export function multiply(a, b)';

    expect(relevantSignature([add, multiply], 'where is multiply implemented')).toBe(multiply);
  });

  test('uses the first signature when no query term matches', () => {
    const signatures = ['export function add(a, b)', 'export function multiply(a, b)'];

    expect(relevantSignature(signatures, 'where is it implemented')).toBe(signatures[0]);
    expect(relevantSignature([], 'multiply')).toBeNull();
  });

  test('rejects file paths outside the workspace', () => {
    expect(isWorkspaceFile('/workspace', 'src/a.js')).toBe(true);
    expect(isWorkspaceFile('/workspace', '../secret.txt')).toBe(false);
    expect(isWorkspaceFile('/workspace', '/workspace-other/file')).toBe(false);
  });

  test('extracts CLI version strings', () => {
    expect(formatCliVersion('SigMap v8.89.0')).toBe('8.89.0');
    expect(formatCliVersion('unknown')).toBe('unknown');
    expect(isSupportedCliVersion('8.89.0')).toBe(false);
    expect(isSupportedCliVersion('8.90.0')).toBe(true);
    expect(isSupportedCliVersion('SigMap v8.91.1')).toBe(true);
    expect(isSupportedCliVersion('8.90.0-beta.1')).toBe(false);
  });
});
