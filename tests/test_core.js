// Checks the file readers and the time-axis rebuild. Run with: node tests/test_core.js
const fs = require('fs'), path = require('path'), assert = require('assert');
const C = require('../src/core.js');

// 1) the sample recording parses to 1000 samples at 200 Hz with no dropouts
const b = fs.readFileSync(path.join(__dirname, '..', 'sample', 'sample-recording.wplay'));
const dev = C.parseFile(b.buffer.slice(b.byteOffset, b.byteOffset + b.length), 'sample-recording.wplay')[0];
const d = C.buildDataset(dev, 'sample-recording.wplay');
assert.strictEqual(d.N, 1000);
assert.strictEqual(d.fs, 200);
assert.strictEqual(d.gaps.length, 0);
assert.ok(Math.abs(d.dur - 4.995) < 1e-9);

// 2) a simulated stream with bursty arrival and a 1 s dropout is rebuilt correctly
function synth(rate, seconds, drop) {
  const out = [], batches = [];
  for (let i = 0; i < rate * seconds; i++) { const t = i / rate; if (!(t >= drop[0] && t < drop[1])) out.push(t); }
  for (let k = 0; k < out.length; k += 8) {
    const n = Math.min(8, out.length - k);
    batches.push({ ms: Math.round(1.8e12 + (out[k + n - 1] + 0.005 + Math.random() * 0.04) * 1000), n });
  }
  return { batches, N: out.length };
}
const s = synth(200, 20, [5, 6]);
const tl = C.buildTimeline(s.batches, s.N);
assert.strictEqual(tl.fs, 200);
assert.strictEqual(tl.gaps.length, 1);
assert.ok(Math.abs(tl.gaps[0].dur - 1) < 0.1, 'dropout length ' + tl.gaps[0].dur);

// 2b) a beep lands on the sample taken as it sounded, whatever the jitter of the arrivals (5-45 ms
// here; the smallest one stays in), also after a dropout
[3, 15].forEach(function (sec) {
  const at = C.beepTimes([1.8e12 + sec * 1000], s.batches, tl)[0].t;
  const i = sec < 5 ? sec * 200 : (sec - 1) * 200;
  assert.ok(Math.abs(at - tl.t[i]) < 0.015, 'beep at ' + sec + ' s is ' + (at - tl.t[i]) + ' s off');
});

// 2c) answers of the sensor bracket the delay of the link: samples 60-100 ms late, questions 10-30 ms
// on the way. The truth lies inside t ± pm and the error is smaller than from the arrivals alone
{
  const T0 = 1.8e12, rnd = (a, b) => a + Math.random() * (b - a), bs = [], sy = [];
  for (let k = 1; k <= 120; k++) bs.push({ ms: T0 + (k * 10 - 1) * 5 + rnd(60, 100), n: 10 });
  const T = C.buildTimeline(bs, 1200);
  for (let k = 0; k < 8; k++) { const q = 3000 + 200 * k; sy.push({ ms: T0 + q, i: Math.ceil((q + rnd(10, 30)) / 5) }); }
  const w = C.beepTimes([T0 + 3000], bs, T, sy)[0], wo = C.beepTimes([T0 + 3000], bs, T, [])[0];
  assert.ok(Math.abs(w.t - 3) <= w.pm + 1e-9 && w.pm < 0.055, 'bracket ' + JSON.stringify(w));
  assert.ok(Math.abs(w.t - 3) < Math.abs(wo.t - 3) && wo.pm === null, 'better than arrivals alone');
  // answers that contradict the arrivals are not used
  assert.strictEqual(C.beepTimes([T0 + 3000], bs, T, [{ ms: T0 + 3000, i: 500 }])[0].pm, null);
}

// 3) the app's text format round-trips
const txt = 'time\tDeviceName\tAccX(g)\tAccY(g)\tAccZ(g)\tAsX(°/s)\tAsY(°/s)\tAsZ(°/s)\tAngleX(°)\tAngleY(°)\tAngleZ(°)\r\n' +
  '2026-11-14T10:00:00.000\tS\t0\t0\t1\t0\t0\t0\t0\t0\t0\r\n2026-11-14T10:00:00.000\tS\t0\t0\t1\t0\t0\t0\t0\t0\t0\r\n';
const p = C.parseTxt(txt);
assert.strictEqual(p[0].data[0].length, 2);
assert.strictEqual(p[0].batches.length, 1);
assert.deepStrictEqual(p[0].beeps, []);
const marked = C.parseTxt(txt.split('\r\n').map((l, i) => !l ? l : l + (i === 0 ? '\tBeep\tSync' : i === 1 ? '\t2026-11-14T09:59:59.990\t' : '\t\t2026-11-14T09:59:59.995')).join('\r\n'))[0];
assert.deepStrictEqual(marked.beeps, [Date.UTC(2026, 10, 14, 9, 59, 59, 990)]);
assert.deepStrictEqual(marked.syncs, [{ ms: Date.UTC(2026, 10, 14, 9, 59, 59, 995), i: 1 }]);
assert.strictEqual(marked.data[0].length, 2, 'the Beep column does not disturb the samples');
// 4) the sets file: JSON with each set's recording as .txt text
const sets = JSON.stringify({ format: 'witmotion-trace-viewer sets', version: 1, who: 'Anna', date: '2026-11-14',
  sets: [{ id: 'a1', who: 'Anna', n: 1, when: 1, mode: 'bar', kind: 'Lift mean velocity', best: 0.7, mean: 0.6, count: 2, recording: txt }] });
assert.ok(C.isSetsText(sets) && !C.isSetsText(txt), 'sets file recognised');
const S = C.parseSets(sets);
assert.strictEqual(S.who, 'Anna');
assert.strictEqual(S.sets[0].dev.data[0].length, 2, 'recording inside the sets file');
assert.ok(!('recording' in S.sets[0]), 'recording text replaced by the device');
// the shipped page must parse: every script block of interface.html is a valid script, and the
// test hook is not in it (a --debug build must never be shipped)
const page = fs.readFileSync(path.join(__dirname, '..', 'interface.html'), 'utf8');
const scripts = page.split('<script>').slice(1).map(function (s) { return s.split('</script>')[0]; });
assert.ok(scripts.length >= 2, 'interface.html has its script blocks');
scripts.forEach(function (src) { new Function(src); });
assert.ok(!page.includes('window.__viewer'), 'interface.html is not a debug build');

console.log('core tests passed');
