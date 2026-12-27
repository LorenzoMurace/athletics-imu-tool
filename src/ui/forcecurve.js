  /* ---------- Squat and Jump squat, force curve test: from pins, pushed as fast as possible at a beep ----------
     One push per beep of the recording. While the bar lies on the pins the sensor feels nothing,
     however hard the athlete pushes; it lifts when the push on it equals its weight. Until then the
     page gives "less than the weight"; from then on
     force on the bar = load x (vertical acceleration, gravity included).
     Times start at the beep or, by the switch "From lift", at lift-off (CURVE.from).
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

  var CURVE = { show: 'F', at: [0.3, 0.5, 0.7], MAX: 3, smooth: false, Q: 1.5, CLEAR: 0.4, LOW: 30, open: {}, hi: null, from: 'beep', sets: { beep: [0.3, 0.5, 0.7], lift: [0.05, 0.1, 0.2] } }, CURVECOLS = ['sy', 'sx', 'sz', 'sv', 'ink', 'sf', 'mark'];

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
    out.reps.forEach(function (r) { r.rf = curveRippleF(r); });
    return out;
  }

  // what a set keeps of its pushes for the graph of the day; lo null: the bar did not lift
  function curveKeep(R) { return R.map(function (r) { return { no: r.no, lo: r.lo, end: r.end, off: r.off, i: r.i, fs: r.fs, a: r.a, v: r.v, rf: r.rf }; }); }

  /* Where the times of the graph and of the readings start: at the beep (CURVE.from 'beep', the first
     choice), which includes the reaction, or at the moment the bar leaves the pins ('lift'), which lines
     the pushes up on each other and leaves the reaction out. Each has its own three times. */
  function curveLifted() { return CURVE.from === 'lift'; }
  function curveFirst() { return curveLifted() ? [0.05, 0.1, 0.2] : [0.3, 0.5, 0.7]; }
  // "at 300 ms" from the beep, "100 ms after lift" from the lift
  function curveWhen(s) { return curveLifted() ? ms(s) + ' ms after lift' : 'at ' + ms(s) + ' ms'; }
  // seconds from the start of the times to the peak force
  function curvePeakT(r) { return r.lo == null ? -1 : curveTopT(r) - (curveLifted() ? r.lo : 0); }

  /* Force of one push, in weights of the bar: at s seconds after the beep, or its peak. -1: the bar
     had not lifted, so all that is known is "less than its weight". null: the push was over. */
  function curveAt(r, s) {
    if (r.lo == null) return -1;
    if (curveLifted()) s += r.lo; else if (s < r.lo) return -1;
    var a = curveA(r), x = (s - r.off) * r.fs, k = Math.floor(x); if (s > r.end || k >= a.length) return null;
    if (k === a.length - 1) return Math.max(0, a[k]);
    return Math.max(0, a[k] + (a[k + 1] - a[k]) * (x - k));
  }

  function curveTop(r) { return r.lo == null ? -1 : Math.max.apply(null, curveA(r).slice(r.i)); }

  /* Least squares with a few columns: the coefficients c that bring sum c[j] X[j][k] closest to y[k], and
     what is left over (sum of squares). Normal equations, solved by elimination with pivoting. */
  function curveFit(X, y) {
    var p = X.length, n = y.length, M = [], i, j, k, c = [];
    for (i = 0; i < p; i++) { M.push([]); for (j = 0; j <= p; j++) { var s = 0, B = j < p ? X[j] : y; for (k = 0; k < n; k++) s += X[i][k] * B[k]; M[i].push(s); } }
    for (i = 0; i < p; i++) {
      var best = i; for (j = i + 1; j < p; j++) if (Math.abs(M[j][i]) > Math.abs(M[best][i])) best = j;
      var t = M[i]; M[i] = M[best]; M[best] = t; if (Math.abs(M[i][i]) < 1e-12) return null;
      for (j = i + 1; j < p; j++) { var f = M[j][i] / M[i][i]; for (k = i; k <= p; k++) M[j][k] -= f * M[i][k]; }
    }
    for (i = p - 1; i >= 0; i--) { var v = M[i][p]; for (j = i + 1; j < p; j++) v -= M[i][j] * c[j]; c[i] = v / M[i][i]; }
    var ss = 0; for (k = 0; k < n; k++) { var e = y[k]; for (j = 0; j < p; j++) e -= c[j] * X[j][k]; ss += e * e; }
    return { c: c, ss: ss };
  }

  /* The ripple of one push, in Hz, or 0 when none stands out. A bar that vibrates on the body or on its
     machine adds a regular wave to the force (10.4-11.6 Hz, about +-30 N, on a 28 kg guided bar, 27 Dec
     2026). From 30 ms after the lift to the end of the push, the force is fitted by a curve of the fourth
     degree (the shape of the push) plus a sine of each frequency from 6 to 16 Hz in steps of 0.2. The
     sine that leaves least is the ripple if it takes away at least CURVE.CLEAR of what the curve alone
     leaves, is at least 5% of the weight of the bar, makes at least 2.5 waves within the push, and is a
     best frequency of its own, not the edge of the range (a slow bend of the push itself ends there). */
  function curveRippleF(r) {
    if (r.lo == null) return 0;
    var k0 = r.i + Math.round(0.03 * r.fs), m = r.a.length - k0, k; if (m < 0.2 * r.fs) return 0;
    var y = [], one = [], t1 = [], t2 = [], t3 = [], t4 = [], tt = [];
    for (k = 0; k < m; k++) { var u = 2 * k / (m - 1) - 1; tt.push(k / r.fs); y.push(r.a[k0 + k]); one.push(1); t1.push(u); t2.push(u * u); t3.push(u * u * u); t4.push(u * u * u * u); }
    var base = curveFit([one, t1, t2, t3, t4], y), best = null, bf = 0; if (!base || !(base.ss > 0)) return 0;
    for (var f = 6; f <= 16.001; f += 0.2) {
      var sn = [], cs = []; for (k = 0; k < m; k++) { sn.push(Math.sin(2 * Math.PI * f * tt[k])); cs.push(Math.cos(2 * Math.PI * f * tt[k])); }
      var q = curveFit([one, t1, t2, t3, t4, sn, cs], y); if (q && (!best || q.ss < best.ss)) { best = q; bf = f; }
    }
    if (!best) return 0;
    r.rq = Math.round((1 - best.ss / base.ss) * 100) / 100; r.ra = Math.round(Math.sqrt(best.c[5] * best.c[5] + best.c[6] * best.c[6]) * 1000) / 1000;
    return r.rq >= CURVE.CLEAR && r.ra >= 0.05 && bf > 6.1 && bf < 15.9 && bf * m / r.fs >= 2.5 ? Math.round(bf * 10) / 10 : 0;
  }

  /* The force of a push as it is read and drawn. With "Smooth" on, a push with a ripple loses the band
     around it: a second-order band-stop centred on its own ripple frequency, f / CURVE.Q wide (about 7 Hz
     at 11 Hz), run forwards and backwards (no shift in time) over the push alone, from lift-off to its
     end, with both ends held by mirroring. Nothing before the lift is touched, and the rise stays as
     steep as measured to within about 10 ms. Then, on every push, a Butterworth low-pass at CURVE.LOW
     (30 Hz), run the same way, takes out the fine jitter: on the real pushes 8 N of it became 3 N with
     the rise unchanged (a cut at 20 Hz slowed the rise from 28 to 35 ms; at 200 samples a second nothing
     above 100 Hz exists to be cut).
     Averaging over one period, tried first, flattened the rise from 20 to 75 ms; a band narrower than
     about 3 Hz cannot act within a push of a third of a second. */
  function curveA(r) {
    if (!CURVE.smooth || r.lo == null) return r.a;
    var x = r.a.slice(r.i), n = x.length, pad = Math.min(n - 1, 60), k; if (n < 12) return r.a;
    var e = []; for (k = pad; k >= 1; k--) e.push(2 * x[0] - x[k]); e = e.concat(x); for (k = n - 2; k >= n - 1 - pad; k--) e.push(2 * x[n - 1] - x[k]);
    // one second-order filter, forwards then backwards; it starts as if the first value had lasted for ever
    var run = function (b0, b1, b2, a1, a2) {
      for (var pass = 0; pass < 2; pass++) {
        var z1 = (1 - b0) * e[0], z2 = (b2 - a2) * e[0], o = [];
        for (k = 0; k < e.length; k++) { var yk = b0 * e[k] + z1; z1 = b1 * e[k] - a1 * yk + z2; z2 = b2 * e[k] - a2 * yk; o.push(yk); }
        e = o.reverse();
      }
    };
    if (r.rf) { var w0 = 2 * Math.PI * r.rf / r.fs, g = 1 / (1 + Math.tan(w0 / CURVE.Q / 2)); run(g, -2 * g * Math.cos(w0), g, -2 * g * Math.cos(w0), 2 * g - 1); }
    var K = Math.tan(Math.PI * Math.min(CURVE.LOW, r.fs * 0.45) / r.fs), nm = 1 / (1 + Math.SQRT2 * K + K * K);
    run(K * K * nm, 2 * K * K * nm, K * K * nm, 2 * (K * K - 1) * nm, (1 - Math.SQRT2 * K + K * K) * nm);
    return r.a.slice(0, r.i).concat(e.slice(pad, pad + n));
  }

  // what "Smooth" did, in words
  function curveSmoothSay(reps) {
    var up = reps.filter(function (r) { return r.lo != null; }); if (!CURVE.smooth || !up.length) return '';
    var F = up.filter(function (r) { return r.rf; }).map(function (r) { return r.rf; }), lo = Math.min.apply(null, F), hi = Math.max.apply(null, F);
    if (!F.length) return 'Force smoothed: no clear ripple was found in these pushes, so only the jitter above ' + CURVE.LOW + ' Hz is taken out.';
    return 'Force smoothed: the band around the ripple of each push (' + (lo === hi ? lo.toFixed(1) : lo.toFixed(1) + '–' + hi.toFixed(1)) + ' Hz, ' + Math.round((lo + hi) / 2 / CURVE.Q) + ' Hz wide) is taken out between the lift and the end of the push, and the jitter above ' + CURVE.LOW + ' Hz' + (F.length < up.length ? '; ' + (up.length - F.length) + ' of ' + up.length + ' had no clear ripple' : '') + '.';
  }

  // seconds from the beep to the peak force
  function curveTopT(r) { if (r.lo == null) return -1; var a = curveA(r), k = r.i, j; for (j = r.i; j < a.length; j++) if (a[j] > a[k]) k = j; return r.off + k / r.fs; }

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
      if (x != null) E.push({ label: 'force ' + curveWhen(CURVE.at[i]), v: Math.abs(x) * (load ? load * 9.80665 : 1), unit: load ? 'N' : '×', dec: load ? 0 : 2, lower: false, below: x < 0 });
    });
    tm(curveLifted() ? 'lift to peak' : 'beep to peak', curveMid(reps.map(curvePeakT)));
    return E;
  }

  // one push in the shared summary
  function curveLine(r, load) {
    return 'Beep ' + r.no + ': ' + [r.lo == null ? 'not lifted' : 'lifted at ' + ms(r.lo) + ' ms'].concat((r.lo == null && curveLifted() ? [] : CURVE.at).map(function (s) { var x = curveAt(r, s); return x == null ? 'over ' + curveWhen(s).replace(/^at /, 'by ') : curveSay(x, load) + ' ' + curveWhen(s); }),
      ['peak ' + curveSay(curveTop(r), load) + (r.lo == null ? '' : ' ' + curveWhen(curvePeakT(r)))]).join(', ').replace(/&lt;/g, '<');
  }

  // the sets of the day follow the times chosen on the graph
  function curveRefresh() {
    var key = CURVE.from + ' ' + CURVE.at.join() + (CURVE.smooth ? ' smooth' : '');
    DAY.sets.forEach(function (s) {
      if (!s.curves) return;
      // sets from before 27 December 2026 have no ripple yet
      s.curves.forEach(function (r) { if (r.rf === undefined) { r.rf = curveRippleF(r); delete r.rq; delete r.ra; } });
      if (s.curveAt === key) return;
      s.extra = curveExtra(s.curves, s.load); s.curveAt = key;
      var up = s.curves.filter(function (r) { return r.lo != null; }), W = s.load ? s.load * 9.80665 : 1;
      if (up.length) { s.values = up.map(function (r) { return W * curveTop(r); }); s.best = Math.max.apply(null, s.values); s.mean = s.values.reduce(function (a, b) { return a + b; }, 0) / s.values.length; }
      var L = s.curves.filter(function (r) { return r.no != null; }); if (!s.summary || !L.length) return;
      var say = curveSmoothSay(s.curves), first = true;
      s.summary = s.summary.split('\n').filter(function (x) { return x.indexOf('Force smoothed') !== 0; }).map(function (x) { if (say && first && /^Beep \d+: /.test(x)) { first = false; return say + '\n' + x; } return x; }).join('\n').split('\n').map(function (x) { var m = /^Beep (\d+): /.exec(x), r = m && L.filter(function (q) { return q.no === +m[1]; })[0]; return r ? curveLine(r, s.load) : x; }).join('\n');
    });
  }

  function curveSetAt(at) {
    CURVE.at = CURVE.sets[CURVE.from] = at.slice().sort(function (a, b) { return a - b; });
    dirStore('readwrite', CURVE.at, curveLifted() ? 'curveAtLift' : 'curveAt'); renderDay(); dayStore(); if (DS) renderAnalysis();
  }

  function curveRestore() {
    return dirStore('readonly', null, 'curveAt').then(function (v) { if (v && v.length === CURVE.MAX) CURVE.sets.beep = v; return dirStore('readonly', null, 'curveAtLift'); })
      .then(function (v) { if (v && v.length === CURVE.MAX) CURVE.sets.lift = v; return dirStore('readonly', null, 'curveFrom'); })
      .then(function (v) { CURVE.from = v === 'lift' ? 'lift' : 'beep'; CURVE.at = CURVE.sets[CURVE.from]; return dirStore('readonly', null, 'curveSmooth'); })
      .then(function (v) { CURVE.smooth = v === true; renderDay(); if (DS) renderAnalysis(); });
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
      if (!g) { g = { load: s.load || null, reps: [], of: [], sets: [] }; G.push(g); }
      g.reps = g.reps.concat(s.curves); s.curves.forEach(function () { g.of.push(s.id || null); }); if (s.id) g.sets.push(s);
    });
    G.sort(function (a, b) { return (a.load || 0) - (b.load || 0); });
    G.forEach(function (g, i) {
      g.col = 'var(--' + CURVECOLS[i % CURVECOLS.length] + ')'; g.dash = i >= CURVECOLS.length ? '5 3' : '';
      g.name = g.load ? g.load + ' kg' : 'no load typed'; g.num = curveNums(g.reps); g.lift = curveLift(g.reps); g.top = curveMid(g.reps.map(curvePeakT));
    });
    return G;
  }

  function curveSvg(G, show) {
    var W = 360, H = 246, L = 46, Rr = 10, T = 32, Bm = 26, KG = 9.80665, FL = curveLifted(), x1 = FL ? 0.3 : 0.8, y1 = 0, N = show === 'F', o = function (r) { return FL ? r.lo : 0; };
    var unit = G.every(function (g) { return g.load; }), w = function (g) { return unit ? g.load * KG : 1; };
    if (N && !unit && G.length > 1) { G = G.filter(function (g) { return g.load; }); unit = true; }
    var val = function (g, r, k) { return Math.max(0, N ? w(g) * r.sa[k] : r.v[k]); };
    G.forEach(function (g) { g.reps.forEach(function (r) { r.sa = curveA(r); }); });
    G.forEach(function (g) { if (N) y1 = Math.max(y1, w(g)); g.reps.forEach(function (r) { if (r.lo == null) return; if (r.end - o(r) > x1) x1 = r.end - o(r); for (var k = r.i; k < r.a.length; k++) y1 = Math.max(y1, val(g, r, k)); }); });
    y1 = y1 * 1.06 || 1; x1 += 0.03; CURVE.at.forEach(function (s) { if (s > x1) x1 = s; });
    var X = function (s) { return L + s / x1 * (W - L - Rr); }, Y = function (y) { return T + (1 - y / y1) * (H - T - Bm); };
    var h = '<svg class="dchart curvegraph" viewBox="0 0 ' + W + ' ' + H + '" data-x="' + [W, L, W - Rr, x1].join() + '" role="img" aria-label="' + (N ? 'Force on the bar' : 'Bar velocity') + ' against time from ' + (FL ? 'the lift' : 'the beep') + ', one line per push, one colour per weight">';
    h += '<text x="' + L + '" y="11" style="fill:var(--muted);font-size:11px">' + (N ? unit ? 'Force on the bar, N' : 'Force on the bar, × its weight' : 'Velocity, m/s') + '</text>';
    var ys = niceStep(y1 / 5), xs = niceStep(x1 / 5), v;
    for (v = 0; v <= y1; v += ys) h += '<line x1="' + L + '" x2="' + (W - Rr) + '" y1="' + Y(v).toFixed(1) + '" y2="' + Y(v).toFixed(1) + '" style="stroke:var(--grid)"/><text x="' + (L - 5) + '" y="' + (Y(v) + 4).toFixed(1) + '" text-anchor="end" style="fill:var(--muted);font-size:11px">' + (N && unit ? Math.round(v) : v.toFixed(ys < 0.1 ? 2 : 1)) + '</text>';
    for (v = 0; v <= x1 + 1e-9; v += xs) h += '<text x="' + X(v).toFixed(1) + '" y="' + (H - 10) + '" text-anchor="middle" style="fill:var(--muted);font-size:11px">' + Math.round(v * 1000) + '</text>';
    h += '<text x="' + (L - 5) + '" y="' + (H - 10) + '" text-anchor="end" style="fill:var(--muted);font-size:11px">ms</text>';
    // the times that are read off
    CURVE.at.forEach(function (s, i) {
      var x = X(s).toFixed(1);
      h += '<g class="curveat" data-i="' + i + '"><rect x="' + (X(s) - 15).toFixed(1) + '" y="' + (T - 18) + '" width="30" height="' + (H - Bm - T + 18) + '" fill="transparent"/><line y1="' + T + '" y2="' + (H - Bm) + '" x1="' + x + '" x2="' + x + '" style="stroke:var(--ink);opacity:.45"/>' +
        '<rect x="' + (X(s) - 16).toFixed(1) + '" y="' + (T - 17) + '" width="32" height="15" rx="7.5" style="fill:var(--surface);stroke:var(--ink);stroke-opacity:.45"/><text x="' + x + '" y="' + (T - 6) + '" text-anchor="middle" style="fill:var(--ink);font-size:11px;font-weight:600">' + Math.round(s * 1000) + '</text></g>';
    });
    // a set picked out in the table of the day: its pushes stand out, the others fade
    var hi = CURVE.hi && G.some(function (g) { return g.of && g.of.indexOf(CURVE.hi) >= 0; }) ? CURVE.hi : null;
    G.forEach(function (g) {
      var st0 = 'fill="none" style="stroke:' + g.col + ';stroke-linejoin:round;', st = st0 + 'stroke-width:1.5;opacity:.75', wait = 0;
      g.reps.forEach(function (r, ri) {
        st = st0 + (!hi ? 'stroke-width:1.5;opacity:.75' : g.of[ri] === hi ? 'stroke-width:2.2;opacity:1' : 'stroke-width:1.2;opacity:.18');
        wait = Math.max(wait, r.lo == null ? x1 : r.lo - o(r)); if (r.lo == null) return;
        var pts = N ? [X(r.lo - o(r)).toFixed(1) + ',' + Y(w(g)).toFixed(1)] : [X(0).toFixed(1) + ',' + Y(0).toFixed(1), X(r.lo - o(r)).toFixed(1) + ',' + Y(0).toFixed(1)];
        for (var k = r.i; k < r.a.length; k++) { var s = r.off + k / r.fs; if (s > r.lo) pts.push(X(s - o(r)).toFixed(1) + ',' + Y(val(g, r, k)).toFixed(1)); }
        h += '<polyline class="curveline" points="' + pts.join(' ') + '" ' + st + (g.dash ? ';stroke-dasharray:' + g.dash : '') + '"/>';
      });
      // on the pins: somewhere below this level
      st = st0 + 'stroke-width:1.5;opacity:.75';
      if (N && wait > 0) h += '<line class="curvewait" x1="' + X(0).toFixed(1) + '" x2="' + X(wait).toFixed(1) + '" y1="' + Y(w(g)).toFixed(1) + '" y2="' + Y(w(g)).toFixed(1) + '" ' + st + ';stroke-dasharray:1.5 3.5"/>';
    });
    G.forEach(function (g) { g.reps.forEach(function (r) { delete r.sa; }); });
    if (N) G.forEach(function (g) { CURVE.at.forEach(function (s, i) { if (g.num[i] != null && g.num[i] >= 0) h += '<circle data-i="' + i + '" cx="' + X(s).toFixed(1) + '" cy="' + Y(w(g) * g.num[i]).toFixed(1) + '" r="4.5" style="fill:' + g.col + ';stroke:var(--surface);stroke-width:1.5"/>'; }); });
    return h + '</svg>';
  }

  function curveGraph(G) {
    var h = '<div class="curvehead"><div class="seg" role="group" aria-label="What the curves show">' + [['F', 'Force'], ['V', 'Velocity']].map(function (x) { return '<button type="button" data-curve="' + x[0] + '" aria-pressed="' + (CURVE.show === x[0]) + '">' + x[1] + '</button>'; }).join('') + '</div>';
    h += '<div class="seg"><button type="button" data-curve="smooth" aria-pressed="' + !!CURVE.smooth + '" title="Take the ripple of a vibrating bar out of the force">Smooth</button></div>';
    h += '<div class="curvekey">' + G.map(function (g) { return '<span><i style="background:' + g.col + '"></i>' + esc(g.name) + '</span>'; }).join('') + '</div></div>';
    h += '<div class="seg" role="group" aria-label="Where the times start">' + [['beep', 'From beep'], ['lift', 'From lift']].map(function (x) { return '<button type="button" data-curve="' + x[0] + '" aria-pressed="' + (CURVE.from === x[0]) + '">' + x[1] + '</button>'; }).join('') + '</div>';
    var own = CURVE.at.join() !== curveFirst().join();
    return h + curveSvg(G, CURVE.show) + '<p class="empty curvehint">Drag the three lines to the times you want to compare.' + (own ? ' <button type="button" class="small" data-curve="reset">Back to ' + curveFirst().map(ms).join(', ') + ' ms</button>' : '') + '</p>';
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
    // a weight with several sets opens on a tap into one line per set; a tap on a set picks out its curves
    var many = false, rows = [];
    G.forEach(function (g) {
      if (g.load) rows.push({ num: g.num, load: g.load });
      var key = (jump ? 'j' : 's') + (g.load || 0), more = g.sets.length > 1, open = more && CURVE.open[key]; if (more) many = true;
      h += '<tr' + (more ? ' class="curverow" data-open="' + key + '" role="button" tabindex="0" aria-expanded="' + !!open + '"' : '') + '><td><span class="curvedot" style="background:' + g.col + '"></span>' + esc(g.name) + ' <small>×' + g.reps.length + (more ? open ? ' ▾' : ' ▸' : '') + '</small></td><td>' + curveMs(g.lift) + '</td>' + g.num.map(function (x) { return curveCell(x, g.load); }).join('') + '<td>' + curveMs(g.top) + '</td></tr>';
      if (open) g.sets.forEach(function (s) {
        if (g.load) rows.push({ num: curveNums(s.curves), load: g.load });
        h += '<tr class="curveset' + (CURVE.hi === s.id ? ' now' : '') + '" data-hi="' + s.id + '" role="button" tabindex="0"><td>Set ' + s.n + ' <small>' + fmtClock(s.when) + ' ×' + s.curves.length + '</small></td><td>' + curveMs(curveLift(s.curves)) + '</td>' + curveNums(s.curves).map(function (x) { return curveCell(x, g.load); }).join('') + '<td>' + curveMs(curveMid(s.curves.map(curvePeakT))) + '</td></tr>';
      });
    });
    // the highest of the lines shown above it, opened sets included; where no bar had lifted, the lightest weight is the bound
    if (rows.length > 1) {
      var top = CURVE.at.concat([0]).map(function (s, i) {
        var v = rows.filter(function (g) { return g.num[i] != null && g.num[i] >= 0; }).map(function (g) { return g.num[i] * g.load; }), b = rows.filter(function (g) { return g.num[i] === -1; });
        return v.length ? { v: Math.max.apply(null, v) } : b.length ? { v: b[0].load, below: true } : null;
      }), pk = top[top.length - 1];
      var line = function (name, f) { return '<tr class="curvesum"><td>' + name + '</td><td></td>' + top.map(function (x) { return '<td>' + (x && !(x.below && pk && !pk.below && x.v >= pk.v) ? (x.below ? '&lt; ' : '') + f(x.v) : '–') + '</td>'; }).join('') + '<td></td></tr>'; };
      h += line('Highest', function (v) { return String(Math.round(v * 9.80665)); });
      if (pk && !pk.below) h += line('% of peak', function (v) { return Math.round(v / pk.v * 100) + '%'; });
    }
    return h + '</tbody></table><p class="empty">' + (many ? 'Tap a weight to see its sets one by one; tap a set to pick out its curves in the graph. ' : '') + '“Lift” is the time from the beep until the bar leaves the pins; then the force on the bar in ' + (W.length ? 'newtons' : 'multiples of its weight') + ' ' + (curveLifted() ? 'at each time after the bar left the pins, its peak, and the time from the lift to that peak. All are the median push of each weight. “&lt;” means that the bar never lifted, so the push stayed below its weight. Times count from the lift, so the reaction is left out and the pushes lie on each other; what the legs did before the lift, building up to the weight of the bar, is not seen, and a heavier bar lifts later in the push.' : 'at each time after the beep, its peak, and the time from the beep to that peak. All are the median push of each weight. “&lt;” means that the bar had not lifted yet (or never did), so the push was still below its weight; in the graph this is the dotted line. Times count from the beep, so they include the reaction, usually 150 to 250 ms.') + ' A curve ends where the push ends: from there the bar only slows down, and the table has a dash. Where the force stays flat near its top, the time to peak is uncertain. “Highest” takes the best of the lines above it at each time: the weights, and the sets of a weight that is open.' + (CURVE.smooth ? ' Smooth is on: in each push with a clear ripple, the band of frequencies around that ripple is taken out between the lift and the end of the push. This removes most of the wave a vibrating bar adds and keeps the rise as steep as it was measured. The fine jitter above 30 Hz is taken out of every push.' : '') + '</p>';
  }

  // the analysis of one recording
  function curveHtml(B) {
    var R = B.reps, h = '', left = B.left.length ? '<p class="empty">Left out: ' + esc(B.left.join('; ')) + '.</p>' : '';
    if (!(DS.beeps || []).length) return '<p class="empty">This recording has no beep. The force curve test measures from the beep: rest the bar on the pins, start recording, and press “Beep” for each push, with no dip before it.</p>';
    if (!R.length) return '<p class="empty">No push could be read after ' + (B.beeps === 1 ? 'the beep' : 'the beeps') + '.</p>' + left;
    var G = curveGroups([{ load: B.load, curves: curveKeep(R) }]), num = G[0].num;
    h += '<div class="stats">' + stat(R.length, '', R.length === 1 ? 'push' : 'pushes');
    if (G[0].lift >= 0) h += stat(ms(G[0].lift), 'ms', 'beep to lift');
    CURVE.at.concat([0]).forEach(function (s, i) { var m = /^(.*) (N|×)$/.exec(curveSay(num[i], B.load)); h += stat(m ? m[1] : '–', m ? m[2] : '', i < CURVE.at.length ? 'force ' + curveWhen(s) : 'peak force'); });
    if (G[0].top >= 0) h += stat(ms(G[0].top), 'ms', curveLifted() ? 'lift to peak' : 'beep to peak');
    h += '</div>' + curveGraph(G) + curveHead('Push', B.load ? 'N' : '×') + R.map(function (r) {
      return '<tr><td>' + r.no + '</td><td>' + curveMs(r.lo) + '</td>' + CURVE.at.map(function (s) { return curveCell(curveAt(r, s), B.load); }).join('') + curveCell(curveTop(r), B.load) + '<td>' + curveMs(curvePeakT(r)) + '</td></tr>';
    }).join('') + '</tbody></table>' + left;
    var pm = R.map(function (r) { return r.pm; }).filter(function (x) { return x != null; }), notes = [curveLifted() ? 'Force on the bar, at times after it left the pins; the large numbers are the median push. A dash: the push was over by then. The reaction is left out, and so is what the legs did before the lift.' : 'Force on the bar, at times after the beep; the large numbers are the median push. “&lt;” means that the bar had not lifted by then, so the push was below its weight. A dash: the push was over by then. Times include the reaction.'];
    if (pm.length === R.length) notes.push('The beep is placed to ± ' + Math.max(1, ms(Math.max.apply(null, pm))) + ' ms; where the curve is steep, that moves the force too.');
    else notes.push('The delay of the link was not measured' + (pm.length ? ' for every beep' : '') + ', so the times hold an unknown delay.');
    if (CURVE.smooth) notes.push(curveSmoothSay(R) + ' A vibrating bar adds a regular wave to the force; taking its band out removes most of it and keeps the rise as steep as measured.');
    if (!B.load) notes.push('Type the load for force in newtons and for a curve of its own colour in Today.');
    return h + '<p class="empty">' + notes.join(' ') + '</p>';
  }

  $('curveBtn').addEventListener('click', function () { AN.curve = !AN.curve; changed(); });

  document.addEventListener('click', function (ev) {
    var q = ev.target && ev.target.closest ? ev.target : null; if (!q) return;
    var row = q.closest('#dayCurves [data-open], #dayCurves [data-hi]');
    if (row) { var k = row.getAttribute('data-open'); if (k) CURVE.open[k] = !CURVE.open[k]; else { k = row.getAttribute('data-hi'); CURVE.hi = CURVE.hi === k ? null : k; } renderDay(); return; }
    var b = q.closest('[data-curve]'); if (!b) return;
    var what = b.getAttribute('data-curve');
    if (what === 'reset') { curveSetAt(curveFirst()); return; }
    if (what === 'beep' || what === 'lift') { CURVE.from = what; CURVE.at = CURVE.sets[what]; dirStore('readwrite', what, 'curveFrom'); renderDay(); dayStore(); if (DS) renderAnalysis(); return; }
    if (b.getAttribute('data-curve') === 'smooth') { CURVE.smooth = !CURVE.smooth; dirStore('readwrite', CURVE.smooth, 'curveSmooth'); renderDay(); dayStore(); if (DS) renderAnalysis(); return; }
    CURVE.show = b.getAttribute('data-curve'); renderDay(); if (DS) renderAnalysis();
  });

  /* Dragging a time line of the graph. The finger takes the nearest line within 18 px; the line and its
     label follow, rounded to 10 ms, and on release the tables, the dots and the sets of the day follow. */
  var CDRAG = null;
  function curvePos(g, ev) { var x = g.getAttribute('data-x').split(',').map(Number), r = g.getBoundingClientRect(); return { u: (ev.clientX - r.left) / r.width * x[0], px: x[0] / r.width, L: x[1], w: x[2] - x[1], x1: x[3] }; }
  document.addEventListener('pointerdown', function (ev) {
    var g = ev.target && ev.target.closest ? ev.target.closest('.curvegraph') : null; if (!g || ev.button > 0 || CDRAG) return;
    var p = curvePos(g, ev), X = function (s) { return p.L + s / p.x1 * p.w; }, i = -1;
    CURVE.at.forEach(function (s, k) { if (i < 0 || Math.abs(X(s) - p.u) < Math.abs(X(CURVE.at[i]) - p.u)) i = k; });
    if (i < 0 || Math.abs(X(CURVE.at[i]) - p.u) > 18 * p.px) return;
    var el = g.querySelector('.curveat[data-i="' + i + '"]'); if (!el) return;
    CDRAG = { g: g, el: el, i: i, s: CURVE.at[i], id: ev.pointerId }; el.classList.add('drag');
    try { g.setPointerCapture(ev.pointerId); } catch (e) {}
    ev.preventDefault();
  });
  document.addEventListener('pointermove', function (ev) {
    var d = CDRAG; if (!d || ev.pointerId !== d.id) return;
    var p = curvePos(d.g, ev), s = Math.min(Math.floor(p.x1 * 100) / 100, Math.max(0.01, Math.round((p.u - p.L) / p.w * p.x1 * 100) / 100));
    if (s === d.s) return;
    d.s = s; d.el.setAttribute('transform', 'translate(' + ((s - CURVE.at[d.i]) / p.x1 * p.w).toFixed(1) + ',0)'); d.el.querySelector('text').textContent = Math.round(s * 1000);
    Array.prototype.forEach.call(d.g.querySelectorAll('circle[data-i="' + d.i + '"]'), function (c) { c.style.display = 'none'; });
  });
  function curveDrop(ev, keep) {
    var d = CDRAG; if (!d || ev.pointerId !== d.id) return;
    CDRAG = null; var at = CURVE.at.slice();
    if (keep && d.s !== at[d.i]) { while (at.some(function (x, k) { return k !== d.i && Math.abs(x - d.s) < 0.005; })) d.s = Math.round((d.s + 0.01) * 100) / 100; at[d.i] = d.s; curveSetAt(at); }
    else { renderDay(); if (DS) renderAnalysis(); }
  }
  document.addEventListener('pointerup', function (ev) { curveDrop(ev, true); });
  document.addEventListener('pointercancel', function (ev) { curveDrop(ev, false); });

  // the rows of the table of the day that open or pick out a set also answer to Enter and the space bar
  document.addEventListener('keydown', function (ev) {
    var q = ev.target && ev.target.matches && ev.target.matches('#dayCurves [data-open], #dayCurves [data-hi]') ? ev.target : null;
    if (q && (ev.key === 'Enter' || ev.key === ' ')) { ev.preventDefault(); q.click(); }
  });
