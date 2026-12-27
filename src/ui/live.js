  /* Live recording from the sensor: Web Bluetooth and the USB dongle over Web Serial, packet
   decoding, the live trace and the recording buffer. */

  var BLE = { svc: '0000ffe5-0000-1000-8000-00805f9a34fb', notify: '0000ffe4-0000-1000-8000-00805f9a34fb' };

  var SCALE = [16, 16, 16, 2000, 2000, 2000, 180, 180, 180];

  var LIVE = { device: null, name: '', on: false, busy: false, rec: false, byUser: false, pend: new Uint8Array(0), ring: [], notes: [], rate: 0, data: null, batches: null, beeps: [], syncs: [], tx: null, t0: 0, last: null, lock: null, raf: 0 };

  function stdCols() {
    var cols = [];
    [['Acceleration', 'g'], ['Angular velocity', '°/s'], ['Angle', '°']].forEach(function (g) { ['X', 'Y', 'Z'].forEach(function (l) { cols.push({ group: g[0], unit: g[1], label: l }); }); });
    return cols;
  }

  function wake() {
    if (!navigator.wakeLock || LIVE.lock) return;
    navigator.wakeLock.request('screen').then(function (l) { LIVE.lock = l; l.addEventListener('release', function () { LIVE.lock = null; }); }).catch(function () {});
  }

  function liveMode(on) {
    document.body.classList.toggle('is-live', on);
    if (on) { sizeCanvas($('liveCanvas')); liveLoop(); window.scrollTo(0, 0); }
  }

  function updateLive() {
    $('live').hidden = !(LIVE.on || LIVE.busy || LIVE.last);
    $('connect').hidden = LIVE.on || LIVE.busy;
    $('connectUsb').hidden = LIVE.on || LIVE.busy || !navigator.serial;
    $('liveInfo').title = ''; $('liveName').textContent = LIVE.on ? LIVE.name + ' connected' : LIVE.busy ? 'Connecting to ' + LIVE.name + '…' : 'Sensor disconnected';
    if (!LIVE.on) $('liveInfo').textContent = '';
    $('liveDisc').hidden = !LIVE.on;
    var rb = $('recBtn'); rb.hidden = !LIVE.on;
    rb.textContent = LIVE.rec ? 'Stop' : LIVE.last ? 'Record again' : 'Start recording';
    rb.classList.toggle('on', LIVE.rec);
    var noSave = !LIVE.last || LIVE.rec;
    $('saveBtn').hidden = noSave; $('recName').hidden = noSave;
    $('saveBtn').textContent = DIR.handle ? 'Save to ' + DIR.label : 'Save to Downloads';
    $('dirBtn').hidden = noSave || !dirSupported(); $('dirBtn').textContent = DIR.handle ? 'Change folder' : 'Choose folder'; $('shareFileBtn').hidden = noSave || !canShareFiles();
    if (noSave) $('saveNote').hidden = true;
    if (!LIVE.rec) $('recClock').textContent = '';
    updateBeep();
  }

  function onData(ev) { var dv = ev.target.value; ingest(new Uint8Array(dv.buffer, dv.byteOffset, dv.byteLength)); }

  /* Bytes from the sensor, whichever way they arrive (Bluetooth or a USB serial dongle). */
  function ingest(inc) {
    var now = nowMs();
    var buf = new Uint8Array(LIVE.pend.length + inc.length); buf.set(LIVE.pend); buf.set(inc, LIVE.pend.length);
    var view2 = new DataView(buf.buffer), p = 0, rows = [], k;
    while (p + 20 <= buf.length) {
      if (buf[p] === 0x55 && buf[p + 1] === 0x61) {
        var r = []; for (k = 0; k < 9; k++) r.push(view2.getInt16(p + 2 + 2 * k, true) / 32768 * SCALE[k]);
        rows.push(r); p += 20;
      } else if (buf[p] === 0x55 && buf[p + 1] === 0x71) {
        if (buf[p + 3] === 0) askAnswered(buf[p + 2], (LIVE.data ? LIVE.data[0].length : 0) + rows.length);
        p += 20;
      }
      else p++;
    }
    LIVE.pend = buf.slice(p);
    var n = rows.length; if (!n) return;
    LIVE.notes.push([now, n]);
    while (LIVE.notes.length > 3 && now - LIVE.notes[0][0] > 2000) LIVE.notes.shift();
    if (LIVE.notes.length > 3) {
      var cnt = 0; for (k = 1; k < LIVE.notes.length; k++) cnt += LIVE.notes[k][1];
      LIVE.rate = cnt / ((now - LIVE.notes[0][0]) / 1000);
    }
    var fs = LIVE.rate > 5 ? LIVE.rate : 200;
    rows.forEach(function (r, i) {
      LIVE.ring.push({ t: now / 1000 - (n - 1 - i) / fs, a: Math.sqrt(r[0] * r[0] + r[1] * r[1] + r[2] * r[2]), g: Math.sqrt(r[3] * r[3] + r[4] * r[4] + r[5] * r[5]) });
      if (LIVE.rec) for (k = 0; k < 9; k++) LIVE.data[k].push(r[k]);
    });
    if (LIVE.rec) LIVE.batches.push({ ms: now, n: n });
    if (LIVE.ring.length > 4000) LIVE.ring.splice(0, LIVE.ring.length - 2400);
  }

  function connect() {
    if (!navigator.bluetooth) { notice('This browser cannot connect to Bluetooth sensors. Open this page in Chrome on Android.'); return; }
    notice('');
    var svc = null;
    navigator.bluetooth.requestDevice({ filters: [{ namePrefix: 'WT' }, { services: [BLE.svc] }], optionalServices: [BLE.svc] })
      .then(function (d) {
        LIVE.device = d; LIVE.name = d.name || 'Sensor'; LIVE.busy = true; LIVE.byUser = false; updateLive();
        d.addEventListener('gattserverdisconnected', onGone);
        return d.gatt.connect();
      })
      .then(function (srv) { return srv.getPrimaryService(BLE.svc); })
      .then(function (s) { svc = s; return svc.getCharacteristic(BLE.notify); })
      .then(function (c) { c.addEventListener('characteristicvaluechanged', onData); return c.startNotifications(); })
      .then(function () {
        LIVE.busy = false; LIVE.on = true; LIVE.ring = []; LIVE.notes = []; LIVE.rate = 0; LIVE.pend = new Uint8Array(0);
        updateLive(); liveMode(true); wake(); findTx(svc);
      })
      .catch(function (e) {
        var was = LIVE.busy; LIVE.busy = false; LIVE.on = false; updateLive();
        if (!was && e && e.name === 'NotFoundError') return;
        if (e && (e.name === 'SecurityError' || e.name === 'NotAllowedError')) notice('Bluetooth is blocked where this page is running. Open the copy of this page hosted at its own address, in Chrome on Android.');
        else notice('The sensor did not connect' + (e && e.message ? ' (' + e.message + ')' : '') + '. Close the WitMotion app, check the sensor is switched on, and try again.');
        try { if (LIVE.device && LIVE.device.gatt.connected) LIVE.device.gatt.disconnect(); } catch (x) {}
      });
  }

  function onGone() {
    var wasOn = LIVE.on, wasRec = LIVE.rec;
    LIVE.on = false; LIVE.busy = false; LIVE.tx = null;
    if (LIVE.lock) { try { LIVE.lock.release(); } catch (e) {} }
    if (wasRec) recStop();
    liveMode(false); updateLive();
    if (wasOn && !LIVE.byUser) notice('The sensor disconnected.' + (wasRec ? ' The recording up to that point is shown below.' : '') + ' Bring the phone closer and connect again.');
  }

  function recStart() {
    LIVE.data = [[], [], [], [], [], [], [], [], []]; LIVE.batches = []; LIVE.beeps = []; LIVE.syncs = []; askReset(); LIVE.rec = true; LIVE.t0 = performance.now();
    beepReady(); notice(''); updateLive(); liveMode(true); wake();
  }

  function recStop() {
    LIVE.rec = false; askReset();
    var N = LIVE.data ? LIVE.data[0].length : 0;
    if (N < 20) { notice('No samples arrived during that recording. Check the sensor is switched on and close to the phone.'); updateLive(); return; }
    var dev = { name: LIVE.name, naiveTime: false, batches: LIVE.batches, cols: stdCols(), data: LIVE.data, beeps: LIVE.beeps, syncs: LIVE.syncs };
    LIVE.last = dev; DEVICES = [dev]; FILE = 'Live recording'; IS_SAMPLE = false;
    // the kilograms in Today, typed or remembered for this athlete, are those of this recording
    if ($('dayLoad').value) $('barLoad').value = $('dayLoad').value;
    liveMode(false); updateLive(); show(0); askMissing();
    // a name in "Who's going" turns Stop into: analyse, list the set, name the file, save it
    if ($('whoName').value.trim()) {
      var set = dayAddSet(true);
      if (set) $('recName').value = set.file.replace(/\.txt$/i, '');
    }
  }

  function drawLive() {
    var c = $('liveCanvas'), ctx = c.getContext('2d'), W = c._w, H = c._h; if (!W) return;
    ctx.setTransform(c._dpr, 0, 0, c._dpr, 0, 0); ctx.clearRect(0, 0, W, H);
    var now = nowMs() / 1000, SPAN = 6, ring = LIVE.ring, half = H / 2;
    var i0 = 0; while (i0 < ring.length && ring[i0].t < now - SPAN) i0++;
    if (LIVE.rec) LIVE.beeps.forEach(function (b) { var bx = (b / 1000 - (now - SPAN)) / SPAN * W; if (bx >= 0 && bx <= W) { ctx.fillStyle = TH.ink; ctx.fillRect(Math.round(bx) - 1, 0, 2, H); } });
    [['a', 'Acceleration', 'g', 2, TH.ink], ['g', 'Rotation', '°/s', 200, TH.sy]].forEach(function (cfg, row) {
      var top = row * half + 18, h = half - 24, hi = cfg[3], i;
      for (i = i0; i < ring.length; i++) if (ring[i][cfg[0]] > hi) hi = ring[i][cfg[0]];
      hi *= 1.08;
      ctx.strokeStyle = TH.line; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(0, top + h + 0.5); ctx.lineTo(W, top + h + 0.5); ctx.stroke();
      ctx.strokeStyle = cfg[4]; ctx.lineWidth = 1.6; ctx.lineJoin = 'round'; ctx.beginPath();
      for (i = i0; i < ring.length; i++) {
        var x = (ring[i].t - (now - SPAN)) / SPAN * W, y = top + (1 - ring[i][cfg[0]] / hi) * h;
        if (i === i0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      ctx.stroke();
      ctx.font = FONT; ctx.textBaseline = 'alphabetic'; ctx.textAlign = 'left'; ctx.fillStyle = TH.muted;
      ctx.fillText(cfg[1] + ', ' + cfg[2], 0, top - 5);
      ctx.textAlign = 'right';
      var cur = ring.length ? ring[ring.length - 1][cfg[0]] : 0;
      ctx.fillText('now ' + cur.toFixed(row ? 0 : 2) + ', top of scale ' + hi.toFixed(row ? 0 : 1), W, top - 5);
    });
  }

  function liveLoop() {
    if (LIVE.raf) return;
    var step = function () {
      LIVE.raf = 0;
      if (!document.body.classList.contains('is-live')) return;
      drawLive();
      if (LIVE.rec) $('recClock').textContent = ((performance.now() - LIVE.t0) / 1000).toFixed(1) + ' s';
      var stale = LIVE.notes.length && nowMs() - LIVE.notes[LIVE.notes.length - 1][0] > 1500;
      $('liveInfo').textContent = !LIVE.notes.length || stale ? 'waiting for data…' : LIVE.rate ? (LIVE.rate < 90 ? Math.round(LIVE.rate) + ' Hz: set the output rate to 200 Hz in the WitMotion app' : Math.round(LIVE.rate / 10) * 10 + ' Hz') + askNote() : '';
      LIVE.raf = requestAnimationFrame(step);
    };
    LIVE.raf = requestAnimationFrame(step);
  }

  function pumpSerial() {
    var r = LIVE.reader; if (!r) return;
    r.read().then(function (res) {
      if (res.done) return;
      if (res.value && res.value.length) ingest(res.value);
      if (LIVE.port) pumpSerial();
    }).catch(function () { if (LIVE.port) { LIVE.port = null; LIVE.reader = null; onGone(); } });
  }

  function closeSerial() {
    var p = LIVE.port, r = LIVE.reader; LIVE.port = null; LIVE.reader = null;
    Promise.resolve(r ? r.cancel() : null).catch(function () {}).then(function () { try { if (r) r.releaseLock(); } catch (e) {} return p ? p.close() : null; }).catch(function () {}).then(onGone);
  }

  function connectSerial() {
    if (!navigator.serial) { notice('This browser cannot open USB serial ports. Use Chrome or Edge on a computer.'); return; }
    notice('');
    var port;
    navigator.serial.requestPort().then(function (p) {
      port = p; LIVE.name = 'USB dongle'; LIVE.busy = true; LIVE.byUser = false; updateLive();
      return p.open({ baudRate: 115200 });
    }).then(function () {
      LIVE.port = port; LIVE.reader = port.readable.getReader(); LIVE.device = null;
      // questions to the sensor go through the serial port as the same bytes (beep.js)
      LIVE.tx = port.writable ? { writeValueWithoutResponse: function (q) { var w = port.writable.getWriter(); return w.write(q).then(function () { w.releaseLock(); }, function (e) { w.releaseLock(); throw e; }); } } : null;
      LIVE.busy = false; LIVE.on = true; LIVE.ring = []; LIVE.notes = []; LIVE.rate = 0; LIVE.pend = new Uint8Array(0);
      updateLive(); liveMode(true); wake(); pumpSerial(); setTimeout(function () { if (LIVE.on) askTest(); }, 700);
    }).catch(function (e) {
      var was = LIVE.busy; LIVE.busy = false; LIVE.on = false; updateLive();
      if (!was && e && e.name === 'NotFoundError') return;
      if (e && e.name === 'SecurityError') notice('USB access is blocked where this page is running. Open the page from its own address or as a local file in Chrome.');
      else notice('The USB port did not open' + (e && e.message ? ' (' + e.message + ')' : '') + '. Close any other program using the dongle, such as the WitMotion software, and try again.');
    });
  }
