  /* Wiring: event listeners, observers, restoring the stored state and loading the sample.
   Everything that runs at load time is here, in order. */
  attachMini();
  $('open').addEventListener('click', function () { $('file').click(); });

  $('file').addEventListener('change', function (ev) { handleFile(ev.target.files[0]); ev.target.value = ''; });

  Array.prototype.forEach.call(document.querySelectorAll('[data-mode]'), function (b) {
    b.addEventListener('click', function () {
      var was = AN.mode; AN.mode = b.getAttribute('data-mode');
      /* A bar load is not a sled load: the kilograms do not follow from lifting to running, nor a sled
         load (kilograms with a trial length) into lifting. Kilograms typed alone, for the set to come,
         stay when a lift is chosen. */
      if (was !== 'steps' && AN.mode === 'steps' || was === 'steps' && AN.mode !== 'steps' && trialNow()) loadFill('');
      Array.prototype.forEach.call(document.querySelectorAll('[data-mode]'), function (q) { q.setAttribute('aria-pressed', q === b ? 'true' : 'false'); });
      changed();
    });
  });

  Array.prototype.forEach.call(document.querySelectorAll('[data-place]'), function (b) {
    b.addEventListener('click', function () {
      AN.place = b.getAttribute('data-place'); AN.thr = null;
      Array.prototype.forEach.call(document.querySelectorAll('[data-place]'), function (q) { q.setAttribute('aria-pressed', q === b ? 'true' : 'false'); });
      changed();
    });
  });

  Array.prototype.forEach.call(document.querySelectorAll('[data-method]'), function (b) {
    b.addEventListener('click', function () {
      AN.method = b.getAttribute('data-method');
      Array.prototype.forEach.call(document.querySelectorAll('[data-method]'), function (q) { q.setAttribute('aria-pressed', q === b ? 'true' : 'false'); });
      changed();
    });
  });
  /* Contact level: '0.5 g' = floor + 0.5 g clamped 0.2–0.8 (default, validated); −/+ = floor + margin
     in 0.05 g steps (manual); 'Flight p95' = 95th percentile of the flights, last 30 ms before
     touchdown excluded (tested worse on the dataset: −14.1 ms, IQR 45.1, 41% within 20 ms). */
  $('lvlDown').addEventListener('click', function () { lvlStep(-0.05); });

  $('lvlUp').addEventListener('click', function () { lvlStep(0.05); });

  $('lvlFixed').addEventListener('click', function () { AN.thMode = 'fixed'; AN.thMargin = 0.5; changed(); lvlShow(); });

  $('lvlFlight').addEventListener('click', function () { AN.thMode = 'auto'; changed(); lvlShow(); });

  $('lvlEach').addEventListener('click', function () { AN.thMode = 'flight'; changed(); lvlShow(); });

  $('thrDown').addEventListener('click', function () {
    if (AN.mode === 'bar') AN.depth = Math.max(0.05, Math.round((depthNow() - 0.05) * 20) / 20);
    else AN.thr = Math.max(1.05, Math.round((AN.thr - 0.25) * 20) / 20);
    changed();
  });

  $('thrUp').addEventListener('click', function () {
    if (AN.mode === 'bar') AN.depth = Math.min(1.5, Math.round((depthNow() + 0.05) * 20) / 20);
    else AN.thr = Math.round((AN.thr + 0.25) * 20) / 20;
    changed();
  });

  $('thrAuto').addEventListener('click', function () { if (AN.mode === 'bar') AN.depth = null; else AN.thr = null; changed(); });

  Array.prototype.forEach.call(document.querySelectorAll('[data-lift]'), function (b) {
    b.addEventListener('click', function () {
      AN.lift = b.getAttribute('data-lift');
      Array.prototype.forEach.call(document.querySelectorAll('[data-lift]'), function (q) { q.setAttribute('aria-pressed', q === b ? 'true' : 'false'); });
      if (DS) changed();
    });
  });

  $('share').addEventListener('click', share);
  $('barLoad').addEventListener('input', function () { if (DS) changed(); });

  $('nudgeL').addEventListener('click', function () { nudge(-1); });

  $('nudgeR').addEventListener('click', function () { nudge(1); });

  $('clear').addEventListener('click', function () { marks = { A: null, B: null }; active = null; changed(); });

  $('zoomIn').addEventListener('click', function () { zoom(0.5); });

  $('zoomOut').addEventListener('click', function () { zoom(2); });

  $('fitAll').addEventListener('click', function () { setView(0, full()); });

  $('fitAB').addEventListener('click', function () {
    if (marks.A == null || marks.B == null) return;
    var a = DS.t[marks.A], b = DS.t[marks.B], lo = Math.min(a, b), hi = Math.max(a, b), pad = Math.max((hi - lo) * 0.3, 4 / DS.fs);
    setView(lo - pad, hi - lo + 2 * pad);
  });

  document.addEventListener('keydown', function (ev) {
    if (ev.target && /^(INPUT|TEXTAREA|SELECT)$/.test(ev.target.tagName)) return;
    if (ev.key === 'ArrowLeft') { nudge(-1); ev.preventDefault(); }
    else if (ev.key === 'ArrowRight') { nudge(1); ev.preventDefault(); }
  });

  document.addEventListener('dragover', function (ev) { ev.preventDefault(); document.body.classList.add('drop'); });

  document.addEventListener('dragleave', function () { document.body.classList.remove('drop'); });

  document.addEventListener('drop', function (ev) { ev.preventDefault(); document.body.classList.remove('drop'); if (ev.dataTransfer && ev.dataTransfer.files[0]) handleFile(ev.dataTransfer.files[0]); });

  if (window.matchMedia) {
    var mq = window.matchMedia('(prefers-color-scheme: dark)');
    if (mq.addEventListener) mq.addEventListener('change', retheme); else if (mq.addListener) mq.addListener(retheme);
  }

  new MutationObserver(retheme).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme', 'class', 'style'] });

  if (window.ResizeObserver) new ResizeObserver(function () { if (DS) { resizeAll(); draw(); } }).observe($('panels'));
  window.addEventListener('resize', function () { if (DS) { resizeAll(); draw(); } });

  if (document.fonts && document.fonts.ready) document.fonts.ready.then(function () { draw(); });

  $('connect').addEventListener('click', connect);
  $('liveDisc').addEventListener('click', function () { LIVE.byUser = true; if (LIVE.port) { closeSerial(); return; } try { LIVE.device.gatt.disconnect(); } catch (e) { onGone(); } });

  /* USB route: WitMotion's dongle shows up as a serial port (115200 baud) and passes on the
     same packets the sensor sends over Bluetooth. */
  $('connectUsb').addEventListener('click', connectSerial);
  $('connectUsb').hidden = !navigator.serial;
  if (navigator.serial && navigator.serial.addEventListener) navigator.serial.addEventListener('disconnect', function (ev) { if (LIVE.port && (ev.target === LIVE.port || ev.port === LIVE.port)) { LIVE.port = null; LIVE.reader = null; onGone(); } });

  $('recBtn').addEventListener('click', function () { if (LIVE.rec) recStop(); else recStart(); });

  // on the touch itself, not on the lift of the finger; a click without a pointer is the keyboard
  $('beepBtn').addEventListener('pointerdown', function (ev) { if (ev.button === 0) beepNow(); });
  $('beepBtn').addEventListener('click', function (ev) { if (ev.detail === 0) beepNow(); });

  $('dayAdd').addEventListener('click', function () { dayAddSet(false); });

  $('daySaveAll').addEventListener('click', daySaveAll);
  $('dayClear').addEventListener('click', dayClear);
  $('whoName').addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); var nm = $('whoName').value.trim(); if (nm && rosterAdd(nm)) { toast(nm + ' added to the list.'); renderDay(); } $('whoName').blur(); } });

  $('whoName').addEventListener('input', function () { var nm = $('whoName').value.trim(); if (nm && DAY.loads[nm] && !$('dayLoad').value) $('dayLoad').value = DAY.loads[nm]; renderDay(); });

  // the load typed for the next set is the load of the analysis, and the other way round
  $('dayLoad').addEventListener('input', function () { $('barLoad').value = $('dayLoad').value; if (DS) changed(); });

  $('barLoad').addEventListener('input', function () { $('dayLoad').value = $('barLoad').value; });

  // the trial length typed for the next sprint is the trial length of the analysis, and the other way round
  $('dayTrial').addEventListener('input', function () { $('trialLen').value = $('dayTrial').value; if (DS) changed(); });

  $('stopLen').addEventListener('input', function () { if (DS) changed(); });
  $('markLen').addEventListener('input', function () { if (DS) changed(); });
  $('markTime').addEventListener('input', function () { if (DS) changed(); });
  $('trialLen').addEventListener('input', function () { $('dayTrial').value = $('trialLen').value; if (DS) changed(); });

  // the banner goes away by itself, or with a swipe to the side or downwards
  (function () {
    var el = $('toast'), from = null, dx = 0, dy = 0;
    var put = function () { el.style.transform = from ? 'translate(calc(-50% + ' + dx + 'px), ' + Math.max(0, dy) + 'px)' : ''; el.style.opacity = from ? String(Math.max(0.2, 1 - Math.max(Math.abs(dx), dy) / 120)) : ''; };
    el.addEventListener('pointerdown', function (ev) { from = [ev.clientX, ev.clientY]; dx = dy = 0; try { el.setPointerCapture(ev.pointerId); } catch (e) {} });
    el.addEventListener('pointermove', function (ev) { if (!from) return; dx = ev.clientX - from[0]; dy = ev.clientY - from[1]; put(); });
    var end = function () { if (!from) return; var gone = Math.abs(dx) > 40 || dy > 24; from = null; if (gone) { clearTimeout(toast.t); el.classList.remove('on'); setTimeout(put, 250); } else put(); };
    el.addEventListener('pointerup', end); el.addEventListener('pointercancel', end);
  })();

  dayRestore(); rosterRestore(); curveRestore();
  $('saveBtn').addEventListener('click', saveRec);
  $('shareFileBtn').addEventListener('click', shareRec);
  $('dirBtn').addEventListener('click', pickDir);
  if (dirSupported()) dirStore('readonly').then(function (v) { if (v && v.handle) setDir(v.handle, v.parent); });

  document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'visible' && LIVE.on) wake(); });

  readTheme();

  (function start() {
    var bin = atob(SAMPLE_B64), u = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
    loadBuffer(u.buffer, SAMPLE_NAME, true);
  })();

  window.__viewer = { saved: saved, dayText: dayText, dayCsv: dayCsv, daySets: daySetsText, roster: function () { return ROSTER.slice(); }, rosterClear: function () { ROSTER = []; dirStore('readwrite', null, 'roster'); renderDay(); }, dayClear: function () { DAY = { date: '', sets: [], loads: {} }; dirStore('readwrite', null, 'day'); renderDay(); }, series: function (g, s) { var x = grp(g); return x && x.series[s] ? Array.prototype.slice.call(x.series[s].data) : null; }, time: function () { return DS ? Array.prototype.slice.call(DS.t) : null; }, trace: function () { var f = findContacts; return f.av ? { TH: f.TH, t0: DS.t[f.i0], fs: DS.fs, av: Array.prototype.slice.call(f.av), af: Array.prototype.slice.call(f.af) } : null; }, benson: function (th, minGap) { var L = bensonContacts.last; if (!L) return null; bensonContacts.minGap = minGap || 0; var a = L.args.slice(); a.push(th == null ? null : th); var c = bensonContacts.apply(null, a); var M = bensonContacts.last; return { contacts: c, info: bensonContacts.info, deg: M.deg, how: M.how, sgn: M.sgn, scores: M.scores, t0: DS.t[M.i0], ap: Array.prototype.slice.call(M.ap), vt: Array.prototype.slice.call(M.vt), h1: Array.prototype.slice.call(M.h1), h2: Array.prototype.slice.call(M.h2), P: M.P.slice(), res: M.res }; }, set: function (ta, tb) { marks.A = ta == null ? null : nearestIndex(ta); marks.B = tb == null ? null : nearestIndex(tb); active = null; changed(); }, state: function () { return { view: view, marks: marks, active: active, fs: DS && DS.fs, N: DS && DS.N, file: FILE, live: { on: LIVE.on, rec: LIVE.rec, rate: LIVE.rate, ring: LIVE.ring.length }, dur: DS && DS.dur, groups: DS && DS.groups.length, gaps: DS && DS.gaps.length, day: { date: DAY.date, who: $('whoName').value, sets: DAY.sets.map(function (s) { var c = dayCompare(s); return { who: s.who, n: s.n, kind: s.kind, unit: s.unit, load: s.load, trial: s.trial, trialTime: s.trialTime, sled: s.sled, method: s.method, values: s.values, summary: s.summary, count: s.count, best: s.best, mean: s.mean, dBest: c.dBest, dMean: c.dMean, dayBest: !c.beaten, file: s.file, saved: s.saved, extra: s.extra }; }) }, vel: VEL.info, ori: DS && DS._ori && (DS._ori.b || DS._ori.r) && { gb: (DS._ori.b || DS._ori.r).gb.map(function (x) { return Math.round(x * 100) / 100; }), spread: Math.round((DS._ori.b || DS._ori.r).spread * 100) / 100, cands: (DS._ori.b || DS._ori.r).cands }, barDbg: VEL.bar && { i0: VEL.bar.i0, n: VEL.bar.n, w0: VEL.bar.w0, w1: VEL.bar.w1, bz: VEL.bar.bz, anchors: VEL.bar.anchors.slice(), falls: VEL.bar.falls.slice(), vz: Array.prototype.slice.call(VEL.bar.vz), pz: Array.prototype.slice.call(VEL.bar.pz), wz: Array.prototype.slice.call(VEL.bar.wz), wx: Array.prototype.slice.call(VEL.bar.wx), wy: Array.prototype.slice.call(VEL.bar.wy) }, plate: VEL.plate && { dist: VEL.plate.dist, sd: VEL.plate.sd, r: VEL.plate.r, applied: VEL.plate.applied, used: VEL.plate.used, turns: VEL.plate.turns, secs: VEL.plate.secs, rms: VEL.plate.rms, segs: VEL.plate.segs }, method: VEL.method, benson: bensonContacts.info, contacts: VEL.contacts, an: AN.res && { thigh: AN.res.thigh, events: AN.res.events, ankle: AN.res.ankle, bar: AN.res.bar, rows: AN.res.rows, trial: AN.res.trial, nIn: AN.res.nIn, ctMean: AN.res.ctS ? AN.res.ctS.mean : null, summary: summaryText(), thr: AN.res.thr, events: AN.res.events.length, jumps: AN.res.jumps.map(function (j) { return [Math.round(j.flight*1000), j.contact == null ? null : Math.round(j.contact*1000)]; }), rate: AN.res.rate, iv: AN.res.iv } }; } }; bensonContacts.debug = true; leeContacts.debug = true; window.__viewer.beeps = function () { return { live: LIVE.beeps.slice(), t: DS.beeps, pm: DS.beepPm, syncs: LIVE.syncs.length }; }; window.__viewer.fakeTx = function (f) { LIVE.tx = f ? { writeValueWithoutResponse: f } : null; }; window.__viewer.ask = function (go) { if (go) askTest(); return { state: ASK.state, why: ASK.why, got: ASK.got }; }; window.__viewer.recText = function () { return recText(SHOWN); }; window.__viewer.liveFake = function (on) { LIVE.on = on; LIVE.name = 'WT-test'; LIVE.ring = []; LIVE.notes = []; LIVE.pend = new Uint8Array(0); updateLive(); liveMode(on); }; window.__viewer.ingest = function (a) { ingest(Uint8Array.from(a)); }; window.__viewer.rule = function (m) { AN.method = m; Array.prototype.forEach.call(document.querySelectorAll('[data-method]'), function (q) { q.setAttribute('aria-pressed', q.getAttribute('data-method') === m ? 'true' : 'false'); }); changed(); return VEL.method; }; window.__viewer.lee = function (fwd, level, peek) { if (!peek) { leeContacts.fwd = fwd || null; leeContacts.level = !!level; leeContacts.last = null; changed(); } var L = leeContacts.last; return L ? { fwd: Array.prototype.slice.call(L.fwd), found: L.found, up: L.up, sign: L.sign } : null; };
