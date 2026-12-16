  /* Leg press: force on the sled from its acceleration in a push-and-release. */

  function legPress(B, load, out) {
    var t = DS.t, i0 = B.i0, n = B.n, fs = DS.fs, G = 9.80665, k, q;
    // Frame: the sensor's orientation at the first sample, tracked with the gyroscope alone. The
    // usual tilt correction is left out here: it would lean the frame during a long push.
    var RO = recOrient(true), A3 = grp('Acceleration').series, gn = B.bz || 1, gu = RO.up0;
    var dx = new Float64Array(n), dy = new Float64Array(n), dz = new Float64Array(n);
    for (k = 0; k < n; k++) {
      var ii = i0 + k, pw = RO.pw[ii], px = RO.px[ii], py = RO.py[ii], pz = RO.pz[ii], b1 = A3[0].data[ii], b2 = A3[1].data[ii], b3 = A3[2].data[ii];
      if (b1 !== b1) { b1 = gu[0] * gn; b2 = gu[1] * gn; b3 = gu[2] * gn; }
      dx[k] = ((1 - 2 * (py * py + pz * pz)) * b1 + 2 * (px * py - pw * pz) * b2 + 2 * (px * pz + pw * py) * b3) / gn - gu[0];
      dy[k] = (2 * (px * py + pw * pz) * b1 + (1 - 2 * (px * px + pz * pz)) * b2 + 2 * (py * pz - pw * px) * b3) / gn - gu[1];
      dz[k] = (2 * (px * pz - pw * py) * b1 + 2 * (py * pz + pw * px) * b2 + (1 - 2 * (px * px + py * py)) * b3) / gn - gu[2];
    }
    dx = lowpass(dx, 20, fs); dy = lowpass(dy, 20, fs); dz = lowpass(dz, 20, fs);
    var C = [[0, 0, 0], [0, 0, 0], [0, 0, 0]], tr = 0, cnt = 0;
    for (k = 0; k < n; k++) {
      var m2 = dx[k] * dx[k] + dy[k] * dy[k] + dz[k] * dz[k]; if (m2 < 0.01) continue;
      var d = [dx[k], dy[k], dz[k]]; cnt++;
      for (var r = 0; r < 3; r++) for (var c2 = 0; c2 < 3; c2++) C[r][c2] += d[r] * d[c2];
    }
    out.lpss = { share: 0, incline: null, rot: 0, sin: 0 };
    if (cnt < 5) return out;
    tr = C[0][0] + C[1][1] + C[2][2];
    var u = [1, 0.7, 0.4];                                          // power iteration for the main axis
    for (q = 0; q < 60; q++) { var w2 = [0, 0, 0]; for (r = 0; r < 3; r++) w2[r] = C[r][0] * u[0] + C[r][1] * u[1] + C[r][2] * u[2]; var nn = Math.hypot(w2[0], w2[1], w2[2]) || 1; u = [w2[0] / nn, w2[1] / nn, w2[2] / nn]; }
    var lam = 0; for (r = 0; r < 3; r++) lam += u[r] * (C[r][0] * u[0] + C[r][1] * u[1] + C[r][2] * u[2]);
    var a = new Float64Array(n);
    for (k = 0; k < n; k++) a[k] = dx[k] * u[0] + dy[k] * u[1] + dz[k] * u[2];
    for (k = 0; k < n; k++) if (Math.abs(a[k]) > 0.1) { if (a[k] < 0) { for (q = 0; q < n; q++) a[q] = -a[q]; u = [-u[0], -u[1], -u[2]]; } break; }
    var sn = u[0] * gu[0] + u[1] * gu[1] + u[2] * gu[2];
    out.lpss = { share: lam / tr, sin: Math.max(0, sn), incline: Math.asin(Math.min(1, Math.abs(sn))) * 180 / Math.PI, rot: 0, axisA: a, i0: i0 };
    sn = Math.max(0, sn);
    var gx = grp('Angular velocity').series, from = 0, pre = 0, post = Math.round(0.06 * fs), wR = Math.max(1, Math.round(0.01 * fs));
    for (k = 1; k < n - 1; k++) {
      if (k < from || !(a[k] > 0.1 && a[k - 1] <= 0.1)) continue;
      var pk = k; while (pk + 1 < n && a[pk + 1] >= a[pk]) pk++;
      var on = k; while (on > 0 && a[on - 1] > 0.02 && a[on - 1] <= a[on]) on--;
      var rel = -1, lim = Math.min(n - 1, pk + Math.round(0.8 * fs));
      for (q = pk; q <= lim; q++) if (a[q] + sn <= 0.03) { rel = q; break; }
      if (rel < 0) for (q = pk; q <= lim; q++) if (a[q] <= 0) { rel = q; break; }
      if (rel < 0) { from = pk + 1; continue; }
      // the pad's return: the next sharp positive peak (the stops halting it), within 1.5 s
      var ret = -1, rlim = Math.min(n - 1, rel + Math.round(1.5 * fs)), pkA = a[pk];
      for (q = rel + 1; q <= rlim; q++) if (a[q] > Math.max(0.15, 0.4 * pkA) && a[q - 1] <= Math.max(0.15, 0.4 * pkA)) { ret = q; break; }
      var v = 0, xp = 0, vmax = 0, imp = 0, fpk = -Infinity, fsum = 0, rfd = 0, ppow = 0, rot = 0, prof = [];
      for (q = on; q <= rel; q++) {
        if (q > on) { var v0 = v; v += (a[q] + a[q - 1]) / 2 * G / fs; xp += (v + v0) / 2 / fs; }
        if (v > vmax) vmax = v;
        var f = a[q] + sn; fsum += f; if (f > fpk) fpk = f;
        if (q + wR <= rel) { var dr = (a[q + wR] - a[q]) * fs / wR; if (dr > rfd) rfd = dr; }
        if (f * v > ppow) ppow = f * v;
        var ii = i0 + q, gm = Math.sqrt(gx[0].data[ii] * gx[0].data[ii] + gx[1].data[ii] * gx[1].data[ii] + gx[2].data[ii] * gx[2].data[ii]); if (gm > rot) rot = gm;
      }
      for (q = Math.max(0, on - pre); q <= Math.min(n - 1, rel + post); q++) prof.push(a[q] + sn);
      var T = t[i0 + rel] - t[i0 + on], fmean = fsum / (rel - on + 1);
      if (pkA < 0.1 || T < 0.02) { from = rel + 1; continue; }
      var rep = { t0: t[i0 + on], tPk: t[i0 + pk], t1: t[i0 + rel], push: T, tpk: t[i0 + pk] - t[i0 + on], apk: pkA, fpk: fpk, fmean: fmean, v: v, vmax: vmax, rfd: rfd, rot: rot,
        air: ret >= 0 ? t[i0 + ret] - t[i0 + rel] : null, prof: prof, pre: pre / fs, imp: fmean * T, ppow: ppow };
      // from release the pad rises, stops and slides back past the release point to the stops:
      // xp + v·t − ½·g·sin·t² = 0 at t = air time
      if (rep.air != null && sn > 0.2) rep.vAir = (G * sn * rep.air * rep.air / 2 - xp) / rep.air;
      rep.xPush = xp;
      if (sn > 0.2) rep.travel = v * v / (2 * G * sn);
      if (load) { rep.Fpk = load * G * fpk; rep.Fmean = load * G * fmean; rep.Imp = load * G * rep.imp; rep.RFD = load * G * rfd; rep.Ppk = load * G * ppow; }
      rep.bands = [[rep.t0, rep.t1, 0.14]]; if (ret >= 0) rep.bands.push([rep.t1, t[i0 + ret], 0.05]);
      out.reps.push(rep); if (rot > out.lpss.rot) out.lpss.rot = rot;
      from = (ret >= 0 ? ret : rel) + Math.round(0.1 * fs);
    }
    return out;
  }
  /* ---------- time profile of one quantity for every rep, as an SVG ----------
     R: reps, each with an array r[key] sampled at DS.fs and r.pre (seconds of the array before
     the rep's own start, so the rep starts at 0 ms). Values are multiplied by scale; negative
     values are drawn as zero. One line per rep, numbered in the top right. */
