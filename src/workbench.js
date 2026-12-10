'use strict';

const vscode = require('vscode');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const { execute } = require('./cliAdapter');
const {
  normalizeQuery, relevantSignature, normalizeDoctor, normalizeReview, normalizeWiki, normalizeVerification,
  isWorkspaceFile, formatCliVersion, isSupportedCliVersion,
} = require('./workbenchModel');

function renderWorkbenchHtml(webview) {
  const nonce = crypto.randomBytes(16).toString('base64');
  const cspSource = (webview && webview.cspSource) || 'vscode-resource:';
  const clientScript = [
    'const vscode = acquireVsCodeApi();',
    'const rootSelect = document.getElementById("root");',
    'const status = document.getElementById("status");',
    'let output = document.querySelector("[data-panel=ask] .output");',
    'function post(type, data) { vscode.postMessage(Object.assign({type:type, root:rootSelect.value}, data || {})); }',
    'function el(tag, cls, text) { const n = document.createElement(tag); if (cls) n.className = cls; if (text !== undefined) n.textContent = text; return n; }',
    'function card(parent, title, detail, meta) { const n = el("article", "card"); n.appendChild(el("strong", "", title)); if (meta) n.appendChild(el("span", "meta", meta)); if (detail) n.appendChild(el("p", "", detail)); parent.appendChild(n); return n; }',
    'function showPanel(name) { document.querySelectorAll("[data-panel]").forEach(n => n.hidden = n.dataset.panel !== name); output = document.querySelector("[data-panel=" + name + "] .output"); document.querySelectorAll("[data-tab]").forEach(n => n.classList.toggle("selected", n.dataset.tab === name)); if (name !== "ask") post(name); }',
    'document.querySelectorAll("[data-tab]").forEach(n => n.addEventListener("click", () => showPanel(n.dataset.tab)));',
    'document.getElementById("queryForm").addEventListener("submit", e => { e.preventDefault(); const query = document.getElementById("query").value.trim(); if (query) post("query", {query:query}); });',
    'document.getElementById("review").addEventListener("click", () => post("changes", {scope:document.getElementById("scope").value, base:document.getElementById("base").value.trim()}));',
    'document.getElementById("scope").addEventListener("change", () => { document.getElementById("base").disabled = document.getElementById("scope").value !== "branch"; });',
    'document.getElementById("loadArchitecture").addEventListener("click", () => post("explore"));',
    'document.getElementById("loadHealth").addEventListener("click", () => post("health"));',
    'document.getElementById("regenerateContext").addEventListener("click", () => post("healthAction", {action:"regenerate"}));',
    'document.getElementById("openContext").addEventListener("click", () => post("healthAction", {action:"openContext"}));',
    'document.getElementById("copyMcp").addEventListener("click", () => post("healthAction", {action:"copyMcp"}));',
    'document.getElementById("verifyPlan").addEventListener("click", () => post("chooseVerify", {mode:"plan"}));',
    'document.getElementById("verifyAnswer").addEventListener("click", () => post("chooseVerify", {mode:"answer"}));',
    'rootSelect.addEventListener("change", () => { const selected = document.querySelector("[data-tab].selected"); if (selected && selected.dataset.tab !== "ask") post(selected.dataset.tab); });',
    'function openButton(parent, file, root) { if (!file) return; const b = el("button", "small", "Open file"); b.addEventListener("click", () => post("openFile", {file:file, root:root || rootSelect.value})); parent.appendChild(b); }',
    'function clear() { output.replaceChildren(); }',
    'function renderQuery(results, data) { output = document.querySelector("[data-panel=ask] .output"); clear(); if (!results.length) { card(output, data.error ? "Search unavailable" : "No matches", data.error || "Try a code symbol or file name, or check Health for index status.", data.exitCode == null ? "" : "exit " + data.exitCode); return; } if (data.exitCode !== 0) card(output, "SigMap report status", data.error || "The CLI returned structured search results with a non-zero exit status.", "exit " + (data.exitCode == null ? "unknown" : data.exitCode)); results.forEach(r => { const sigs = r.sigs || []; const detail = (r.previewSignature ? [r.previewSignature].concat(sigs.filter(sig => sig !== r.previewSignature).slice(0, 2)) : sigs.slice(0, 3)).join(" · "); const n = card(output, (r.rank || "") + "  " + r.file, detail, "score " + (r.score || 0) + " · " + (r.tokens || 0) + " tokens"); openButton(n, r.file, data.root); }); }',
    'function renderHealth(data) { output = document.querySelector("[data-panel=health] .output"); clear(); const h = data.health || {}; const age = h.daysSinceRegen == null ? "freshness unavailable" : h.daysSinceRegen + " day(s) since regeneration"; const coverage = h.coverageIncludedFiles != null && h.coverageTotalFiles != null ? h.coverageIncludedFiles + "/" + h.coverageTotalFiles + " files covered" : (h.coverage == null ? "coverage unavailable" : h.coverage + "% coverage"); card(output, "Health " + (h.grade || "—"), "Score " + (h.score == null ? "—" : h.score + "/100") + " · " + (h.tokens || 0) + " tokens · " + age + " · " + coverage, data.version || "CLI not detected"); card(output, "CLI compatibility", data.cliSupported ? "All v5 Workbench commands are supported." : "Upgrade SigMap CLI to v8.90.0 or later for the full Workbench.", data.cliSupported ? "compatible" : "upgrade required"); const failed = []; if (data.doctorExitCode != null && data.doctorExitCode !== 0) failed.push("doctor exit " + data.doctorExitCode); if (data.healthExitCode != null && data.healthExitCode !== 0) failed.push("health exit " + data.healthExitCode); if (failed.length) card(output, "CLI report status", "The CLI returned structured health data with a non-zero exit status.", failed.join(" · ")); const checks = data.doctor ? data.doctor.checks || [] : []; if (!checks.length) card(output, "Doctor unavailable", data.error || "Run SigMap Doctor after installing a compatible CLI."); checks.forEach(c => card(output, c.label || c.id, c.detail || "", (c.status || "unknown") + (c.fix ? " · Fix: " + c.fix : ""))); }',
    'function renderChanges(data) { output = document.querySelector("[data-panel=changes] .output"); clear(); if (!data.review) { card(output, "Review unavailable", data.error || "SigMap could not return a review report.", "exit " + (data.exitCode == null ? "unknown" : data.exitCode)); return; } const normalized = data.review; const summary = normalized.summary || {}; const scope = data.scope === "staged" ? "staged changes" : data.scope === "branch" ? "branch diff" : "working tree"; const exit = "exit " + (data.exitCode == null ? "unknown" : data.exitCode); card(output, "Review summary", (summary.filesChanged || 0) + " changed files · " + (summary.findings || normalized.findings.length) + " findings", scope + " · " + (summary.ok ? "clean" : "review recommended") + " · " + exit); if (!normalized.findings.length) card(output, "No findings", "The " + scope + " has no reported review findings."); normalized.findings.forEach(f => { const n = card(output, f.type, f.message, f.severity + (f.file ? " · " + f.file : "")); openButton(n, f.file, data.root); }); }',
    'function renderExplore(data) { output = document.querySelector("[data-panel=explore] .output"); clear(); if (!data.wiki) { card(output, "Architecture map unavailable", data.error || "SigMap could not return an architecture report.", "exit " + (data.exitCode == null ? "unknown" : data.exitCode)); return; } const wiki = data.wiki; card(output, wiki.name + " architecture", wiki.fileCount + " indexed files", "exit " + (data.exitCode == null ? "unknown" : data.exitCode)); wiki.modules.forEach(m => { const n = card(output, m.name, m.keyFiles.join(" · "), m.files + " files · " + m.tokens + " tokens"); if (m.keyFiles.length) openButton(n, m.keyFiles[0], data.root); }); if (!wiki.modules.length) card(output, "No architecture modules", "The report contains no modules."); }',
    'function renderVerification(data) { output = document.querySelector("[data-panel=verify] .output"); clear(); const result = data.result || {}; const issues = Array.isArray(result.issues) ? result.issues : []; const summary = result.summary || {}; const coverage = summary.coverage || {}; const limited = coverage.vacuous || (coverage.index && coverage.index !== "ok"); const detail = data.error || (issues.length ? issues.length + " finding(s) need review." : limited ? "No issues in checked claims, but verification coverage is limited." : "No issues in the checked claims." ); card(output, data.title || "Verification", detail, "exit " + (data.exitCode == null ? "unknown" : data.exitCode)); issues.forEach(issue => { const line = issue.line || (String(issue.location || "").match(/L(\\d+)/i) || [])[1] || 1; const item = card(output, (issue.type || "Finding") + " · L" + line, issue.message || issue.ref || issue.value || "Review this claim.", (issue.severity || issue.confidence || "finding") + (issue.suggestion ? " · Suggested: " + issue.suggestion : "")); openButton(item, data.file, data.root); }); if (!data.result) { const pre = el("pre", "json"); pre.textContent = data.raw || data.error || "SigMap returned no JSON report."; output.appendChild(pre); } }',
    'window.addEventListener("message", event => { const m = event.data || {}; if (m.root && rootSelect.value && m.root !== rootSelect.value) return; if (m.type === "initialize") { rootSelect.replaceChildren(); m.roots.forEach(r => { const o = document.createElement("option"); o.value = r.path; o.textContent = r.name; rootSelect.appendChild(o); }); rootSelect.value = m.activeRoot || (m.roots[0] && m.roots[0].path) || ""; document.getElementById("base").value = m.baseRef || ""; rootSelect.disabled = m.workspaceAvailable === false; status.textContent = m.workspaceAvailable === false ? \"Open a workspace" : (m.cliFound ? \"CLI detected" : \"CLI not found"); } else if (m.type === "loading") { status.textContent = m.label || "Working…"; } else if (m.type === "query") { status.textContent = "Ask"; renderQuery(m.results || [], m); } else if (m.type === "health") { status.textContent = "Health"; renderHealth(m); } else if (m.type === "healthActionResult") { status.textContent = m.message || "Health action complete"; } else if (m.type === "changes") { status.textContent = "Changes"; renderChanges(m); } else if (m.type === "explore") { status.textContent = "Explore"; renderExplore(m); } else if (m.type === "verification") { status.textContent = "Verification"; renderVerification(m); } else if (m.type === "error") { status.textContent = "SigMap"; clear(); card(output, m.title || "SigMap could not complete this action", m.message || "Check the CLI and workspace settings."); } });',
    'post("ready");',
  ].join('\n');

  return [
    '<!doctype html><html lang="en"><head><meta charset="UTF-8">',
    '<meta name="viewport" content="width=device-width, initial-scale=1.0">',
    '<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; style-src ' + cspSource + ' \'nonce-' + nonce + '\'; script-src \'nonce-' + nonce + '\';">',
    '<title>SigMap Workbench</title>',
    '<style nonce="' + nonce + '">',
    ':root{color-scheme:light dark}body{padding:0 18px 24px;color:var(--vscode-foreground);background:var(--vscode-sideBar-background);font:13px var(--vscode-font-family)}header{display:flex;align-items:center;gap:12px;padding:14px 0;border-bottom:1px solid var(--vscode-panel-border)}header strong{font-size:16px}#root{flex:1;min-width:100px;color:var(--vscode-dropdown-foreground);background:var(--vscode-dropdown-background);border:1px solid var(--vscode-dropdown-border);padding:5px}.muted,.meta{color:var(--vscode-descriptionForeground)}nav{display:flex;gap:4px;padding:12px 0;border-bottom:1px solid var(--vscode-panel-border)}button{color:var(--vscode-button-foreground);background:var(--vscode-button-background);border:0;border-radius:3px;padding:6px 10px;cursor:pointer}button:hover{background:var(--vscode-button-hoverBackground)}nav button{color:var(--vscode-foreground);background:transparent}nav button.selected{background:var(--vscode-list-activeSelectionBackground);color:var(--vscode-list-activeSelectionForeground)}main{padding-top:14px}.row{display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin-bottom:12px}.row>input{flex:1;min-width:120px;color:var(--vscode-input-foreground);background:var(--vscode-input-background);border:1px solid var(--vscode-input-border);padding:7px}.row label input{flex:none;padding:0}.card{padding:10px 12px;margin:8px 0;border:1px solid var(--vscode-panel-border);border-radius:4px;background:var(--vscode-editor-background)}.card strong{display:block}.card p{margin:7px 0 0;white-space:pre-wrap}.card .meta{display:block;margin-top:4px;font-size:11px}.small{margin-top:8px;padding:4px 8px}pre.json{white-space:pre-wrap;overflow:auto;max-height:420px;padding:10px;background:var(--vscode-textCodeBlock-background)}',
    '</style></head><body>',
    '<header><strong>SigMap</strong><select id="root" aria-label="Workspace"></select><span id="status" class="muted">Connecting…</span></header>',
    '<nav aria-label="SigMap sections"><button data-tab="ask" class="selected">Ask</button><button data-tab="changes">Changes</button><button data-tab="explore">Explore</button><button data-tab="health">Health</button><button data-tab="verify">Verify</button></nav>',
    '<main><section data-panel="ask"><form id="queryForm" class="row"><input id="query" placeholder="Ask about your codebase…" aria-label="Ask SigMap"><button>Ask</button></form><div class="output"></div></section>',
    '<section data-panel="changes" hidden><div class="row"><select id="scope" aria-label="Review scope"><option value="worktree">Working tree</option><option value="staged">Staged only</option><option value="branch">Branch vs base</option></select><input id="base" placeholder="Base ref (optional; CLI default)" aria-label="Base ref" disabled><button id="review">Review changes</button></div><div class="output"></div></section>',
    '<section data-panel="explore" hidden><div class="row"><span class="muted">Browse modules and key files from the architecture map.</span><button id="loadArchitecture">Load architecture</button></div><div class="output"></div></section>',
    '<section data-panel="health" hidden><div class="row"><span class="muted">CLI, index, context, and MCP diagnostics.</span><button id="loadHealth">Run diagnostics</button><button id="regenerateContext">Regenerate context</button><button id="openContext">Open context</button><button id="copyMcp">Copy MCP command</button></div><div class="output"></div></section>',
    '<section data-panel="verify" hidden><div class="row"><button id="verifyPlan">Choose plan to verify</button><button id="verifyAnswer">Choose AI answer to verify</button></div><div class="output"></div></section></main>',
    '<script nonce="' + nonce + '">' + clientScript + '</script></body></html>',
  ].join('');
}

function createWorkbench(context, deps) {
  let panel;
  let panelDisposed = false;
  const diagnostics = vscode.languages && typeof vscode.languages.createDiagnosticCollection === 'function'
    ? vscode.languages.createDiagnosticCollection('sigmap.verify')
    : null;
  if (diagnostics) context.subscriptions.push(diagnostics);
  const send = (type, data) => {
    if (panel && !panelDisposed) panel.webview.postMessage(Object.assign({ type }, data || {}));
  };

  async function getRunner(root) {
    if (!root) return null;
    return deps.ensureRunner(root);
  }

  async function runOperation(root, runner, args) {
    if (!runner) return { ok: false, exitCode: null, data: null, error: 'SigMap CLI was not found. Check the CLI path in settings.' };
    return execute(root, runner, args);
  }

  async function publishVerificationDiagnostics(filePath, data) {
    if (!diagnostics || !filePath) return;
    const uri = vscode.Uri.file(filePath);
    const issues = normalizeVerification(data);
    let document;
    try { document = await vscode.workspace.openTextDocument(uri); } catch (_) { return; }
    const entries = issues.map(issue => {
      const lineNumber = Math.min(Math.max(issue.line - 1, 0), Math.max(document.lineCount - 1, 0));
      const line = document.lineAt(lineNumber);
      const range = new vscode.Range(new vscode.Position(lineNumber, 0), line.range.end);
      const severity = issue.severity === 'warning'
        ? vscode.DiagnosticSeverity.Warning
        : issue.severity === 'information'
          ? vscode.DiagnosticSeverity.Information
          : vscode.DiagnosticSeverity.Error;
      const diagnostic = new vscode.Diagnostic(range, issue.message, severity);
      diagnostic.source = 'SigMap';
      diagnostic.code = issue.code;
      return diagnostic;
    });
    diagnostics.set(uri, entries);
  }

  async function handle(message) {
    if (!message || typeof message !== 'object') return;
    if (message.type === 'ready') {
      const roots = deps.workspaceRoots();
      const activeRoot = deps.activeRoot();
      const runner = await getRunner(activeRoot);
      send('initialize', {
        roots: roots.map(root => ({ path: root.path, name: root.name })),
        activeRoot,
        workspaceAvailable: roots.length > 0,
        cliFound: !!runner,
        baseRef: deps.reviewBaseRef(),
      });
      return;
    }

    const root = deps.workspaceRoots().some(folder => folder.path === message.root)
      ? message.root
      : deps.activeRoot();
    if (!root) {
      send('error', {
        title: 'Workspace required',
        message: 'Open a folder or workspace before using the SigMap Workbench.',
      });
      return;
    }
    const runner = await getRunner(root);
    if (message.type === 'openFile') {
      if (!isWorkspaceFile(root, message.file)) return;
      const file = path.resolve(root, message.file);
      if (!fs.existsSync(file)) {
        send('error', { title: 'File not found', message: message.file, root });
        return;
      }
      await vscode.window.showTextDocument(vscode.Uri.file(file));
      return;
    }

    if (message.type === 'query') {
      const query = String(message.query || '').trim();
      if (!query) return;
      send('loading', { label: 'Searching signatures…' });
      if (!runner) {
        send('query', { results: [], error: 'SigMap CLI was not found. Install SigMap or configure sigmap.scriptPath.', exitCode: null, root });
        return;
      }
      const result = await runOperation(root, runner, ['--query', query, '--json', '--top', '10']);
      const results = result.data
        ? normalizeQuery(result.data).map(item => Object.assign({}, item, {
          previewSignature: item.previewSignature || relevantSignature(item.sigs, query),
        }))
        : [];
      send('query', {
        results,
        error: result.error,
        exitCode: result.exitCode,
        root,
      });
      return;
    }

    if (message.type === 'health') {
      send('loading', { label: 'Checking workspace…' });
      if (!runner) {
        send('health', { error: 'SigMap CLI was not found.', doctor: null, health: null, version: '', root });
        return;
      }
      const [doctor, health, version] = await Promise.all([
        runOperation(root, runner, ['doctor', '--json']),
        runOperation(root, runner, ['--health', '--json']),
        runOperation(root, runner, ['--version']),
      ]);
      const versionText = formatCliVersion(version.stdout);
      send('health', {
        doctor: doctor.data && { checks: normalizeDoctor(doctor.data) },
        health: health.data,
        version: versionText,
        cliSupported: isSupportedCliVersion(versionText),
        error: doctor.error || health.error || version.error || '',
        doctorExitCode: doctor.exitCode,
        healthExitCode: health.exitCode,
        root,
      });
      return;
    }

    if (message.type === 'healthAction') {
      try {
        if (!root) throw new Error('Open a workspace before using this action.');
        if (message.action === 'regenerate') {
          if (typeof deps.regenerateWorkspace !== 'function') throw new Error('Regeneration is unavailable.');
          const completed = await deps.regenerateWorkspace(root, runner);
          send('healthActionResult', {
            message: completed !== false
              ? 'Context regeneration finished.'
              : 'Context regeneration did not complete. Check the SigMap notification or output.',
            root,
          });
        } else if (message.action === 'openContext') {
          const contextFile = typeof deps.findContextFile === 'function'
            ? deps.findContextFile(root)
            : path.join(root, '.github', 'copilot-instructions.md');
          if (!contextFile || !fs.existsSync(contextFile)) throw new Error('No generated context file was found. Run Regenerate context first.');
          await vscode.window.showTextDocument(vscode.Uri.file(contextFile));
          send('healthActionResult', { message: 'Opened the generated context file.', root });
        } else if (message.action === 'copyMcp') {
          await vscode.env.clipboard.writeText('sigmap --mcp');
          send('healthActionResult', { message: 'Copied: sigmap --mcp', root });
        }
      } catch (error) {
        send('healthActionResult', { message: error.message || 'The action could not be completed.', root });
      }
      return;
    }

    if (message.type === 'changes') {
      send('loading', { label: 'Reviewing changed files…' });
      const args = ['review-pr', '--json'];
      const base = String(message.base || '').trim();
      const scope = message.scope || (message.staged ? 'staged' : (base ? 'branch' : 'worktree'));
      if (scope === 'staged') args.push('--staged');
      else if (scope === 'branch') { if (base) args.push('--base', base); }
      else args.push('--worktree');
      const result = await runOperation(root, runner, args);
      send('changes', {
        review: result.data ? normalizeReview(result.data) : null,
        scope,
        error: result.error,
        exitCode: result.exitCode,
        root,
      });
      return;
    }

    if (message.type === 'explore') {
      send('loading', { label: 'Building architecture map…' });
      const result = await runOperation(root, runner, ['wiki', '--json']);
      send('explore', { wiki: result.data ? normalizeWiki(result.data) : null, error: result.error, exitCode: result.exitCode, root });
      return;
    }

    if (message.type === 'chooseVerify') {
      const mode = message.mode === 'plan' ? 'plan' : 'answer';
      const picked = await vscode.window.showOpenDialog({
        canSelectMany: false,
        defaultUri: vscode.Uri.file(root),
        filters: { Markdown: ['md', 'markdown', 'txt'] },
        openLabel: mode === 'plan' ? 'Verify plan' : 'Verify answer',
      });
      if (!picked || !picked[0]) return;
      const file = picked[0].fsPath;
      if (!isWorkspaceFile(root, file)) {
        send('error', { title: 'Choose a file inside this workspace', message: file, root });
        return;
      }
      const args = [mode === 'plan' ? 'verify-plan' : 'verify', file, '--json'];
      send('loading', { label: mode === 'plan' ? 'Verifying plan…' : 'Verifying answer…' });
      const result = await runOperation(root, runner, args);
      await publishVerificationDiagnostics(file, result.data || { issues: [] });
      send('verification', {
        title: mode === 'plan' ? 'Plan verification' : 'Answer verification',
        result: result.data,
        file,
        root,
        raw: result.data ? null : result.stdout,
        error: result.error,
        exitCode: result.exitCode,
      });
    }
  }

  const openWorkbench = () => {
    if (panel && !panelDisposed) {
      if (typeof panel.reveal === 'function') panel.reveal(vscode.ViewColumn.Beside);
      return panel;
    }
    panel = vscode.window.createWebviewPanel(
      'sigmapWorkbench',
      'SigMap Workbench',
      vscode.ViewColumn.Beside,
      { enableScripts: true, retainContextWhenHidden: true },
    );
    panelDisposed = false;
    panel.webview.html = renderWorkbenchHtml(panel.webview);
    panel.webview.onDidReceiveMessage(handle, null, context.subscriptions);
    panel.onDidDispose(() => { panelDisposed = true; }, null, context.subscriptions);
    return panel;
  };

  async function runEditorAction(kind, uri) {
    const targetUri = uri || (vscode.window.activeTextEditor && vscode.window.activeTextEditor.document.uri);
    if (!targetUri || targetUri.scheme !== 'file') return;
    const root = deps.rootForUri(targetUri) || deps.activeRoot();
    if (!root) return;
    const absolute = targetUri.fsPath;
    if (!isWorkspaceFile(root, absolute)) {
      vscode.window.showWarningMessage('SigMap: open a file inside the current workspace.');
      return;
    }
    const relative = path.relative(root, absolute).split(path.sep).join('/');
    const runner = await getRunner(root);
    let args;
    if (kind === 'explain') args = ['explain', relative, '--json'];
    else if (kind === 'impact') args = ['--impact', relative, '--json'];
    else if (kind === 'plan') args = ['verify-plan', relative, '--json'];
    else if (kind === 'answer') args = ['verify', relative, '--json'];
    else return;

    const result = await runOperation(root, runner, args);
    if (kind === 'plan' || kind === 'answer') await publishVerificationDiagnostics(absolute, result.data || { issues: [] });
    const body = result.data !== null
      ? JSON.stringify({ exitCode: result.exitCode, report: result.data }, null, 2)
      : [result.stderr || result.stdout || result.error, result.exitCode == null ? '' : 'Exit code: ' + result.exitCode]
        .filter(Boolean).join('\n');
    const document = await vscode.workspace.openTextDocument({ language: 'json', content: body || '{}' });
    await vscode.window.showTextDocument(document, { preview: true });
  }

  async function askAboutSelection(uri) {
    const targetUri = uri || (vscode.window.activeTextEditor && vscode.window.activeTextEditor.document.uri);
    const editor = vscode.window.activeTextEditor;
    if (!targetUri || !editor || targetUri.scheme !== 'file') return;
    if (!editor.document.uri || editor.document.uri.scheme !== 'file' ||
        path.resolve(editor.document.uri.fsPath) !== path.resolve(targetUri.fsPath)) return;
    const root = deps.rootForUri(targetUri) || deps.activeRoot();
    if (!root || !isWorkspaceFile(root, targetUri.fsPath)) return;
    const selected = editor.document.getText(editor.selection).trim();
    const query = selected
      ? 'Explain this code and where it is used: ' + selected.slice(0, 500)
      : 'Explain ' + path.relative(root, targetUri.fsPath).split(path.sep).join('/');
    const runner = await getRunner(root);
    if (!runner) {
      vscode.window.showWarningMessage('SigMap CLI was not found. Install SigMap or configure sigmap.scriptPath.');
      return;
    }
    const result = await execute(root, runner, ['--query', query, '--json', '--top', '10']);
    if (!result.data) {
      vscode.window.showWarningMessage(result.error || 'SigMap returned no search report.');
      return;
    }
    const results = normalizeQuery(result.data).map(item => Object.assign({}, item, {
      previewSignature: item.previewSignature || relevantSignature(item.sigs, query),
    }));
    if (!results.length) {
      const message = result.exitCode === 0
        ? 'SigMap found no matching files. Try a code symbol or file name, or check Health for index status.'
        : 'SigMap returned no matching files with exit code ' + result.exitCode + '.';
      vscode.window.showInformationMessage(message);
      return;
    }
    const picked = await vscode.window.showQuickPick(results.map(result => ({
      label: result.file,
      description: 'score ' + result.score,
      detail: result.previewSignature
        ? [result.previewSignature].concat((result.sigs || []).filter(sig => sig !== result.previewSignature).slice(0, 2)).join(' · ')
        : (result.sigs || []).slice(0, 3).join(' · '),
      file: result.file,
    })), {
      placeHolder: result.exitCode === 0
        ? 'SigMap results for the current selection — select to open'
        : 'SigMap results for the current selection · exit code ' + result.exitCode,
      matchOnDetail: true,
    });
    if (picked) {
      const target = path.resolve(root, picked.file);
      if (!isWorkspaceFile(root, target) || !fs.existsSync(target)) {
        vscode.window.showWarningMessage('SigMap returned a file that is unavailable inside this workspace.');
        return;
      }
      await vscode.window.showTextDocument(vscode.Uri.file(target));
    }
  }

  const registrations = [
    vscode.commands.registerCommand('sigmap.openWorkbench', openWorkbench),
    vscode.commands.registerCommand('sigmap.askAboutSelection', uri => askAboutSelection(uri)),
    vscode.commands.registerCommand('sigmap.explainFile', uri => runEditorAction('explain', uri)),
    vscode.commands.registerCommand('sigmap.showImpact', uri => runEditorAction('impact', uri)),
    vscode.commands.registerCommand('sigmap.verifyPlan', uri => runEditorAction('plan', uri)),
    vscode.commands.registerCommand('sigmap.verifyAnswer', uri => runEditorAction('answer', uri)),
  ];
  context.subscriptions.push(...registrations);
  return { openWorkbench, runEditorAction, askAboutSelection, dispose() { if (panel) panel.dispose(); } };
}

module.exports = { renderWorkbenchHtml, createWorkbench };
