  /* Barbell lifts: zero-velocity anchors, the plate-mounted sensor (arm and spin removal), the
   reps of a squat, jump squat or snatch with their velocity, force and power. */

  function plateArm(i0, n, RO) {
    var W = grp('Angular velocity'), A = grp('Acceleration'); if (!W || !A) return null;
    var t = DS.t, fs = DS.fs, D = Math.PI / 180, G = 9.80665, k, q, c, j;
    var gxs = W.series[0].data, gys = W.series[1].data, gzs = W.series[2].data, gb = RO.gb;
    var ox = new Float64Array(n), oy = new Float64Array(n), oz = new Float64Array(n);
    for (k = 0; k < n; k++) { var i = i0 + k; ox[k] = (gxs[i] - gb[0]) * D; oy[k] = (gys[i] - gb[1]) * D; oz[k] = (gzs[i] - gb[2]) * D; if (ox[k] !== ox[k] || oy[k] !== oy[k] || oz[k] !== oz[k]) { ox[k] = 0; oy[k] = 0; oz[k] = 0; } }
    var sx = lowpass(ox, 25, fs), sy = lowpass(oy, 25, fs), sz = lowpass(oz, 25, fs), mag = new Float64Array(n);
    var alx = new Float64Array(n), aly = new Float64Array(n), alz = new Float64Array(n);
    for (k = 0; k < n; k++) {
      var ka = Math.max(0, k - 1), kb = Math.min(n - 1, k + 1), dt = t[i0 + kb] - t[i0 + ka]; if (!(dt > 0) || dt > 3 / fs) dt = (kb - ka) / fs;
      alx[k] = (sx[kb] - sx[ka]) / dt; aly[k] = (sy[kb] - sy[ka]) / dt; alz[k] = (sz[kb] - sz[ka]) / dt;
      mag[k] = Math.sqrt(sx[k] * sx[k] + sy[k] * sy[k] + sz[k] * sz[k]);
    }
    // the terms a sensor at r feels beyond one on the axis, divided by g: al x r + w (w . r) - r |w|^2
    var term = function (k, r) {
      var w1 = sx[k], w2 = sy[k], w3 = sz[k], wr = w1 * r[0] + w2 * r[1] + w3 * r[2], w2n = w1 * w1 + w2 * w2 + w3 * w3;
      return [(aly[k] * r[2] - alz[k] * r[1] + w1 * wr - r[0] * w2n) / G, (alz[k] * r[0] - alx[k] * r[2] + w2 * wr - r[1] * w2n) / G, (alx[k] * r[1] - aly[k] * r[0] + w3 * wr - r[2] * w2n) / G];
    };
    // spin stretches
    var sm = lowpass(mag, 5, fs), lim = 120 * D, segs = [], on = -1;
    for (k = 0; k <= n; k++) {
      var hot = k < n && sm[k] > lim;
      if (hot && on < 0) on = k;
      if (!hot && on >= 0) { if (segs.length && on - segs[segs.length - 1].e < 0.1 * fs) segs[segs.length - 1].e = k - 1; else segs.push({ s: on, e: k - 1 }); on = -1; }
    }
    var out = { segs: [], r: [0, 0, 0], dist: 0, sd: null, used: 0, turns: 0, secs: 0, rms: null, applied: false };
    var ax = A.series[0].data, ay = A.series[1].data, az = A.series[2].data, PW = RO.pw, PX = RO.px, PY = RO.py, PZ = RO.pz;
    var acc = [0, 0, 0], wsum = 0, bestSd = null;
    segs.forEach(function (sg) {
      var dur = t[i0 + sg.e] - t[i0 + sg.s], rot = 0, u = [0, 0, 0], cnt = 0;
      for (k = sg.s; k <= sg.e; k++) { rot += mag[k] / fs; if (mag[k] > 1e-6) { u[0] += sx[k] / mag[k]; u[1] += sy[k] / mag[k]; u[2] += sz[k] / mag[k]; cnt++; } }
      var un = Math.sqrt(u[0] * u[0] + u[1] * u[1] + u[2] * u[2]), info = { t0: t[i0 + sg.s], t1: t[i0 + sg.e], secs: dur, turns: rot / (2 * Math.PI), steady: cnt ? un / cnt : 0, rms: null, dist: null, used: false };
      out.segs.push(info);
      if (dur < 0.4 || rot < 300 * D || info.steady < 0.9) return;
      u = [u[0] / un, u[1] / un, u[2] / un];
      // two directions across the spin axis
      var e1 = Math.abs(u[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0], d1 = e1[0] * u[0] + e1[1] * u[1] + e1[2] * u[2];
      e1 = [e1[0] - d1 * u[0], e1[1] - d1 * u[1], e1[2] - d1 * u[2]]; var e1n = Math.hypot(e1[0], e1[1], e1[2]); e1 = [e1[0] / e1n, e1[1] / e1n, e1[2] / e1n];
      var e2 = [u[1] * e1[2] - u[2] * e1[1], u[2] * e1[0] - u[0] * e1[2], u[0] * e1[1] - u[1] * e1[0]];
      // normal equations for (g1, g2, g3, s1, s2): reading = R^T g + s1 term(e1) + s2 term(e2)
      var N5 = [[0, 0, 0, 0, 0], [0, 0, 0, 0, 0], [0, 0, 0, 0, 0], [0, 0, 0, 0, 0], [0, 0, 0, 0, 0]], b5 = [0, 0, 0, 0, 0], rows = 0, row = [0, 0, 0, 0, 0];
      var addRow = function (y) { var cc, jj; for (cc = 0; cc < 5; cc++) { b5[cc] += row[cc] * y; for (jj = 0; jj < 5; jj++) N5[cc][jj] += row[cc] * row[jj]; } rows++; };
      var Rm = function (k) {
        var i = i0 + k, w = PW[i], x = PX[i], y = PY[i], z = PZ[i];
        return [[1 - 2 * (y * y + z * z), 2 * (x * y - w * z), 2 * (x * z + w * y)], [2 * (x * y + w * z), 1 - 2 * (x * x + z * z), 2 * (y * z - w * x)], [2 * (x * z - w * y), 2 * (y * z + w * x), 1 - 2 * (x * x + y * y)]];
      };
      for (k = sg.s; k <= sg.e; k++) {
        var i = i0 + k, f = [ax[i], ay[i], az[i]]; if (f[0] !== f[0]) continue;
        var R = Rm(k), m1 = term(k, e1), m2 = term(k, e2);
        for (c = 0; c < 3; c++) { row = [R[0][c], R[1][c], R[2][c], m1[c], m2[c]]; addRow(f[c]); }
      }
      if (rows < 30) return;
      var sol = solve5(N5, b5); if (!sol) return;
      var rr = [sol[3] * e1[0] + sol[4] * e2[0], sol[3] * e1[1] + sol[4] * e2[1], sol[3] * e1[2] + sol[4] * e2[2]], ss = 0;
      for (k = sg.s; k <= sg.e; k++) {
        var i = i0 + k, f = [ax[i], ay[i], az[i]]; if (f[0] !== f[0]) continue;
        var R = Rm(k), tm = term(k, rr);
        for (c = 0; c < 3; c++) { var pr = R[0][c] * sol[0] + R[1][c] * sol[1] + R[2][c] * sol[2] + tm[c], d = f[c] - pr; ss += d * d; }
      }
      var rms = Math.sqrt(ss / rows), dist = Math.hypot(rr[0], rr[1], rr[2]);
      info.rms = rms; info.dist = dist;
      if (rms > 0.08) return;
      // uncertainty of the distance: residual variance through the inverse of the normal matrix, along r
      var inv = inv5(N5), sd = null;
      if (inv && dist > 1e-9) {
        var c1 = sol[3] / dist, c2 = sol[4] / dist, vr = c1 * c1 * inv[3][3] + 2 * c1 * c2 * inv[3][4] + c2 * c2 * inv[4][4];
        sd = Math.sqrt(Math.max(0, vr) * ss / Math.max(1, rows - 5));
      }
      info.used = true; info.sd = sd;
      var wt = 1 / (rms * rms + 1e-6);
      acc[0] += wt * rr[0]; acc[1] += wt * rr[1]; acc[2] += wt * rr[2]; wsum += wt;
      out.used++; out.turns += info.turns; out.secs += dur;
      if (out.rms == null || rms < out.rms) out.rms = rms;
      if (sd != null && (bestSd == null || sd < bestSd)) bestSd = sd;
    });
    if (!wsum) return out;
    out.r = [acc[0] / wsum, acc[1] / wsum, acc[2] / wsum]; out.dist = Math.hypot(out.r[0], out.r[1], out.r[2]); out.sd = bestSd;
    out.applied = out.dist >= 0.02 && out.sd != null && out.sd < out.dist / 3;
    if (!out.applied) return out;
    // the reading of a sensor on the axis: every sample of the window, in copies of the series
    out.ax = Float64Array.from(ax); out.ay = Float64Array.from(ay); out.az = Float64Array.from(az);
    for (k = 0; k < n; k++) {
      var i = i0 + k; if (ax[i] !== ax[i]) continue;
      var tm = term(k, out.r); out.ax[i] = ax[i] - tm[0]; out.ay[i] = ay[i] - tm[1]; out.az[i] = az[i] - tm[2];
    }
    return out;
  }

  /* what the Lifting notes say about the sensor's distance from the bar axis */
  function plateNote() {
    var P = VEL.plate; if (!P) return '';
    if (P.applied) return 'The sensor sits ' + (P.dist * 100).toFixed(1) + ' cm (± ' + Math.max(0.1, P.sd * 100).toFixed(1) + ') from the bar axis, measured from ' + P.secs.toFixed(1) + ' s of plate spin (' + P.turns.toFixed(1) + ' turns) with the bar at rest. The plate’s spin has been taken out of every sample, so the velocities here are those of the bar axis, not of the sensor swinging round it.';
    if (P.used) return 'A plate spin of ' + P.turns.toFixed(1) + ' turns with the bar at rest puts the sensor within 2 cm of the bar axis, so no correction for the plate’s spin is needed.';
    return 'If the sensor is on a plate, spin that plate by hand for two or three turns while the bar rests, before the set: the page then measures the sensor’s distance from the bar axis and takes the plate’s spin out of the velocities. No such spin was found here, so the sensor is taken to be on the bar axis.';
  }

  /* ---------- barbell: where velocity can be set to zero ----------
     Two kinds of zero-velocity moments are looked for:
       strict  total acceleration steady at 1 g and hardly any rotation (a third of a second);
       loose   vertical acceleration, smoothed at 1.5 Hz so that bar whip and tremor cancel,
               within 0.025 g of gravity for half a second (a lifter standing with the bar).
     A bar moving at constant speed also reads 1 g, so each candidate is checked against the
     velocity summed since the last accepted one: if that says the bar is still moving, the
     candidate is dropped. Long quiet stretches are always accepted, and so is the first
     candidate after an impact, because impacts are where the sum goes wrong.
     Free fall (total acceleration near zero for at least 0.12 s) is noted too: the landing
     that ends it is too sharp for the sensor, so the error found at the next zero-velocity
     moment is put at that landing instead of being spread evenly. */

  function barAnchors(n, wz, g, mgs, stillK, m, v, gx, gy, gz, i0) {
    var fs = DS.fs, k, q, falls = [], cand = [];
    var mg = new Float64Array(n), vn = new Float64Array(n), gm = new Float64Array(n);
    for (k = 0; k < n; k++) { mg[k] = mgs[k] === mgs[k] ? mgs[k] : 1; vn[k] = wz[k] / g; var a = gx[i0 + k], b = gy[i0 + k], c = gz[i0 + k]; gm[k] = a === a ? Math.sqrt(a * a + b * b + c * c) : 0; }
    var lp = lowpass(mg, 10, fs), sv = lowpass(vn, 1.5, fs), sg = lowpass(gm, 1.5, fs);
    for (k = 0; k < n;) {
      if (lp[k] < 0.45) { var s = k; while (k < n && lp[k] < 0.45) k++; if ((k - s) / fs >= 0.12) falls.push({ s: s, e: k - 1 }); } else k++;
    }
    var strict = new Uint8Array(n);
    for (q = 0; q < stillK.length; q++) {
      var run = 1, j = q; while (j + 1 < stillK.length && stillK[j + 1] - stillK[j] === m) j++;
      run = j - q + 1;
      for (var r = q; r <= j; r++) { cand.push({ k: stillK[r] + (m >> 1), sure: run >= 3 }); for (k = stillK[r]; k < stillK[r] + m; k++) strict[k] = 1; }
      q = j;
    }
    for (k = 0; k < n;) {
      if (Math.abs(sv[k] - 1) < 0.025 && sg[k] < 15) {
        var s2 = k; while (k < n && Math.abs(sv[k] - 1) < 0.025 && sg[k] < 15) k++;
        // a lifter standing with the bar for a second is at rest whatever the sum says: the sum
        // drifts by up to 0.03 g when the accelerometer's offsets turn with the plate
        if ((k - s2) / fs >= 0.5) for (q = s2 + (m >> 1); q < k; q += m) if (!strict[q]) cand.push({ k: q, sure: (k - s2) / fs >= 1 });
      } else k++;
    }
    cand.sort(function (a, b) { return a.k - b.k; });
    var acc = [], rej = [];
    cand.forEach(function (c) {
      if (!acc.length || c.sure) { acc.push(c.k); rej = []; return; }
      var k0 = acc[acc.length - 1], dt = (c.k - k0) / fs, hit = falls.some(function (f) { return f.e >= k0 && f.e < c.k; });
      if (hit || Math.abs(v[c.k] - v[k0]) < Math.min(0.35, 0.08 + 0.03 * dt)) { acc.push(c.k); rej = []; return; }
      // dropped candidates that agree with each other for two seconds are a bar at rest after all
      // (the sum went wrong somewhere, for instance when the bar was put back on the rack)
      rej.push(c.k);
      while (rej.length && Math.abs(v[c.k] - v[rej[0]]) > 0.06) rej.shift();
      if (rej.length >= 4 && (c.k - rej[0]) / fs >= 2) { rej.forEach(function (k2) { acc.push(k2); }); rej = []; }
    });
    return { anchors: acc, falls: falls, fs: fs };
  }

  function barCorrect(arr, BA) {
    var A = BA.anchors.slice().sort(function (a, b) { return a - b; }), n = arr.length, k, q;
    if (!A.length) return;
    var err = A.map(function (a) { return arr[a]; }), hold = Math.round(0.25 * BA.fs);
    for (k = 0; k <= A[0]; k++) arr[k] -= err[0];
    for (k = A[A.length - 1] + 1; k < n; k++) arr[k] -= err[A.length - 1];
    for (q = 0; q + 1 < A.length; q++) {
      var a0 = A[q], a1 = A[q + 1], hits = BA.falls.filter(function (f) { return f.e >= a0 && f.e < a1; }), d = err[q + 1] - err[q];
      if (!hits.length) { for (k = a0 + 1; k <= a1; k++) arr[k] -= err[q] + d * (k - a0) / (a1 - a0); continue; }
      var w = new Float64Array(a1 - a0 + 1), tot = 0;
      hits.forEach(function (f) { for (var j = f.e; j <= Math.min(a1, f.e + hold); j++) { w[j - a0] += f.e - f.s; tot += f.e - f.s; } });
      var c = 0;
      for (k = a0 + 1; k <= a1; k++) { c += w[k - a0]; arr[k] -= err[q] + d * c / tot; }
    }
  }

  function barReps() {
    var B = VEL.bar; if (!B) return null;
    var t = DS.t, i0 = B.i0, n = B.n, v = B.vz, p = B.pz, a = B.wz, G = 9.80665, fs = DS.fs, reps = [], k = 0, q;
    var load = parseFloat($('barLoad').value); if (!(load > 0)) load = null;
    var lift = AN.lift, ups = [], out = { reps: reps, load: load, lift: lift, still: VEL.info ? VEL.info.still : 0, skipped: 0, depthThr: null };
    if (lift === 'lpss') return legPress(VEL.barWin, load, out);
    if (curveOn()) { out.curve = true; return forceCurve(B, load, out); }
    // every upward phase of the bar
    while (k < n) {
      if (!(v[k] > 0.03)) { k++; continue; }
      var s0 = k; while (k < n && v[k] > 0.03) k++;
      var e = k - 1;
      while (s0 > 0 && v[s0 - 1] > 0.01) s0--;
      while (e < n - 1 && v[e + 1] > 0.01) e++;
      k = e + 1;
      var pv = 0, ipv = s0;
      for (q = s0; q <= e; q++) if (v[q] > pv) { pv = v[q]; ipv = q; }
      ups.push({ s: s0, e: e, T: t[i0 + e] - t[i0 + s0], rom: p[e] - p[s0], pv: pv, ipv: ipv });
    }
    // the window chooses the lifts: those whose rise starts inside it (the descent may begin before A)
    ups = ups.filter(function (u) { return u.s >= B.w0 && u.s <= B.w1; });
    // velocity, force and power over one upward stretch s..e
    function phase(s, e, ipv, pv) {
      var T = t[i0 + e] - t[i0 + s], rom = p[e] - p[s], pe = e, q2;
      // propulsive part: until the bar first slows faster than gravity alone would slow it
      for (q2 = ipv; q2 <= e; q2++) if (a[q2] / B.bz < 0) { pe = q2; break; }
      var sv = 0, pa = -Infinity, sp = 0, pp = -Infinity, pf = -Infinity, pprof = [];
      for (q2 = s; q2 <= pe; q2++) sv += v[q2];
      for (q2 = s; q2 <= e; q2++) {
        var ac = (a[q2] / B.bz - 1) * G; if (ac > pa) pa = ac;
        // power per kilogram of load, W/kg: (force / load) x velocity; its time profile is drawn by powerSvg
        pprof.push(G * a[q2] / B.bz * v[q2]);
        if (load) { var F = load * G * a[q2] / B.bz, P = F * v[q2]; sp += P; if (P > pp) pp = P; if (F > pf) pf = F; }
      }
      return { t0: t[i0 + s], t1: t[i0 + e], time: T, rom: rom, mean: T > 0 ? rom / T : 0, peak: pv, tPeak: t[i0 + ipv] - t[i0 + s], prop: sv / (pe - s + 1), acc: pa,
        mp: load ? sp / (e - s + 1) : null, pp: load ? pp : null, pf: load ? pf : null, pprof: pprof, pre: 0 };
    }
    if (lift === 'up') {
      ups.forEach(function (u) {
        if (u.T < 0.15 || u.rom < 0.08 || u.pv < 0.2) return;
        var r = phase(u.s, u.e, u.ipv, u.pv); r.bands = [[r.t0, r.t1, 0.1]]; reps.push(r);
      });
      return out;
    }
    if (lift === 'snatch') {
      var from = 0;
      ups.forEach(function (u) {
        if (u.s < from || u.rom < 0.45 || u.pv < 0.9) { if (u.rom >= 0.08 && u.pv >= 0.2 && u.s >= from) out.skipped++; return; }
        var hp = u.rom, f = n - 1, q2, b = -1, mn = u.e;
        // the lift is over when the bar is back near the floor
        for (q2 = u.e; q2 < n; q2++) if (p[q2] - p[u.s] < 0.3 * hp) { f = q2; break; }
        // the catch: the first low point after the top that the bar then rises from
        for (q2 = u.e; q2 <= f; q2++) { if (p[q2] < p[mn]) mn = q2; if (p[q2] - p[mn] >= 0.04) { b = mn; break; } }
        var r = phase(u.s, u.e, u.ipv, u.pv);
        r.height = hp; r.pull = r.time; r.caught = b >= 0;
        r.bands = [[r.t0, r.t1, 0.1]];
        if (b >= 0) {
          var top = b, pm = -Infinity, rv = 0;
          for (q2 = b; q2 <= f; q2++) if (p[q2] > pm) pm = p[q2];
          for (q2 = b; q2 <= f; q2++) if (p[q2] >= pm - 0.02) { top = q2; break; }
          for (q2 = b; q2 <= top; q2++) if (v[q2] > rv) rv = v[q2];
          // a pause at the bottom belongs to neither the drop nor the stand
          var b0 = b, b1 = b;
          for (q2 = u.e; q2 <= b; q2++) if (p[q2] <= p[b] + 0.01) { b0 = q2; break; }
          for (q2 = top; q2 >= b; q2--) if (p[q2] <= p[b] + 0.01) { b1 = q2; break; }
          r.drop = p[u.e] - p[b]; r.catchH = p[b] - p[u.s]; r.finishH = pm - p[u.s];
          r.under = t[i0 + b0] - t[i0 + u.e];
          r.recRom = pm - p[b]; r.recTime = t[i0 + top] - t[i0 + b1]; r.recMean = r.recTime > 0 ? r.recRom / r.recTime : 0; r.recPeak = rv;
          r.total = t[i0 + top] - t[i0 + u.s]; r.tb = t[i0 + b]; r.tTop = t[i0 + top];
          r.bands.push([r.t1, r.tTop, 0.05]);
        }
        reps.push(r); from = f;
      });
      return out;
    }
    /* jump squat: a countermovement (descent) and a push that ends in a flight. With the bar held
       tight on the shoulders, bar and athlete fly together, so the sensor is in free fall (about
       0 g) from take-off to landing. B.falls finds those stretches on a 10 Hz copy of the signal;
       the edges are then timed on the unfiltered vertical acceleration:
         take-off = where the falling edge (the samples between flight level + 0.5 g and + 0.15 g),
                    extended as a straight line, reaches the flight level (median of the middle
                    half of the flight);
         landing  = the same on the rising edge of the impact.
       Flight time = landing − take-off. Heights: g·t²/8 from the flight time (true only if the
       athlete lands in the take-off position) and v²/2g from the take-off velocity.
       Velocity is summed again for each rep from the last still moment before it (velocity zero
       there), with gravity measured at that moment: the recording-wide level and the correction
       between still moments (which, across a landing, puts all the drift at the landing) would
       leave any small error in gravity growing until take-off.
       Depth = drop from standing to the bottom. When the descent starts from a landing (straight
       into the next jump), the recording-wide velocity is used, and standing height is the bar's
       height at the last still moment before that landing's flight.
       Rises with no flight at the end (standing up after a landing, unracking) are left out.
       Validation: simulation only (tests/fixtures/sim-jumpsquat.txt). */
    if (lift === 'jump') {
      var flj = B.falls || [], jc = [], pauseJ = Math.round(1.5 * fs), hb = Math.round(0.15 * fs);
      var anc = (B.anchors || []).slice().sort(function (x, y) { return x - y; });
      var ya = function (k) { return a[k] / B.bz; };
      var tAt = function (k) { return t[i0] + k / fs; };
      // straight line through samples i..j of the vertical acceleration: index where it reaches lev
      var cross = function (i, j, lev) {
        var m2 = j - i + 1, sx = 0, sy = 0, sxx = 0, sxy = 0, q3;
        for (q3 = i; q3 <= j; q3++) { var x = q3 - i, y = ya(q3); sx += x; sy += y; sxx += x * x; sxy += x * y; }
        var den = m2 * sxx - sx * sx, sl = den ? (m2 * sxy - sx * sy) / den : 0, ic = (sy - sl * sx) / m2;
        return sl ? i + (lev - ic) / sl : i;
      };
      var edges = function (f) {
        var lv = [], q3, m0 = f.s + ((f.e - f.s) >> 2), m1 = f.e - ((f.e - f.s) >> 2), mid = (f.s + f.e) >> 1;
        for (q3 = m0; q3 <= m1; q3++) lv.push(ya(q3));
        lv.sort(function (x, y) { return x - y; });
        var fl0 = lv[lv.length >> 1], hi = mid, lo, to, ld = null;
        while (hi > 0 && ya(hi) < fl0 + 0.5) hi--;
        lo = hi + 1; while (lo < mid && ya(lo) > fl0 + 0.15) lo++;
        to = Math.max(hi, Math.min(lo + 1, cross(hi, Math.max(lo, hi + 1), fl0)));
        if (f.e < n - 2) {
          var h2 = mid; while (h2 < n - 1 && ya(h2) < fl0 + 0.5) h2++;
          var l2 = h2 - 1; while (l2 > mid && ya(l2) > fl0 + 0.15) l2--;
          if (h2 < n - 1) ld = Math.max(l2 - 1, Math.min(h2, cross(Math.min(l2, h2 - 1), h2, fl0)));
        }
        return { to: to, land: ld };
      };
      // the numbers of one jump from velocity V and height P (index k is V[k - off]), gravity gl
      var jumpRep = function (V, P, off, gl, from, ce, to, ds0) {
        var vv = function (k) { return V[k - off]; }, pp = function (k) { return P[k - off]; };
        var at = function (f, k) { var k0 = Math.floor(k), fr = k - k0; return f(k0) + (f(k0 + 1) - f(k0)) * fr; };
        var b = -1, q3;
        for (q3 = ce; q3 >= from; q3--) if (vv(q3) <= 0) { b = q3; break; }      // bottom: last moment not rising
        if (b < 0 || b >= ce - 1) return null;
        var ds = ds0 != null ? ds0 : b;
        if (ds0 == null) {                                                     // through a pause at the bottom, then the descent
          var lmt = Math.max(from, b - pauseJ); while (ds > lmt && vv(ds - 1) > -0.03 && vv(ds - 1) < 0.03) ds--;
          var bt = ds; while (ds > from && vv(ds - 1) < -0.01) ds--;
          if (ds === bt) ds = b;
        }
        var pv = 0, ipv = b, dv = 0;
        for (q3 = b; q3 <= ce; q3++) if (vv(q3) > pv) { pv = vv(q3); ipv = q3; }
        for (q3 = ds; q3 <= b; q3++) if (vv(q3) < dv) dv = vv(q3);
        var pe = ce, sv = 0, pa = -Infinity, sp = 0, pP = -Infinity, pf = -Infinity, pprof = [];
        for (q3 = ipv; q3 <= ce; q3++) if (a[q3] / gl < 0) { pe = q3; break; }
        for (q3 = b; q3 <= pe; q3++) sv += vv(q3);
        for (q3 = b; q3 <= ce; q3++) {
          var ac = (a[q3] / gl - 1) * G; if (ac > pa) pa = ac;
          pprof.push(G * a[q3] / gl * vv(q3));                                 // power per kg of load, drawn by powerSvg
          if (load) { var Fq = load * G * a[q3] / gl, Pq = Fq * vv(q3); sp += Pq; if (Pq > pP) pP = Pq; if (Fq > pf) pf = Fq; }
        }
        var r = { t0: t[i0 + b], tTO: tAt(to), vto: at(vv, to), peak: pv, tPeak: t[i0 + ipv] - t[i0 + b], prop: sv / (pe - b + 1), acc: pa,
          mp: load ? sp / (ce - b + 1) : null, pp: load ? pP : null, pf: load ? pf : null, td: t[i0 + ds], downPeak: -dv, b: b, ds: ds, pprof: pprof, pre: 0 };
        r.t1 = r.tTO; r.time = r.tTO - r.t0; r.rom = at(pp, to) - pp(b); r.mean = r.time > 0 ? r.rom / r.time : 0; r.down = r.t0 - r.td;
        return r;
      };
      ups.forEach(function (u) {
        if (u.T < 0.1 || u.pv < 0.2) return;
        var f = null, q2;
        flj.forEach(function (x) { if (!f && x.s >= u.s && x.s <= u.e + 2) f = x; });
        if (!f) { out.skipped++; return; }                                   // no flight: not a jump
        var E = edges(f), ce = Math.floor(E.to);
        if (ce <= u.s + 1 || ce >= n - 2) { out.skipped++; return; }
        var d = u.s, lim = Math.max(0, u.s - pauseJ);
        while (d > lim && v[d - 1] > -0.03 && v[d - 1] < 0.03) d--;           // a pause at the bottom
        var bot = d; while (d > 0 && v[d - 1] < -0.01) d--;                    // the descent
        if (d === bot) d = u.s;
        // a landing in the descent: a flight (rising when the fall began) that ends in it
        var land = null;
        flj.forEach(function (x) { if (x !== f && v[x.s] > 0.2 && (x.e >= d - 0.05 * fs && x.e <= u.s || (x.s <= d && x.e >= d))) land = x; });
        var r = null, how = 'stand', a0 = -1;
        anc.forEach(function (k2) { if (k2 <= d) a0 = k2; });
        if (!land && a0 >= hb && d - a0 <= 3 * fs && !flj.some(function (x) { return x.s >= a0 && x.s < d; })) {
          // sum velocity again from the still moment a0, with gravity measured around it
          var gl = 0, cnt = 0, L = ce + 3 - a0, VL = new Float64Array(L), PL = new Float64Array(L), cf = G / (2 * fs);
          for (q2 = a0 - hb; q2 <= Math.min(n - 1, a0 + hb); q2++) { gl += a[q2]; cnt++; }
          gl /= cnt;
          for (q2 = 1; q2 < L && a0 + q2 < n; q2++) { VL[q2] = VL[q2 - 1] + (a[a0 + q2] + a[a0 + q2 - 1] - 2 * gl) * cf; PL[q2] = PL[q2 - 1] + (VL[q2] + VL[q2 - 1]) / (2 * fs); }
          r = jumpRep(VL, PL, a0, gl, a0, ce, E.to, null);
          if (r) r.depth = PL[r.ds - a0] - PL[r.b - a0];
        } else {
          var ds0 = null, ref = d;
          if (land) {
            var EL = edges(land); ds0 = EL.land != null ? Math.min(u.s, Math.ceil(EL.land)) : Math.min(u.s, land.e + 1);
            ref = -1; anc.forEach(function (k2) { if (k2 < land.s) ref = k2; });
            if (ref < 0) { ref = ds0; how = 'landing'; } else how = 'still';
          }
          r = jumpRep(v, p, 0, B.bz, Math.max(0, (ds0 != null ? ds0 : d) - 1), ce, E.to, ds0);
          if (r) r.depth = p[land ? ref : r.ds] - p[r.b];
        }
        if (!r) { out.skipped++; return; }
        r.depthFrom = how;
        r.tLand = E.land != null ? tAt(E.land) : null;
        r.flight = r.tLand != null ? r.tLand - r.tTO : null;
        r.hF = r.flight != null ? G * r.flight * r.flight / 8 : null;
        r.hV = r.vto > 0 ? r.vto * r.vto / (2 * G) : 0;
        if (r.hF != null) { var dh = Math.abs(r.hF - r.hV); r.hDiff = dh > 0.03 || dh > 0.2 * Math.max(r.hF, r.hV); }
        r.bands = [[r.td, r.t0, 0.05], [r.t0, r.tTO, 0.12]];
        if (r.tLand != null) r.bands.push([r.tTO, r.tLand, 0.03]);
        delete r.b; delete r.ds;
        jc.push(r);
      });
      var dmj = 0; jc.forEach(function (r) { if (r.depth > dmj) dmj = r.depth; });
      var autoJ = AN.depth == null, thrJ = autoJ ? Math.max(0.1, Math.round(50 * dmj) / 100) : AN.depth;
      out.depthThr = thrJ;
      jc.forEach(function (r) { if (r.depth >= thrJ) reps.push(r); else out.skipped++; });
      return out;
    }
    // squat (or any lift that goes down, then up): each upward phase with the descent before it
    var falls = B.falls || [], cands = [], pause = Math.round(1.5 * fs);
    ups.forEach(function (u) {
      if (u.T < 0.15 || u.rom < 0.08 || u.pv < 0.2) return;
      var d = u.s, lim = Math.max(0, u.s - pause), q2;
      while (d > lim && v[d - 1] > -0.03 && v[d - 1] < 0.03) d--;           // a pause at the bottom
      var bot = d; while (d > 0 && v[d - 1] < -0.01) d--;                    // the descent
      if (d === bot) d = u.s;
      var land = null, jump = null;
      falls.forEach(function (f) { if (f.e >= d - 0.05 * fs && f.e <= u.s || (f.s <= d && f.e >= d)) land = f; if (f.s >= u.ipv && f.s <= u.e + 2) jump = jump || f; });
      var top = land ? Math.min(u.s, land.e) : d, depth = p[top] - p[u.s], dv = 0;
      for (q2 = d; q2 <= u.s; q2++) if (v[q2] < dv) dv = v[q2];
      cands.push({ u: u, d: d, depth: depth, land: !!land, jump: jump, dv: dv });
    });
    var dmax = 0, pmax = 0;
    cands.forEach(function (c) { if (!c.land && c.depth > dmax) dmax = c.depth; });
    if (!dmax) cands.forEach(function (c) { if (c.depth > dmax) dmax = c.depth; });
    var auto = AN.depth == null, thr = auto ? Math.max(0.1, Math.round(50 * dmax) / 100) : AN.depth;
    out.depthThr = thr;
    cands.forEach(function (c) { if (c.depth >= thr && c.u.pv > pmax) pmax = c.u.pv; });
    cands.forEach(function (c) {
      // automatic: also leave out slow movements and the sink-and-stand after a landing
      var keep = c.depth >= thr && (!auto || (c.u.pv >= 0.35 * pmax && (!c.land || c.u.pv >= 0.5 * pmax)));
      if (!keep) { out.skipped++; return; }
      var u = c.u, ce = c.jump ? Math.max(u.ipv, Math.min(u.e, c.jump.s)) : u.e;
      var r = phase(u.s, ce, u.ipv, u.pv);
      r.depth = c.depth; r.down = t[i0 + u.s] - t[i0 + c.d]; r.downPeak = -c.dv; r.td = t[i0 + c.d];
      r.bands = [[r.td, r.t0, 0.05], [r.t0, r.t1, 0.12]];
      // the bar can leave the shoulders at the top because of its speed: the rise ends there
      if (c.jump) { r.off = t[i0 + c.jump.e] - t[i0 + c.jump.s] + 1 / fs; r.offV = v[c.jump.s]; }
      reps.push(r);
    });
    return out;
  }
  /* ---------- leg press, push and release ("LPSS") ----------
     Meant for a sensor fixed to the moving pad. The pad runs on rails, so its acceleration has
     one direction: found as the direction holding most of the motion (principal axis of the
     gravity-free acceleration, low-passed at 20 Hz), signed so that a push is positive.
     The rail's incline comes from the angle between that axis and gravity.
     While the foot pushes, the force on the pad is  F = m × g × (a + sin(incline)),  with a the
     acceleration along the rail in g and m the moving mass (sled plus plates); friction is ignored.
     A push starts at the foot of the rise in a, and ends (release) when F falls to zero, that is
     when the pad decelerates as fast as gravity alone would slow it. Before the pad moves
     (while the push only builds up against the stops) the sensor feels nothing.
     The pad's return to the stops shows as a second sharp positive peak; the time from release to
     return gives a second, independent estimate of the release speed. */
