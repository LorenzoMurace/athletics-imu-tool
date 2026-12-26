  /* ---------- Squat and Jump squat, force curve test: from pins, pushed as fast as possible at a beep ----------
     One push per beep of the recording. While the bar lies on the pins the sensor feels nothing,
     however hard the athlete pushes; it lifts when the push on it equals its weight. Until then the
     page gives "less than the weight"; from then on
     force on the bar = load x (vertical acceleration, gravity included).
     What is read: the time from the beep to lift-off, the force at CURVE.at after the beep (the first
     after a usual reaction of about 200 ms), and the peak (maintainer, 2026-12-26).
     Rule, per beep: gravity = mean vertical acceleration over the half second before the beep (the
     bar must be still there: SD under 0.05 g); velocity is summed from the beep, starting at zero.
     The push is the first rise that reaches 0.1 m/s and 5 cm; the bar stops at the top of the rise.
     End of the push: the last peak of velocity before the top (dips under 0.05 m/s ignored), where the
     force falls back to the bar's weight. What follows, the bar slowing down, is not shown or read.
     Lift-off: force passes the bar's weight without a jump, so the acceleration leaves zero along
     a line. On its 40 Hz low-passed copy the line runs through the levels hi = 0.2 g (or half the
     peak, if less) and hi / 4 (at least 3 times the noise before the beep), and lift-off is where
     it meets zero. A fixed level instead (0.02 g) read heavy bars, which start more slowly, about
     12 ms later than light ones.
     Validation: simulation only (tests/fixtures/sim-forcecurve-*.txt). */

  var CURVE = { show: 'F', at: [0.3, 0.5, 0.7], FIRST: [0.3, 0.5, 0.7], MAX: 3 }, CURVECOLS = ['sy', 'sx', 'sz', 'sv', 'ink', 'sf', 'mark'];

  // the switch belongs to Squat and Jump squat; on another lift it waits, unused
  function curveOn() { return AN.mode === 'bar' && (AN.lift === 'squat' || AN.lift === 'jump') && !!AN.curve; }

  function forceCurve(B, load, out) {
    var t = DS.t, i0 = B.i0, n = B.n, fs = DS.fs, G = 9.80665, bs = DS.beeps || [], f = lowpass(B.wz, 40, fs);
    out.beeps = 0; out.left = [];
    bs.forEach(function (b, bi) {
      var k0 = lowerBound(t, b) - i0, h = Math.round(0.5 * fs), k, no = bi + 1;
      if (k0 < B.w0 || k0 > B.w1) return;
      out.beeps++;
      var lim = Math.min(n - 1, k0 + Math.round(3 * fs));
      if (bi + 1 < bs.length) lim = Math.min(lim, lowerBound(t, bs[bi + 1]) - i0 - 1);
      if (k0 < 0.3 * fs) { out.left.push('beep ' + no + ': less than 0.3 s of recording before it'); return; }
      h = Math.min(h, k0);
      if (DS.gaps.some(function (g) { return g.t1 > t[i0 + k0 - h] && g.t0 < t[i0 + lim]; })) { out.left.push('beep ' + no + ': Bluetooth dropped out'); return; }
      var m = 0, s2 = 0; for (k = k0 - h; k < k0; k++) m += B.wz[k]; m /= h;
      for (k = k0 - h; k < k0; k++) s2 += (B.wz[k] - m) * (B.wz[k] - m); var sd = Math.sqrt(s2 / h);
      if (sd > 0.05) { out.left.push('beep ' + no + ': the bar was not still before it'); return; }
      var L = lim - k0 + 1, V = new Float64Array(L), P = new Float64Array(L), c = G / (2 * fs * m);
      for (k = 1; k < L; k++) { V[k] = V[k - 1] + (B.wz[k0 + k] + B.wz[k0 + k - 1] - 2 * m) * c; P[k] = P[k - 1] + (V[k] + V[k - 1]) / (2 * fs); }
      var small = 0, at = 0, lo = -1, e = -1, fr = 0, acc = function (k) { return f[k0 + k] / m - 1; };
      while (at < L) {
        while (at < L && V[at] < 0.1) at++;
        if (at >= L) break;
        var q = at; while (q > 0 && V[q - 1] >= 0.05) q--;
        e = at; while (e < L - 1 && V[e] > 0) e++;
        var top = 0; for (k = q; k <= e; k++) if (acc(k) > top) top = acc(k);
        // under 0.05 g it is the sum of a small error, not a lift
        if (P[e] - P[q] >= 0.05 && top >= 0.05) {
          var hi = Math.min(0.2, top / 2), low = Math.max(hi / 4, 3 * sd); hi = Math.max(hi, 2 * low);
          // velocity can pass 0.05 m/s before or after acceleration passes hi: go back to low, then up
          while (q > 0 && acc(q) > low) q--;
          while (q < at && acc(q + 1) <= low) q++;
          var u = q; while (u < e && acc(u + 1) < hi) u++;
          var tl0 = q + (low - acc(q)) / ((acc(q + 1) - acc(q)) || 1), th0 = u + (hi - acc(u)) / ((acc(u + 1) - acc(u)) || 1);
          fr = Math.max(0, tl0 - low * (th0 - tl0) / (hi - low)); lo = Math.ceil(fr); break;
        }
        if (top >= 0.05 && P[e] - P[q] > small) small = P[e] - P[q];
        at = e + 1;
      }
      var t0 = t[i0 + k0];
      if (lo < 0) {
        if (small > 0.01) { out.left.push('beep ' + no + ': the bar rose by only ' + Math.round(small * 100) + ' cm'); return; }
        if (L < 0.6 * fs) { out.left.push('beep ' + no + ': less than 0.6 s before the next beep or the end'); return; }
        // on the pins all the time: the push stayed below the weight
        out.reps.push({ beep: b, no: no, pm: DS.beepPm[bi], lo: null, end: null, off: t0 - b, i: 0, fs: fs, a: [], v: [], t0: b, t1: b + 0.5, peak: 0, fr: null, tF: null, rom: 0, pf: null, bands: [[b, b + 0.5, 0.05]] });
        return;
      }
      var tl = t0 + fr / fs - b;
      if (tl < 0.05) { out.left.push('beep ' + no + ': the bar moved before anyone can react (' + Math.round(tl * 1000) + ' ms), a false start'); return; }
      // the end of the push: the last velocity peak that stands out by 0.05 m/s on both sides
      var mx = lo, mn = -1, end = -1;
      for (k = lo; k <= e; k++) {
        if (mn < 0) { if (V[k] > V[mx]) mx = k; else if (V[k] < V[mx] - 0.05) { end = mx; mn = k; } }
        else if (V[k] < V[mn]) mn = k;
        else if (V[k] > V[mn] + 0.05) { mx = k; mn = -1; }
      }
      e = end < 0 ? mx : end;
      var A = [], Vp = [], pv = 0, ipv = lo, pa = 0, ipa = lo;
      for (k = 0; k <= e; k++) {
        A.push(Math.round(B.wz[k0 + k] / m * 1e4) / 1e4); Vp.push(Math.round((k < lo ? 0 : V[k]) * 1e4) / 1e4);
        if (k >= lo && V[k] > pv) { pv = V[k]; ipv = k; }
        if (k >= lo && A[k] > pa) { pa = A[k]; ipa = k; }
      }
      out.reps.push({ beep: b, no: no, pm: DS.beepPm[bi], lo: tl, end: t[i0 + k0 + e] - b, off: t0 - b, i: lo, fs: fs, a: A, v: Vp, t0: b + tl, t1: t[i0 + k0 + e],
        peak: pv, tPeak: t[i0 + k0 + ipv] - b, fr: pa, tF: t[i0 + k0 + ipa] - b, rom: P[e] - P[lo], pf: load ? load * G * pa : null,
        bands: [[b, b + tl, 0.05], [b + tl, t[i0 + k0 + e], 0.12]] });
    });
    return out;
  }

  // what a set keeps of its pushes for the graph of the day; lo null: the bar did not lift
  function curveKeep(R) { return R.map(function (r) { return { no: r.no, lo: r.lo, end: r.end, off: r.off, i: r.i, fs: r.fs, a: r.a, v: r.v }; }); }

  /* Force of one push, in weights of the bar: at s seconds after the beep, or its peak. -1: the bar
     had not lifted, so all that is known is "less than its weight". null: the push was over. */
  function curveAt(r, s) {
    if (r.lo == null || s < r.lo) return -1;
    var x = (s - r.off) * r.fs, k = Math.floor(x); if (s > r.end || k >= r.a.length) return null;
    if (k === r.a.length - 1) return Math.max(0, r.a[k]);
    return Math.max(0, r.a[k] + (r.a[k + 1] - r.a[k]) * (x - k));
  }

  function curveTop(r) { return r.lo == null ? -1 : Math.max.apply(null, r.a.slice(r.i)); }

  // seconds from the beep to the peak force
  function curveTopT(r) { if (r.lo == null) return -1; var k = r.i, j; for (j = r.i; j < r.a.length; j++) if (r.a[j] > r.a[k]) k = j; return r.off + k / r.fs; }

  /* Median over pushes. "Less than the weight" (-1) sorts below every number and a push already
     over (null) above; either is the result when it is in the middle. */
  function curveMid(v) {
    v = v.map(function (x) { return x == null ? Infinity : x; }).sort(function (a, b) { return a < b ? -1 : a > b ? 1 : 0; }); if (!v.length) return null;
    var a = v[(v.length - 1) >> 1], b = v[v.length >> 1]; return a < 0 ? -1 : b === Infinity ? null : (a + b) / 2;
  }

  // the numbers of a group of pushes: at CURVE.at, then the peak
  function curveNums(reps) { return CURVE.at.map(function (s) { return curveMid(reps.map(function (r) { return curveAt(r, s); })); }).concat([curveMid(reps.map(curveTop))]); }

  // median time from the beep to lift-off, s; -1: most pushes did not lift the bar
  function curveLift(reps) { return curveMid(reps.map(function (r) { return r.lo == null ? -1 : r.lo; })); }

  // the other numbers of a set, for the comparison panel of the day, at the times now chosen
  function curveExtra(reps, load) {
    var E = [], tm = function (label, x) { if (x != null && x >= 0) E.push({ label: label, v: x * 1000, unit: 'ms', dec: 0, lower: true }); };
    tm('beep to lift', curveLift(reps));
    curveNums(reps).slice(0, -1).forEach(function (x, i) {
      if (x != null) E.push({ label: 'force at ' + Math.round(CURVE.at[i] * 1000) + ' ms', v: Math.abs(x) * (load ? load * 9.80665 : 1), unit: load ? 'N' : '×', dec: load ? 0 : 2, lower: false, below: x < 0 });
    });
    tm('beep to peak', curveMid(reps.map(curveTopT)));
    return E;
  }

  // one push in the shared summary
  function curveLine(r, load) {
    return 'Beep ' + r.no + ': ' + [r.lo == null ? 'not lifted' : 'lifted at ' + ms(r.lo) + ' ms'].concat(CURVE.at.map(function (s) { var x = curveAt(r, s); return x == null ? 'over by ' + Math.round(s * 1000) + ' ms' : curveSay(x, load) + ' at ' + Math.round(s * 1000) + ' ms'; }),
      ['peak ' + curveSay(curveTop(r), load) + (r.lo == null ? '' : ' at ' + ms(curveTopT(r)) + ' ms')]).join(', ').replace(/&lt;/g, '<');
  }

  // the sets of the day follow the times chosen on the graph
  function curveRefresh() {
    var key = CURVE.at.join();
    DAY.sets.forEach(function (s) {
      if (!s.curves || s.curveAt === key) return;
      s.extra = curveExtra(s.curves, s.load); s.curveAt = key;
      var L = s.curves.filter(function (r) { return r.no != null; }); if (!s.summary || !L.length) return;
      s.summary = s.summary.split('\n').map(function (x) { var m = /^Beep (\d+): /.exec(x), r = m && L.filter(function (q) { return q.no === +m[1]; })[0]; return r ? curveLine(r, s.load) : x; }).join('\n');
    });
  }

  function curveSetAt(at) {
    CURVE.at = at.slice().sort(function (a, b) { return a - b; });
    dirStore('readwrite', CURVE.at, 'curveAt'); renderDay(); dayStore(); if (DS) renderAnalysis();
  }

  function curveRestore() { return dirStore('readonly', null, 'curveAt').then(function (v) { if (v && v.length !== undefined && v.length <= CURVE.MAX) { CURVE.at = v; renderDay(); if (DS) renderAnalysis(); } }); }

  /* A tap on the graph at s seconds; near = 10 px in seconds. On a line: it goes. Elsewhere: a new
     line, or, with three there already, the nearest one moves. Times are rounded to 10 ms. */
  function curveTap(s, near) {
    var at = CURVE.at.slice(), i = -1; at.forEach(function (x, k) { if (i < 0 || Math.abs(x - s) < Math.abs(at[i] - s)) i = k; });
    if (i >= 0 && Math.abs(at[i] - s) <= near) at.splice(i, 1);
    else { s = Math.max(0.01, Math.round(s * 100) / 100); if (at.length < CURVE.MAX) at.push(s); else at[i] = s; }
    curveSetAt(at);
  }

  // a table cell
  function curveCell(x, load) { return '<td>' + curveSay(x, load).replace(/ (N|×)$/, '') + '</td>'; }

  function curveMs(lo) { return lo == null || lo < 0 ? '–' : String(ms(lo)); }

  function curveSay(x, load) { return x == null ? '–' : load ? (x < 0 ? '&lt; ' : '') + Math.round((x < 0 ? 1 : x) * load * 9.80665) + ' N' : x < 0 ? '&lt; 1 ×' : x.toFixed(2) + ' ×'; }

  // sets or recordings of one athlete -> one group per weight, light to heavy
  function curveGroups(list) {
    var G = [];
    list.forEach(function (s) {
      var g = G.filter(function (x) { return x.load === (s.load || null); })[0];
      if (!g) { g = { load: s.load || null, reps: [] }; G.push(g); }
      g.reps = g.reps.concat(s.curves);
    });
    G.sort(function (a, b) { return (a.load || 0) - (b.load || 0); });
    G.forEach(function (g, i) {
      g.col = 'var(--' + CURVECOLS[i % CURVECOLS.length] + ')'; g.dash = i >= CURVECOLS.length ? '5 3' : '';
      g.name = g.load ? g.load + ' kg' : 'no load typed'; g.num = curveNums(g.reps); g.lift = curveLift(g.reps); g.top = curveMid(g.reps.map(curveTopT));
    });
    return G;
  }

  function curveSvg(G, show) {
    var W = 360, H = 246, L = 46, Rr = 10, T = 32, Bm = 26, KG = 9.80665, x1 = 0.8, y1 = 0, N = show === 'F';
    var unit = G.every(function (g) { return g.load; }), w = function (g) { return unit ? g.load * KG : 1; };
    if (N && !unit && G.length > 1) { G = G.filter(function (g) { return g.load; }); unit = true; }
    var val = function (g, r, k) { return Math.max(0, N ? w(g) * r.a[k] : r.v[k]); };
    G.forEach(function (g) { if (N) y1 = Math.max(y1, w(g)); g.reps.forEach(function (r) { if (r.lo == null) return; if (r.end > x1) x1 = r.end; for (var k = r.i; k < r.a.length; k++) y1 = Math.max(y1, val(g, r, k)); }); });
    y1 = y1 * 1.06 || 1; x1 += 0.03; CURVE.at.forEach(function (s) { if (s > x1) x1 = s; });
    var X = function (s) { return L + s / x1 * (W - L - Rr); }, Y = function (y) { return T + (1 - y / y1) * (H - T - Bm); };
    var h = '<svg class="dchart curvegraph" viewBox="0 0 ' + W + ' ' + H + '" data-x="' + [W, L, W - Rr, x1].join() + '" role="img" aria-label="' + (N ? 'Force on the bar' : 'Bar velocity') + ' against time from the beep, one line per push, one colour per weight">';
    h += '<text x="' + L + '" y="11" style="fill:var(--muted);font-size:11px">' + (N ? unit ? 'Force on the bar, N' : 'Force on the bar, × its weight' : 'Velocity, m/s') + '</text>';
    var ys = niceStep(y1 / 5), xs = niceStep(x1 / 5), v;
    for (v = 0; v <= y1; v += ys) h += '<line x1="' + L + '" x2="' + (W - Rr) + '" y1="' + Y(v).toFixed(1) + '" y2="' + Y(v).toFixed(1) + '" style="stroke:var(--grid)"/><text x="' + (L - 5) + '" y="' + (Y(v) + 4).toFixed(1) + '" text-anchor="end" style="fill:var(--muted);font-size:11px">' + (N && unit ? Math.round(v) : v.toFixed(ys < 0.1 ? 2 : 1)) + '</text>';
    for (v = 0; v <= x1 + 1e-9; v += xs) h += '<text x="' + X(v).toFixed(1) + '" y="' + (H - 10) + '" text-anchor="middle" style="fill:var(--muted);font-size:11px">' + Math.round(v * 1000) + '</text>';
    h += '<text x="' + (L - 5) + '" y="' + (H - 10) + '" text-anchor="end" style="fill:var(--muted);font-size:11px">ms</text>';
    // the times that are read off
    CURVE.at.forEach(function (s) { h += '<line y1="' + T + '" y2="' + (H - Bm) + '" x1="' + X(s).toFixed(1) + '" x2="' + X(s).toFixed(1) + '" style="stroke:var(--ink);opacity:.45"/><text x="' + X(s).toFixed(1) + '" y="' + (T - 5) + '" text-anchor="middle" style="fill:var(--ink);font-size:11px;font-weight:600">' + Math.round(s * 1000) + '</text>'; });
    G.forEach(function (g) {
      var st = 'fill="none" style="stroke:' + g.col + ';stroke-width:1.5;stroke-linejoin:round;opacity:.75', wait = 0;
      g.reps.forEach(function (r) {
        wait = Math.max(wait, r.lo == null ? x1 : r.lo); if (r.lo == null) return;
        var pts = N ? [X(r.lo).toFixed(1) + ',' + Y(w(g)).toFixed(1)] : [X(0).toFixed(1) + ',' + Y(0).toFixed(1), X(r.lo).toFixed(1) + ',' + Y(0).toFixed(1)];
        for (var k = r.i; k < r.a.length; k++) { var s = r.off + k / r.fs; if (s > r.lo) pts.push(X(s).toFixed(1) + ',' + Y(val(g, r, k)).toFixed(1)); }
        h += '<polyline class="curveline" points="' + pts.join(' ') + '" ' + st + (g.dash ? ';stroke-dasharray:' + g.dash : '') + '"/>';
      });
      // on the pins: somewhere below this level
      if (N) h += '<line class="curvewait" x1="' + X(0).toFixed(1) + '" x2="' + X(wait).toFixed(1) + '" y1="' + Y(w(g)).toFixed(1) + '" y2="' + Y(w(g)).toFixed(1) + '" ' + st + ';stroke-dasharray:1.5 3.5"/>';
    });
    if (N) G.forEach(function (g) { CURVE.at.forEach(function (s, i) { if (g.num[i] != null && g.num[i] >= 0) h += '<circle cx="' + X(s).toFixed(1) + '" cy="' + Y(w(g) * g.num[i]).toFixed(1) + '" r="4.5" style="fill:' + g.col + ';stroke:var(--surface);stroke-width:1.5"/>'; }); });
    return h + '</svg>';
  }

  function curveGraph(G) {
    var h = '<div class="curvehead"><div class="seg" role="group" aria-label="What the curves show">' + [['F', 'Force'], ['V', 'Velocity']].map(function (x) { return '<button type="button" data-curve="' + x[0] + '" aria-pressed="' + (CURVE.show === x[0]) + '">' + x[1] + '</button>'; }).join('') + '</div>';
    h += '<div class="curvekey">' + G.map(function (g) { return '<span><i style="background:' + g.col + '"></i>' + esc(g.name) + '</span>'; }).join('') + '</div></div>';
    var own = CURVE.at.join() !== CURVE.FIRST.join();
    return h + curveSvg(G, CURVE.show) + '<p class="empty curvehint">Tap the graph to choose up to three times to compare. With three set, the nearest one moves; a tap on a line removes it.' + (own ? ' <button type="button" class="small" data-curve="reset">Back to 300, 500, 700 ms</button>' : '') + '</p>';
  }

  function curveHead(first, unit) { return '<table class="tbl curvetbl"><thead><tr><th>' + first + '</th><th>Lift<br><small>ms</small></th>' + CURVE.at.map(function (s) { return '<th>' + Math.round(s * 1000) + ' ms<br><small>' + unit + '</small></th>'; }).join('') + '<th>Peak<br><small>' + unit + '</small></th><th>Time to<br>peak <small>ms</small></th></tr></thead><tbody>'; }

  // below the table of the day: all force curve tests of one athlete, one colour per weight
  // squats and jumps apart: in a jump the push goes on to take-off, in a squat it eases off before the top
  function dayCurves(who) { return dayCurvesOf(who, false) + dayCurvesOf(who, true); }

  function dayCurvesOf(who, jump) {
    var all =  DAY.sets.filter(function (s) { return s.curves && s.curves.length; }), S = all; if (!all.length) return '';
    var has = function (nm) { return nm && S.some(function (s) { return s.who.toLowerCase() === nm.toLowerCase(); }); }, sh = dayShownSet();
    var nm = has(who) ? who : sh && has(sh.who) ? sh.who : S[S.length - 1].who;
    S = S.filter(function (s) { return s.who.toLowerCase() === nm.toLowerCase() && (s.lift === 'jump') === jump; }); if (!S.length) return '';
    var G = curveGroups(S), W = G.filter(function (g) { return g.load; });
    var h = '<h3 class="curvetitle">' + (jump ? 'Jump squat' : 'Squat') + ', force curve test: ' + esc(S[0].who) + '</h3>' + curveGraph(G) + curveHead('Weight', W.length ? 'N' : '×');
    G.forEach(function (g) { h += '<tr><td><span class="curvedot" style="background:' + g.col + '"></span>' + esc(g.name) + ' <small>×' + g.reps.length + '</small></td><td>' + curveMs(g.lift) + '</td>' + g.num.map(function (x) { return curveCell(x, g.load); }).join('') + '<td>' + curveMs(g.top) + '</td></tr>'; });
    // the highest over the weights, where no bar had lifted, the lightest weight is the bound
    if (W.length > 1) {
      var top = CURVE.at.concat([0]).map(function (s, i) {
        var v = W.filter(function (g) { return g.num[i] != null && g.num[i] >= 0; }).map(function (g) { return g.num[i] * g.load; }), b = W.filter(function (g) { return g.num[i] === -1; });
        return v.length ? { v: Math.max.apply(null, v) } : b.length ? { v: b[0].load, below: true } : null;
      }), pk = top[top.length - 1];
      var line = function (name, f) { return '<tr class="curvesum"><td>' + name + '</td><td></td>' + top.map(function (x) { return '<td>' + (x && !(x.below && pk && !pk.below && x.v >= pk.v) ? (x.below ? '&lt; ' : '') + f(x.v) : '–') + '</td>'; }).join('') + '<td></td></tr>'; };
      h += line('Highest', function (v) { return String(Math.round(v * 9.80665)); });
      if (pk && !pk.below) h += line('% of peak', function (v) { return Math.round(v / pk.v * 100) + '%'; });
    }
    return h + '</tbody></table><p class="empty">“Lift” is the time from the beep until the bar leaves the pins; then the force on the bar in ' + (W.length ? 'newtons' : 'multiples of its weight') + ' at each time after the beep, its peak, and the time from the beep to that peak. All are the median push of each weight. “&lt;” means that the bar had not lifted yet (or never did), so the push was still below its weight; in the graph this is the dotted line. Times count from the beep, so they include the reaction, usually 150 to 250 ms. A curve ends where the push ends: from there the bar only slows down, and the table has a dash. Where the force stays flat near its top, the time to peak is uncertain. “Highest” takes the best weight at each time.</p>';
  }

  // the analysis of one recording
  function curveHtml(B) {
    var R = B.reps, h = '', left = B.left.length ? '<p class="empty">Left out: ' + esc(B.left.join('; ')) + '.</p>' : '';
    if (!(DS.beeps || []).length) return '<p class="empty">This recording has no beep. The force curve test measures from the beep: rest the bar on the pins, start recording, and press “Beep” for each push, with no dip before it.</p>';
    if (!R.length) return '<p class="empty">No push could be read after ' + (B.beeps === 1 ? 'the beep' : 'the beeps') + '.</p>' + left;
    var G = curveGroups([{ load: B.load, curves: curveKeep(R) }]), num = G[0].num;
    h += '<div class="stats">' + stat(R.length, '', R.length === 1 ? 'push' : 'pushes');
    if (G[0].lift >= 0) h += stat(ms(G[0].lift), 'ms', 'beep to lift');
    CURVE.at.concat([0]).forEach(function (s, i) { var m = /^(.*) (N|×)$/.exec(curveSay(num[i], B.load)); h += stat(m ? m[1] : '–', m ? m[2] : '', i < CURVE.at.length ? 'force at ' + Math.round(s * 1000) + ' ms' : 'peak force'); });
    if (G[0].top >= 0) h += stat(ms(G[0].top), 'ms', 'beep to peak');
    h += '</div>' + curveGraph(G) + curveHead('Push', B.load ? 'N' : '×') + R.map(function (r) {
      return '<tr><td>' + r.no + '</td><td>' + curveMs(r.lo) + '</td>' + CURVE.at.map(function (s) { return curveCell(curveAt(r, s), B.load); }).join('') + curveCell(curveTop(r), B.load) + '<td>' + curveMs(curveTopT(r)) + '</td></tr>';
    }).join('') + '</tbody></table>' + left;
    var pm = R.map(function (r) { return r.pm; }).filter(function (x) { return x != null; }), notes = ['Force on the bar, at times after the beep; the large numbers are the median push. “&lt;” means that the bar had not lifted by then, so the push was below its weight. A dash: the push was over by then. Times include the reaction.'];
    if (pm.length === R.length) notes.push('The beep is placed to ± ' + Math.max(1, ms(Math.max.apply(null, pm))) + ' ms; where the curve is steep, that moves the force too.');
    else notes.push('The delay of the link was not measured' + (pm.length ? ' for every beep' : '') + ', so the times hold an unknown delay.');
    if (!B.load) notes.push('Type the load for force in newtons and for a curve of its own colour in Today.');
    return h + '<p class="empty">' + notes.join(' ') + '</p>';
  }

  $('curveBtn').addEventListener('click', function () { AN.curve = !AN.curve; changed(); });

  document.addEventListener('click', function (ev) {
    var q = ev.target && ev.target.closest ? ev.target : null; if (!q) return;
    var g = q.closest('.curvegraph'), b = q.closest('[data-curve]');
    if (g) {
      var x = g.getAttribute('data-x').split(',').map(Number), r = g.getBoundingClientRect(), px = (ev.clientX - r.left) / r.width * x[0], k = x[3] / (x[2] - x[1]);
      if (px >= x[1] - 5 && px <= x[2] + 5) curveTap(Math.min(x[3], (px - x[1]) * k), 10 * k * x[0] / r.width);
      return;
    }
    if (!b) return;
    if (b.getAttribute('data-curve') === 'reset') { curveSetAt(CURVE.FIRST); return; }
    CURVE.show = b.getAttribute('data-curve'); renderDay(); if (DS) renderAnalysis();
  });
