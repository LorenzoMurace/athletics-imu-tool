  /* Vertical velocity by integration between zero-velocity anchors, with the drift correction
   and the still-moment search used by the bar, jump and leg-press modes. */

  function addVelocity() {
    var a = grp('Acceleration'), an = grp('Angular velocity');
    if (!a || !an || a.series.length < 3 || an.series.length < 3) return;
    an.series.push({ label: 'Sagittal', data: new Float32Array(DS.N).fill(NaN), on: true });
    var angG = grp('Angle'); if (angG) angG.series.push({ label: 'Sagittal', data: new Float32Array(DS.N).fill(NaN), on: true });
    a.series.push({ label: 'Vertical', data: new Float32Array(DS.N).fill(NaN), on: true });
    a.series.push({ label: 'Vertical 10 Hz', data: new Float32Array(DS.N).fill(NaN), on: true });
    ['Velocity', 'Displacement'].forEach(function (nm) {
      DS.groups.push({ name: nm, unit: nm === 'Velocity' ? 'm/s' : 'm', series: [
        { label: 'Up', data: new Float32Array(DS.N).fill(NaN), on: true },
        { label: 'Forward', data: new Float32Array(DS.N).fill(NaN), on: true },
        { label: 'Side', data: new Float32Array(DS.N).fill(NaN), on: true },
        { label: 'Horizontal', data: new Float32Array(DS.N).fill(NaN), on: false }] });
    });
  }

  function pinned(arr, anchors) {
    if (!anchors.length) return;
    anchors.sort(function (a, b) { return a - b; });
    var err = anchors.map(function (k) { return arr[k]; }), q = 0, n = arr.length;
    for (var k = 0; k < n; k++) {
      while (q < anchors.length - 1 && k >= anchors[q + 1]) q++;
      var e;
      if (k <= anchors[0]) e = err[0];
      else if (q >= anchors.length - 1) e = err[anchors.length - 1];
      else { var f = (k - anchors[q]) / (anchors[q + 1] - anchors[q]); e = err[q] + (err[q + 1] - err[q]) * f; }
      arr[k] -= e;
    }
  }
  /* The same for horizontal velocity in running and jumps, with the error spread the way it builds up.
     The error left at a still moment comes from "up" having tipped on the way there, and "up"
     tips while the sensor is shaken hardest, not evenly in time: on the sprints of 2026-12-17 the
     sideways speed (true value about zero on a straight run) showed "up" going over by 10 to 25
     degrees within the one or two hardest seconds and staying there. So between two anchors the
     tilt is taken to grow with the rotation energy passed, s = sum of |w|^2 so far over the sum
     for the span, and the speed error with the running sum of s. A straight line in time, as
     pinned() draws it, takes too much off the first half of a run and too little off the second
     (set 5: top speed read at 13 m instead of near 48 m, sideways speed up to 12.7 m/s; with this
     shape 2.8 m/s). E is the cumulative rotation energy per sample. */
  // measured distance from the start to where the runner stands still again (Steps, lower back)
  function stopNow() { var el = $('stopLen'), v = el ? parseFloat(el.value) : NaN; return v > 0 && AN.mode === 'steps' && AN.place === 'trunk' ? v : null; }

  // a time measured at a marked distance: metres from the start and seconds from the first movement
  function markNow() {
    var a = $('markLen'), b = $('markTime'), d = a ? parseFloat(a.value) : NaN, tm = b ? parseFloat(b.value) : NaN;
    return d > 0 && tm > 0 && AN.mode === 'steps' && AN.place === 'trunk' ? { d: d, t: tm } : null;
  }

  function pinnedShaped(arr, anchors, E) {
    if (!anchors.length) return;
    anchors.sort(function (a, b) { return a - b; });
    var err = anchors.map(function (k) { return arr[k]; }), n = arr.length, L = anchors.length - 1, k, q;
    for (k = 0; k <= anchors[0]; k++) arr[k] -= err[0];
    for (k = anchors[L] + (L > 0 ? 1 : 0); k < n; k++) if (k > anchors[0]) arr[k] -= err[L];
    for (q = 0; q < L; q++) {
      var a = anchors[q], b = anchors[q + 1], den = E[b] - E[a], I = new Float64Array(b - a + 1), tot = 0;
      if (b <= a) continue;
      for (k = a + 1; k <= b; k++) { tot += den > 0 ? (E[k] - E[a]) / den : (k - a) / (b - a); I[k - a] = tot; }
      for (k = a + 1; k <= b; k++) arr[k] -= err[q] + (err[q + 1] - err[q]) * (tot > 0 ? I[k - a] / tot : (k - a) / (b - a));
    }
  }
  /* Which way is "up", worked out once per recording.
     1. Find every still stretch in the whole recording (total acceleration steady at 1 g).
        Where the gyroscope is quiet too, its reading there is its own offset.
     2. Track how the sensor turns from the first sample on, with the gyroscope alone.
     3. Turn every still sample back to the sensor's orientation at the first sample and average
        them: that is gravity, so it gives "up" exactly, wherever in the recording you stood still.
        Only if the recording has no still stretch at all, average all of it (up to a minute)
        instead: over whole steps of steady running the average push is "up", but while speeding
        up or slowing down it leans, so a still moment in the recording is always better. */

  function computeVelocity() {
    VEL.info = null; VEL.contacts = null; VEL.flights = null; VEL.win = null; VEL.bar = null; VEL.barWin = null; VEL.sag = null; VEL.plate = null;
    var vg = grp('Velocity'); if (!vg) return;
    var A = grp('Acceleration').series, W = grp('Angular velocity').series, w = windowIdx(), W0 = w[0], W1 = w[1];
    // Lifting: velocity and its zero anchors come from the whole recording, and the window only
    // chooses which lifts to show. A window that starts after the last still moment before a rep
    // would have no anchor there, and the error of its first anchor would be taken off the whole
    // stretch before it as a constant, so the same rep was found or not depending on where A stood.
    var barMode = AN.mode === 'bar', i0 = barMode ? 0 : W0, i1 = barMode ? DS.N - 1 : W1;
    var t = DS.t, D = Math.PI / 180, G = 9.80665, KP = 0.05, n = i1 - i0 + 1, brk = 1.5 / DS.fs;
    var up = vg.series[0].data, fwV = vg.series[1].data, sdV = vg.series[2].data, hz = vg.series[3].data;
    var dg = grp('Displacement'), dup = dg.series[0].data, fwD = dg.series[1].data, sdD = dg.series[2].data, dhz = dg.series[3].data;
    [up, fwV, sdV, hz, dup, fwD, sdD, dhz].forEach(function (a) { a.fill(NaN); });
    VEL.p3 = null;
    if (n < 4) return;
    VEL.sag = sagittalGyro(i0, i1);
    var ax = A[0].data, ay = A[1].data, az = A[2].data, gxs = W[0].data, gys = W[1].data, gzs = W[2].data, k, i;

    // Which way is "up" at the start of the window, and the gyroscope's own offset.
    // Neither is read from the first instants alone, because a start that is not truly still
    // (or sits in the middle of a run) would tip the whole vertical axis.
    // 0. a sensor stuck on a plate sits off the bar axis: measure that distance from a plate spin with
    //    the bar at rest, and take the spin's share out of every sample (plateArm); needs the
    //    whole-recording orientation, so that comes first
    var RO = recOrient(barMode), PL = barMode && !window.__plateOff ? plateArm(i0, n, RO) : null;
    VEL.plate = PL;
    if (PL && PL.applied) { ax = PL.ax; ay = PL.ay; az = PL.az; }
    var m = Math.max(3, Math.min(Math.round((barMode ? 0.3 : 0.25) * DS.fs), Math.floor(n / 5))), clipped = false, q;
    var mgs = new Float64Array(n);
    for (k = 0; k < n; k++) { i = i0 + k; mgs[k] = Math.sqrt(ax[i] * ax[i] + ay[i] * ay[i] + az[i] * az[i]); }
    // 1. still stretches anywhere in the window: total acceleration steady at 1 g for a quarter second
    var stillK = [], stillMask = new Uint8Array(n), gbx = 0, gby = 0, gbz = 0, gbn = 0;
    for (k = 0; k + m <= n; k += m) {
      var s1 = 0, s2 = 0, gr = 0, g1 = 0, g2 = 0, g3 = 0;
      for (q = k; q < k + m; q++) { s1 += mgs[q]; s2 += mgs[q] * mgs[q]; i = i0 + q; gr += gxs[i] * gxs[i] + gys[i] * gys[i] + gzs[i] * gzs[i]; g1 += gxs[i]; g2 += gys[i]; g3 += gzs[i]; }
      s1 /= m; s2 = Math.sqrt(Math.max(0, s2 / m - s1 * s1)); gr /= m;
      var gsd = Math.sqrt(Math.max(0, gr - (g1 * g1 + g2 * g2 + g3 * g3) / (m * m))); gr = Math.sqrt(gr);
      // a bar moving at steady speed also reads 1 g, so bar mode asks for a much quieter signal
      var quiet = barMode ? (s2 < 0.02 && gsd < 3) : (s2 < 0.03 && gr < 25);
      if (quiet && Math.abs(s1 - 1) < 0.08 && t[i0 + k + m - 1] - t[i0 + k] < (m + 2) / DS.fs) {
        stillK.push(k);
        for (q = k; q < k + m; q++) stillMask[q] = 1;
        // where the gyroscope is quiet too, what it reads is its own offset
        if (gsd < 3) { gbx += g1; gby += g2; gbz += g3; gbn += m; }
      }
    }
    if (gbn) { gbx /= gbn; gby /= gbn; gbz /= gbn; }
    // Sprints end at rest unless the switch has been touched: a run recorded from a still start is
    // taken to end at rest (maintainer, 2026-12-18). Without a still moment in the window there is
    // nothing to start from, and the switch stays off. It also stays off when the window plainly ends
    // in the middle of the run (last quarter second: total acceleration more than 0.15 g away from
    // 1 g on average, or turning faster than 120 deg/s): there "at rest" would be false, and the page
    // says that the end is not anchored instead.
    if (!VEL.restSet) {
      var eq = false;
      if (!barMode && AN.mode === 'steps' && AN.place !== 'thigh' && stillK.length > 0 && n > 2 * m) {
        var ea = 0, eg = 0;
        for (q = n - m; q < n; q++) { i = i0 + q; ea += mgs[q]; eg += gxs[i] * gxs[i] + gys[i] * gys[i] + gzs[i] * gzs[i]; }
        eq = Math.abs(ea / m - 1) < 0.15 && Math.sqrt(eg / m) < 120;
      }
      VEL.rest = eq;
    }
    var rc = document.querySelector('[data-vel="rest"]'); if (rc) rc.setAttribute('aria-pressed', VEL.rest ? 'true' : 'false');
    var atRest = stillK.length > 0 && stillK[0] === 0;
    // 2. "up" comes from the whole recording, not from this window: recOrient() finds it from every
    //    still stretch in the recording and tracks how the sensor has turned since the first sample.
    gbx = RO.gb[0]; gby = RO.gb[1]; gbz = RO.gb[2];
    var pw = RO.pw[i0], px0 = RO.px[i0], py0 = RO.py[i0], pz0 = RO.pz[i0], U0 = RO.up0;
    var ux = (1 - 2 * (py0 * py0 + pz0 * pz0)) * U0[0] + 2 * (px0 * py0 + pw * pz0) * U0[1] + 2 * (px0 * pz0 - pw * py0) * U0[2];
    var uy = 2 * (px0 * py0 - pw * pz0) * U0[0] + (1 - 2 * (px0 * px0 + pz0 * pz0)) * U0[1] + 2 * (py0 * pz0 + pw * px0) * U0[2];
    var uz = 2 * (px0 * pz0 + pw * py0) * U0[0] + 2 * (py0 * pz0 - pw * px0) * U0[1] + (1 - 2 * (px0 * px0 + py0 * py0)) * U0[2];
    var un = Math.sqrt(ux * ux + uy * uy + uz * uz) || 1; ux /= un; uy /= un; uz /= un;
    var sn = Math.sqrt(ux * ux + uy * uy), ang = Math.atan2(sn, uz), qw, qx, qy, qz;
    if (sn < 1e-9) { qw = uz > 0 ? 1 : 0; qx = uz > 0 ? 0 : 1; qy = 0; qz = 0; }
    else { qw = Math.cos(ang / 2); qx = uy / sn * Math.sin(ang / 2); qy = -ux / sn * Math.sin(ang / 2); qz = 0; }

    var wx = new Float64Array(n), wy = new Float64Array(n), wz = new Float64Array(n), tilt = new Float64Array(n);
    var QW = new Float64Array(n), QX = new Float64Array(n), QY = new Float64Array(n), QZ = new Float64Array(n), ub = [0, 0, 0];
    /* A second orientation for the velocity sum of running and jumps. The first one leans "up"
       gently towards the measured acceleration all the time (KP), which is right for the
       Vertical trace and the contacts read on it, but while a runner speeds up the acceleration
       itself leans forward, and "up" follows it: part of the push is then taken for tilt and the
       speed reads low (set 5: 8.4 instead of 9.5 m/s five seconds into the run). In the second
       one the acceleration is only listened to inside still blocks. Needs a still block; without
       one the first orientation is the only reference there is. */
    var dual = !barMode && stillK.length > 0, sw = qw, sx = qx, sy = qy, sz = qz;
    var gwx = dual ? new Float64Array(n) : wx, gwy = dual ? new Float64Array(n) : wy, gwz = dual ? new Float64Array(n) : wz;
    var EN = new Float64Array(n);
    var SQW = dual ? new Float64Array(n) : null, SQX = dual ? new Float64Array(n) : null, SQY = dual ? new Float64Array(n) : null, SQZ = dual ? new Float64Array(n) : null;
    for (k = 0; k < n; k++) {
      i = i0 + k;
      var a1 = ax[i], a2 = ay[i], a3 = az[i];
      if (a1 !== a1) { a1 = 0; a2 = 0; a3 = 0; }
      if (Math.abs(a1) > 15.9 || Math.abs(a2) > 15.9 || Math.abs(a3) > 15.9) clipped = true;
      if (k > 0) {
        var dt = t[i] - t[i - 1]; if (dt > brk) dt = 0;
        var vx0 = 2 * (qx * qz - qw * qy), vy0 = 2 * (qy * qz + qw * qx), vz0 = 1 - 2 * (qx * qx + qy * qy);
        var ex = a2 * vz0 - a3 * vy0, ey = a3 * vx0 - a1 * vz0, ez = a1 * vy0 - a2 * vx0;
        var r1 = ((gxs[i] + gxs[i - 1]) / 2 - gbx) * D + KP * ex, r2 = ((gys[i] + gys[i - 1]) / 2 - gby) * D + KP * ey, r3 = ((gzs[i] + gzs[i - 1]) / 2 - gbz) * D + KP * ez;
        var rn = Math.sqrt(r1 * r1 + r2 * r2 + r3 * r3), th = rn * dt;
        if (th > 1e-12 && th === th) {
          var sh = Math.sin(th / 2) / rn, dw = Math.cos(th / 2), dx = r1 * sh, dy = r2 * sh, dz = r3 * sh;
          var nw = qw * dw - qx * dx - qy * dy - qz * dz, nx = qw * dx + qx * dw + qy * dz - qz * dy, ny = qw * dy - qx * dz + qy * dw + qz * dx, nz = qw * dz + qx * dy - qy * dx + qz * dw;
          var nn = Math.sqrt(nw * nw + nx * nx + ny * ny + nz * nz); qw = nw / nn; qx = nx / nn; qy = ny / nn; qz = nz / nn;
        }
      }
      if (k > 0) { var w2e = gxs[i] * gxs[i] + gys[i] * gys[i] + gzs[i] * gzs[i]; EN[k] = EN[k - 1] + (w2e === w2e ? w2e : 0); }
      if (dual) {
        if (k > 0) {
          var dt2 = t[i] - t[i - 1]; if (dt2 > brk) dt2 = 0;
          var kp = stillMask[k] ? KP : 0, ux0 = 2 * (sx * sz - sw * sy), uy0 = 2 * (sy * sz + sw * sx), uz0 = 1 - 2 * (sx * sx + sy * sy);
          var s1r = ((gxs[i] + gxs[i - 1]) / 2 - gbx) * D + kp * (a2 * uz0 - a3 * uy0), s2r = ((gys[i] + gys[i - 1]) / 2 - gby) * D + kp * (a3 * ux0 - a1 * uz0), s3r = ((gzs[i] + gzs[i - 1]) / 2 - gbz) * D + kp * (a1 * uy0 - a2 * ux0);
          var sn2 = Math.sqrt(s1r * s1r + s2r * s2r + s3r * s3r), th2 = sn2 * dt2;
          if (th2 > 1e-12 && th2 === th2) {
            var sh2 = Math.sin(th2 / 2) / sn2, ew = Math.cos(th2 / 2), e1 = s1r * sh2, e2 = s2r * sh2, e3 = s3r * sh2;
            var mw = sw * ew - sx * e1 - sy * e2 - sz * e3, mx = sw * e1 + sx * ew + sy * e3 - sz * e2, my = sw * e2 - sx * e3 + sy * ew + sz * e1, mz = sw * e3 + sx * e2 - sy * e1 + sz * ew;
            var mn = Math.sqrt(mw * mw + mx * mx + my * my + mz * mz); sw = mw / mn; sx = mx / mn; sy = my / mn; sz = mz / mn;
          }
        }
        SQW[k] = sw; SQX[k] = sx; SQY[k] = sy; SQZ[k] = sz;
        gwx[k] = (1 - 2 * (sy * sy + sz * sz)) * a1 + 2 * (sx * sy - sw * sz) * a2 + 2 * (sx * sz + sw * sy) * a3;
        gwy[k] = 2 * (sx * sy + sw * sz) * a1 + (1 - 2 * (sx * sx + sz * sz)) * a2 + 2 * (sy * sz - sw * sx) * a3;
        gwz[k] = 2 * (sx * sz - sw * sy) * a1 + 2 * (sy * sz + sw * sx) * a2 + (1 - 2 * (sx * sx + sy * sy)) * a3;
      }
      wx[k] = (1 - 2 * (qy * qy + qz * qz)) * a1 + 2 * (qx * qy - qw * qz) * a2 + 2 * (qx * qz + qw * qy) * a3;
      wy[k] = 2 * (qx * qy + qw * qz) * a1 + (1 - 2 * (qx * qx + qz * qz)) * a2 + 2 * (qy * qz - qw * qx) * a3;
      wz[k] = 2 * (qx * qz - qw * qy) * a1 + 2 * (qy * qz + qw * qx) * a2 + (1 - 2 * (qx * qx + qy * qy)) * a3;
      // how far the sensor has tipped away from its orientation at the start of the window
      var cu = 2 * (qx * qz - qw * qy) * ux + 2 * (qy * qz + qw * qx) * uy + (1 - 2 * (qx * qx + qy * qy)) * uz;
      tilt[k] = Math.acos(Math.max(-1, Math.min(1, cu))) * 180 / Math.PI;
      QW[k] = qw; QX[k] = qx; QY[k] = qy; QZ[k] = qz;
      ub[0] += 2 * (qx * qz - qw * qy); ub[1] += 2 * (qy * qz + qw * qx); ub[2] += 1 - 2 * (qx * qx + qy * qy);
    }
    if (VEL.sag) {
      // sagittal angle: the main-axis rotation summed over time, with slow drift removed
      var SG = VEL.sag, th = new Float64Array(n);
      for (k = 1; k < n; k++) { var dts = t[i0 + k] - t[i0 + k - 1]; if (dts > brk) dts = 0; th[k] = th[k - 1] + (SG.s[k] + SG.s[k - 1]) / 2 * dts; }
      var base = lowpass(th, 0.3, DS.fs), mt = 0, cr = 0;
      for (k = 0; k < n; k++) { th[k] -= base[k]; mt += tilt[k]; }
      mt /= n;
      // on the thigh, make "knee up" positive: lifting the knee is what tips the sensor most
      if (AN.place === 'thigh') {
        for (k = 0; k < n; k++) cr += th[k] * (tilt[k] - mt);
        if (cr < 0) for (k = 0; k < n; k++) { th[k] = -th[k]; SG.s[k] = -SG.s[k]; SG.s5[k] = -SG.s5[k]; }
      }
      SG.theta = th; SG.tilt = tilt;
      var sg = W.filter(function (q) { return q.label === 'Sagittal'; })[0];
      if (sg) { sg.data.fill(NaN); for (k = 0; k < n; k++) sg.data[i0 + k] = SG.s[k]; }
      var agG = grp('Angle'), sa = agG && agG.series.filter(function (q) { return q.label === 'Sagittal'; })[0];
      if (sa) { sa.data.fill(NaN); for (k = 0; k < n; k++) sa.data[i0 + k] = th[k]; }
    }
    // Running and jumps: the tilt that "up" has picked up between still moments is taken out of the
    // acceleration that is summed (tiltClosure). The Vertical trace and the contacts read on it are
    // left as they were.
    if (window.__oldSum) { gwx = wx; gwy = wy; gwz = wz; }
    var TC = barMode || window.__noClosure ? null : tiltClosure(gwx, gwy, gwz, n, i0, stillK, m, mgs, gxs, gys, gzs);
    var cwx = TC ? TC.x : gwx, cwy = TC ? TC.y : gwy, cwz = TC ? TC.z : gwz;
    // gravity as actually measured: the mean ground-frame acceleration over the still stretches
    var still = [], bx = 0, by = 0, bz = 0, bn = 0;
    stillK.forEach(function (k0) {
      still.push(k0 + (m >> 1));
      for (var q2 = k0; q2 < k0 + m; q2++) { bx += cwx[q2]; by += cwy[q2]; bz += cwz[q2]; bn++; }
    });
    if (bn) { bx /= bn; by /= bn; bz /= bn; } else { bx = 0; by = 0; bz = 1; }

    var vx = new Float64Array(n), vy = new Float64Array(n), vz = new Float64Array(n);
    for (k = 1; k < n; k++) {
      var d2 = t[i0 + k] - t[i0 + k - 1]; if (d2 > brk) d2 = 0;
      var f = G * d2 / 2;
      vx[k] = vx[k - 1] + (cwx[k] + cwx[k - 1] - 2 * bx) * f;
      vy[k] = vy[k - 1] + (cwy[k] + cwy[k - 1] - 2 * by) * f;
      vz[k] = vz[k - 1] + (cwz[k] + cwz[k - 1] - 2 * bz) * f;
    }

    // corrections: zero velocity wherever the sensor is still, and (vertical only) at the top of each flight
    VEL.contacts = findContacts(i0, wz, n); VEL.flights = flightsFrom(VEL.contacts); VEL.win = [i0, i1];
    var vs = A.filter(function (q) { return q.label === 'Vertical'; })[0];
    if (vs) { vs.data.fill(NaN); for (k = 0; k < n; k++) vs.data[i0 + k] = wz[k]; }
    var vf = A.filter(function (q) { return q.label === 'Vertical 10 Hz'; })[0];
    if (vf) { vf.data.fill(NaN); for (k = 0; k < n; k++) vf.data[i0 + k] = findContacts.af[k]; }
    VEL.level10 = findContacts.TH;
    var fl = barMode ? [] : VEL.flights, level = VEL.level && fl.length > 0;
    var T = t[i1] - t[i0], ha = still.slice(), va = still.slice(), BA = null;
    var resid = null, rvs = [], tang = 0, stopD = stopNow(), stopBest = null;
    if (barMode) {
      BA = barAnchors(n, wz, bn && bz > 0.5 ? bz : 1, mgs, stillK, m, vz, gxs, gys, gzs, i0);
      if (VEL.rest && BA.anchors.indexOf(W1 - i0) < 0) BA.anchors.push(W1 - i0);
      barCorrect(vx, BA); barCorrect(vy, BA); barCorrect(vz, BA);
      still = BA.anchors;
    } else {
      if (VEL.rest) { ha.push(n - 1); va.push(n - 1); }
      if (level) fl.forEach(function (j) { va.push(Math.round((j.i0 + j.i1 + 1) / 2) - i0); });
      // How far the sum is off where it must read zero: the largest horizontal speed built up from
      // one still moment to the next, before pinned() takes it out. It is the page's own measure of
      // how much to trust the horizontal speeds of this window.
      var hs = ha.slice().sort(function (a, b) { return a - b; });
      for (k = 1; k < hs.length; k++) rvs.push(Math.sqrt(Math.pow(vx[hs[k]] - vx[hs[k - 1]], 2) + Math.pow(vy[hs[k]] - vy[hs[k - 1]], 2)));
      if (window.__oldSum) { pinned(vx, ha.slice()); pinned(vy, ha.slice()); }
      else { pinnedShaped(vx, ha.slice(), EN); pinnedShaped(vy, ha.slice(), EN); }
      pinned(vz, va);
      /* Lower-back running: speed along the body's own forward direction.
         The sum above keeps a compass direction from the gyroscope alone, and that direction
         swings in the same hard seconds in which "up" tips: on the sprints of 2026-12-17 the
         runner's forward axis, as the gyroscope saw it, ended 25 to 55 degrees away from the
         direction of the first steps although the run was straight. The braking was then taken off in
         a direction other than the one the speed had been built in, so the speed stayed too high
         through the slowdown (step lengths of 2.4 m after a top of 2.0 m) and several m/s were
         left at the closing still moment.
         Here the forward axis is fixed in the sensor: the direction of travel over the first
         1.5 s of the run, turned into the sensor's frame and averaged. Where that axis points at
         each moment (horizontal part, averaged over 0.6 s so the swing of the pelvis within a
         stride drops out) is the direction of travel, whatever the gyroscope's compass has done,
         and the acceleration along it is summed into the speed along the path. It needs no
         straight line: on a bend it is still the speed along the path. The sideways part is not
         summed. Done per stretch between two still moments (and after the last one), where the
         first sum reaches 2 m/s; other stretches keep the first sum. */
      if (dual && AN.mode === 'steps' && AN.place === 'trunk' && !window.__oldSum && !window.__noAlong) {
        var hs2 = hs.concat([n - 1]), wsm = Math.max(1, Math.round(0.3 * DS.fs));
        for (var sp = 0; sp + 1 < hs2.length; sp++) {
          var sa = hs2[sp], sb = hs2[sp + 1], closed = sp + 2 < hs2.length, L = sb - sa + 1, q0 = -1;
          if (L < DS.fs) continue;
          for (k = sa; k <= sb; k++) if (vx[k] * vx[k] + vy[k] * vy[k] > 4) { q0 = k; break; }
          var q1 = Math.min(sb, q0 + Math.round(1.5 * DS.fs));
          if (q0 < 0 || q1 - q0 < 0.5 * DS.fs) continue;
          var Fx = 0, Fy = 0, b0 = 0, b1 = 0, b2 = 0;
          for (k = q0; k <= q1; k++) { Fx += vx[k]; Fy += vy[k]; }
          var Fn = Math.sqrt(Fx * Fx + Fy * Fy); if (!(Fn > 0)) continue; Fx /= Fn; Fy /= Fn;
          for (k = q0; k <= q1; k++) {
            var cw = SQW[k], cx = SQX[k], cy = SQY[k], cz = SQZ[k];
            b0 += (1 - 2 * (cy * cy + cz * cz)) * Fx + 2 * (cx * cy + cw * cz) * Fy;
            b1 += 2 * (cx * cy - cw * cz) * Fx + (1 - 2 * (cx * cx + cz * cz)) * Fy;
            b2 += 2 * (cx * cz + cw * cy) * Fx + 2 * (cy * cz - cw * cx) * Fy;
          }
          var bn2 = Math.sqrt(b0 * b0 + b1 * b1 + b2 * b2); if (!(bn2 > 0)) continue; b0 /= bn2; b1 /= bn2; b2 /= bn2;
          var HX = new Float64Array(L + 1), HY = new Float64Array(L + 1), vt = new Float64Array(L);
          for (k = 0; k < L; k++) {
            var c2w = SQW[sa + k], c2x = SQX[sa + k], c2y = SQY[sa + k], c2z = SQZ[sa + k];
            HX[k + 1] = HX[k] + (1 - 2 * (c2y * c2y + c2z * c2z)) * b0 + 2 * (c2x * c2y - c2w * c2z) * b1 + 2 * (c2x * c2z + c2w * c2y) * b2;
            HY[k + 1] = HY[k] + 2 * (c2x * c2y + c2w * c2z) * b0 + (1 - 2 * (c2x * c2x + c2z * c2z)) * b1 + 2 * (c2y * c2z - c2w * c2x) * b2;
          }
          var pat = 0;
          for (k = 0; k < L; k++) {
            var lo2 = Math.max(0, k - wsm), hi2 = Math.min(L, k + wsm + 1), hx = HX[hi2] - HX[lo2], hy = HY[hi2] - HY[lo2], hn = Math.sqrt(hx * hx + hy * hy);
            var at = hn > 0 ? ((cwx[sa + k] - bx) * hx + (cwy[sa + k] - by) * hy) / hn * G : 0;
            if (k > 0) { var d4 = t[i0 + sa + k] - t[i0 + sa + k - 1]; if (d4 > brk) d4 = 0; vt[k] = vt[k - 1] + (at + pat) * d4 / 2; }
            pat = at;
          }
          if (closed) { rvs[sp] = Math.abs(vt[L - 1]); pinnedShaped(vt, [0, L - 1], EN.subarray(sa, sb + 1)); }
          // distance of this stretch as summed, and the shape of the correction a measured distance would use
          var dsum = 0, hsum = 0, eA = EN[sa], eB = EN[sb] - EN[sa];
          for (k = 1; k < L; k++) {
            var d5 = t[i0 + sa + k] - t[i0 + sa + k - 1]; if (d5 > brk) d5 = 0;
            var s5 = eB > 0 ? (EN[sa + k] - eA) / eB : k / (L - 1);
            dsum += (vt[k] + vt[k - 1]) / 2 * d5; hsum += s5 * (1 - s5) * d5;
          }
          if (!stopBest || dsum > stopBest.sum) stopBest = { sum: dsum, h: hsum, closed: closed, vt: vt, sa: sa, L: L, eA: eA, eB: eB, Fx: Fx, Fy: Fy };
          for (k = 0; k < L; k++) { vx[sa + k] = vt[k] * Fx; vy[sa + k] = vt[k] * Fy; }
          tang++;
        }
      }
      /* Distance to the stop (2026-12-19). One sensor on the trunk has no moment of known speed
         inside a run, so the speed in mid-run is uncertain by 1 to 3 m/s (docs/validation.md).
         When the distance from the start to the place where the runner stands still again is
         typed, the longest stretch is made to cover exactly that distance. The speed is already
         zero at both ends; the form of the correction is described below. Not applied when
         the stretch does not end in a still moment, or when the typed distance is more than 40%
         away from the sum (a typing error or the wrong stretch). */
      /* Time at a mark (2026-12-20): the time from the first movement to a marked distance.
         It fixes the distance covered up to that moment, a second point on the curve. With it
         the correction gets a second term (see below).
         Not applied when the mark is not reached inside the stretch, when the two cannot be
         told apart (mark too close to the start or the stop), or when the change would exceed
         40% of the fastest speed. */
      var stopInfo = null, markD = markNow();
      if ((stopD || markD) && stopBest) {
        var sb5 = stopBest, L5 = sb5.L, v5 = sb5.vt;
        stopInfo = { given: stopD, mark: markD, sum: sb5.sum, used: false, why: '' };
        var k0m = 0, vmax5 = 0;
        for (k = 0; k < L5; k++) { if (v5[k] > vmax5) vmax5 = v5[k]; }
        for (k = 0; k < L5; k++) { if (v5[k] > 2) break; if (v5[k] < 0.5) k0m = k; }
        var kM = -1, A1 = 0, H1 = 0, H2 = 0, Am = 0, H1m = 0, H2m = 0, tM0 = t[i0 + sb5.sa + k0m];
        var S5 = new Float64Array(L5);
        for (k = 0; k < L5; k++) S5[k] = sb5.eB > 0 ? (EN[sb5.sa + k] - sb5.eA) / sb5.eB : k / (L5 - 1);
        for (k = 1; k < L5; k++) {
          var d7 = t[i0 + sb5.sa + k] - t[i0 + sb5.sa + k - 1]; if (d7 > brk) d7 = 0;
          var g1 = S5[k] * (1 - S5[k]), g2 = g1 * (1 - 2 * S5[k]);
          A1 += (v5[k] + v5[k - 1]) / 2 * d7; H1 += g1 * d7; H2 += g2 * d7;
          if (markD && kM < 0 && k > k0m) { Am += (v5[k] + v5[k - 1]) / 2 * d7; H1m += g1 * d7; H2m += g2 * d7; if (t[i0 + sb5.sa + k] - tM0 >= markD.t) kM = k; }
        }
        /* Form of the correction (changed 2026-12-20). One measurement: the speed is multiplied
           by one factor, a = measured / summed. A tilt error that follows the trunk lean leaks
           gravity in proportion to the acceleration, which is a scale on the speed; a scale also
           leaves the speed at zero where it is zero. On the simulation this leaves 0.01 m/s per
           step (the parabola used for one day left 0.17 m/s: its shape was wrong). Two
           measurements: the factor and c x s(1 - s)(1 - 2s) together (s = share of the stretch's
           rotation energy); that term adds speed in the first half and takes it away in the
           second, or the reverse, so metres can move between the two parts of the run. (A plain
           parabola cannot be told from the factor when the mark is near the middle.) */
        var a5 = 1, c5 = 0;
        if (markD) stopInfo.markSum = kM < 0 ? null : Am;
        if (!sb5.closed) stopInfo.why = 'open';
        else if (markD && kM < 0) stopInfo.why = 'late';
        else if (!(A1 > 0) || (markD && !(Am > 0.02 * A1))) stopInfo.why = markD ? 'close' : 'far';
        else if (stopD && markD) {
          var det5 = A1 * H2m - H2 * Am;
          if (Math.abs(det5) < 0.002 * A1 * H1) stopInfo.why = 'close';
          else { a5 = (stopD * H2m - H2 * markD.d) / det5; c5 = (A1 * markD.d - Am * stopD) / det5; }
        } else if (stopD) a5 = stopD / A1;
        else a5 = markD.d / Am;
        if (!stopInfo.why) {
          if (!(a5 > 0.6 && a5 < 1.67) || Math.abs(c5) * 0.0962 > 0.4 * vmax5) stopInfo.why = 'far';
          else {
            for (k = 0; k < L5; k++) {
              var v6 = a5 * v5[k] + c5 * S5[k] * (1 - S5[k]) * (1 - 2 * S5[k]);
              vx[sb5.sa + k] = v6 * sb5.Fx; vy[sb5.sa + k] = v6 * sb5.Fy;
            }
            stopInfo.used = true; stopInfo.scale = a5; stopInfo.add = c5 * 0.0962;
          }
        }
      } else if (stopD || markD) stopInfo = { given: stopD, mark: markD, sum: null, used: false, why: 'none' };
      rvs.forEach(function (rv) { if (resid == null || rv > resid) resid = rv; });
    }
    // where horizontal velocity is held at zero (sample numbers of the recording, in order): the
    // trial length starts from one of them, and the notes say where the anchoring stops
    var hAnch = (barMode ? [] : ha).map(function (k2) { return i0 + k2; }).sort(function (a, b) { return a - b; });
    VEL.anchors = hAnch;

    var px = new Float64Array(n), py = new Float64Array(n), pz = new Float64Array(n);
    for (k = 1; k < n; k++) {
      var d3 = t[i0 + k] - t[i0 + k - 1]; if (d3 > brk) d3 = 0;
      px[k] = px[k - 1] + (vx[k] + vx[k - 1]) * d3 / 2; py[k] = py[k - 1] + (vy[k] + vy[k - 1]) * d3 / 2; pz[k] = pz[k - 1] + (vz[k] + vz[k - 1]) * d3 / 2;
    }
    if (level) pinned(pz, fl.map(function (j) { return Math.min(n - 1, j.i1 + 1 - i0); }));
    // outside the pinned span the vertical values are unanchored, so they are not shown
    var k0 = 0, k1 = n - 1;
    if (level && va.length >= 2) { k0 = va[0]; k1 = va[va.length - 1]; }
    // Lifting: only the window is shown, with its displacement counted from A
    var s0 = W0 - i0, s1 = W1 - i0, nw = s1 - s0 + 1, p0 = barMode ? pz[s0] : 0;
    if (barMode) { k0 = s0; k1 = s1; }

    var info = { atRest: atRest, clipped: clipped, dur: T, rest: VEL.rest, level: level, flights: fl.length, still: still.length,
      takeoff: fl.map(function (j) { return vz[j.i0 - i0]; }),
      peakUp: 0, peakDown: 0, peakH: 0, endUp: vz[k1], endH: 0, dUp: -Infinity, dDown: Infinity, dH: 0, dEndUp: pz[k1] - p0, dEndH: 0,
      aFirst: hAnch.length ? hAnch[0] : null, aLast: hAnch.length ? hAnch[hAnch.length - 1] : null,
      closure: TC ? { spans: TC.spans, tilt: TC.tilt, soft: TC.soft } : null, resid: resid, along: tang, stop: typeof stopInfo === 'undefined' ? null : stopInfo };
    // Forward and Side: horizontal axes fixed for the whole window. "Motion" turns them so that
    // Forward is the direction along which the sensor moves most; "Sensor" keeps the direction
    // the sensor's X axis pointed at the start of the window.
    var phi = 0;
    if (VEL.axes !== 'sensor') {
      var cxx = 0, cyy = 0, cxy = 0, sx0 = 0, sy0 = 0;
      for (k = 0; k < n; k++) { cxx += vx[k] * vx[k]; cyy += vy[k] * vy[k]; cxy += vx[k] * vy[k]; sx0 += vx[k]; sy0 += vy[k]; }
      phi = 0.5 * Math.atan2(2 * cxy, cxx - cyy);
      if (sx0 * Math.cos(phi) + sy0 * Math.sin(phi) < 0) phi += Math.PI;
    }
    var cph = Math.cos(phi), sph = Math.sin(phi);
    var sub = function (arr, off) { var o = new Float64Array(nw), q3; for (q3 = 0; q3 < nw; q3++) o[q3] = arr[s0 + q3] - (off || 0); return o; };
    var P3 = { i0: W0, n: nw, vf: new Float64Array(nw), vs: new Float64Array(nw), vu: sub(vz), pf: new Float64Array(nw), ps: new Float64Array(nw), pu: sub(pz, p0) };
    var hx0 = cph * px[s0] + sph * py[s0], hy0 = -sph * px[s0] + cph * py[s0];
    for (k = s0; k <= s1; k++) {
      P3.vf[k - s0] = cph * vx[k] + sph * vy[k]; P3.vs[k - s0] = -sph * vx[k] + cph * vy[k];
      P3.pf[k - s0] = cph * px[k] + sph * py[k] - hx0; P3.ps[k - s0] = -sph * px[k] + cph * py[k] - hy0;
      fwV[i0 + k] = P3.vf[k - s0]; sdV[i0 + k] = P3.vs[k - s0]; fwD[i0 + k] = P3.pf[k - s0]; sdD[i0 + k] = P3.ps[k - s0];
    }
    VEL.p3 = P3;
    for (k = s0; k <= s1; k++) {
      var h = Math.sqrt(vx[k] * vx[k] + vy[k] * vy[k]), ph = Math.sqrt(P3.pf[k - s0] * P3.pf[k - s0] + P3.ps[k - s0] * P3.ps[k - s0]);
      hz[i0 + k] = h; dhz[i0 + k] = ph;
      if (h > info.peakH) info.peakH = h; if (ph > info.dH) info.dH = ph;
      if (k === s1) { info.endH = h; info.dEndH = ph; }
      if (k < k0 || k > k1) continue;
      up[i0 + k] = vz[k]; dup[i0 + k] = pz[k] - p0;
      if (vz[k] > info.peakUp) info.peakUp = vz[k]; if (vz[k] < info.peakDown) info.peakDown = vz[k];
      if (pz[k] - p0 > info.dUp) info.dUp = pz[k] - p0; if (pz[k] - p0 < info.dDown) info.dDown = pz[k] - p0;
    }
    // lower-back running: Benson's published rule replaces the free-fall contacts when it can run
    VEL.method = 'fall';
    if (!barMode && AN.mode === 'steps' && AN.place === 'trunk' && AN.method === 'benson') {
      var bc = bensonContacts(i0, n, ax, ay, az, ub, { w: QW, x: QX, y: QY, z: QZ }, vx, vy, still.length > 0 || VEL.rest);
      if (bc && bc.filter(function (c) { return c.to != null; }).length >= 2) { VEL.contacts = bc; VEL.flights = flightsFrom(bc); VEL.method = 'benson'; }
    }
    // Lee's rule, on the unfiltered fore-aft acceleration along the direction the Benson port finds. Kept for
    // validation only: no control sets AN.method to 'lee', only the test hook of a debug build does (see leeContacts)
    if (!barMode && AN.mode === 'steps' && AN.place === 'trunk' && AN.method === 'lee') {
      var lc = leeContacts(i0, n, ax, ay, az, ub, { w: QW, x: QX, y: QY, z: QZ }, vx, vy, still.length > 0 || VEL.rest);
      if (lc && lc.filter(function (c) { return c.to != null; }).length >= 2) { VEL.contacts = lc; VEL.flights = flightsFrom(lc); VEL.method = 'lee'; }
    }
    if (!barMode && AN.mode === 'steps' && AN.place === 'trunk' && AN.method === 'cal' && VEL.contacts) {
      var cc = calibrated(VEL.contacts);
      if (cc) { VEL.contacts = cc; VEL.flights = flightsFrom(cc); VEL.method = 'cal'; }
    }
    VEL.info = info;
    // Lifting: the whole-recording sums, with the window's bounds in their indices (barReps reports
    // the lifts whose rise starts inside the window; their descent may begin before A), and the
    // window's own slice for the leg press. In the other modes the window is the whole.
    var inW = function (k2) { return k2 >= s0 && k2 <= s1; };
    VEL.bar = { i0: i0, n: n, w0: s0, w1: s1, vz: vz, pz: pz, wx: wx, wy: wy, wz: wz, gv: bn ? [bx, by, bz] : [0, 0, 1], bz: bn && bz > 0.5 ? bz : 1, falls: BA ? BA.falls : [], anchors: BA ? BA.anchors : [] };
    VEL.barWin = { i0: W0, n: nw, w0: 0, w1: nw - 1, vz: sub(vz), pz: sub(pz, p0), wx: sub(wx), wy: sub(wy), wz: sub(wz), gv: VEL.bar.gv, bz: VEL.bar.bz,
      falls: BA ? BA.falls.filter(function (f) { return f.e >= s0 && f.s <= s1; }).map(function (f) { return { s: Math.max(f.s, s0) - s0, e: Math.min(f.e, s1) - s0 }; }) : [],
      anchors: BA ? BA.anchors.filter(inW).map(function (k2) { return k2 - s0; }) : [] };
  }
  /* ---------- tilt closure between still moments (running and jumps, not lifting) ----------
     While the body runs or bounds, the orientation kept from the gyroscope drifts: at the next
     still moment, where the accelerometer shows gravity again, "up" was found 4 to 19 degrees off
     in the maintainer's runs and bounds (10 degrees after a 10 s sprint with its slowdown). One
     degree of tilt leaks 0.17 m/s2 of gravity into the horizontal acceleration, so on that sprint
     the summed horizontal velocity read 16 m/s at the final still moment instead of 0, and the
     straight-line correction of that error (pinned) left a peak of 11.6 m/s.
     At every still block the mean ground-frame acceleration must point straight up; the small
     rotation that would bring it there is that block's tilt error (two numbers: the turn about the
     two horizontal axes; a turn about the vertical cannot be seen without a compass). Between two
     still blocks the error is taken to build up in proportion to the rotation energy passed
     (the sum of the squared rotation rate), not to time, because it builds while the body moves
     hard and not while it stands; each acceleration sample is turned back by the error
     interpolated that way. Before the first still block and after the last one the nearest
     block's error is kept: there is nothing to close against, so a run that does not end in a
     still moment is not corrected after its start.
     With "End at rest" on, the last quarter second of the window counts as a still block too when
     its total acceleration averages within 0.15 g of 1 g.
     Evidence (docs/validation.md, "Tilt closure"): on sim-sprint.txt, a simulated sprint with known
     speed whose gyroscope drifts by the measured amount, peak speed read 38% low without it and
     13% low with it, distance 41% and 13% low. On the real sprints there is no reference: the
     peaks went from 11.6, 11.2 and 15.2 m/s to 9.3, 9.2 and 9.8 m/s. Speed in the middle of a real
     run has not been checked against a measured one. window.__noClosure switches it off (tests). */

  function tiltClosure(wx, wy, wz, n, i0, stillK, m, mgs, gx, gy, gz) {
    var B = stillK.map(function (k0) { return { k: k0, c: k0 + (m >> 1) }; }), k, q, soft = false;
    if (VEL.rest && n > 2 * m && !(B.length && B[B.length - 1].k + m > n - m)) {
      var e0 = n - m, sm = 0; for (q = e0; q < n; q++) sm += mgs[q]; sm /= m;
      if (Math.abs(sm - 1) < 0.15) { B.push({ k: e0, c: n - 1 }); soft = true; }
    }
    if (!B.length) return null;
    B.forEach(function (b) {
      var sx = 0, sy = 0, sz = 0;
      for (q = b.k; q < b.k + m; q++) { sx += wx[q]; sy += wy[q]; sz += wz[q]; }
      var gh = Math.sqrt(sx * sx + sy * sy), phi = Math.atan2(gh, sz);
      // rotation vector (radians) that turns the measured gravity onto the vertical: about (g x up)
      b.ex = gh > 0 ? sy / gh * phi : 0; b.ey = gh > 0 ? -sx / gh * phi : 0;
    });
    var E = new Float64Array(n), tiltMax = 0;
    for (k = 1; k < n; k++) { var w2 = gx[i0 + k] * gx[i0 + k] + gy[i0 + k] * gy[i0 + k] + gz[i0 + k] * gz[i0 + k]; E[k] = E[k - 1] + (w2 === w2 ? w2 : 0); }
    for (k = 1; k < B.length; k++) { var de = Math.sqrt(Math.pow(B[k].ex - B[k - 1].ex, 2) + Math.pow(B[k].ey - B[k - 1].ey, 2)) * 180 / Math.PI; if (de > tiltMax) tiltMax = de; }
    var ox = new Float64Array(n), oy = new Float64Array(n), oz = new Float64Array(n), j = 0, last = B.length - 1;
    for (k = 0; k < n; k++) {
      while (j < last && k >= B[j + 1].c) j++;
      var ex, ey;
      if (k <= B[0].c) { ex = B[0].ex; ey = B[0].ey; }
      else if (j >= last) { ex = B[last].ex; ey = B[last].ey; }
      else {
        var den = E[B[j + 1].c] - E[B[j].c], f = den > 0 ? (E[k] - E[B[j].c]) / den : (k - B[j].c) / (B[j + 1].c - B[j].c);
        ex = B[j].ex + (B[j + 1].ex - B[j].ex) * f; ey = B[j].ey + (B[j + 1].ey - B[j].ey) * f;
      }
      var th = Math.sqrt(ex * ex + ey * ey), a1 = wx[k], a2 = wy[k], a3 = wz[k];
      if (th < 1e-9) { ox[k] = a1; oy[k] = a2; oz[k] = a3; continue; }
      var ux = ex / th, uy = ey / th, c = Math.cos(th), s = Math.sin(th), d = (ux * a1 + uy * a2) * (1 - c);
      ox[k] = a1 * c + uy * a3 * s + ux * d;
      oy[k] = a2 * c - ux * a3 * s + uy * d;
      oz[k] = a3 * c + (ux * a2 - uy * a1) * s;
    }
    return { x: ox, y: oy, z: oz, spans: last, tilt: tiltMax, soft: soft };
  }
  /* ---------- lifting: sensor on a plate (lever arm) ----------
     A sensor stuck on a plate sits at a distance r from the bar axis. When the plate spins
     (rotation rate w and its change al, both in the sensor's frame), the sensor feels, on top of
     what a sensor on the axis would,  al x r + w x (w x r),  and its velocity differs from the
     bar's by w x r. The page measures r from a stretch of plate spin with the bar at rest (spin
     the plate by hand before the set): there the reading is gravity, which turns in the sensor's
     frame as the plate turns, plus those two terms, which do not turn (r is fixed in the sensor).
     Least squares over the stretch for gravity (3 unknowns, in the frame of the first sample,
     through the gyroscope-only orientation of recOrient) and r in the plane across the spin axis
     (2 unknowns; the part of r along the axis cannot be seen from a spin about that axis, and is
     zero for a sensor on a plate's face).
     Spin stretches: rotation rate (5 Hz smoothed) above 120 deg/s for at least 0.4 s, at least 300 deg
     in all, about a steady axis (mean unit vector longer than 0.9). A stretch counts only if the fit
     leaves less than 0.08 g of residual, which is the case when the bar was at rest; stretches are
     combined weighted by 1 / residual^2. The correction is applied to every sample of the window
     when r is at least 2 cm and known to better than a third of itself.
     Rates are smoothed at 25 Hz (zero phase) before taking al by central differences.
     Validated on sim-snatch-plate.txt: see docs/validation.md. */
