  /* Orientation of the sensor: the Mahony filter, still-moment gravity, the vertical axis and the
   ground-frame acceleration that every analysis starts from. */

  function recOrient(barMode) {
    var key = barMode ? 'b' : 'r';
    DS._ori = DS._ori || {};
    if (DS._ori[key]) return DS._ori[key];
    var N = DS.N, t = DS.t, fs = DS.fs, D = Math.PI / 180, brk = 1.5 / fs;
    var A = grp('Acceleration').series, W = grp('Angular velocity').series;
    var ax = A[0].data, ay = A[1].data, az = A[2].data, gx = W[0].data, gy = W[1].data, gz = W[2].data;
    var m = Math.max(3, Math.round((barMode ? 0.3 : 0.25) * fs)), mask = new Uint8Array(N), k, q, any = false;
    var blocks = [], B1 = [], B2 = [], B3 = [], Q1 = [], Q2 = [], Q3 = [], hm = m >> 1;
    for (k = 0; k + m <= N; k += m) {
      var s1 = 0, s2 = 0, gr = 0, g1 = 0, g2 = 0, g3 = 0, h1 = 0, h2 = 0, h3 = 0;
      for (q = k; q < k + m; q++) { var mg = Math.sqrt(ax[q] * ax[q] + ay[q] * ay[q] + az[q] * az[q]); s1 += mg; s2 += mg * mg; gr += gx[q] * gx[q] + gy[q] * gy[q] + gz[q] * gz[q]; g1 += gx[q]; g2 += gy[q]; g3 += gz[q];
        var sg = q < k + hm ? 1 / hm : -1 / (m - hm); h1 += ax[q] * sg; h2 += ay[q] * sg; h3 += az[q] * sg; }
      s1 /= m; s2 = Math.sqrt(Math.max(0, s2 / m - s1 * s1)); gr /= m;
      var gsd = Math.sqrt(Math.max(0, gr - (g1 * g1 + g2 * g2 + g3 * g3) / (m * m))); gr = Math.sqrt(gr);
      var quiet = barMode ? (s2 < 0.02 && gsd < 3) : (s2 < 0.03 && gr < 25);
      if (quiet && Math.abs(s1 - 1) < 0.08 && t[k + m - 1] - t[k] < (m + 2) / fs) {
        any = true; blocks.push(k); for (q = k; q < k + m; q++) mask[q] = 1;
        // The gyroscope's own offset is read only where gravity keeps pointing the same way in the
        // sensor: a bar rolling slowly, or a body swaying, also gives a steady total of 1 g.
        if (gsd < 3 && Math.max(Math.abs(h1), Math.abs(h2), Math.abs(h3)) < 0.004) { B1.push(g1 / m); B2.push(g2 / m); B3.push(g3 / m); }
        // a block that hardly turns (under 2 °/s on every axis) also vouches for the offset; a plate rolling faster is left out
        if (gsd < 3 && Math.max(Math.abs(g1), Math.abs(g2), Math.abs(g3)) < 2 * m) { Q1.push(g1 / m); Q2.push(g2 / m); Q3.push(g3 / m); }
      }
    }
    var med = function (a) { a.sort(function (x, y) { return x - y; }); var c = a.length >> 1; return a.length % 2 ? a[c] : (a[c - 1] + a[c]) / 2; };
    // Candidate offsets, tried in this order and kept only if the still blocks' gravity, turned back
    // to the first sample, agrees better (by over 0.05°) than with the earlier ones: the median over
    // blocks where gravity stays fixed (two blocks at least: one block can be a plate turning
    // slowly, and this sensor's noise lets a block pass that test by chance), the median over
    // blocks turning under 2 °/s, and no offset at all. An offset of 1.6 °/s read from one such
    // block once turned "up" by 38° over a 30 s squat set.
    var cands = [], gbs = null, gbq = null;
    if (B1.length >= 2) { gbs = [med(B1), med(B2), med(B3)]; if (Math.max(Math.abs(gbs[0]), Math.abs(gbs[1]), Math.abs(gbs[2])) <= 2) cands.push(gbs); }
    if (Q1.length >= 2) { gbq = [med(Q1), med(Q2), med(Q3)]; cands.push(gbq); }
    cands.push([0, 0, 0]);
    // gyroscope-only orientation with one offset: quaternion per sample, "up" at the first sample as
    // the mean of the still samples' gravity turned back there, and the mean angle (degrees) by
    // which the still blocks' gravity vectors, so turned back, differ from that mean
    function track(gb) {
      var PW = new Float64Array(N), PX = new Float64Array(N), PY = new Float64Array(N), PZ = new Float64Array(N);
      var pw = 1, px = 0, py = 0, pz = 0, u = [0, 0, 0], lim = any ? N : Math.min(N, Math.round(60 * fs)), V = [], bv = [0, 0, 0], bn = 0, bi = 0, k2;
      for (k2 = 0; k2 < N; k2++) {
        if (k2 > 0) {
          var dt = t[k2] - t[k2 - 1]; if (dt > brk) dt = 0;
          var o1 = ((gx[k2] + gx[k2 - 1]) / 2 - gb[0]) * D, o2 = ((gy[k2] + gy[k2 - 1]) / 2 - gb[1]) * D, o3 = ((gz[k2] + gz[k2 - 1]) / 2 - gb[2]) * D;
          var on = Math.sqrt(o1 * o1 + o2 * o2 + o3 * o3), h = on * dt;
          if (h > 1e-12 && h === h) {
            var sh = Math.sin(h / 2) / on, cw = Math.cos(h / 2), cx = o1 * sh, cy = o2 * sh, cz = o3 * sh;
            var tw = pw * cw - px * cx - py * cy - pz * cz, tx = pw * cx + px * cw + py * cz - pz * cy, ty = pw * cy - px * cz + py * cw + pz * cx, tz = pw * cz + px * cy - py * cx + pz * cw;
            var tn = Math.sqrt(tw * tw + tx * tx + ty * ty + tz * tz); pw = tw / tn; px = tx / tn; py = ty / tn; pz = tz / tn;
          }
        }
        PW[k2] = pw; PX[k2] = px; PY[k2] = py; PZ[k2] = pz;
        if (any ? !mask[k2] : k2 >= lim) continue;
        var b1 = ax[k2], b2 = ay[k2], b3 = az[k2]; if (b1 !== b1) continue;
        var r1 = (1 - 2 * (py * py + pz * pz)) * b1 + 2 * (px * py - pw * pz) * b2 + 2 * (px * pz + pw * py) * b3;
        var r2 = 2 * (px * py + pw * pz) * b1 + (1 - 2 * (px * px + pz * pz)) * b2 + 2 * (py * pz - pw * px) * b3;
        var r3 = 2 * (px * pz - pw * py) * b1 + 2 * (py * pz + pw * px) * b2 + (1 - 2 * (px * px + py * py)) * b3;
        u[0] += r1; u[1] += r2; u[2] += r3;
        if (any) {
          bv[0] += r1; bv[1] += r2; bv[2] += r3; bn++;
          if (bi < blocks.length && k2 === blocks[bi] + m - 1) { V.push(bv); bv = [0, 0, 0]; bn = 0; bi++; }
        }
      }
      var un = Math.sqrt(u[0] * u[0] + u[1] * u[1] + u[2] * u[2]) || 1, U = [u[0] / un, u[1] / un, u[2] / un], sp = 0;
      V.forEach(function (v) { var vn = Math.sqrt(v[0] * v[0] + v[1] * v[1] + v[2] * v[2]) || 1; sp += Math.acos(Math.max(-1, Math.min(1, (v[0] * U[0] + v[1] * U[1] + v[2] * U[2]) / vn))); });
      return { pw: PW, px: PX, py: PY, pz: PZ, up0: U, spread: V.length ? sp / V.length * 180 / Math.PI : 0, gb: gb };
    }
    var best = null;
    cands.forEach(function (c) { var r = track(c); if (!best || r.spread < best.spread - 0.05) best = r; });
    best.hasBias = Math.max(Math.abs(best.gb[0]), Math.abs(best.gb[1]), Math.abs(best.gb[2])) > 0; best.hasStill = any;
    best.cands = cands.map(function (c) { return c.map(function (x) { return Math.round(x * 100) / 100; }); });
    return (DS._ori[key] = best);
  }
