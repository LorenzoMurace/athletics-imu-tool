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
    var gb = [0, 0, 0], gbn = 0, B1 = [], B2 = [], B3 = [], hm = m >> 1;
    for (k = 0; k + m <= N; k += m) {
      var s1 = 0, s2 = 0, gr = 0, g1 = 0, g2 = 0, g3 = 0, h1 = 0, h2 = 0, h3 = 0;
      for (q = k; q < k + m; q++) { var mg = Math.sqrt(ax[q] * ax[q] + ay[q] * ay[q] + az[q] * az[q]); s1 += mg; s2 += mg * mg; gr += gx[q] * gx[q] + gy[q] * gy[q] + gz[q] * gz[q]; g1 += gx[q]; g2 += gy[q]; g3 += gz[q];
        var sg = q < k + hm ? 1 / hm : -1 / (m - hm); h1 += ax[q] * sg; h2 += ay[q] * sg; h3 += az[q] * sg; }
      s1 /= m; s2 = Math.sqrt(Math.max(0, s2 / m - s1 * s1)); gr /= m;
      var gsd = Math.sqrt(Math.max(0, gr - (g1 * g1 + g2 * g2 + g3 * g3) / (m * m))); gr = Math.sqrt(gr);
      var quiet = barMode ? (s2 < 0.02 && gsd < 3) : (s2 < 0.03 && gr < 25);
      if (quiet && Math.abs(s1 - 1) < 0.08 && t[k + m - 1] - t[k] < (m + 2) / fs) {
        any = true; for (q = k; q < k + m; q++) mask[q] = 1;
        // The gyroscope's own offset is read only where gravity keeps pointing the same way in the
        // sensor: a bar rolling slowly, or a body swaying, also gives a steady total of 1 g.
        if (gsd < 3 && Math.max(Math.abs(h1), Math.abs(h2), Math.abs(h3)) < 0.004) { B1.push(g1 / m); B2.push(g2 / m); B3.push(g3 / m); }
      }
    }
    if (B1.length) {
      var med = function (a) { a.sort(function (x, y) { return x - y; }); var c = a.length >> 1; return a.length % 2 ? a[c] : (a[c - 1] + a[c]) / 2; };
      gb = [med(B1), med(B2), med(B3)]; gbn = B1.length;
      if (Math.max(Math.abs(gb[0]), Math.abs(gb[1]), Math.abs(gb[2])) > 2) { gb = [0, 0, 0]; gbn = 0; }
    }
    var PW = new Float64Array(N), PX = new Float64Array(N), PY = new Float64Array(N), PZ = new Float64Array(N);
    var pw = 1, px = 0, py = 0, pz = 0, u = [0, 0, 0], lim = any ? N : Math.min(N, Math.round(60 * fs));
    for (k = 0; k < N; k++) {
      if (k > 0) {
        var dt = t[k] - t[k - 1]; if (dt > brk) dt = 0;
        var o1 = ((gx[k] + gx[k - 1]) / 2 - gb[0]) * D, o2 = ((gy[k] + gy[k - 1]) / 2 - gb[1]) * D, o3 = ((gz[k] + gz[k - 1]) / 2 - gb[2]) * D;
        var on = Math.sqrt(o1 * o1 + o2 * o2 + o3 * o3), h = on * dt;
        if (h > 1e-12 && h === h) {
          var sh = Math.sin(h / 2) / on, cw = Math.cos(h / 2), cx = o1 * sh, cy = o2 * sh, cz = o3 * sh;
          var tw = pw * cw - px * cx - py * cy - pz * cz, tx = pw * cx + px * cw + py * cz - pz * cy, ty = pw * cy - px * cz + py * cw + pz * cx, tz = pw * cz + px * cy - py * cx + pz * cw;
          var tn = Math.sqrt(tw * tw + tx * tx + ty * ty + tz * tz); pw = tw / tn; px = tx / tn; py = ty / tn; pz = tz / tn;
        }
      }
      PW[k] = pw; PX[k] = px; PY[k] = py; PZ[k] = pz;
      if (any ? !mask[k] : k >= lim) continue;
      var b1 = ax[k], b2 = ay[k], b3 = az[k]; if (b1 !== b1) continue;
      u[0] += (1 - 2 * (py * py + pz * pz)) * b1 + 2 * (px * py - pw * pz) * b2 + 2 * (px * pz + pw * py) * b3;
      u[1] += 2 * (px * py + pw * pz) * b1 + (1 - 2 * (px * px + pz * pz)) * b2 + 2 * (py * pz - pw * px) * b3;
      u[2] += 2 * (px * pz - pw * py) * b1 + 2 * (py * pz + pw * px) * b2 + (1 - 2 * (px * px + py * py)) * b3;
    }
    var un = Math.sqrt(u[0] * u[0] + u[1] * u[1] + u[2] * u[2]) || 1;
    return (DS._ori[key] = { pw: PW, px: PX, py: PY, pz: PZ, up0: [u[0] / un, u[1] / un, u[2] / un], gb: gb, hasBias: gbn > 0, hasStill: any });
  }
