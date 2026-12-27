  /* Small helpers: DOM access, formatting of numbers and times, binary search, low-pass filters,
   peak picking, a 5 x 5 solver, toasts and notices. */

  var $ = function (id) { return document.getElementById(id); };

  var FONT = '500 12px "Barlow Semi Condensed", "Arial Narrow", "Roboto Condensed", system-ui, sans-serif';

  var FONT_FLAG = '600 12px "Barlow Semi Condensed", "Arial Narrow", "Roboto Condensed", system-ui, sans-serif';

  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }

  function lowerBound(t, x) { var lo = 0, hi = t.length; while (lo < hi) { var m = (lo + hi) >> 1; if (t[m] < x) lo = m + 1; else hi = m; } return lo; }

  function niceStep(raw) { var p = Math.pow(10, Math.floor(Math.log10(raw))), f = raw / p; return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10) * p; }

  function minus(s) { return s.replace('-', '−'); }

  function fmtVal(v, unit) {
    if (v !== v) return '–';
    var d = unit === 'g' ? 3 : unit === '°/s' ? 1 : unit === '°' ? 2 : unit === 'µT' ? 1 : unit === 'm/s' || unit === 'm' ? 2 : 3;
    return minus(v.toFixed(d));
  }

  function fmtMs(sec) { var ms = sec * 1000; return (ms >= 10 || Math.abs(ms - Math.round(ms)) < 0.05 ? String(Math.round(ms)) : ms.toFixed(1)) + ' ms'; }

  function fmtRate(fs) { return (Math.abs(fs - Math.round(fs)) < 0.05 ? String(Math.round(fs)) : fs.toFixed(1)) + ' Hz'; }

  function stats(arr) {
    var n = arr.length; if (!n) return null;
    var sum = 0, mn = Infinity, mx = -Infinity, i;
    for (i = 0; i < n; i++) { sum += arr[i]; if (arr[i] < mn) mn = arr[i]; if (arr[i] > mx) mx = arr[i]; }
    var m = sum / n, v = 0; for (i = 0; i < n; i++) v += (arr[i] - m) * (arr[i] - m);
    return { n: n, mean: m, min: mn, max: mx, sd: n > 1 ? Math.sqrt(v / (n - 1)) : 0 };
  }

  function stat(v, unit, label) { return '<div class="stat"><div class="v">' + v + (unit ? '<small>' + unit + '</small>' : '') + '</div><div class="l">' + label + '</div></div>'; }

  function ms(x) { return Math.round(x * 1000); }

  function toast(msg, ms) { var el = $('toast'); el.textContent = msg; el.style.transform = ''; el.style.opacity = ''; el.classList.add('on'); clearTimeout(toast.t); toast.t = setTimeout(function () { el.classList.remove('on'); }, ms || 1800); }

  // the brief banner that confirms a save
  function saved(what) { toast('Saved: ' + what, 2600); }

  // the kilograms of the set to come (Today) and of the analysis are one number in two fields
  function loadFill(v) { $('dayLoad').value = v; $('barLoad').value = v; }

  /* Zero-phase 2nd-order Butterworth low-pass (run forward, then backward). */
  function lowpass(x, fc, fs) {
    var n = x.length, K = Math.tan(Math.PI * Math.min(fc, fs * 0.45) / fs), nm = 1 / (1 + Math.SQRT2 * K + K * K);
    var b0 = K * K * nm, b1 = 2 * b0, b2 = b0, a1 = 2 * (K * K - 1) * nm, a2 = (1 - Math.SQRT2 * K + K * K) * nm;
    var y = new Float64Array(n), pass, i, v, o, z1, z2;
    var src = x;
    for (pass = 0; pass < 2; pass++) {
      var first = pass ? src[n - 1] : src[0];
      z1 = first * (1 - b0); z2 = first * (b2 - a2);
      for (i = 0; i < n; i++) {
        var idx = pass ? n - 1 - i : i;
        v = src[idx]; if (v !== v) v = 0;
        o = b0 * v + z1; z1 = b1 * v - a1 * o + z2; z2 = b2 * v - a2 * o;
        y[idx] = o;
      }
      src = y;
    }
    return y;
  }
  /* Step peaks are found on a 10 Hz low-pass of vertical acceleration. The level TH sits
     0.5 g above the flight floor (the low stretches between contacts).
     Touchdown: the foot of the steep rise in the raw signal, where it leaves TH (kept
     unfiltered, because the edge is sharp; small bumps before landing are skipped).
     Toe-off: the raw signal's fall through TH; the low-pass only decides which fall it is,
     so the ripple after push-off cannot be mistaken for it. Both are interpolated
     between samples. */

  /* Zero-phase 4th-order Butterworth low-pass (two second-order sections, forward then backward). */
  function lowpass4(x, fc, fs) {
    var n = x.length, y = Float64Array.from(x), K = Math.tan(Math.PI * Math.min(fc, fs * 0.45) / fs), pass, sec, i;
    for (i = 0; i < n; i++) if (y[i] !== y[i]) y[i] = 0;
    for (pass = 0; pass < 2; pass++) {
      for (sec = 0; sec < 2; sec++) {
        var Q = sec ? 1.3065630 : 0.5411961, nm = 1 / (1 + K / Q + K * K);
        var b0 = K * K * nm, b1 = 2 * b0, b2 = b0, a1 = 2 * (K * K - 1) * nm, a2 = (1 - K / Q + K * K) * nm;
        var first = pass ? y[n - 1] : y[0], z1 = first * (1 - b0), z2 = first * (b2 - a2);
        for (i = 0; i < n; i++) {
          var idx = pass ? n - 1 - i : i, v = y[idx], o = b0 * v + z1;
          z1 = b1 * v - a1 * o + z2; z2 = b2 * v - a2 * o; y[idx] = o;
        }
      }
    }
    return y;
  }

  function peaksApart(x, dist, minH) {
    var c = [], i, keep = [];
    for (i = 1; i < x.length - 1; i++) if (x[i] > x[i - 1] && x[i] >= x[i + 1] && (minH == null || x[i] >= minH)) c.push(i);
    c.sort(function (a, b) { return x[b] - x[a]; });
    c.forEach(function (p) { for (var q = 0; q < keep.length; q++) if (Math.abs(keep[q] - p) < dist) return; keep.push(p); });
    return keep.sort(function (a, b) { return a - b; });
  }
  /* The algorithm itself, ported from the open MATLAB adaptation in Kiernan et al.'s REID package of
     the code published with Benson, Clermont, Watari, Exley and Ferber, Sensors 19 (2019) 1483.
     ap: fore-aft acceleration, forwards positive; vt: vertical; both low-passed at 10 Hz.
     P: peaks of the vertical signal, one per step. Between two such peaks, touchdown is the
     braking peak (most backward fore-aft acceleration), and the toe-off of the step before
     is an earlier braking-side peak or, failing that, the peak of fore-aft jerk. */

  function solve5(N, b) { var inv = inv5(N); if (!inv) return null; var x = [0, 0, 0, 0, 0], i, j; for (i = 0; i < 5; i++) for (j = 0; j < 5; j++) x[i] += inv[i][j] * b[j]; return x; }

  // inverse of a 5 x 5 matrix by Gauss-Jordan with partial pivoting; null when singular
  function inv5(N) {
    var n = 5, M = [], i, j, k;
    for (i = 0; i < n; i++) { M.push(N[i].slice()); for (j = 0; j < n; j++) M[i].push(i === j ? 1 : 0); }
    for (i = 0; i < n; i++) {
      var p = i; for (k = i + 1; k < n; k++) if (Math.abs(M[k][i]) > Math.abs(M[p][i])) p = k;
      if (Math.abs(M[p][i]) < 1e-12) return null;
      var tmp = M[i]; M[i] = M[p]; M[p] = tmp;
      var d = M[i][i]; for (j = 0; j < 2 * n; j++) M[i][j] /= d;
      for (k = 0; k < n; k++) if (k !== i) { var f = M[k][i]; if (f) for (j = 0; j < 2 * n; j++) M[k][j] -= f * M[i][j]; }
    }
    return M.map(function (r) { return r.slice(n); });
  }

  function shortName(n) {
    var m = /^(.*?)\s*\(((?:[0-9A-F]{2}:){5}[0-9A-F]{2})\)$/i.exec(n);
    return m ? m[1] + ' (…' + m[2].slice(-5) + ')' : n;
  }

  function notice(msg) { var n = $('notice'); n.textContent = msg || ''; n.hidden = !msg; }

  function nowMs() { return performance.timeOrigin + performance.now(); }

  function p2(n) { return (n < 10 ? '0' : '') + n; }

  function fmtClock(ms) { var d = new Date(ms); return p2(d.getHours()) + ':' + p2(d.getMinutes()); }

  function localMs(ms, naive) { return naive ? ms + new Date(ms).getTimezoneOffset() * 60000 : ms; }

  function better(a, b, lower) { return lower ? a < b : a > b; }
