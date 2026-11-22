// The product detector in the browser: a port of product.py (relation-gate). Given three columns, is z a product
// of x and y up to a shift, z = s (x - a)(y - b) + c? The offsets are read off the shape (the pinch where the bow
// tie's two edges cross) and cross-checked by least squares. Nothing leaves the page.
(function (root) {
  'use strict';

  function line(points) {
    const n = points.length; let sx = 0, sy = 0, sxx = 0, sxy = 0;
    for (const [u, v] of points) { sx += u; sy += v; sxx += u * u; sxy += u * v; }
    const d = n * sxx - sx * sx;
    if (Math.abs(d) < 1e-12) return [0, sy / n];
    const m = (n * sxy - sx * sy) / d; return [m, (sy - m * sx) / n];
  }

  // The bow tie's pinch: bin u, take the top and bottom of z in each bin as points on the two edges; left of the
  // pinch the upper edge continues as the lower edge on the right, so fit each edge across the crossing and find
  // the crossing that fits both best.
  function pinch(u, z, bins) {
    bins = bins || 25;
    const order = [...u.keys()].sort((i, j) => u[i] - u[j]);
    const size = Math.max(3, Math.floor(u.length / bins));
    const upper = [], lower = [];
    for (let s = 0; s + size <= order.length; s += size) {
      const g = order.slice(s, s + size);
      const zs = g.map(i => z[i]); const centre = g.reduce((a, i) => a + u[i], 0) / g.length;
      upper.push([centre, Math.max(...zs)]); lower.push([centre, Math.min(...zs)]);
    }
    let best = null;
    for (let k = 2; k < upper.length - 2; k++) {
      const e1 = upper.slice(0, k).concat(lower.slice(k)), e2 = lower.slice(0, k).concat(upper.slice(k));
      const l1 = line(e1), l2 = line(e2);
      let err = 0;
      for (const [c, v] of e1) err += (l1[0] * c + l1[1] - v) ** 2;
      for (const [c, v] of e2) err += (l2[0] * c + l2[1] - v) ** 2;
      if (!best || err < best[0]) best = [err, l1, l2];
    }
    if (!best) return [mean(u), mean(z)];
    const [, [m1, b1], [m2, b2]] = best;
    if (Math.abs(m1 - m2) < 1e-12) return [mean(u), mean(z)];
    const u0 = (b2 - b1) / (m1 - m2); return [u0, m1 * u0 + b1];
  }
  const mean = v => v.reduce((a, b) => a + b, 0) / v.length;
  const spread = v => { const m = mean(v); return Math.sqrt(v.reduce((a, t) => a + (t - m) ** 2, 0) / v.length); };

  function readShape(x, y, z) {
    const [b, c1] = pinch(y, z), [a, c2] = pinch(x, z);
    return { a, b, c: (c1 + c2) / 2 };
  }

  function solve(m, v) {
    const n = v.length; const a = m.map((row, i) => row.concat([v[i]]));
    for (let col = 0; col < n; col++) {
      let p = col; for (let r = col + 1; r < n; r++) if (Math.abs(a[r][col]) > Math.abs(a[p][col])) p = r;
      [a[col], a[p]] = [a[p], a[col]];
      if (Math.abs(a[col][col]) < 1e-15) throw new Error('the columns are not independent');
      for (let r = 0; r < n; r++) if (r !== col) { const f = a[r][col] / a[col][col]; for (let c = col; c <= n; c++) a[r][c] -= f * a[col][c]; }
    }
    return a.map((row, i) => row[n] / row[i]);
  }

  function fit(x, y, z, extra, withXY) {
    withXY = withXY !== false;
    const cols = [x.map(() => 1), x, y];
    if (withXY) cols.push(x.map((xi, i) => xi * y[i]));
    if (extra) cols.push(extra);
    const n = cols.length, N = x.length;
    const ata = cols.map(r => cols.map(c => { let s = 0; for (let i = 0; i < N; i++) s += r[i] * c[i]; return s; }));
    const atz = cols.map(r => { let s = 0; for (let i = 0; i < N; i++) s += r[i] * z[i]; return s; });
    const coef = solve(ata, atz);
    if (!withXY) return x.map((_, i) => cols.reduce((s, col, j) => s + coef[j] * col[i], 0));   // the linear fit's values
    const [k0, kx, ky, kxy] = coef;
    if (Math.abs(kxy) < 1e-12) return { scale: 0, a: NaN, b: NaN, c: NaN, k: 0 };
    const a = -ky / kxy, b = -kx / kxy;
    return { scale: kxy, a, b, c: (k0 - kxy * a * b) / kxy, k: extra ? coef[4] : 0 };
  }

  function detect(x, y, z, extra) {
    const shape = readShape(x, y, z), f = fit(x, y, z, extra), sz = spread(z);
    if (!f.scale || [f.a, f.b, f.c].some(Number.isNaN)) return { product: false, rule: null, shape, fit: f, reached: 0, spreadZ: sz, spreadResidual: sz, residual: z.slice() };
    const w = extra || x.map(() => 0);
    const rule = x.map((xi, i) => f.scale * (xi - f.a) * (y[i] - f.b) + f.scale * f.c + f.k * w[i]);
    const residual = z.map((zi, i) => zi - rule[i]); const sr = spread(residual);
    const reached = sz ? 1 - sr / sz : 0;
    // the product term must be needed: the fit without xy must leave at least twice the residual the full fit leaves
    const linear = fit(x, y, z, extra, false); const srLinear = spread(z.map((zi, i) => zi - linear[i]));
    const needsXY = srLinear >= 2 * sr && srLinear > 1e-9 * Math.max(sz, 1e-9);
    const product = reached >= 0.5 && needsXY;
    const g = v => Number(v.toPrecision(4));
    const text = `z = ${g(f.scale)} × (x − ${g(f.a)}) × (y − ${g(f.b)}) + ${g(f.scale * f.c)}` + (extra ? ` + ${g(f.k)} × w` : '');
    return { product, rule: product ? text : null, shape, fit: f, reached, spreadZ: sz, spreadResidual: sr, spreadWithoutXY: srLinear, residual, ruleValues: rule };
  }

  const api = { detect, readShape, fit, pinch, spread };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.ProductDetect = api;
})(typeof window !== 'undefined' ? window : globalThis);
