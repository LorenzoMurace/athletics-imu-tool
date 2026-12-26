/* ---------- reading WitMotion files ---------- */

var KEEP = [
  { re: /^Acc([XYZ])\b/i, group: 'Acceleration', unit: 'g' },
  { re: /^As([XYZ])\b/i, group: 'Angular velocity', unit: '°/s' },
  { re: /^Angle([XYZ])\b/i, group: 'Angle', unit: '°' },
  { re: /^H([XYZ])\b/i, group: 'Magnetic field', unit: 'µT' },
  { re: /^Q([0-3])\b/i, group: 'Quaternion', unit: '' }
];

function parseStamp(s) {
  var m = /(\d{4})-(\d{1,2})-(\d{1,2})[T ](\d{1,2}):(\d{2}):(\d{2})(?:[.:,](\d{1,3}))?/.exec(s || '');
  if (m) {
    var ms = m[7] ? Number((m[7] + '00').slice(0, 3)) : 0;
    return Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6], ms);
  }
  var d = Date.parse(s);
  return isNaN(d) ? NaN : d;
}

/* The .txt export: one row per sample, tab separated, stamped with the time
   the Bluetooth packet arrived (so several rows share one stamp). */
function parseTxt(text) {
  var lines = text.split(/\r?\n/);
  while (lines.length && !lines[0].trim()) lines.shift();
  if (lines.length < 2) throw new Error('empty');
  var sep = lines[0].indexOf('\t') >= 0 ? '\t' : (lines[0].indexOf(';') >= 0 ? ';' : ',');
  var head = lines[0].replace(/^\uFEFF/, '').split(sep).map(function (h) { return h.trim(); });
  var iTime = -1, iDev = -1, iBeep = -1, iSync = -1, cols = [];
  head.forEach(function (h, i) {
    if (/^(time|chiptime)$/i.test(h) && iTime < 0) iTime = i;
    else if (/^devicename$/i.test(h)) iDev = i;
    else if (/^beep$/i.test(h)) iBeep = i;
    else if (/^sync$/i.test(h)) iSync = i;
    else {
      for (var k = 0; k < KEEP.length; k++) {
        var m = KEEP[k].re.exec(h);
        if (m) { cols.push({ i: i, group: KEEP[k].group, unit: KEEP[k].unit, label: m[1].toUpperCase() }); break; }
      }
    }
  });
  if (iTime < 0 || !cols.length) throw new Error('not-witmotion');

  var devices = {}, order = [];
  for (var r = 1; r < lines.length; r++) {
    var line = lines[r];
    if (!line) continue;
    var f = line.split(sep);
    if (f.length < head.length - 1) continue;
    var name = iDev >= 0 ? f[iDev] : 'Sensor';
    var d = devices[name];
    if (!d) {
      d = devices[name] = { name: name, batches: [], last: null, beeps: [], syncs: [], data: cols.map(function () { return []; }) };
      order.push(name);
    }
    var stamp = f[iTime];
    if (stamp === d.last) d.batches[d.batches.length - 1].n++;
    else { d.batches.push({ ms: parseStamp(stamp), n: 1 }); d.last = stamp; }
    if (iBeep >= 0 && f[iBeep]) { var bm = parseStamp(f[iBeep].trim()); if (bm === bm) d.beeps.push(bm); }
    if (iSync >= 0 && f[iSync]) { var sm = parseStamp(f[iSync].trim()); if (sm === sm) d.syncs.push({ ms: sm, i: d.data[0].length }); }
    for (var c = 0; c < cols.length; c++) {
      var v = f[cols[c].i];
      d.data[c].push(v === undefined || v === '' || v === 'null' ? NaN : Number(v));
    }
  }
  if (!order.length) throw new Error('empty');
  return order.map(function (name) {
    var d = devices[name];
    return { name: name, naiveTime: true, batches: d.batches, cols: cols, data: d.data, beeps: d.beeps, syncs: d.syncs };
  });
}

/* The .wplay file: the raw Bluetooth packets as the app received them.
   Layout: a text header line, then blocks of
   '$' + int64 arrival time (ms) + 1 type byte + uint32 length + payload + '$\r\n'.
   Payload holds 20-byte packets: 0x55 0x61 + nine int16 (acc, gyro, angle). */
function parseWplay(buf, fileName) {
  var u = new Uint8Array(buf), dv = new DataView(u.buffer, u.byteOffset, u.byteLength);
  var i = 0;
  while (i < u.length - 2 && !(u[i] === 0x24 && u[i + 1] === 0x0d && u[i + 2] === 0x0a)) i++;
  if (i >= u.length - 2) throw new Error('not-witmotion');
  i += 3;
  var batches = [], data = [[], [], [], [], [], [], [], [], []];
  var scale = [16, 16, 16, 2000, 2000, 2000, 180, 180, 180];
  while (i + 14 <= u.length && u[i] === 0x24) {
    var ms = dv.getUint32(i + 1, true) + dv.getUint32(i + 5, true) * 4294967296;
    var len = dv.getUint32(i + 10, true);
    var p = i + 14, end = Math.min(p + len, u.length), n = 0;
    while (p + 20 <= end) {
      if (u[p] === 0x55 && u[p + 1] === 0x61) {
        for (var k = 0; k < 9; k++) data[k].push(dv.getInt16(p + 2 + 2 * k, true) / 32768 * scale[k]);
        n++; p += 20;
      } else if (u[p] === 0x55 && u[p + 1] === 0x71) p += 20;
      else p++;
    }
    if (n) batches.push({ ms: ms, n: n });
    i = end + 3;
  }
  if (!batches.length) throw new Error('empty');
  var cols = [];
  [['Acceleration', 'g'], ['Angular velocity', '°/s'], ['Angle', '°']].forEach(function (g) {
    ['X', 'Y', 'Z'].forEach(function (l) { cols.push({ group: g[0], unit: g[1], label: l }); });
  });
  var name = (fileName || 'Sensor').replace(/\.wplay$/i, '').replace(/_+$/, '');
  var m = /^(.*?)_?((?:[0-9A-F]{2}_){5}[0-9A-F]{2})$/i.exec(name);
  if (m) name = m[1] + '(' + m[2].replace(/_/g, ':') + ')';
  return [{ name: name, naiveTime: false, batches: batches, cols: cols, data: data }];
}

/* The sets file: one athlete's sets of a day, written by the page as the day goes
   ("<Who>_<date>.sets.json"): JSON with the analysis of every set and its recording as the
   phone app's .txt text, so the day can be opened again with everything in it. */
function isSetsText(text) { return /^\s*\{/.test(text) && text.indexOf('"witmotion-trace-viewer sets"') > 0; }
function parseSets(text) {
  var o = JSON.parse(text);
  if (o.format !== 'witmotion-trace-viewer sets' || !Array.isArray(o.sets)) throw new Error('not a sets file');
  o.sets.forEach(function (s) { s.dev = s.recording ? parseTxt(s.recording)[0] : null; delete s.recording; });
  return o;
}

function parseFile(buf, fileName) {
  var u = new Uint8Array(buf);
  var headTxt = '';
  for (var i = 0; i < Math.min(5, u.length); i++) headTxt += String.fromCharCode(u[i]);
  if (headTxt === 'ADDR:' || /\.wplay$/i.test(fileName || '')) return parseWplay(buf, fileName);
  var text = new TextDecoder('utf-8').decode(u);
  return parseTxt(text);
}

/* ---------- rebuilding the time axis ---------- */

function median(a) {
  var s = a.slice().sort(function (x, y) { return x - y; });
  var h = s.length >> 1;
  return s.length % 2 ? s[h] : (s[h - 1] + s[h]) / 2;
}

/* Samples leave the sensor at a steady rate but arrive in bursts, so the
   stamps in the file are arrival times of whole bursts. We estimate the
   rate, space samples evenly, and open a gap only where the stream really
   stopped (arrival time runs persistently ahead of the sample count). */
function buildTimeline(batches, N) {
  var B = batches.length, a = [], e = [], c = 0, k;
  for (k = 0; k < B; k++) { a.push(batches[k].ms / 1000); c += batches[k].n; e.push(c); }
  var span = a[B - 1] - a[0];
  var out = { t: new Float64Array(N), fs: 200, measured: NaN, assumed: false, gaps: [] };

  if (B < 3 || !(span > 0) || a.some(isNaN)) {
    out.assumed = true;
    for (k = 0; k < N; k++) out.t[k] = k / out.fs;
    return out;
  }

  var slopes = [], j = 0;
  for (k = 0; k < B; k++) {
    while (j < B - 1 && a[j] - a[k] < 1) j++;
    if (a[j] - a[k] >= 1) slopes.push((e[j] - e[k]) / (a[j] - a[k]));
  }
  var est = slopes.length >= 5 ? median(slopes) : (e[B - 1] - e[0]) / span;
  var std = [0.1, 0.2, 0.5, 1, 2, 5, 10, 20, 50, 100, 200, 400, 500, 800, 1000];
  var nom = std.reduce(function (b, s) { return Math.abs(s - est) < Math.abs(b - est) ? s : b; }, std[0]);
  var isNom = Math.abs(est - nom) / nom < 0.05;
  var fs = isNom ? nom : est;

  // dropouts: lag = how far arrival time has run ahead of the sample count
  var gaps = [], L = 0, total = 0;
  function step(Lin, q) {
    var need = batches[q].n / fs;
    return Math.max(0, Lin + (a[q] - a[q - 1]) - need - 0.02 * need);
  }
  var TH = Math.max(0.25, 3 / fs);
  for (k = 1; k < B; k++) {
    L = step(L, k);
    if (L > TH) {
      var minL = L, Lf = L;
      for (var q = k + 1; q < B && a[q] - a[k] < 0.5 + TH; q++) { Lf = step(Lf, q); if (Lf < minL) minL = Lf; }
      if (minL > TH * 0.8) {
        var dur = Math.round(minL * fs) / fs;
        gaps.push({ index: e[k - 1], dur: dur });
        total += dur; L -= minL;
      }
    }
  }

  var measured = (e[B - 1] - e[0]) / (span - total);
  if (span - total >= 30 && Math.abs(measured - fs) / fs < 0.05) fs = measured;

  var off = 0, g = 0;
  for (k = 0; k < N; k++) {
    while (g < gaps.length && gaps[g].index === k) { off += gaps[g].dur; gaps[g].t0 = (k - 1) / fs + off - gaps[g].dur; gaps[g].t1 = k / fs + off; g++; }
    out.t[k] = k / fs + off;
  }
  out.fs = fs; out.measured = measured; out.gaps = gaps;
  return out;
}

/* Where the beeps of a recording fall on the rebuilt time axis, as { t, pm }. A beep is stamped with
   the clock that stamps the arrivals; the offset between that clock and the time axis is bounded
   from both sides, within a second or so of the beep:
   - from above by the arrivals: no sample arrives before it is taken, so the smallest
     (arrival - sample time) is an upper bound, free of the jitter of single arrivals;
   - from below by the syncs { ms, i }: a question sent to the sensor at ms, whose answer came just
     ahead of sample i, so sample i was taken after ms.
   With both, the middle is used and pm is half the bracket. Without syncs, or when they
   contradict the arrivals, the upper bound is used and pm is null. */
function beepTimes(beeps, batches, tl, syncs) {
  if (!beeps || !beeps.length || tl.assumed) return [];
  return beeps.map(function (ms) {
    var s = ms / 1000, e = 0, hi = Infinity, near = Infinity, nearLag = 0, lo = -Infinity, k;
    for (k = 0; k < batches.length; k++) {
      e += batches[k].n;
      var a = batches[k].ms / 1000, lag = a - tl.t[e - 1], d = Math.abs(a - s);
      if (d <= 1.5 && lag < hi) hi = lag;
      if (d < near) { near = d; nearLag = lag; }
    }
    if (hi === Infinity) hi = nearLag;
    (syncs || []).forEach(function (q) {
      if (q.i < tl.t.length && Math.abs(q.ms / 1000 - s) <= 1.7) lo = Math.max(lo, q.ms / 1000 - tl.t[q.i]);
    });
    // a bracket a few ms the wrong way round is rounding; more means the answers cannot be trusted
    if (lo > -Infinity && lo - hi <= 0.005) return { t: s - (lo + hi) / 2, pm: Math.max(0.0025, (hi - lo) / 2) };
    return { t: s - hi, pm: null };
  }).filter(function (b) { return b.t >= 0 && b.t <= tl.t[tl.t.length - 1]; }).sort(function (a, b) { return a.t - b.t; });
}

/* ---------- a device's rows -> plottable dataset ---------- */

function buildDataset(dev, fileName) {
  var N = dev.data[0].length;
  var tl = buildTimeline(dev.batches, N), bt = beepTimes(dev.beeps, dev.batches, tl, dev.syncs);
  var groups = [], byName = {};
  dev.cols.forEach(function (col, ci) {
    var arr = Float32Array.from(dev.data[ci]);
    var any = false;
    for (var i = 0; i < N; i++) if (arr[i] === arr[i]) { any = true; break; }
    if (!any) return;
    var g = byName[col.group];
    if (!g) { g = byName[col.group] = { name: col.group, unit: col.unit, series: [] }; groups.push(g); }
    g.series.push({ label: col.label, data: arr, on: true });
  });
  groups.forEach(function (g) {
    if ((g.name === 'Acceleration' || g.name === 'Angular velocity') && g.series.length === 3) {
      var m = new Float32Array(N), s = g.series;
      for (var i = 0; i < N; i++) m[i] = Math.sqrt(s[0].data[i] * s[0].data[i] + s[1].data[i] * s[1].data[i] + s[2].data[i] * s[2].data[i]);
      g.series.push({ label: 'Total', data: m, on: true });
    }
  });
  return {
    file: fileName, device: dev.name, naiveTime: dev.naiveTime,
    startMs: dev.batches[0].ms, N: N, t: tl.t, fs: tl.fs, measured: tl.measured,
    assumed: tl.assumed, gaps: tl.gaps, beeps: bt.map(function (b) { return b.t; }), beepPm: bt.map(function (b) { return b.pm; }), dur: N ? tl.t[N - 1] : 0, groups: groups
  };
}

if (typeof module !== 'undefined') module.exports = { parseFile: parseFile, parseTxt: parseTxt, parseWplay: parseWplay, parseSets: parseSets, isSetsText: isSetsText, buildTimeline: buildTimeline, beepTimes: beepTimes, buildDataset: buildDataset };
