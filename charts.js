/* Small SVG chart kit. Colors come from CSS variables so light and dark both work.
 * Charts are registered during render and drawn once their container has a width. */
(function (root) {
  const GC = root.GC;
  const C = { queue: new Map(), n: 0 };
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const short = v => { const a = Math.abs(v); return a >= 100000 ? (v / 100000).toFixed(a >= 1000000 ? 0 : 1) + 'L' : a >= 1000 ? (v / 1000).toFixed(a >= 10000 ? 0 : 1) + 'k' : String(Math.round(v)); };
  const nice = max => { if (!(max > 0)) return 10; const p = Math.pow(10, Math.floor(Math.log10(max))); const m = max / p; return (m <= 1 ? 1 : m <= 2 ? 2 : m <= 2.5 ? 2.5 : m <= 5 ? 5 : 10) * p; };
  const tip = s => `data-tip="${esc(s)}"`;

  C.add = function (draw, height, label) {
    const id = 'ch' + (++C.n);
    C.queue.set(id, { draw, height });
    return `<div class="chart" id="${id}" style="height:${height}px" role="img" aria-label="${esc(label || 'chart')}"></div>`;
  };
  C.mount = function () {
    for (const [id, c] of C.queue) {
      const el = document.getElementById(id);
      if (!el) { C.queue.delete(id); continue; }
      const w = Math.max(260, el.clientWidth || 600);
      el.innerHTML = `<svg width="${w}" height="${c.height}" viewBox="0 0 ${w} ${c.height}">${c.draw(w, c.height)}</svg>`;
    }
  };
  C.legend = items => `<div class="legend">${items.map(i => `<span><i class="${i.dashed ? 'dash' : 'sw'}" style="--c:var(${i.color})"></i>${esc(i.name)}</span>`).join('')}</div>`;

  /* series: [{name,color:'--s1',values:[number|null],dashed}] over labels */
  C.line = function (labels, series, opts) {
    opts = opts || {};
    return C.add((w, h) => {
      const L = 44, R = 64, T = 10, B = 24, n = labels.length;
      const max = nice(Math.max(1, ...series.flatMap(s => s.values.filter(v => v != null))));
      const x = i => L + (n <= 1 ? 0 : i * (w - L - R) / (n - 1)), y = v => T + (h - T - B) * (1 - v / max);
      let s = '';
      for (let k = 0; k <= 4; k++) { const v = max * k / 4; s += `<line class="grid" x1="${L}" x2="${w - R}" y1="${y(v)}" y2="${y(v)}"/><text class="axis" x="${L - 6}" y="${y(v) + 4}" text-anchor="end">${short(v)}</text>`; }
      const step = Math.ceil(n / Math.max(3, Math.floor((w - L - R) / 52)));
      labels.forEach((l, i) => { if (i % step === 0) s += `<text class="axis" x="${x(i)}" y="${h - 6}" text-anchor="middle">${esc(l)}</text>`; });
      const ends = [];
      for (const se of series) {
        let d = '', pen = false, last = null;
        se.values.forEach((v, i) => { if (v == null) { pen = false; return; } d += (pen ? 'L' : 'M') + x(i).toFixed(1) + ' ' + y(v).toFixed(1); pen = true; last = i; });
        s += `<path d="${d}" fill="none" style="stroke:var(${se.color})" stroke-width="2" stroke-linejoin="round" stroke-linecap="round" ${se.dashed ? 'stroke-dasharray="5 4"' : ''}/>`;
        if (last != null) { s += `<circle class="dot" cx="${x(last)}" cy="${y(se.values[last])}" r="4" style="fill:var(${se.color})"/>`; ends.push({ x: x(last), y: y(se.values[last]), v: se.values[last] }); }
      }
      ends.sort((a, b) => a.y - b.y);
      let prev = -99;
      for (const e of ends) { const yy = Math.max(e.y + 4, prev + 13); prev = yy; s += `<text class="val" x="${Math.min(e.x + 8, w - 4)}" y="${yy}">${Math.round(e.v).toLocaleString('en-IN')}</text>`; }
      labels.forEach((l, i) => {
        const bw = (w - L - R) / Math.max(1, n - 1);
        const t = `${opts.xName || ''} ${l}\n` + series.filter(se => se.values[i] != null).map(se => `${se.name}: ${Math.round(se.values[i]).toLocaleString('en-IN')}`).join('\n');
        s += `<rect class="hit" x="${x(i) - bw / 2}" y="${T}" width="${bw}" height="${h - T - B}" ${tip(t.trim())}/>`;
      });
      return s;
    }, opts.height || 240, opts.label) + C.legend(series);
  };

  C.columns = function (labels, series, opts) {
    opts = opts || {};
    return C.add((w, h) => {
      const L = 40, R = 8, T = 10, B = 24, n = labels.length, k = series.length;
      const max = nice(Math.max(1, ...series.flatMap(s => s.values.map(v => v || 0))));
      const band = (w - L - R) / n, bw = Math.max(3, Math.min(18, (band - 8) / k - 2)), y = v => T + (h - T - B) * (1 - v / max);
      let s = '';
      for (let j = 0; j <= 4; j++) { const v = max * j / 4; s += `<line class="grid" x1="${L}" x2="${w - R}" y1="${y(v)}" y2="${y(v)}"/><text class="axis" x="${L - 6}" y="${y(v) + 4}" text-anchor="end">${short(v)}</text>`; }
      labels.forEach((l, i) => {
        const x0 = L + i * band + (band - k * (bw + 2)) / 2;
        series.forEach((se, j) => { const v = se.values[i] || 0, top = y(v), hh = y(0) - top, x = x0 + j * (bw + 2), r = Math.min(4, hh, bw / 2); if (hh > 0) s += `<path d="M${x} ${y(0)}V${top + r}Q${x} ${top} ${x + r} ${top}H${x + bw - r}Q${x + bw} ${top} ${x + bw} ${top + r}V${y(0)}Z" style="fill:var(${se.color})" ${tip(`${l}\n${se.name}: ${v.toLocaleString('en-IN')}`)}/>`; });
        s += `<text class="axis" x="${L + i * band + band / 2}" y="${h - 6}" text-anchor="middle">${esc(l)}</text>`;
      });
      return s;
    }, opts.height || 220, opts.label) + (series.length > 1 ? C.legend(series) : '');
  };

  /* rows: [{label, value, text, color}] */
  C.hbars = function (rows, opts) {
    opts = opts || {};
    const max = Math.max(1e-9, ...rows.map(r => r.value || 0));
    return `<div class="hbars">${rows.map(r => `<div class="hbar" ${tip(`${r.label}: ${r.text}${r.note ? '\n' + r.note : ''}`)}><span class="hl">${esc(r.label)}</span><span class="ht"><span class="hf" style="width:${Math.max(0.5, 100 * (r.value || 0) / max)}%;background:var(${r.color || '--s1'})"></span></span><span class="hv">${esc(r.text)}</span></div>`).join('')}</div>`;
  };

  /* steps: [{label, value, type:'total'|'delta'}] */
  C.waterfall = function (steps, opts) {
    return C.add((w, h) => {
      const narrow = w < 620;
      const L = narrow ? 160 : 210, R = 60, T = 4, row = (h - T - 20) / steps.length;
      let run = 0; const bars = steps.map(s => { if (s.type === 'total') { run = s.value; return { a: 0, b: s.value, s }; } const a = run; run += s.value; return { a, b: run, s }; });
      const max = nice(Math.max(...bars.map(b => Math.max(b.a, b.b))));
      const x = v => L + (w - L - R) * v / max;
      let out = '';
      for (let j = 0; j <= 4; j++) { const v = max * j / 4; out += `<line class="grid" x1="${x(v)}" x2="${x(v)}" y1="${T}" y2="${h - 20}"/><text class="axis" x="${x(v)}" y="${h - 6}" text-anchor="middle">${short(v)}</text>`; }
      bars.forEach((b, i) => {
        const y = T + i * row + 3, hh = Math.min(20, row - 6), x0 = x(Math.min(b.a, b.b)), ww = Math.max(2, Math.abs(x(b.b) - x(b.a)));
        const color = b.s.type === 'total' ? '--s1' : b.s.value >= 0 ? '--good' : '--critical';
        const txt = b.s.type === 'total' ? Math.round(b.s.value).toLocaleString('en-IN') : (b.s.value >= 0 ? '+' : '−') + Math.abs(Math.round(b.s.value)).toLocaleString('en-IN');
        out += `<text class="lab" x="${L - 8}" y="${y + hh / 2 + 4}" text-anchor="end">${esc(b.s.label)}</text><rect x="${x0}" y="${y}" width="${ww}" height="${hh}" rx="3" style="fill:var(${color})" ${tip(`${b.s.label}: ${txt}`)}/><text class="val" x="${x0 + ww + 6}" y="${y + hh / 2 + 4}">${txt}</text>`;
      });
      return out;
    }, 30 * steps.length + 24, opts && opts.label);
  };

  /* rows: [{label, visitorsLow, visitorsHigh, mid}] */
  C.tornado = function (rows) {
    return C.add((w, h) => {
      const L = w < 620 ? 188 : 230, R = 40, mid = rows[0].mid;
      const span = Math.max(...rows.map(r => Math.max(Math.abs(r.visitorsHigh - mid), Math.abs(r.visitorsLow - mid)))) * 1.15 || 1;
      const x = v => L + (w - L - R) * (v - (mid - span)) / (2 * span), row = (h - 22) / rows.length;
      let s = `<line class="base" x1="${x(mid)}" x2="${x(mid)}" y1="0" y2="${h - 20}"/><text class="axis" x="${x(mid)}" y="${h - 6}" text-anchor="middle">plan ${Math.round(mid).toLocaleString('en-IN')}</text>`;
      rows.forEach((r, i) => {
        const y = i * row + 3, hh = Math.min(18, row - 6);
        const lo = Math.min(r.visitorsLow, r.visitorsHigh), hi = Math.max(r.visitorsLow, r.visitorsHigh);
        s += `<text class="lab" x="${L - 38}" y="${y + hh / 2 + 4}" text-anchor="end">${esc(r.label)}</text>`;
        if (lo < mid) s += `<rect x="${x(lo)}" y="${y}" width="${x(mid) - x(lo) - 1}" height="${hh}" rx="3" style="fill:var(--critical)" ${tip(`${r.label}: ${Math.round(lo).toLocaleString('en-IN')} visitors at the weak end`)}/><text class="axis" x="${x(lo) - 4}" y="${y + hh / 2 + 4}" text-anchor="end">${short(lo)}</text>`;
        if (hi > mid) s += `<rect x="${x(mid) + 1}" y="${y}" width="${x(hi) - x(mid) - 1}" height="${hh}" rx="3" style="fill:var(--s1)" ${tip(`${r.label}: ${Math.round(hi).toLocaleString('en-IN')} visitors at the strong end`)}/><text class="axis" x="${x(hi) + 4}" y="${y + hh / 2 + 4}">${short(hi)}</text>`;
      });
      return s;
    }, 28 * rows.length + 24, 'sensitivity of visitors to each driver');
  };

  GC.charts = C;
})(typeof globalThis !== 'undefined' ? globalThis : this);
