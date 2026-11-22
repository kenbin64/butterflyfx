// The relation gate, in the browser. A port of the gate half of the relation language (Python, relation.py):
// a gate is a truth table over facts about an answer and the input it came from; pass is 0/1 arithmetic.
// Nothing here calls a server. Runs in the page or under node (for the parity tests).
(function (root) {
  'use strict';
  const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
  const ISO = /\b(\d{4})-(\d{2})-(\d{2})\b/g;

  function month(word) {
    const w = word.toLowerCase();
    const i = MONTHS.findIndex(m => m.startsWith(w.slice(0, 3)) && (w.length === 3 || m.startsWith(w)));
    return i < 0 ? null : i + 1;
  }
  const pad = n => String(n).padStart(2, '0');

  function datesIn(text) {
    const found = new Set();
    for (const m of text.matchAll(ISO)) found.add(`${m[1]}-${m[2]}-${m[3]}`);
    for (const m of text.matchAll(/\b(\d{4})\/(\d{2})\/(\d{2})\b/g)) found.add(`${m[1]}-${m[2]}-${m[3]}`);
    for (const m of text.matchAll(/\b(\d{2})\/(\d{2})\/(\d{4})\b/g)) found.add(`${m[3]}-${m[1]}-${m[2]}`);
    for (const m of text.matchAll(/\b([A-Za-z]{3,9})\.? (\d{1,2}), (\d{4})\b/g)) { const mo = month(m[1]); if (mo) found.add(`${m[3]}-${pad(mo)}-${pad(m[2])}`); }
    for (const m of text.matchAll(/\b(\d{1,2}) ([A-Za-z]{3,9}) (\d{4})\b/g)) { const mo = month(m[2]); if (mo) found.add(`${m[3]}-${pad(mo)}-${pad(m[1])}`); }
    return found;
  }
  function numbersIn(text) {
    const t = text.replace(ISO, ' ');
    const found = new Set();
    for (const m of t.matchAll(/(?<![\w.])(\d(?:[\d,]*\d)?(?:\.\d+)?)(?!\w|\.\d)/g)) found.add(Number(m[1].replace(/,/g, '')));
    return found;
  }
  function jsonObject(text) {
    let t = text.trim();
    const f = /^```(?:json)?\s*([\s\S]*?)\s*```$/.exec(t);
    if (f) t = f[1].trim();
    if (!t.startsWith('{') || !t.endsWith('}')) return null;
    try { const v = JSON.parse(t); return v && typeof v === 'object' && !Array.isArray(v) ? v : null; } catch (_) { return null; }
  }
  function stringsIn(v) {
    if (typeof v === 'string') return [v];
    if (Array.isArray(v)) return v.flatMap(stringsIn);
    if (v && typeof v === 'object') return Object.values(v).flatMap(stringsIn);
    return [];
  }
  const subset = (a, b) => [...a].every(x => b.has(x));
  const tokens = text => Math.ceil(text.length / 4);

  // ---- parsing the gate blocks of a program
  function parse(program) {
    const gates = {}; let cur = null;
    for (const raw of program.split('\n')) {
      const line = raw.split('#')[0].replace(/\s+$/, '');
      if (!line.trim()) continue;
      const head = /^gate\s+(\w+)\s*\((\w+)\)\s*:\s*$/.exec(line.trim());
      if (head && !/^[ \t]/.test(line)) { cur = gates[head[1]] = { name: head[1], facts: [], pass: '', cap: 3, budget: 0 }; continue; }
      if (!/^[ \t]/.test(line)) { cur = null; continue; }           // some other kind of block: not ours
      if (!cur) continue;
      const l = line.trim(); let m;
      if ((m = /^after\s+(\d+)\s*:\s*stop$/.exec(l))) { cur.cap = +m[1]; continue; }
      if ((m = /^within\s+(\d+)\s+tokens\s*:\s*stop$/.exec(l))) { cur.budget = +m[1]; continue; }
      if ((m = /^(\w+)\s*=\s*\/(.+)\/\s+in\s+(\w+)$/.exec(l))) { cur.facts.push({ name: m[1], kind: 'regex', arg: m[2] }); continue; }
      if ((m = /^(\w+)\s*=\s*source\((\w+)\)\s+in\s+ledger$/.exec(l))) { cur.facts.push({ name: m[1], kind: 'ledger' }); continue; }
      if ((m = /^(\w+)\s*=\s*json\((\w+)\)$/.exec(l))) { cur.facts.push({ name: m[1], kind: 'json' }); continue; }
      if ((m = /^(\w+)\s*=\s*keys\((\w+)\)\s*=\s*([\w\s,]+)$/.exec(l))) { cur.facts.push({ name: m[1], kind: 'keys', arg: m[3].split(',').map(s => s.trim()).filter(Boolean) }); continue; }
      if ((m = /^(\w+)\s*=\s*(numbers|strings|dates)\((\w+)\)\s+in\s+input$/.exec(l))) { cur.facts.push({ name: m[1], kind: m[2] }); continue; }
      if ((m = /^pass\s*=\s*(.+)$/.exec(l))) { cur.pass = m[1].trim(); continue; }
      throw new Error(`cannot read inside ${cur.name}: ${l}`);
    }
    return gates;
  }

  // Python's inline (?i:...) is not JavaScript; lift it to a flag on the whole expression.
  function regex(src) {
    let flags = '';
    if (src.includes('(?i:')) { flags = 'i'; src = src.replace(/\(\?i:/g, '(?:'); }
    return new RegExp(src, flags);
  }

  function fact(f, text, input, ledger) {
    if (f.kind === 'regex') return regex(f.arg).test(text) ? 1 : 0;
    if (f.kind === 'ledger') { const tags = [...text.matchAll(/\[([\w-]+)\]/g)].map(m => m[1]); return tags.length && tags.every(t => ledger.has(t)) ? 1 : 0; }
    const obj = jsonObject(text);
    if (f.kind === 'json') return obj ? 1 : 0;
    if (f.kind === 'keys') return obj && Object.keys(obj).sort().join(',') === [...f.arg].sort().join(',') ? 1 : 0;
    if (f.kind === 'numbers') { const n = numbersIn(text); return n.size && subset(n, numbersIn(input)) ? 1 : 0; }
    if (f.kind === 'dates') { const d = datesIn(text); return d.size && subset(d, datesIn(input)) ? 1 : 0; }
    if (f.kind === 'strings') return obj && stringsIn(obj).every(s => input.includes(s)) ? 1 : 0;
    return 0;
  }

  // The pass line: fact names are replaced by their values, then only digits and operators may remain.
  function evaluate(expr, env) {
    let written = expr;
    for (const [name, v] of Object.entries(env)) written = written.replace(new RegExp(`\\b${name}\\b`, 'g'), String(v));
    if (!/^[\d\s+\-*/().]+$/.test(written)) throw new Error(`the pass line names a fact that does not exist: ${expr}`);
    return Number(Function(`"use strict"; return (${written});`)()) ? 1 : 0;
  }

  const tries = new Map(), spent = new Map();
  function check(program, gateName, text, input, opts) {
    const gates = parse(program); const g = gates[gateName];
    if (!g) throw new Error(`no gate called ${gateName}`);
    const key = (opts && opts.key) || text; const ledger = new Set((opts && opts.ledger) || []);
    const k = gateName + '|' + key;
    const t = tries.get(k) || 0, s = spent.get(k) || 0;
    if (t >= g.cap) return { pass: 0, refuse: `stopped after ${g.cap} tries, ${s} tokens spent` };
    if (g.budget && s + tokens(text) > g.budget) return { pass: 0, refuse: `stopped: ${s + tokens(text)} tokens would pass the budget of ${g.budget}` };
    spent.set(k, s + tokens(text));
    const env = {};
    for (const f of g.facts) env[f.name] = fact(f, text, input, ledger);
    const ok = evaluate(g.pass, env);
    if (!ok) tries.set(k, t + 1);
    return { pass: ok, facts: env, tries: ok ? t : t + 1, tokens: tokens(text), spent: spent.get(k) };
  }

  const api = { parse, check, datesIn, numbersIn, jsonObject, tokens };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.RelationGate = api;
})(typeof window !== 'undefined' ? window : globalThis);
