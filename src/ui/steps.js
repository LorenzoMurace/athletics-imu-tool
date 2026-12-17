  /* Step detection for running and drills: the lower-back free-fall rule (findContacts), its
   calibrated variant, the Benson 2019 port, the ankle rule on the sagittal angular velocity and
   the thigh cycles of rapidity drills. */

  function autoThr(s, i0, i1) {
    var mx = 0; for (var i = i0; i <= i1; i++) if (s[i] > mx) mx = s[i];
    return Math.max(1.5, Math.round((1 + 0.4 * (mx - 1)) * 20) / 20);
  }

  function detectSteps(s, t, i0, i1, thr) {
    var ev = [], last = -1, minSep = 0.12;
    for (var i = Math.max(1, i0); i < i1; i++) {
      if (s[i] < thr || s[i] < s[i - 1] || s[i] <= s[i + 1]) continue;
      if (last >= 0 && t[i] - t[last] < minSep) { if (s[i] > s[last]) { ev[ev.length - 1] = i; last = i; } continue; }
      ev.push(i); last = i;
    }
    return ev;
  }
  /* A flight is a stretch where total acceleration stays under body weight (1 g)
     and dips clearly below it; brief small bumps inside it are ignored.
     Contact is the time between the end of one flight and the start of the next. */

  function sagittalGyro(i0, i1) {
    var g = grp('Angular velocity'); if (!g || g.series.length < 3) return null;
    var X = g.series[0].data, Y = g.series[1].data, Z = g.series[2].data, n = i1 - i0 + 1, k, i, it;
    var c = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
    for (k = 0; k < n; k++) {
      i = i0 + k; var v = [X[i], Y[i], Z[i]]; if (v[0] !== v[0]) continue;
      for (var a = 0; a < 3; a++) for (var b = 0; b < 3; b++) c[a][b] += v[a] * v[b];
    }
    var e = [1, 0.9, 0.8];
    for (it = 0; it < 50; it++) {
      var r = [c[0][0] * e[0] + c[0][1] * e[1] + c[0][2] * e[2], c[1][0] * e[0] + c[1][1] * e[1] + c[1][2] * e[2], c[2][0] * e[0] + c[2][1] * e[1] + c[2][2] * e[2]];
      var nr = Math.sqrt(r[0] * r[0] + r[1] * r[1] + r[2] * r[2]); if (!nr) return null;
      e = [r[0] / nr, r[1] / nr, r[2] / nr];
    }
    var s = new Float64Array(n);
    for (k = 0; k < n; k++) { i = i0 + k; var q = X[i] * e[0] + Y[i] * e[1] + Z[i] * e[2]; s[k] = q === q ? q : 0; }
    var s5 = lowpass(s, 5, DS.fs), mx = -Infinity, mn = Infinity;
    for (k = 0; k < n; k++) { if (s5[k] > mx) mx = s5[k]; if (s5[k] < mn) mn = s5[k]; }
    if (mx < -mn) for (k = 0; k < n; k++) { s[k] = -s[k]; s5[k] = -s5[k]; }
    return { s: s, s5: s5, i0: i0, i1: i1 };
  }
  /* One stride of the instrumented leg, as seen at the ankle:
     1. forward swing: a long smooth positive hump in the sagittal rotation;
     2. touchdown: within 0.35 s after it, the acceleration suddenly jumps from one sample
        to the next (the impact). Touchdown is the start of that jump;
     3. stance: the shank rolls forward over the foot (rotation moderately negative);
     4. toe-off: the rotation makes a small upward bump as the leg pushes off, then dives
        as the knee folds and the heel comes up. Toe-off is the steepest part of that dive.
     Checked against the open OptoJump dataset of Lubrano et al. (J. Biomech. 2026; shank
     sensor above the lateral malleolus, 10 runners, 15 to 25 km/h), resampled to 200 Hz and
     clipped to 16 g: contact-time error median -4 ms, interquartile range 13 ms. */

  function ankleStrides(tot, t, i0, i1, thr) {
    var S = VEL.sag, out = { events: [], contacts: [] };
    if (!S || S.i0 !== i0 || S.i1 !== i1) return out;
    var n = i1 - i0 + 1, fs = DS.fs, s = S.s, s5 = S.s5, A = grp('Acceleration').series, ax = A[0].data, ay = A[1].data, az = A[2].data, k, q;
    var j = new Float64Array(n);
    for (k = 1; k < n; k++) { var dx = ax[i0 + k] - ax[i0 + k - 1], dy = ay[i0 + k] - ay[i0 + k - 1], dz = az[i0 + k] - az[i0 + k - 1], d = Math.sqrt(dx * dx + dy * dy + dz * dz) * fs / 200; j[k] = d === d ? d : 0; }
    var sl = lowpass(s, 25, fs);
    var srt = Array.prototype.slice.call(s5).sort(function (a, b) { return a - b; }), minH = Math.max(100, 0.5 * srt[Math.floor(srt.length * 0.99)]), gap = Math.round(0.3 * fs), pk = [];
    for (k = 1; k < n - 1; k++) {
      if (s5[k] >= minH && s5[k] >= s5[k - 1] && s5[k] > s5[k + 1]) {
        var last = pk.length - 1;
        if (last >= 0 && k - pk[last] < gap) { if (s5[k] > s5[pk[last]]) pk[last] = k; } else pk.push(k);
      }
    }
    pk.forEach(function (p, idx) {
      var end = Math.min(n - 1, p + Math.round(0.35 * fs)), ip = p, jm = 0;
      for (q = p; q <= end; q++) if (j[q] > jm) { jm = j[q]; ip = q; }
      if (jm < 0.5) return;
      var th = Math.max(0.3, 0.2 * jm), on = ip;
      for (q = Math.max(p + 1, ip - 8); q <= ip; q++) if (j[q] > th) { on = q; break; }
      var ipk = on, e2 = Math.min(n - 1, ip + 4);
      for (q = on; q <= e2; q++) if (tot[i0 + q] > tot[i0 + ipk]) ipk = q;
      if (!(tot[i0 + ipk] >= thr)) return;
      var c = { td: (t[i0 + on - 1] + t[i0 + on]) / 2, to: null, contact: null, swing: t[i0 + p] };
      var next = Math.min(idx < pk.length - 1 ? pk[idx + 1] : n - 1, on + Math.round(0.9 * fs));
      // the early-swing trough: walking back from the next forward swing, the point where
      // the smoothed rotation stops falling. The push-off bump lies between touchdown and it.
      var tr = next;
      while (tr > on && s5[tr] > 0) tr--;
      while (tr > on && s5[tr - 1] <= s5[tr]) tr--;
      var a = on + Math.round(0.05 * fs);
      if (tr > a + 1) {
        var sb = a; for (q = a; q <= tr; q++) if (s[q] > s[sb]) sb = q;
        var sd = -1, dmin = 0, e3 = Math.min(tr, sb + Math.round(0.08 * fs));
        for (q = sb + 1; q <= e3; q++) { var dd = sl[q] - sl[q - 1]; if (dd < dmin) { dmin = dd; sd = q; } }
        if (sd > 0) { var to = (t[i0 + sd - 1] + t[i0 + sd]) / 2, ct = to - c.td; if (ct >= 0.05 && ct <= 0.45) { c.to = to; c.contact = ct; } }
      }
      out.events.push(i0 + ipk); out.contacts.push(c);
    });
    return out;
  }

  /* The sagittal angle swings up and down once per cycle. Turning points are taken where the
     angle reverses by at least 15 degrees. A cycle runs from one top of the knee lift to the next. */

  function thighCycles(t, i0, i1) {
    var S = VEL.sag, out = { events: [], cycles: [] };
    if (!S || !S.theta || S.i0 !== i0 || S.i1 !== i1) return out;
    var n = i1 - i0 + 1, th = lowpass(S.theta, 12, DS.fs), s = S.s, tilt = S.tilt, H = 15, ext = [], hiI = 0, loI = 0, dir = 0, k, q;
    for (k = 1; k < n; k++) {
      if (th[k] > th[hiI]) hiI = k;
      if (th[k] < th[loI]) loI = k;
      if (dir <= 0 && th[k] - th[loI] >= H) { ext.push({ i: loI, top: false }); dir = 1; hiI = k; }
      else if (dir >= 0 && th[hiI] - th[k] >= H) { ext.push({ i: hiI, top: true }); dir = -1; loI = k; }
    }
    var tops = [];
    ext.forEach(function (e, x) { if (e.top) tops.push(x); });
    for (k = 0; k < tops.length; k++) {
      var a = ext[tops[k]].i;
      out.events.push(i0 + a);
      if (k === tops.length - 1) break;
      var b = ext[tops[k + 1]].i, m = ext[tops[k] + 1].i, T = t[i0 + b] - t[i0 + a], fv = 0, ev = 0;
      for (q = m; q <= b; q++) if (s[q] > fv) fv = s[q];
      for (q = a; q <= m; q++) if (-s[q] > ev) ev = -s[q];
      out.cycles.push({ time: T, ok: T >= 0.12 && T <= 1.5, rom: th[b] - th[m], lift: tilt[b], flex: fv, ext: ev });
    }
    return out;
  }

  function findContacts(i0, av, n) {
    var t = DS.t, af = lowpass(av, 10, DS.fs), TH = 0.3, PK = 1.5, peaks = [], out = [], i;
    for (i = 1; i < n - 1; i++) {
      if (af[i] > PK && af[i] >= af[i - 1] && af[i] > af[i + 1]) {
        var last = peaks.length - 1;
        if (last >= 0 && t[i0 + i] - t[i0 + peaks[last]] < 0.15) { if (af[i] > af[peaks[last]]) peaks[last] = i; }
        else peaks.push(i);
      }
    }
    if (peaks.length >= 2) {
      var seg = Array.prototype.slice.call(af, peaks[0], peaks[peaks.length - 1] + 1).sort(function (a, b) { return a - b; });
      var floor = seg[Math.floor(seg.length * 0.2)];
      TH = Math.min(0.8, Math.max(0.2, floor + 0.5));
      if (AN.thMode === 'manual') TH = Math.max(0.05, floor + AN.thMargin);
    }
    function cross(x, k) { var d = x[k] - x[k - 1]; return t[i0 + k - 1] + (d ? (TH - x[k - 1]) / d : 0) * (t[i0 + k] - t[i0 + k - 1]); }
    function detect(lv) {
    var out = [], TH0 = TH;
    peaks.forEach(function (p) {
      var j = p, k = p, td = null, to = null, q, L = lv && lv[p];
      TH = L && L.to != null ? L.to : TH0;
      while (j < n - 1 && af[j] >= TH) j++;
      if (af[j] < TH && t[i0 + j] - t[i0 + p] < 1) {
        to = cross(af, j);
        // the low-pass only picks which fall is the toe-off; the time is read on the raw signal
        var bestTo = null, span = Math.round(0.04 * DS.fs);
        for (q = Math.max(1, j - span); q <= Math.min(n - 1, j + span); q++) {
          if (av[q - 1] >= TH && av[q] < TH) { var tc = cross(av, q); if (bestTo == null || Math.abs(tc - to) < Math.abs(bestTo - to)) bestTo = tc; }
        }
        if (bestTo != null) to = bestTo;
      }
      TH = L && L.td != null ? L.td : TH0;
      while (k > 0 && af[k] >= TH) k--;
      if (af[k] < TH && t[i0 + p] - t[i0 + k] < 1) {
        td = t[i0 + k];
        var a = Math.max(1, k - 10);
        for (q = a; q <= p; q++) {
          if (av[q] >= 2) {
            while (q - 1 >= a && av[q - 1] < av[q] && av[q - 1] >= TH) q--;
            td = av[q - 1] < TH && av[q] > av[q - 1] ? cross(av, q) : t[i0 + q];
            break;
          }
        }
      }
      var prev = out[out.length - 1];
      if (prev && to != null && prev.to === to) return;
      out.push({ p: i0 + p, td: td, to: to });
    });
    TH = TH0;
    return out;
    }
    out = detect();
    /* Auto level (default): take the flights found with the first level, drop the last 30 ms
       before each touchdown (the landing's rising edge), and set the level at the 95th
       percentile of the remaining raw flight samples, just above the flight ripple. Then
       find touchdown and toe-off again with it. */
    if (AN.thMode === 'auto' && out.length >= 3) {
      var fl = [], cut = 0.03, z;
      for (z = 1; z < out.length; z++) {
        var f0 = out[z - 1].to, f1 = out[z].td;
        if (f0 == null || f1 == null || f1 - cut - f0 < 0.02) continue;
        for (i = 0; i < n; i++) { var ti = t[i0 + i]; if (ti > f0 && ti < f1 - cut && isFinite(av[i])) fl.push(av[i]); }
      }
      if (fl.length >= 20) {
        fl.sort(function (x, y) { return x - y; });
        TH = Math.min(0.8, Math.max(0.05, fl[Math.floor(fl.length * 0.95)]));
        out = detect();
      }
    }
    /* Each flight: every flight gets its own level, the 95th percentile of its raw samples from
       toe-off to 30 ms before touchdown. A contact's touchdown uses the flight before it, its
       toe-off the flight after it; where a flight is missing, the run's level is kept. */
    if (AN.thMode === 'flight' && out.length >= 2) {
      var lvF = [], lv = {}, zz, cutF = 0.03;
      for (zz = 1; zz < out.length; zz++) {
        var g0 = out[zz - 1].to, g1 = out[zz].td, xs = [];
        if (g0 != null && g1 != null && g1 - cutF - g0 >= 0.02) {
          for (i = 0; i < n; i++) { var tj = t[i0 + i]; if (tj > g0 && tj < g1 - cutF && isFinite(av[i])) xs.push(av[i]); }
        }
        if (xs.length >= 4) { xs.sort(function (x, y) { return x - y; }); lvF[zz] = Math.min(0.8, Math.max(0.05, xs[Math.floor(xs.length * 0.95)])); }
      }
      for (zz = 0; zz < out.length; zz++) lv[out[zz].p - i0] = { td: lvF[zz] != null ? lvF[zz] : null, to: lvF[zz + 1] != null ? lvF[zz + 1] : null };
      out = detect(lv);
      findContacts.levels = lvF.filter(function (x) { return x != null; });
    }
    findContacts.TH = TH; findContacts.af = af; findContacts.av = av; findContacts.i0 = i0;
    return out;
  }
  /* Lower back, calibrated: the free-fall rule's contact corrected with the running rhythm.
     Fitted on published photocell data (Lubrano et al. 2026: 10 runners, 15 to 25 km/h, 354 steps,
     resampled to 200 Hz and clipped at 16 g):
        contact = −15 ms + 0.367 × free-fall contact + 0.203 × stride time (median, both feet)
     Tested on trials left out of the fit (five folds): median error −1 ms, IQR 21 ms, 76% of
     steps within 20 ms, against −12 ms, IQR 41 ms and 46% for the free-fall rule alone.
     The touchdown is kept; only the toe-off moves. */

  function calibrated(cs) {
    var iv = [], k;
    for (k = 0; k + 1 < cs.length; k++) if (cs[k].td != null && cs[k + 1].td != null) { var d = cs[k + 1].td - cs[k].td; if (d > 0.15 && d < 1) iv.push(d); }
    if (iv.length < 2) return null;
    iv.sort(function (a, b) { return a - b; });
    var stride = 2 * (iv.length % 2 ? iv[iv.length >> 1] : (iv[iv.length / 2 - 1] + iv[iv.length / 2]) / 2);
    calibrated.stride = stride;
    return cs.map(function (c) {
      if (c.td == null || c.to == null) return c;
      var ct = -0.015 + 0.3674 * (c.to - c.td) + 0.2031 * stride;
      return { p: c.p, td: c.td, to: c.td + ct, raw: c.to };
    });
  }

  function flightsFrom(cs) {
    var t = DS.t, out = [], brk = 1.5 / DS.fs;
    for (var k = 0; k < cs.length - 1; k++) {
      var a = cs[k], b = cs[k + 1];
      if (a.to == null || b.td == null) continue;
      var tf = b.td - a.to; if (tf < 0.04 || tf > 1.5) continue;
      var ia = lowerBound(t, a.to), ib = lowerBound(t, b.td) - 1, hole = false;
      for (var q = Math.max(1, ia); q <= Math.min(DS.N - 1, ib + 1); q++) if (t[q] - t[q - 1] > brk) hole = true;
      if (hole || ib < ia) continue;
      var j = { i0: ia, i1: ib, t0: a.to, t1: b.td, flight: tf, height: 9.81 * tf * tf / 8, contact: a.td != null ? a.to - a.td : null, rsi: null };
      if (j.contact != null) j.rsi = j.height / j.contact;
      out.push(j);
    }
    return out;
  }

  function flightsNow(s, t, w) {
    if (VEL.flights && VEL.win && VEL.win[0] === w[0] && VEL.win[1] === w[1]) return VEL.flights;
    return detectJumps(s, t, w[0], w[1]);
  }

  /* Orientation is rebuilt here from the gyroscope (with a weak pull of "up"
     towards the average measured acceleration), not taken from the sensor's own
     angles, which jump during flights and impacts. Acceleration is turned into
     the ground frame, gravity removed, and the rest summed over the window.
     With "Level ground", vertical velocity is pinned to zero at the top of every
     flight and height to zero at every landing. */

  function bensonCore(ap, vt, P, fs) {
    var IC = {}, TC = {}, k, i;
    function tcFromJerk(lo, ic, sig) {
      var mx = lo, J = [], best = -1;
      for (i = lo; i <= ic; i++) if (ap[i] > ap[mx]) mx = i;
      for (i = mx; i < ic; i++) J.push((sig[i + 1] - sig[i]) * fs);
      if (J.length < 3) return mx;
      for (i = 1; i < J.length - 1; i++) if (J[i] > J[i - 1] && J[i] >= J[i + 1] && (best < 0 || J[i] > J[best])) best = i;
      if (best < 0) {
        var ig = Math.ceil(J.length / 10), a0 = 0, b0 = J.length;
        if (J.length > 2 * ig) { a0 = ig; b0 = J.length - ig; }
        best = a0; for (i = a0; i < b0; i++) if (J[i] > J[best]) best = i;
      }
      return mx + best;
    }
    for (k = 1; k < P.length; k++) {
      var a = P[k - 1], b = P[k], locs = [], ic;
      for (i = a + 1; i < b; i++) if (ap[i] < ap[i - 1] && ap[i] <= ap[i + 1]) locs.push(i);
      if (!locs.length) { ic = a; for (i = a; i <= b; i++) if (ap[i] < ap[ic]) ic = i; IC[k] = ic; TC[k - 1] = tcFromJerk(a, ic, ap); }
      else if (locs.length === 1) { ic = locs[0]; IC[k] = ic; TC[k - 1] = tcFromJerk(a, ic, ap); }
      else {
        locs.reverse();
        var order = locs.map(function (q, r) { return r; }).sort(function (x, y) { return ap[locs[x]] - ap[locs[y]] || x - y; });
        var low = 0, lowRank = Infinity, rank = [];
        order.forEach(function (r, pos) { rank[r] = pos + 1; });
        for (i = 0; i < locs.length; i++) { var mr = (rank[i] + i + 1) / 2; if (mr < lowRank) { lowRank = mr; low = i; } }
        ic = locs[low]; IC[k] = ic;
        var prevIc = IC[k - 1] || 0, rest = locs.slice(low + 1).filter(function (q) { return Math.abs(q - prevIc) / fs >= 0.1; });
        TC[k - 1] = rest.length ? Math.max.apply(null, rest) : tcFromJerk(a, ic, vt);
      }
    }
    var ics = [], tcs = [];
    Object.keys(IC).map(Number).sort(function (x, y) { return x - y; }).forEach(function (q) { ics.push({ i: IC[q], p: P[q] }); });
    Object.keys(TC).map(Number).sort(function (x, y) { return x - y; }).forEach(function (q) { tcs.push(TC[q]); });
    while (tcs.length && ics.length && tcs[0] < ics[0].i) tcs.shift();
    while (ics.length && tcs.length && ics[ics.length - 1].i > tcs[tcs.length - 1]) ics.pop();
    var out = [];
    for (k = 0; k < Math.min(ics.length, tcs.length); k++) out.push({ ic: ics[k].i, tc: tcs[k], p: ics[k].p });
    return out;
  }
  /* Preparing the signals as Benson does (sensor axes lined up with gravity, 10 Hz low-pass), plus two
     things the paper takes from a known mounting and this page has to find from the data:
     - the fore-aft axis: the horizontal direction whose pattern repeats on every step
       (side-to-side motion mirrors on alternate steps instead);
     - which way is forwards: the direction of travel when the window contains a still moment,
       otherwise the direction in which the trunk is braked before mid-stance and pushed after. */

  function bensonContacts(i0, n, ax, ay, az, ub, Q, vx, vy, anchored, forceTh) {
    var fs = DS.fs, t = DS.t, k, i;
    var un = Math.sqrt(ub[0] * ub[0] + ub[1] * ub[1] + ub[2] * ub[2]); if (!un) return null;
    var u = [ub[0] / un, ub[1] / un, ub[2] / un], tt = Math.abs(u[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0], d = tt[0] * u[0] + tt[1] * u[1] + tt[2] * u[2];
    var e1 = [tt[0] - d * u[0], tt[1] - d * u[1], tt[2] - d * u[2]], en = Math.sqrt(e1[0] * e1[0] + e1[1] * e1[1] + e1[2] * e1[2]);
    e1 = [e1[0] / en, e1[1] / en, e1[2] / en];
    var e2 = [u[1] * e1[2] - u[2] * e1[1], u[2] * e1[0] - u[0] * e1[2], u[0] * e1[1] - u[1] * e1[0]];
    var vt = new Float64Array(n), h1 = new Float64Array(n), h2 = new Float64Array(n);
    for (k = 0; k < n; k++) {
      i = i0 + k; var a = ax[i], b = ay[i], c = az[i]; if (a !== a) { a = 0; b = 0; c = 0; }
      vt[k] = a * u[0] + b * u[1] + c * u[2]; h1[k] = a * e1[0] + b * e1[1] + c * e1[2]; h2[k] = a * e2[0] + b * e2[1] + c * e2[2];
    }
    vt = lowpass4(vt, 10, fs); h1 = lowpass4(h1, 10, fs); h2 = lowpass4(h2, 10, fs);
    // 0.20 s, not Benson's 0.25 s: at a sprint step time of 222-241 ms the published spacing drops
    // every other step and the contacts come out as long as the step (checked 2026-12-17, algorithms 4c)
    var minGap = bensonContacts.minGap || 0.20;
    var P = peaksApart(vt, Math.max(1, Math.round(minGap * fs)), 1.5);
    if (P.length < 3) return null;
    var gaps = [], q; for (k = 1; k < P.length; k++) gaps.push(P[k] - P[k - 1]);
    gaps.sort(function (x, y) { return x - y; });
    var L = gaps[gaps.length >> 1], half = L >> 1, best = null, th, c1, s1, scores = [];
    if (forceTh != null) best = { score: NaN, th: forceTh };
    for (var deg = 0; forceTh == null && deg < 180; deg += 5) {
      th = deg * Math.PI / 180; c1 = Math.cos(th); s1 = Math.sin(th);
      var sum = 0, cnt = 0;
      for (k = 1; k < P.length; k++) {
        var pa = P[k - 1], pb = P[k];
        if (pa - half < 0 || pb + half > n || pb - pa > 2 * L) continue;
        var m0 = 0, m1 = 0, len = 2 * half;
        for (q = 0; q < len; q++) { m0 += c1 * h1[pa - half + q] + s1 * h2[pa - half + q]; m1 += c1 * h1[pb - half + q] + s1 * h2[pb - half + q]; }
        m0 /= len; m1 /= len;
        var s00 = 0, s11 = 0, s01 = 0;
        for (q = 0; q < len; q++) { var x0 = c1 * h1[pa - half + q] + s1 * h2[pa - half + q] - m0, x1 = c1 * h1[pb - half + q] + s1 * h2[pb - half + q] - m1; s00 += x0 * x0; s11 += x1 * x1; s01 += x0 * x1; }
        if (s00 > 0 && s11 > 0) { sum += s01 / Math.sqrt(s00 * s11); cnt++; }
      }
      scores.push([deg, cnt ? sum / cnt : null]);
      if (cnt && (best == null || sum / cnt > best.score)) best = { score: sum / cnt, th: th };
    }
    if (!best) return null;
    c1 = Math.cos(best.th); s1 = Math.sin(best.th);
    var ap = new Float64Array(n); for (k = 0; k < n; k++) ap[k] = c1 * h1[k] + s1 * h2[k];
    // which way is forwards
    var sgn = 0, db = [c1 * e1[0] + s1 * e2[0], c1 * e1[1] + s1 * e2[1], c1 * e1[2] + s1 * e2[2]], vmax = 0, how = 'travel';
    if (anchored) {
      for (k = 0; k < n; k++) {
        var qw = Q.w[k], qx = Q.x[k], qy = Q.y[k], qz = Q.z[k];
        var dwx = (1 - 2 * (qy * qy + qz * qz)) * db[0] + 2 * (qx * qy - qw * qz) * db[1] + 2 * (qx * qz + qw * qy) * db[2];
        var dwy = 2 * (qx * qy + qw * qz) * db[0] + (1 - 2 * (qx * qx + qz * qz)) * db[1] + 2 * (qy * qz - qw * qx) * db[2];
        sgn += vx[k] * dwx + vy[k] * dwy; var sp = Math.sqrt(vx[k] * vx[k] + vy[k] * vy[k]); if (sp > vmax) vmax = sp;
      }
      if (vmax < 1) sgn = 0;
    }
    if (!sgn) {
      how = 'braking'; var w = Math.round(0.06 * fs);
      P.forEach(function (p) { var m0 = 0, m1 = 0, n0 = 0, n1 = 0; for (q = Math.max(0, p - w); q < p; q++) { m0 += ap[q]; n0++; } for (q = p; q < Math.min(n, p + w); q++) { m1 += ap[q]; n1++; } if (n0 && n1) sgn += m1 / n1 - m0 / n0; });
    }
    if (sgn < 0) for (k = 0; k < n; k++) ap[k] = -ap[k];
    var res = bensonCore(ap, vt, P, fs), out = [];
    res.forEach(function (r) {
      var c = { p: i0 + r.p, td: t[i0 + r.ic], to: t[i0 + r.tc] }, ct = c.to - c.td;
      if (!(ct >= 0.05 && ct <= 0.6)) c.to = null;
      out.push(c);
    });
    bensonContacts.info = { steps: P.length, axisScore: best.score, sign: how };
    // debug build only: keep what the probe needs to rerun with another axis
    if (bensonContacts.debug) bensonContacts.last = { args: [i0, n, ax, ay, az, ub, Q, vx, vy, anchored], th: best.th, deg: best.th * 180 / Math.PI, scores: scores, sgn: sgn, how: how, ap: ap, vt: vt, h1: h1, h2: h2, P: P, i0: i0, res: res };
    return out;
  }
