'use strict';

jest.mock('vscode', () => ({
  commands: { registerCommand: jest.fn(() => ({ dispose: jest.fn() })) },
  window: {
    createWebviewPanel: jest.fn(),
    showTextDocument: jest.fn(),
    showWarningMessage: jest.fn(),
    showInformationMessage: jest.fn(),
    showQuickPick: jest.fn(),
    showOpenDialog: jest.fn(),
  },
  workspace: { openTextDocument: jest.fn() },
  languages: { createDiagnosticCollection: jest.fn(() => ({ set: jest.fn(), dispose: jest.fn() })) },
  Uri: { file: jest.fn(file => ({ scheme: 'file', fsPath: file })) },
  env: { clipboard: { writeText: jest.fn() } },
  ViewColumn: { Beside: 2 },
  Position: class Position { constructor(line, character) { this.line = line; this.character = character; } },
  Range: class Range { constructor(start, end) { this.start = start; this.end = end; } },
  Diagnostic: class Diagnostic { constructor(range, message, severity) { this.range = range; this.message = message; this.severity = severity; } },
  DiagnosticSeverity: { Error: 0, Warning: 1, Information: 2 },
}));

jest.mock('../src/cliAdapter', () => ({ execute: jest.fn() }));

const vscode = require('vscode');
const fs = require('fs');
const { execute } = require('../src/cliAdapter');
const { createWorkbench, renderWorkbenchHtml } = require('../src/workbench');

function makePanel() {
  return {
    webview: {
      cspSource: 'vscode-webview://test',
      html: '',
      postMessage: jest.fn(),
      onDidReceiveMessage: jest.fn(),
    },
    onDidDispose: jest.fn(),
    dispose: jest.fn(),
  };
}

function makeWorkbench(overrides = {}) {
  const panel = makePanel();
  vscode.window.createWebviewPanel.mockReturnValue(panel);
  const context = { subscriptions: [] };
  const deps = Object.assign({
    activeRoot: () => '/workspace',
    workspaceRoots: () => [{ path: '/workspace', name: 'workspace' }],
    rootForUri: () => '/workspace',
    reviewBaseRef: () => '',
    ensureRunner: jest.fn(async () => ({ type: 'command', path: '/bin/sigmap' })),
    runQueryJson: async () => [],
  }, overrides);
  const workbench = createWorkbench(context, deps);
  workbench.openWorkbench();
  return {
    panel,
    context,
    deps,
    workbench,
    handle: panel.webview.onDidReceiveMessage.mock.calls[0][0],
  };
}

describe('SigMap workbench', () => {
  beforeEach(() => jest.clearAllMocks());
  afterEach(() => jest.restoreAllMocks());

  test('renders all five workflow tabs with a nonce-based content policy', () => {
    const html = renderWorkbenchHtml({ cspSource: 'vscode-webview://test' });
    expect(html).toContain('Ask');
    expect(html).toContain('Changes');
    expect(html).toContain('Working tree');
    expect(html).toContain('Branch vs base');
    expect(html).toContain('Explore');
    expect(html).toContain('Health');
    expect(html).toContain('Verify');
    expect(html).toContain('Regenerate context');
    expect(html).toContain('Copy MCP command');
    expect(html).toContain('Try a code symbol or file name, or check Health for index status.');
    expect(html).toContain('script-src \'nonce-');
    const script = html.match(/<script nonce="[^"]+">([\s\S]*?)<\/script>/)[1];
    expect(script).toContain('r.previewSignature');
    expect(() => new Function(script)).not.toThrow();
  });

  test('adds the query-matched signature to ranked Ask results', async () => {
    const panel = makePanel();
    vscode.window.createWebviewPanel.mockReturnValue(panel);
    execute.mockResolvedValue({
      data: { results: [{ rank: 1, file: 'src/math.js', score: 0.4, sigs: [
        'export function add(a, b)', 'export function multiply(a, b)',
      ], tokens: 26, previewSignature: 'export function multiply(a, b)' }] },
      exitCode: 0,
      error: '',
    });
    const workbench = createWorkbench({ subscriptions: [] }, {
      activeRoot: () => '/workspace',
      workspaceRoots: () => [{ path: '/workspace', name: 'workspace' }],
      rootForUri: () => '/workspace',
      reviewBaseRef: () => '',
      ensureRunner: async () => ({ type: 'command', path: '/bin/sigmap' }),
      runQueryJson: async () => [],
    });
    workbench.openWorkbench();
    const handler = panel.webview.onDidReceiveMessage.mock.calls[0][0];
    await handler({ type: 'query', query: 'where is multiplication implemented', root: '/workspace' });

    expect(execute).toHaveBeenCalledWith('/workspace', expect.any(Object), ['--query', 'where is multiplication implemented', '--json', '--top', '10']);
    expect(panel.webview.postMessage).toHaveBeenLastCalledWith(expect.objectContaining({
      type: 'query',
      results: [expect.objectContaining({
        file: 'src/math.js',
        previewSignature: 'export function multiply(a, b)',
      })],
    }));
  });

  test('reviews the working tree, staged files, or branch changes by selected scope', async () => {
    const panel = makePanel();
    vscode.window.createWebviewPanel.mockReturnValue(panel);
    execute.mockResolvedValue({
      data: { findings: [], summary: { filesChanged: 0, findings: 0, ok: true } },
      exitCode: 0,
      error: '',
    });
    const workbench = createWorkbench({ subscriptions: [] }, {
      activeRoot: () => '/workspace',
      workspaceRoots: () => [{ path: '/workspace', name: 'workspace' }],
      rootForUri: () => '/workspace',
      reviewBaseRef: () => 'origin/main',
      ensureRunner: async () => ({ type: 'command', path: '/bin/sigmap' }),
      runQueryJson: async () => [],
    });
    workbench.openWorkbench();
    const handler = panel.webview.onDidReceiveMessage.mock.calls[0][0];

    await handler({ type: 'changes', root: '/workspace' });
    await handler({ type: 'changes', scope: 'staged', root: '/workspace' });
    await handler({ type: 'changes', scope: 'branch', base: 'origin/main', root: '/workspace' });

    expect(execute).toHaveBeenNthCalledWith(1, '/workspace', expect.any(Object), ['review-pr', '--json', '--worktree']);
    expect(execute).toHaveBeenNthCalledWith(2, '/workspace', expect.any(Object), ['review-pr', '--json', '--staged']);
    expect(execute).toHaveBeenNthCalledWith(3, '/workspace', expect.any(Object), ['review-pr', '--json', '--base', 'origin/main']);
    expect(panel.webview.postMessage).toHaveBeenLastCalledWith(expect.objectContaining({ type: 'changes', scope: 'branch' }));
  });

  test('opens the workbench and initializes every workspace root', async () => {
    const panel = makePanel();
    vscode.window.createWebviewPanel.mockReturnValue(panel);
    const context = { subscriptions: [] };
    const deps = {
      activeRoot: () => '/workspace/a',
      workspaceRoots: () => [
        { path: '/workspace/a', name: 'a' },
        { path: '/workspace/b', name: 'b' },
      ],
      rootForUri: () => '/workspace/a',
      reviewBaseRef: () => '',
      ensureRunner: jest.fn(async () => ({ type: 'command', path: '/bin/sigmap' })),
      runQueryJson: jest.fn(async () => []),
    };
    const workbench = createWorkbench(context, deps);
    workbench.openWorkbench();

    const handler = panel.webview.onDidReceiveMessage.mock.calls[0][0];
    await handler({ type: 'ready' });
    expect(panel.webview.postMessage).toHaveBeenCalledWith(expect.objectContaining({
      type: 'initialize',
      activeRoot: '/workspace/a',
      roots: [{ path: '/workspace/a', name: 'a' }, { path: '/workspace/b', name: 'b' }],
      cliFound: true,
    }));
    expect(context.subscriptions.length).toBeGreaterThanOrEqual(5);
  });

  test('runs diagnostics and keeps doctor data for the Health view', async () => {
    const panel = makePanel();
    vscode.window.createWebviewPanel.mockReturnValue(panel);
    execute.mockImplementation(async (_root, _runner, args) => {
      if (args[0] === 'doctor') return { data: { checks: [{ id: 'index', label: 'Index', status: 'ok', detail: 'fresh' }] }, error: '' };
      if (args[0] === '--health') return { data: { grade: 'A', score: 99 }, error: '' };
      return { stdout: 'SigMap v8.90.0', error: '' };
    });
    const workbench = createWorkbench({ subscriptions: [] }, {
      activeRoot: () => '/workspace',
      workspaceRoots: () => [{ path: '/workspace', name: 'workspace' }],
      rootForUri: () => '/workspace',
      reviewBaseRef: () => '',
      ensureRunner: async () => ({ type: 'command', path: '/bin/sigmap' }),
      runQueryJson: async () => [],
    });
    workbench.openWorkbench();
    const handler = panel.webview.onDidReceiveMessage.mock.calls[0][0];
    await handler({ type: 'health', root: '/workspace' });

    expect(execute).toHaveBeenCalledWith('/workspace', expect.any(Object), ['doctor', '--json']);
    expect(panel.webview.postMessage).toHaveBeenLastCalledWith(expect.objectContaining({
      type: 'health',
      version: '8.90.0',
      health: { grade: 'A', score: 99 },
      doctor: { checks: [{ id: 'index', label: 'Index', status: 'ok', detail: 'fresh', fix: '' }] },
    }));
  });

  test('publishes plan findings as Problems diagnostics and keeps the file actionable', async () => {
    const panel = makePanel();
    const diagnosticCollection = { set: jest.fn(), dispose: jest.fn() };
    vscode.window.createWebviewPanel.mockReturnValue(panel);
    vscode.languages.createDiagnosticCollection.mockReturnValue(diagnosticCollection);
    vscode.window.showOpenDialog.mockResolvedValue([{ fsPath: '/workspace/plan.md' }]);
    vscode.workspace.openTextDocument.mockResolvedValue({
      lineCount: 12,
      lineAt: line => ({ range: { end: { line, character: 28 } } }),
    });
    execute.mockResolvedValue({
      data: { issues: [{ type: 'missing-file', ref: 'src/nope.js', line: 4, severity: 'warn', message: 'Missing file' }] },
      exitCode: 1,
      stdout: '',
      error: '',
    });
    const context = { subscriptions: [] };
    const workbench = createWorkbench(context, {
      activeRoot: () => '/workspace',
      workspaceRoots: () => [{ path: '/workspace', name: 'workspace' }],
      rootForUri: () => '/workspace',
      reviewBaseRef: () => '',
      ensureRunner: async () => ({ type: 'command', path: '/bin/sigmap' }),
      runQueryJson: async () => [],
    });
    workbench.openWorkbench();
    const handler = panel.webview.onDidReceiveMessage.mock.calls[0][0];
    await handler({ type: 'chooseVerify', mode: 'plan', root: '/workspace' });

    expect(execute).toHaveBeenCalledWith('/workspace', expect.any(Object), ['verify-plan', '/workspace/plan.md', '--json']);
    expect(diagnosticCollection.set).toHaveBeenCalledWith(
      { scheme: 'file', fsPath: '/workspace/plan.md' },
      [expect.objectContaining({
        message: 'Missing file',
        severity: vscode.DiagnosticSeverity.Warning,
        source: 'SigMap',
        code: 'missing-file',
        range: expect.objectContaining({ start: expect.objectContaining({ line: 3 }) }),
      })],
    );
    expect(panel.webview.postMessage).toHaveBeenLastCalledWith(expect.objectContaining({
      type: 'verification', file: '/workspace/plan.md', root: '/workspace', exitCode: 1,
    }));
  });

  test('runs health actions against the selected multi-root workspace', async () => {
    const panel = makePanel();
    const regenerateWorkspace = jest.fn(async () => {});
    vscode.window.createWebviewPanel.mockReturnValue(panel);
    const workbench = createWorkbench({ subscriptions: [] }, {
      activeRoot: () => '/workspace/a',
      workspaceRoots: () => [
        { path: '/workspace/a', name: 'a' },
        { path: '/workspace/b', name: 'b' },
      ],
      rootForUri: () => '/workspace/a',
      reviewBaseRef: () => '',
      regenerateWorkspace,
      ensureRunner: async root => ({ type: 'command', path: '/bin/sigmap-' + root.split('/').pop() }),
      runQueryJson: async () => [],
    });
    workbench.openWorkbench();
    const handler = panel.webview.onDidReceiveMessage.mock.calls[0][0];
    await handler({ type: 'healthAction', action: 'regenerate', root: '/workspace/b' });

    expect(regenerateWorkspace).toHaveBeenCalledWith('/workspace/b', { type: 'command', path: '/bin/sigmap-b' });
    expect(panel.webview.postMessage).toHaveBeenLastCalledWith(expect.objectContaining({
      type: 'healthActionResult', message: 'Context regeneration finished.',
    }));
  });

  test('handles missing workspaces and opens only files inside the workspace', async () => {
    const empty = makeWorkbench({ activeRoot: () => null, workspaceRoots: () => [] });
    await empty.handle({ type: 'ready' });
    expect(empty.panel.webview.postMessage).toHaveBeenLastCalledWith(expect.objectContaining({
      type: 'initialize', workspaceAvailable: false, cliFound: false,
    }));
    await empty.handle({ type: 'query', query: 'anything' });
    expect(empty.panel.webview.postMessage).toHaveBeenLastCalledWith(expect.objectContaining({
      type: 'error', title: 'Workspace required',
    }));

    const harness = makeWorkbench();
    const exists = jest.spyOn(fs, 'existsSync').mockReturnValue(false);
    await harness.handle({ type: 'openFile', file: '../outside.js', root: '/workspace' });
    await harness.handle({ type: 'openFile', file: 'src/missing.js', root: '/workspace' });
    expect(harness.panel.webview.postMessage).toHaveBeenLastCalledWith(expect.objectContaining({
      type: 'error', title: 'File not found', message: 'src/missing.js',
    }));
    exists.mockImplementation(file => file === '/workspace/src/math.js');
    await harness.handle({ type: 'openFile', file: 'src/math.js', root: '/workspace' });
    expect(vscode.window.showTextDocument).toHaveBeenCalledWith({ scheme: 'file', fsPath: '/workspace/src/math.js' });
  });

  test('covers health actions, missing CLI, and actionable context errors', async () => {
    const missingCli = makeWorkbench({ ensureRunner: async () => null });
    await missingCli.handle({ type: 'health', root: '/workspace' });
    expect(missingCli.panel.webview.postMessage).toHaveBeenLastCalledWith(expect.objectContaining({
      type: 'health', error: 'SigMap CLI was not found.', version: '',
    }));
    await missingCli.handle({ type: 'query', query: 'multiply', root: '/workspace' });
    expect(missingCli.panel.webview.postMessage).toHaveBeenLastCalledWith(expect.objectContaining({
      type: 'query', results: [], exitCode: null,
    }));

    const harness = makeWorkbench({
      regenerateWorkspace: async () => false,
      findContextFile: root => root + '/generated.md',
    });
    const exists = jest.spyOn(fs, 'existsSync').mockReturnValue(true);
    await harness.handle({ type: 'healthAction', action: 'regenerate', root: '/workspace' });
    expect(harness.panel.webview.postMessage).toHaveBeenLastCalledWith(expect.objectContaining({
      type: 'healthActionResult', message: expect.stringContaining('did not complete'),
    }));
    await harness.handle({ type: 'healthAction', action: 'openContext', root: '/workspace' });
    expect(vscode.window.showTextDocument).toHaveBeenCalledWith({ scheme: 'file', fsPath: '/workspace/generated.md' });
    await harness.handle({ type: 'healthAction', action: 'copyMcp', root: '/workspace' });
    expect(vscode.env.clipboard.writeText).toHaveBeenCalledWith('sigmap --mcp');
    exists.mockReturnValue(false);
    await harness.handle({ type: 'healthAction', action: 'openContext', root: '/workspace' });
    expect(harness.panel.webview.postMessage).toHaveBeenLastCalledWith(expect.objectContaining({
      type: 'healthActionResult', message: expect.stringContaining('No generated context file'),
    }));
  });

  test('reviews fallback scopes, loads architecture, and handles verify cancellation and paths', async () => {
    const harness = makeWorkbench();
    execute.mockResolvedValue({ data: { modules: [] }, exitCode: 0, stdout: '', error: '' });
    await harness.handle({ type: 'changes', scope: 'branch', root: '/workspace' });
    await harness.handle({ type: 'changes', staged: true, root: '/workspace' });
    expect(execute).toHaveBeenNthCalledWith(1, '/workspace', expect.any(Object), ['review-pr', '--json']);
    expect(execute).toHaveBeenNthCalledWith(2, '/workspace', expect.any(Object), ['review-pr', '--json', '--staged']);

    await harness.handle({ type: 'explore', root: '/workspace' });
    expect(execute).toHaveBeenLastCalledWith('/workspace', expect.any(Object), ['wiki', '--json']);
    expect(harness.panel.webview.postMessage).toHaveBeenLastCalledWith(expect.objectContaining({
      type: 'explore', wiki: expect.objectContaining({ modules: [] }),
    }));

    vscode.window.showOpenDialog.mockResolvedValue(undefined);
    await harness.handle({ type: 'chooseVerify', mode: 'answer', root: '/workspace' });
    vscode.window.showOpenDialog.mockResolvedValue([{ fsPath: '/outside/answer.md' }]);
    await harness.handle({ type: 'chooseVerify', mode: 'answer', root: '/workspace' });
    expect(harness.panel.webview.postMessage).toHaveBeenLastCalledWith(expect.objectContaining({
      type: 'error', title: 'Choose a file inside this workspace',
    }));
  });

  test('runs editor actions and safely handles unsupported or unavailable targets', async () => {
    const harness = makeWorkbench();
    vscode.workspace.openTextDocument.mockResolvedValue({ language: 'json', content: '{}' });
    const document = { lineCount: 2, lineAt: line => ({ range: { end: { line, character: 20 } } }) };
    vscode.workspace.openTextDocument.mockImplementation(async value => value && value.scheme === 'file' ? document : value);
    execute.mockResolvedValue({ data: { issues: [] }, exitCode: 0, stdout: '', stderr: '', error: '' });
    const file = { scheme: 'file', fsPath: '/workspace/src/math.js' };
    await harness.workbench.runEditorAction('explain', file);
    await harness.workbench.runEditorAction('impact', file);
    await harness.workbench.runEditorAction('plan', file);
    await harness.workbench.runEditorAction('answer', file);
    expect(execute).toHaveBeenNthCalledWith(1, '/workspace', expect.any(Object), ['explain', 'src/math.js', '--json']);
    expect(execute).toHaveBeenNthCalledWith(2, '/workspace', expect.any(Object), ['--impact', 'src/math.js', '--json']);
    expect(execute).toHaveBeenNthCalledWith(3, '/workspace', expect.any(Object), ['verify-plan', 'src/math.js', '--json']);
    expect(execute).toHaveBeenNthCalledWith(4, '/workspace', expect.any(Object), ['verify', 'src/math.js', '--json']);

    await harness.workbench.runEditorAction('explain', { scheme: 'untitled', fsPath: '/workspace/a.js' });
    await harness.workbench.runEditorAction('unknown', file);
    await harness.workbench.runEditorAction('explain', { scheme: 'file', fsPath: '/outside/a.js' });
    expect(vscode.window.showWarningMessage).toHaveBeenCalledWith('SigMap: open a file inside the current workspace.');
  });

  test('asks about selections, handles empty results, and opens only valid ranked files', async () => {
    const harness = makeWorkbench();
    const file = '/workspace/src/math.js';
    const uri = { scheme: 'file', fsPath: file };
    vscode.window.activeTextEditor = {
      document: { uri, getText: () => 'multiply(a, b)' },
      selection: {},
    };
    execute.mockResolvedValue({ data: { results: [{ file: 'src/math.js', score: 0.5, sigs: ['multiply(a, b)'] }] }, exitCode: 0 });
    vscode.window.showQuickPick.mockResolvedValue({ file: 'src/math.js' });
    jest.spyOn(fs, 'existsSync').mockImplementation(candidate => candidate === file);
    await harness.workbench.askAboutSelection(uri);
    expect(execute).toHaveBeenCalledWith('/workspace', expect.any(Object), [
      '--query', 'Explain this code and where it is used: multiply(a, b)', '--json', '--top', '10',
    ]);
    expect(vscode.window.showTextDocument).toHaveBeenCalledWith({ scheme: 'file', fsPath: file });

    execute.mockResolvedValueOnce({ data: { results: [] }, exitCode: 0 });
    vscode.window.activeTextEditor.document.getText = () => '';
    await harness.workbench.askAboutSelection(uri);
    expect(vscode.window.showInformationMessage).toHaveBeenCalledWith(expect.stringContaining('Try a code symbol'));

    execute.mockResolvedValueOnce({ data: { results: [{ file: 'src/math.js', score: 0.5, sigs: [] }] }, exitCode: 0 });
    vscode.window.showQuickPick.mockResolvedValueOnce({ file: '../outside.js' });
    await harness.workbench.askAboutSelection(uri);
    expect(vscode.window.showWarningMessage).toHaveBeenCalledWith(expect.stringContaining('unavailable inside this workspace'));

    await harness.workbench.askAboutSelection({ scheme: 'untitled', fsPath: file });
    await harness.workbench.askAboutSelection({ scheme: 'file', fsPath: '/outside/math.js' });
  });
});
