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
    // gravity as actually measured: the mean ground-frame acceleration over the still stretches
    var still = [], bx = 0, by = 0, bz = 0, bn = 0;
    stillK.forEach(function (k0) {
      still.push(k0 + (m >> 1));
      for (var q2 = k0; q2 < k0 + m; q2++) { bx += wx[q2]; by += wy[q2]; bz += wz[q2]; bn++; }
    });
    if (bn) { bx /= bn; by /= bn; bz /= bn; } else { bx = 0; by = 0; bz = 1; }

    var vx = new Float64Array(n), vy = new Float64Array(n), vz = new Float64Array(n);
    for (k = 1; k < n; k++) {
      var d2 = t[i0 + k] - t[i0 + k - 1]; if (d2 > brk) d2 = 0;
      var f = G * d2 / 2;
      vx[k] = vx[k - 1] + (wx[k] + wx[k - 1] - 2 * bx) * f;
      vy[k] = vy[k - 1] + (wy[k] + wy[k - 1] - 2 * by) * f;
      vz[k] = vz[k - 1] + (wz[k] + wz[k - 1] - 2 * bz) * f;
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
    if (barMode) {
      BA = barAnchors(n, wz, bn && bz > 0.5 ? bz : 1, mgs, stillK, m, vz, gxs, gys, gzs, i0);
      if (VEL.rest && BA.anchors.indexOf(W1 - i0) < 0) BA.anchors.push(W1 - i0);
      barCorrect(vx, BA); barCorrect(vy, BA); barCorrect(vz, BA);
      still = BA.anchors;
    } else {
      if (VEL.rest) { ha.push(n - 1); va.push(n - 1); }
      if (level) fl.forEach(function (j) { va.push(Math.round((j.i0 + j.i1 + 1) / 2) - i0); });
      pinned(vx, ha.slice()); pinned(vy, ha.slice()); pinned(vz, va);
    }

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
      peakUp: 0, peakDown: 0, peakH: 0, endUp: vz[k1], endH: 0, dUp: -Infinity, dDown: Infinity, dH: 0, dEndUp: pz[k1] - p0, dEndH: 0 };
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
