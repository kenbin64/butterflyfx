// TestThisPuppy Lite (Ken, 2026-11-20): the part of TestThisPuppy that can honestly run inside a web page.
//   1. HTTP checks: a table of requests, each with the status and the text you expect back (the same table the
//      desktop app uses). Sent straight from this browser; nothing goes through a server of ours.
//   2. Code snippet: JavaScript checked by ESLint, CSS checked by CSSTree, both running in this page.
// No AI, no uploads, nothing stored. Everything shown is built with textContent, so a server's answer or a
// pasted snippet can never put markup into this page.
(function () {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };

  // ── Tabs ────────────────────────────────────────────────────────────────────────────────────
  function showTab(name) {
    for (const t of ['http', 'code']) {
      $('tab-' + t).setAttribute('aria-selected', String(t === name));
      $('panel-' + t).hidden = t !== name;
    }
  }
  $('tab-http').onclick = () => showTab('http');
  $('tab-code').onclick = () => showTab('code');

  // ── 1. HTTP checks ──────────────────────────────────────────────────────────────────────────
  const HTTP_COLUMNS = ['name', 'method', 'path', 'body', 'expectedStatus', 'expectedText'];
  const HTTP_SAMPLE = [
    'name                     | method | path              | body | expectedStatus | expectedText',
    'the front page loads     | GET    | /                 |      | 200            | TestThisPuppy',
    'the robots file answers  | GET    | /robots.txt       |      | 200            | Sitemap',
    'a page that is not here  | GET    | /no-such-page-404 |      | 404            |',
  ].join('\n');

  // Reads the table: a header row, then one row per check. Returns { rows, problems }.
  function parseHttpTable(text) {
    const lines = text.split(/\r?\n/).map((l) => l.trim()).filter((l) => l && !l.startsWith('#'));
    const problems = [], rows = [];
    if (!lines.length) return { rows, problems: ['The table is empty. Add a header row and at least one check.'] };
    const header = lines[0].split('|').map((c) => c.trim());
    const missing = ['name', 'method', 'path', 'expectedStatus'].filter((c) => !header.includes(c));
    if (missing.length) return { rows, problems: ['The header row needs these columns: ' + missing.join(', ') + '. The full header is: ' + HTTP_COLUMNS.join(' | ')] };
    lines.slice(1).forEach((line, i) => {
      const cells = line.split('|').map((c) => c.trim()), row = {};
      header.forEach((name, k) => { row[name] = cells[k] || ''; });
      row.method = (row.method || 'GET').toUpperCase();
      if (!row.path) problems.push('Row ' + (i + 1) + ' ("' + (row.name || '?') + '") has no path.');
      else if (!/^\d{3}$/.test(row.expectedStatus)) problems.push('Row ' + (i + 1) + ' ("' + (row.name || row.path) + '"): expectedStatus must be a three-digit number such as 200.');
      else rows.push(row);
    });
    return { rows, problems };
  }

  // The full address for a row: an absolute address is used as it is; a path is joined to the base address.
  function addressFor(base, path) {
    if (/^https?:\/\//i.test(path)) return path;
    return base.replace(/\/+$/, '') + '/' + path.replace(/^\/+/, '');
  }

  // Sends one check and reports what came back.
  async function runHttpCheck(base, row) {
    const started = performance.now();
    const options = { method: row.method, redirect: 'follow', cache: 'no-store', credentials: 'omit' };
    if (row.body && !['GET', 'HEAD'].includes(row.method)) { options.body = row.body; options.headers = { 'Content-Type': /^\s*[\[{]/.test(row.body) ? 'application/json' : 'text/plain' }; }
    let response;
    try { response = await fetch(addressFor(base, row.path), options); }
    catch (_) { return { row, passed: false, blocked: true, ms: Math.round(performance.now() - started) }; }
    const text = row.method === 'HEAD' ? '' : await response.text().catch(() => '');
    const statusOk = String(response.status) === row.expectedStatus;
    const textOk = !row.expectedText || text.includes(row.expectedText);
    return { row, passed: statusOk && textOk, status: response.status, statusOk, textOk, ms: Math.round(performance.now() - started), preview: text.replace(/\s+/g, ' ').slice(0, 220) };
  }

  function showHttpResult(list, result) {
    const item = el('li', result.passed ? 'pass' : 'fail');
    item.append(el('b', '', (result.passed ? '✓ ' : '✗ ') + (result.row.name || result.row.path)));
    item.append(el('span', 'meta', result.row.method + ' ' + result.row.path + '  ·  ' + result.ms + ' ms'));
    if (result.blocked) {
      item.append(el('p', '', 'No answer could be read. Either the server is not reachable, or it does not let web pages read its answers (browsers call this CORS).'));
      item.append(el('p', 'hint', 'To test your own server from this page, have it send the header Access-Control-Allow-Origin for this site. The desktop app has no such limit: it can test any server.'));
    } else {
      if (!result.statusOk) item.append(el('p', '', 'Status ' + result.status + ', expected ' + result.row.expectedStatus + '.'));
      if (!result.textOk) item.append(el('p', '', 'The text "' + result.row.expectedText + '" is not in the answer.'));
      if (!result.passed && result.preview) item.append(el('p', 'preview', 'The answer began: ' + result.preview));
      if (result.passed) item.append(el('p', 'hint', 'Status ' + result.status + (result.row.expectedText ? ', and the answer contains "' + result.row.expectedText + '".' : '.')));
    }
    list.append(item);
  }

  async function runHttp() {
    const out = $('http-results'), summary = $('http-summary');
    out.textContent = ''; summary.textContent = 'Running...'; summary.className = 'summary';
    const base = ($('http-base').value.trim() || location.origin);
    const { rows, problems } = parseHttpTable($('http-table').value);
    if (problems.length) { summary.textContent = problems.join(' '); summary.className = 'summary bad'; return; }
    if (!/^https?:\/\//i.test(base)) { summary.textContent = 'The server address must start with http:// or https://'; summary.className = 'summary bad'; return; }
    $('http-run').disabled = true;
    let passed = 0;
    for (const row of rows) { const r = await runHttpCheck(base, row); if (r.passed) passed++; showHttpResult(out, r); }
    $('http-run').disabled = false;
    const failed = rows.length - passed;
    summary.textContent = failed ? 'Finished: ' + passed + ' passed, ' + failed + ' failed.' : 'Finished: all ' + passed + ' passed.';
    summary.className = 'summary ' + (failed ? 'bad' : 'good');
  }
  $('http-run').onclick = runHttp;
  $('http-sample').onclick = () => { $('http-base').value = location.origin; $('http-table').value = HTTP_SAMPLE; };

  // ── 2. Code snippet ─────────────────────────────────────────────────────────────────────────
  const JS_SAMPLE = 'function total(items) {\n  let sum = 0;\n  for (let i = 0; i < items.length; i--) {\n    sum += items[i].price;\n  }\n  if (sum = 0) {\n    return "nothing";\n  }\n  return totl;\n  console.log("done");\n}\n';

  // JavaScript: ESLint's recommended rules, the same as the desktop app. Returns [{ line, column, kind, rule, message }].
  function checkJavaScript(code, outsideNames) {
    const data = window.TTP_LITE, globals = {};
    data.browser.forEach((name) => { globals[name] = 'readonly'; });
    outsideNames.forEach((name) => { globals[name] = 'readonly'; });
    const isModule = /^\s*(import|export)\s/m.test(code);
    const config = [{ languageOptions: { ecmaVersion: 'latest', sourceType: isModule ? 'module' : 'script', globals }, rules: data.recommended }];
    const messages = new window.eslint.Linter().verify(code, config);
    return messages.map((m) => ({
      line: m.line || 1, column: m.column || 1, message: m.message,
      rule: m.ruleId || 'syntax',
      kind: m.fatal || !m.ruleId ? 'syntax' : (data.bugRules.includes(m.ruleId) ? 'bug' : 'look'),
    }));
  }

  // CSS: CSSTree's validator (unknown properties, values a property cannot take, text that does not parse).
  function checkCss(code) {
    return window.csstreeValidator.validate(code, 'pasted.css').map((e) => ({
      line: e.line || 1, column: e.column || 1, message: e.message, rule: e.property ? 'property ' + e.property : 'syntax',
      kind: e.name === 'SyntaxError' && !e.property ? 'syntax' : 'bug',
    }));
  }

  const KIND_WORDS = { syntax: 'does not parse', bug: 'likely mistake', look: 'worth a look' };
  let lastFixList = '';

  function fixListFor(language, issues) {
    const lines = ['# Code fix list', '', 'Checked: pasted ' + language + ', in the browser (TestThisPuppy Lite)', 'Found: ' + issues.length + ' issue(s)', '',
      'How to use this list: fix each item at its line without changing what the code does, most serious first, then check again.', ''];
    issues.forEach((i) => lines.push('- **line ' + i.line + '**, ' + KIND_WORDS[i.kind] + ': ' + i.rule + '. ' + i.message));
    return lines.join('\n') + '\n';
  }

  function selectLine(textarea, line) {
    const lines = textarea.value.split('\n'); let start = 0;
    for (let n = 0; n < line - 1 && n < lines.length; n++) start += lines[n].length + 1;
    textarea.focus(); textarea.setSelectionRange(start, start + (lines[line - 1] || '').length);
  }

  function runCode() {
    const out = $('code-results'), summary = $('code-summary'), language = $('code-language').value, code = $('code-text').value;
    out.textContent = ''; $('code-copy').hidden = true;
    if (!code.trim()) { summary.textContent = 'Paste some code first.'; summary.className = 'summary bad'; return; }
    const outside = $('code-globals').value.split(/[\s,]+/).filter(Boolean);
    let issues;
    try { issues = language === 'css' ? checkCss(code) : checkJavaScript(code, outside); }
    catch (e) { summary.textContent = 'The checker could not run: ' + e.message; summary.className = 'summary bad'; return; }
    const order = { syntax: 0, bug: 1, look: 2 };
    issues.sort((a, b) => order[a.kind] - order[b.kind] || a.line - b.line);
    const serious = issues.filter((i) => i.kind !== 'look').length;
    summary.textContent = !issues.length ? 'Finished: nothing found.' : serious ? 'Finished: something to fix (' + issues.length + ' issue' + (issues.length === 1 ? '' : 's') + ').' : 'Finished: passed, with ' + issues.length + ' worth a look.';
    summary.className = 'summary ' + (!issues.length ? 'good' : serious ? 'bad' : 'warn');
    issues.forEach((i) => {
      const item = el('li', i.kind === 'look' ? 'look' : 'fail');
      const where = el('button', 'line', 'line ' + i.line); where.type = 'button'; where.title = 'Show this line in your code'; where.onclick = () => selectLine($('code-text'), i.line);
      item.append(where, el('b', '', ' ' + KIND_WORDS[i.kind] + ': ' + i.rule), el('p', '', i.message));
      out.append(item);
    });
    lastFixList = fixListFor(language === 'css' ? 'CSS' : 'JavaScript', issues);
    $('code-copy').hidden = !issues.length;
  }
  $('code-run').onclick = runCode;
  $('code-sample').onclick = () => { $('code-language').value = 'js'; $('code-language').onchange(); $('code-text').value = JS_SAMPLE; };
  $('code-language').onchange = () => { $('code-globals-row').hidden = $('code-language').value === 'css'; };
  $('code-copy').onclick = async () => {
    try { await navigator.clipboard.writeText(lastFixList); $('code-copy').textContent = 'Copied'; }
    catch (_) { $('code-copy').textContent = 'Copy is blocked here'; }
    setTimeout(() => { $('code-copy').textContent = 'Copy the fix list'; }, 2000);
  };

  $('http-base').value = location.origin;
  $('http-table').value = HTTP_SAMPLE;
  showTab('http');
  window.TTPLite = { parseHttpTable, addressFor, checkJavaScript, checkCss, fixListFor };   // for the tests
})();
