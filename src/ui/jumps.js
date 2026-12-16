  /* Jump detection from the total acceleration: flights, contacts between flights, height and
   the reactive strength index. */

  function detectJumps(s, t, i0, i1) {
    var LV = 1.0, BUMP = 2.0, DIP = 0.7, MINF = 0.08, MAXF = 1.5, n = i1 - i0 + 1, low = new Uint8Array(n), raw = new Uint8Array(n), i, j, k;
    for (i = 0; i < n; i++) { raw[i] = s[i0 + i] < LV ? 1 : 0; low[i] = raw[i]; }
    i = 0;
    while (i < n) {
      if (raw[i]) { i++; continue; }
      j = i; var mx = 0;
      while (j < n && !raw[j]) { if (s[i0 + j] > mx) mx = s[i0 + j]; j++; }
      if (j < n && i > 0 && t[i0 + j] - t[i0 + i] < 0.05 && mx < BUMP) for (k = i; k < j; k++) low[k] = 1;
      i = j;
    }
    var runs = [], st = -1;
    for (i = 0; i <= n; i++) {
      var on = i < n && low[i];
      if (on && st < 0) st = i;
      else if (!on && st >= 0) {
        var mn = Infinity; for (k = st; k < i; k++) if (s[i0 + k] < mn) mn = s[i0 + k];
        var dur = t[i0 + Math.min(i, n - 1)] - t[i0 + st];
        var hole = false; for (k = st + 1; k <= Math.min(i, n - 1); k++) if (t[i0 + k] - t[i0 + k - 1] > 1.5 / DS.fs) hole = true;
        if (dur >= MINF) runs.push({ a: i0 + st, b: i0 + i - 1, ok: st > 0 && i < n && dur <= MAXF && mn < DIP && !hole });
        st = -1;
      }
    }
    var jumps = [];
    runs.forEach(function (r, q) {
      if (!r.ok) return;
      var tf = t[r.b + 1] - t[r.a];
      var jmp = { i0: r.a, i1: r.b, flight: tf, height: 9.81 * tf * tf / 8, contact: null, rsi: null };
      var prev = runs[q - 1];
      if (prev && prev.ok) { var tc = t[r.a] - t[prev.b + 1]; if (tc > 0 && tc <= 1.5) { jmp.contact = tc; jmp.rsi = jmp.height / tc; } }
      jumps.push(jmp);
    });
    return jumps;
  }
