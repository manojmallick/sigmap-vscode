'use strict';

function normalizeQuery(data) {
  const results = data && Array.isArray(data.results) ? data.results : [];
  return results.filter(result => result && typeof result === 'object' && typeof result.file === 'string').map((result, index) => {
    const rank = Number(result.rank);
    const score = Number(result.score);
    const tokens = Number(result.tokens);
    return {
      rank: Number.isFinite(rank) && rank > 0 ? rank : index + 1,
      file: result.file,
      score: Number.isFinite(score) ? score : 0,
      sigs: Array.isArray(result.sigs) ? result.sigs.map(String) : [],
      previewSignature: typeof result.previewSignature === 'string' ? result.previewSignature : null,
      tokens: Number.isFinite(tokens) && tokens >= 0 ? tokens : 0,
    };
  });
}

const QUERY_STOP_WORDS = new Set([
  'a', 'an', 'and', 'are', 'as', 'at', 'by', 'do', 'does', 'for', 'from', 'how', 'in', 'is', 'it',
  'me', 'of', 'on', 'or', 'show', 'the', 'to', 'what', 'where', 'which', 'with', 'why',
]);

function relevantSignature(signatures, query) {
  const values = Array.isArray(signatures) ? signatures.map(String) : [];
  if (!values.length) return null;
  const queryTerms = [...new Set((String(query || '').toLowerCase().match(/[\p{L}\p{N}_]+/gu) || [])
    .filter(term => term.length >= 3 && !QUERY_STOP_WORDS.has(term)))];
  if (!queryTerms.length) return values[0];

  let best = values[0];
  let bestScore = 0;
  values.forEach(signature => {
    const expanded = signature.replace(/([a-z0-9])([A-Z])/g, '$1 $2').toLowerCase();
    const signatureTerms = new Set(expanded.match(/[\p{L}\p{N}_]+/gu) || []);
    const score = queryTerms.reduce((total, term) => {
      if (signatureTerms.has(term)) return total + 2;
      if ([...signatureTerms].some(token => token.startsWith(term) || (term.length >= 4 && term.startsWith(token)))) return total + 1;
      return total;
    }, 0);
    if (score > bestScore) {
      best = signature;
      bestScore = score;
    }
  });
  return best;
}

function normalizeDoctor(data) {
  const checks = data && Array.isArray(data.checks) ? data.checks : [];
  return checks.filter(check => check && typeof check === 'object').map(check => ({
    id: String(check.id || check.label || 'check'),
    label: String(check.label || check.id || 'Check'),
    status: String(check.status || 'unknown'),
    detail: String(check.detail || ''),
    fix: check.fix == null ? '' : String(check.fix),
  }));
}

function normalizeReview(data) {
  const findings = data && Array.isArray(data.findings) ? data.findings : [];
  return {
    summary: data && data.summary && typeof data.summary === 'object' ? data.summary : {},
    findings: findings.filter(finding => finding && typeof finding === 'object').map((finding, index) => ({
      id: String(finding.id || index),
      type: String(finding.type || 'finding'),
      file: String(finding.file || ''),
      severity: String(finding.severity || 'info'),
      message: String(finding.message || finding.detail || finding.type || 'Review finding'),
    })),
  };
}

function normalizeWiki(data) {
  const modules = data && Array.isArray(data.modules) ? data.modules : [];
  return {
    name: String((data && data.name) || 'Workspace'),
    fileCount: Number((data && data.files) || 0),
    modules: modules.filter(module => module && typeof module === 'object').map(module => ({
      name: String(module.name || 'Module'),
      files: Number(module.files || 0),
      tokens: Number(module.tokens || 0),
      keyFiles: Array.isArray(module.keyFiles) ? module.keyFiles.map(String) : [],
    })),
  };
}

function normalizeVerification(data) {
  const issues = data && Array.isArray(data.issues) ? data.issues : [];
  return issues.filter(issue => issue && typeof issue === 'object').map((issue, index) => {
    const locationLine = String(issue.location || '').match(/L(\d+)/i);
    const line = Number(issue.line || (locationLine && locationLine[1]) || 1);
    const type = String(issue.type || 'verification');
    const rawSeverity = String(issue.severity || '').toLowerCase();
    const confidence = String(issue.confidence || 'high').toLowerCase();
    const severity = rawSeverity === 'warn' || rawSeverity === 'warning' || confidence === 'medium'
      ? 'warning'
      : rawSeverity === 'info' || rawSeverity === 'information' || confidence === 'low'
        ? 'information'
        : 'error';
    return {
      code: type,
      line: Number.isFinite(line) && line > 0 ? line : 1,
      severity,
      message: String(issue.message || type + (issue.ref || issue.value ? ': ' + (issue.ref || issue.value) : '')),
      id: String(index),
    };
  });
}

function isWorkspaceFile(root, filePath) {
  if (typeof root !== 'string' || typeof filePath !== 'string' || !root || !filePath) return false;
  const path = require('path');
  const absoluteRoot = path.resolve(root);
  const absoluteFile = path.resolve(absoluteRoot, filePath);
  if (absoluteFile !== absoluteRoot && !absoluteFile.startsWith(absoluteRoot + path.sep)) return false;
  // Resolve existing symlinks before opening or verifying user-selected files.
  // Keep the lexical check for paths that do not exist yet (such as ranked results).
  const fs = require('fs');
  if (!fs.existsSync(absoluteRoot) || !fs.existsSync(absoluteFile)) return true;
  try {
    const realpath = fs.realpathSync.native || fs.realpathSync;
    const realRoot = realpath(absoluteRoot);
    const realFile = realpath(absoluteFile);
    return realFile === realRoot || realFile.startsWith(realRoot + path.sep);
  } catch (_) {
    return false;
  }
}

function formatCliVersion(text) {
  const value = String(text || '').trim();
  const match = value.match(/(?:sigmap\s+)?v?(\d+\.\d+\.\d+(?:-[\w.-]+)?)/i);
  return match ? match[1] : value;
}

function isSupportedCliVersion(value, minimum = '8.90.0') {
  const parse = version => {
    const match = String(version || '').match(/^(\d+)\.(\d+)\.(\d+)(?:-([\w.-]+))?$/);
    return match ? [Number(match[1]), Number(match[2]), Number(match[3]), match[4] || ''] : null;
  };
  const actual = parse(formatCliVersion(value));
  const required = parse(minimum);
  if (!actual || !required) return false;
  for (let i = 0; i < 3; i += 1) {
    if (actual[i] !== required[i]) return actual[i] > required[i];
  }
  return !actual[3];
}

module.exports = {
  normalizeQuery, relevantSignature, normalizeDoctor, normalizeReview, normalizeWiki, normalizeVerification,
  isWorkspaceFile, formatCliVersion, isSupportedCliVersion,
};
