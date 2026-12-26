  /* The start beep of a live recording: the sound, the moment it leaves the loudspeaker, and the
   mark it leaves in the recording (dev.beeps, arrival-clock ms; DS.beeps, seconds in the trace). */

  var BEEP = { ctx: null, last: 0, FREQ: 1500, LEN: 0.15 };

  // called from the tap on “Start recording”: browsers let a page make sound only after a tap
  function beepReady() {
    var AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
    try {
      if (!BEEP.ctx) BEEP.ctx = new AC({ latencyHint: 'interactive' });
      if (BEEP.ctx.state !== 'running') BEEP.ctx.resume().catch(function () {});
    } catch (e) { BEEP.ctx = null; }
  }

  /* When the sound scheduled at context time `at` is heard, on the clock of nowMs(). The browser
     says which moment of the audio is at the output now (getOutputTimestamp); where that is
     missing or absurd, the latency it reports is added instead. */
  function beepHeardMs(ctx, at) {
    var now = nowMs(), plan = now + (at - ctx.currentTime) * 1000, s = null;
    try { s = ctx.getOutputTimestamp ? ctx.getOutputTimestamp() : null; } catch (e) {}
    if (s && s.contextTime > 0 && s.performanceTime > 0) {
      var ms = performance.timeOrigin + s.performanceTime + (at - s.contextTime) * 1000;
      if (ms > now && ms < plan + 1000) return ms;
    }
    return plan + (ctx.outputLatency || ctx.baseLatency || 0) * 1000;
  }

  // sounds at once, on the touch of the operator who watches the set
  function beepNow() {
    var ctx = BEEP.ctx;
    if (!LIVE.rec || nowMs() - BEEP.last < 300) return;
    if (!ctx || ctx.state !== 'running') { beepReady(); toast('This phone did not allow the sound. Tap Beep again.'); return; }
    BEEP.last = nowMs();
    var at = ctx.currentTime + 0.005, o = ctx.createOscillator(), g = ctx.createGain();
    o.type = 'square'; o.frequency.value = BEEP.FREQ;
    g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(0.8, at + 0.002);
    g.gain.setValueAtTime(0.8, at + BEEP.LEN - 0.01); g.gain.linearRampToValueAtTime(0, at + BEEP.LEN);
    o.connect(g); g.connect(ctx.destination); o.start(at); o.stop(at + BEEP.LEN);
    LIVE.beeps.push(beepHeardMs(ctx, at));
    updateBeep(); askSensor(nowMs() + ASK.SPAN);
  }

  /* The delay of the link, measured by asking. For ASK.SPAN after a beep the page asks the sensor
     for one of its registers every ASK.GAP ms (FF AA 27 xx 00, a read: nothing in the sensor
     changes). The answer (55 71 xx 00 ...) travels in the same stream as the samples, so the first
     sample behind it was taken after the question was sent; core.beepTimes makes the lower bound
     of the delay out of that. Without answers the mark rests on the arrival times alone. */
  var ASK = { FIRST: 0x30, REGS: 16, SPAN: 1500, GAP: 200, KEEP: 3000, out: [], next: 0, until: 0, timer: 0, busy: false, state: '', why: '', got: 0 };

  function askReset() { clearTimeout(ASK.timer); ASK.timer = 0; ASK.out = []; ASK.until = 0; }

  /* Each question reads another register (0x30 to 0x3F: clock, acceleration, rotation, angles; only
     ever read), so an answer names its question, and one lost on the way does no harm. */
  function askSensor(until) {
    if (until) ASK.until = until;
    var now = nowMs();
    if (ASK.timer || !LIVE.tx || now > ASK.until) return;
    if (!ASK.busy) {
      var reg = ASK.FIRST + ASK.next, c = LIVE.tx, q = new Uint8Array([0xFF, 0xAA, 0x27, reg, 0x00]); ASK.next = (ASK.next + 1) % ASK.REGS;
      ASK.out = ASK.out.filter(function (o) { return now - o.ms < ASK.KEEP; }); ASK.out.push({ reg: reg, ms: now }); ASK.busy = true;
      var no = function (e) { ASK.busy = false; if (!ASK.got) { ASK.state = 'no'; ASK.why = 'the browser could not send it a question (' + (e && e.message || e) + ')'; } };
      try { Promise.resolve(c.writeValueWithoutResponse && !c.slow ? c.writeValueWithoutResponse(q) : c.writeValue(q)).then(function () { ASK.busy = false; }, no); } catch (e) { no(e); }
    }
    ASK.timer = setTimeout(function () { ASK.timer = 0; askSensor(); }, ASK.GAP);
  }

  // an answer about register reg has come in: i = number of samples of this recording that came before it
  function askAnswered(reg, i) {
    var o = ASK.out.filter(function (x) { return x.reg === reg; })[0]; if (!o) return;
    ASK.out = ASK.out.filter(function (x) { return x !== o; }); ASK.got++; ASK.state = 'yes';
    if (LIVE.rec) LIVE.syncs.push({ ms: o.ms, i: i });
  }

  // right after connecting: does this sensor answer? The live line says so before anything is recorded
  function askTest() {
    ASK.got = 0; ASK.state = ''; ASK.why = ''; ASK.busy = false; ASK.next = 0; askReset();
    var tx = LIVE.tx; if (!tx) { ASK.state = 'no'; ASK.why = 'it offers no way to send it a question'; return; }
    askSensor(nowMs() + ASK.SPAN);
    setTimeout(function () { if (LIVE.tx === tx && !ASK.got && ASK.state !== 'no') { ASK.state = 'no'; ASK.why = 'it did not answer'; } }, ASK.SPAN + 1500);
  }

  function askNote() { return ASK.state === 'yes' ? ', link delay: measured' : ASK.state === 'no' ? ', link delay: not measured, ' + ASK.why : ''; }

  // after a recording with beeps: why one of them has no ±
  function askMissing() {
    if (!DS || !(DS.beeps || []).length || DS.beepPm.every(function (x) { return x != null; })) return;
    notice('The delay of the link was not measured for ' + (DS.beeps.length === 1 ? 'the beep' : 'every beep') + ', so there is no ±: ' + (LIVE.syncs.length ? 'the sensor’s ' + LIVE.syncs.length + ' answers do not agree with the arrival of its samples' : ASK.why || 'no answer came during the recording') + '.');
  }

  // the characteristic of the sensor's service that takes commands: the one beside the data, or, where there is none, the data one
  function findTx(svc) {
    LIVE.tx = null; ASK.state = ''; ASK.why = '';
    svc.getCharacteristics().then(function (cs) {
      cs = cs.filter(function (c) { return c.properties.writeWithoutResponse || c.properties.write; }).sort(function (a, b) { return (a.uuid === BLE.notify) - (b.uuid === BLE.notify); });
      var c = cs[0]; if (c) LIVE.tx = { slow: !c.properties.writeWithoutResponse, writeValueWithoutResponse: function (q) { return c.writeValueWithoutResponse ? c.writeValueWithoutResponse(q) : c.writeValue(q); }, writeValue: function (q) { return c.writeValue(q); } };
      setTimeout(function () { if (LIVE.on) askTest(); }, 700);
    }).catch(function (e) { ASK.state = 'no'; ASK.why = 'its command channel could not be opened (' + (e && e.message || e) + ')'; });
  }

  function updateBeep() {
    var b = $('beepBtn'); b.hidden = !LIVE.rec;
    b.textContent = LIVE.beeps.length ? 'Beep again (' + LIVE.beeps.length + ')' : 'Beep';
  }

  // the beep a moment belongs to: the last one at or before it
  function beepBefore(t) {
    var r = null; (DS.beeps || []).forEach(function (b) { if (b <= t) r = b; }); return r;
  }

  // a vertical line per beep, black (white in dark mode), with its name at the foot
  function drawBeeps(ctx, X, W, top, h, named) {
    (DS.beeps || []).forEach(function (b, i) {
      var x = X(b); if (x < -2 || x > W + 2) return;
      var xr = Math.round(x);
      ctx.fillStyle = TH.ink; ctx.fillRect(xr - 1, top, 2, h);
      if (!named) return;
      var s = 'beep' + (DS.beeps.length > 1 ? ' ' + (i + 1) : '');
      ctx.font = FONT; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
      var w = ctx.measureText(s).width;
      plate(ctx, s, x + 8 + w > W ? x - 8 - w : x + 8, top + h - 16);
    });
  }
