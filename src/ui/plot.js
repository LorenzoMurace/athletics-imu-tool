  /* The trace panels and the overview strip: canvas drawing, zoom and pan, marks, pointer and
   wheel gestures, building and hiding panels. */

  function readTheme() {
    var cs = getComputedStyle(document.documentElement);
    ['bg', 'surface', 'ink', 'muted', 'line', 'grid', 'sx', 'sy', 'sz', 'sv', 'sf', 'mark', 'band', 'gap'].forEach(function (k) { TH[k] = cs.getPropertyValue('--' + k).trim(); });
  }

  function tokenFor(label, idx) {
    if (label === 'X') return 'sx'; if (label === 'Y') return 'sy'; if (label === 'Z') return 'sz';
    if (label === 'Total') return 'ink';
    if (label === 'Vertical' || label === 'Sagittal') return 'sv';
    if (label === 'Vertical 10 Hz') return 'sf';
    return ['ink', 'sx', 'sy', 'sz'][idx % 4];
  }

  function setView(t0, span) {
    span = clampSpan(span);
    t0 = Math.min(full() - span, Math.max(0, t0));
    view.t0 = t0; view.t1 = t0 + span;
    draw();
  }

  function zoom(f, about) {
    var span = view.t1 - view.t0, c = about;
    if (c == null) {
      c = (view.t0 + view.t1) / 2;
      if (active && marks[active] != null) { var mt = DS.t[marks[active]]; if (mt >= view.t0 && mt <= view.t1) c = mt; }
    }
    var ns = clampSpan(span * f);
    setView(c - (c - view.t0) / span * ns, ns);
  }

  function setMark(key, i) {
    marks[key] = Math.min(DS.N - 1, Math.max(0, i));
    active = key;
    changed();
  }

  function placeMark(i) {
    var key;
    if (marks.A == null) key = 'A';
    else if (marks.B == null) key = 'B';
    else key = Math.abs(marks.A - i) <= Math.abs(marks.B - i) ? 'A' : 'B';
    setMark(key, i);
  }

  function nudge(dir) {
    if (!active || marks[active] == null) return;
    setMark(active, marks[active] + dir);
    var tt = DS.t[marks[active]], span = view.t1 - view.t0;
    if (tt < view.t0) setView(tt - span * 0.15, span);
    else if (tt > view.t1) setView(tt - span * 0.85, span);
  }

  function sizeCanvas(c) {
    var r = c.getBoundingClientRect(), dpr = window.devicePixelRatio || 1;
    var w = Math.max(60, Math.round(r.width)), h = Math.max(20, Math.round(r.height));
    var W = Math.round(w * dpr), H = Math.round(h * dpr);
    if (c.width !== W || c.height !== H) { c.width = W; c.height = H; }
    c._w = w; c._h = h; c._dpr = dpr;
  }

  function resizeAll() { panels.forEach(function (p) { if (!p.sec || !p.sec.classList.contains('collapsed')) sizeCanvas(p.canvas); }); sizeCanvas(mini.canvas); mini.cols = null; if (document.body.classList.contains('is-live')) sizeCanvas($('liveCanvas')); }

  function draw() { if (raf || !DS) return; raf = requestAnimationFrame(function () { raf = 0; panels.forEach(function (p) { if (!p.sec || !p.sec.classList.contains('collapsed')) drawPanel(p); }); drawMini(); draw3d(); }); }

  function xLabel(v, step) {
    if (DS.dur >= 600 && step >= 1) { var s = Math.round(v), m = Math.floor(s / 60), r = s % 60; return m + ':' + (r < 10 ? '0' : '') + r; }
    var dec = Math.max(0, Math.ceil(-Math.log10(step) - 1e-9));
    return v.toFixed(dec) + ' s';
  }

  function plate(ctx, txt, x, y) {
    var w = ctx.measureText(txt).width;
    ctx.globalAlpha = 0.86; ctx.fillStyle = TH.surface;
    if (ctx.roundRect) { ctx.beginPath(); ctx.roundRect(x - 4, y - 7, w + 8, 14, 4); ctx.fill(); } else ctx.fillRect(x - 4, y - 7, w + 8, 14);
    ctx.globalAlpha = 1; ctx.fillStyle = TH.muted; ctx.fillText(txt, x, y + 0.5);
  }

  function drawPanel(p) {
    var c = p.canvas, ctx = p.ctx, W = c._w, H = c._h;
    ctx.setTransform(c._dpr, 0, 0, c._dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    var padT = 8, padB = 21, ph = H - padT - padB;
    var t = DS.t, N = DS.N, t0 = view.t0, t1 = view.t1, span = t1 - t0;
    var X = function (tt) { return (tt - t0) / span * W; };
    var i0 = Math.max(0, lowerBound(t, t0) - 1), i1 = Math.min(N - 1, lowerBound(t, t1));
    var ser = p.group.series.filter(function (s) { return s.on; });
    ser.sort(function (a, b) { return (a.label === 'Total' ? 0 : 1) - (b.label === 'Total' ? 0 : 1); });

    var lo = Infinity, hi = -Infinity, i, v, s;
    for (s = 0; s < ser.length; s++) { var d = ser[s].data; for (i = i0; i <= i1; i++) { v = d[i]; if (v < lo) lo = v; if (v > hi) hi = v; } }
    if (!(hi >= lo)) { lo = -1; hi = 1; }
    if (hi - lo < p.minRange) { var mid = (hi + lo) / 2; lo = mid - p.minRange / 2; hi = mid + p.minRange / 2; }
    var pad = (hi - lo) * 0.09; lo -= pad; hi += pad;
    var Y = function (val) { return padT + (hi - val) / (hi - lo) * ph; };

    // grid
    ctx.lineWidth = 1; ctx.strokeStyle = TH.grid; ctx.beginPath();
    var ys = niceStep((hi - lo) / Math.max(4, Math.floor(ph / 15))), yt = [], k;
    for (k = Math.ceil(lo / ys); k * ys <= hi; k++) { var yy = Math.round(Y(k * ys)) + 0.5; ctx.moveTo(0, yy); ctx.lineTo(W, yy); yt.push([k * ys, yy]); }
    var xs = niceStep(span / Math.max(2, Math.floor(W / 62))), xt = [];
    for (k = Math.ceil(t0 / xs - 1e-9); k * xs <= t1 + 1e-9; k++) { var xx = Math.round(X(k * xs)) + 0.5; ctx.moveTo(xx, padT); ctx.lineTo(xx, padT + ph + 4); xt.push([k * xs, xx]); }
    ctx.stroke();
    var mant = ys / Math.pow(10, Math.floor(Math.log10(ys) + 1e-9)), sub = ys / (mant > 4 ? 5 : 2);
    if (ys / (hi - lo) * ph / (ys / sub) >= 5) {
      ctx.save(); ctx.globalAlpha = 0.55; ctx.beginPath();
      for (k = Math.ceil(lo / sub); k * sub <= hi; k++) { var my = Math.round(Y(k * sub)) + 0.5; ctx.moveTo(0, my); ctx.lineTo(W, my); }
      ctx.stroke(); ctx.restore();
    }
    ctx.strokeStyle = TH.line; ctx.beginPath();
    if (lo < 0 && hi > 0) { var zy = Math.round(Y(0)) + 0.5; ctx.moveTo(0, zy); ctx.lineTo(W, zy); }
    ctx.moveTo(0, padT + ph + 0.5); ctx.lineTo(W, padT + ph + 0.5); ctx.stroke();

    ctx.save(); ctx.beginPath(); ctx.rect(0, 0, W, padT + ph); ctx.clip();

    // dropouts and the measured span
    ctx.fillStyle = TH.gap;
    DS.gaps.forEach(function (g) { if (g.t1 > t0 && g.t0 < t1) ctx.fillRect(X(g.t0), padT, X(g.t1) - X(g.t0), ph); });
    if (marks.A != null && marks.B != null) {
      var xa = X(t[marks.A]), xb = X(t[marks.B]);
      ctx.fillStyle = TH.band; ctx.fillRect(Math.min(xa, xb), padT, Math.abs(xb - xa), ph);
    }

    // traces
    var n = i1 - i0 + 1, dense = n > W * 2.5, brk = 1.5 / DS.fs, pxPer = W / span / DS.fs;
    ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    ser.forEach(function (sr) {
      var d = sr.data, pen = false, x, y;
      ctx.strokeStyle = TH[sr.token]; ctx.lineWidth = sr.label === 'Total' ? 1.3 : 1.7;
      ctx.beginPath();
      if (!dense) {
        for (i = i0; i <= i1; i++) {
          v = d[i]; if (v !== v) { pen = false; continue; }
          if (pen && t[i] - t[i - 1] > brk) pen = false;
          x = X(t[i]); y = Y(v);
          if (pen) ctx.lineTo(x, y); else { ctx.moveTo(x, y); pen = true; }
        }
      } else {
        var col = -1e9, mn = 0, mx = 0, first = 0, last = 0;
        var flush = function () {
          if (col < -1e8) return;
          var cx = col + 0.5;
          if (pen) ctx.lineTo(cx, Y(first)); else { ctx.moveTo(cx, Y(first)); pen = true; }
          ctx.lineTo(cx, Y(mx)); ctx.lineTo(cx, Y(mn)); ctx.lineTo(cx, Y(last));
        };
        for (i = i0; i <= i1; i++) {
          v = d[i]; if (v !== v) continue;
          var px = Math.floor(X(t[i]));
          if (i > i0 && t[i] - t[i - 1] > brk) { flush(); col = -1e9; pen = false; }
          if (px !== col) { flush(); col = px; mn = mx = first = last = v; }
          else { if (v < mn) mn = v; if (v > mx) mx = v; last = v; }
        }
        flush();
      }
      ctx.stroke();
      if (pxPer >= 7) {
        ctx.fillStyle = TH[sr.token];
        for (i = i0; i <= i1; i++) { v = d[i]; if (v !== v) continue; ctx.beginPath(); ctx.arc(X(t[i]), Y(v), 2, 0, 6.2832); ctx.fill(); }
      }
    });

    // detected events
    if (p.group.name === 'Acceleration' && AN.mode !== 'bar' && VEL.level10 != null && VEL.contacts && VEL.contacts.length) {
      var lpS = p.group.series.filter(function (q) { return q.label === 'Vertical 10 Hz'; })[0];
      if (lpS && lpS.on && VEL.level10 > lo && VEL.level10 < hi) {
        ctx.save(); ctx.setLineDash([2, 3]); ctx.strokeStyle = TH.sf; ctx.lineWidth = 1.2; ctx.beginPath();
        var ly = Math.round(Y(VEL.level10)) + 0.5; ctx.moveTo(0, ly); ctx.lineTo(W, ly); ctx.stroke(); ctx.restore();
      }
    }
    if (p.group.name === 'Acceleration' && AN.res && AN.mode !== 'bar') {
      var R = AN.res;
      if (AN.mode === 'steps') {
        if (R.thr != null && R.thr > lo && R.thr < hi) {
          ctx.save(); ctx.setLineDash([4, 4]); ctx.strokeStyle = TH.muted; ctx.lineWidth = 1; ctx.beginPath();
          var ty = Math.round(Y(R.thr)) + 0.5; ctx.moveTo(0, ty); ctx.lineTo(W, ty); ctx.stroke(); ctx.restore();
        }
        ctx.fillStyle = TH.ink;
        R.events.forEach(function (ei) {
          var ex = X(t[ei]); if (ex < -6 || ex > W + 6) return;
          ctx.beginPath(); ctx.moveTo(ex, padT + ph - 9); ctx.lineTo(ex - 5, padT + ph); ctx.lineTo(ex + 5, padT + ph); ctx.closePath(); ctx.fill();
        });
      }
      var ankleView = AN.mode === 'steps' && AN.place === 'leg';
      if (ankleView && R.ankle) {
        ctx.fillStyle = TH.mark;
        R.ankle.forEach(function (c) { if (c.contact == null) return; var xa = X(c.td), xb = X(c.to); if (xb >= 0 && xa <= W) ctx.fillRect(xa, padT + ph - 5, Math.max(2, xb - xa), 5); });
      }
      if (!(AN.mode === 'steps' && AN.place !== 'trunk') && VEL.contacts) {
        ctx.fillStyle = TH.mark;
        // in Steps, a stretch that holds several counted landings is no single contact (stepRows): no bar
        VEL.contacts.forEach(function (c) { if (c.td == null || c.to == null || (AN.mode === 'steps' && c.steps > 1)) return; var xa = X(c.td), xb = X(c.to); if (xb >= 0 && xa <= W) ctx.fillRect(xa, padT + ph - 5, Math.max(2, xb - xa), 5); });
      }
      if (!(AN.mode === 'steps' && AN.place !== 'trunk')) R.jumps.forEach(function (j) {
        var xa = X(j.t0 != null ? j.t0 : t[j.i0]), xb = X(j.t1 != null ? j.t1 : t[Math.min(j.i1 + 1, N - 1)]); if (xb < 0 || xa > W) return;
        ctx.fillStyle = TH.ink; ctx.globalAlpha = 0.1; ctx.fillRect(xa, padT, xb - xa, ph); ctx.globalAlpha = 1;
      });
    }

    if (p.group.name === 'Angular velocity' && AN.mode === 'steps' && AN.place === 'leg' && AN.res && AN.res.ankle) {
      ctx.fillStyle = TH.mark;
      AN.res.ankle.forEach(function (c) { if (c.contact == null) return; var xa = X(c.td), xb = X(c.to); if (xb >= 0 && xa <= W) ctx.fillRect(xa, padT + ph - 5, Math.max(2, xb - xa), 5); });
    }
    if (p.group.name === 'Velocity' && AN.mode === 'bar' && AN.res && AN.res.bar) {
      ctx.fillStyle = TH.ink; ctx.globalAlpha = 0.1;
      AN.res.bar.reps.forEach(function (r) { r.bands.forEach(function (b) { var xa = X(b[0]), xb = X(b[1]); if (xb >= 0 && xa <= W) { ctx.globalAlpha = b[2]; ctx.fillRect(xa, padT, xb - xa, ph); } }); });
      ctx.globalAlpha = 1;
    }

    drawBeeps(ctx, X, W, padT, ph, true);
    // play head of the 3D view
    if (V3.t != null && VEL.p3) { var xp = X(V3.t); if (xp >= 0 && xp <= W) { ctx.strokeStyle = TH.mark; ctx.globalAlpha = 0.7; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(xp, padT); ctx.lineTo(xp, padT + ph); ctx.stroke(); ctx.globalAlpha = 1; } }
    // markers
    ['A', 'B'].forEach(function (key) {
      var idx = marks[key]; if (idx == null) return;
      var x = X(t[idx]); if (x < -12 || x > W + 12) return;
      var on = key === active, xr = Math.round(x) + 0.5;
      ctx.strokeStyle = TH.mark; ctx.lineWidth = on ? 2 : 1.25;
      ctx.beginPath(); ctx.moveTo(xr, padT); ctx.lineTo(xr, padT + ph); ctx.stroke();
      if (on) ser.forEach(function (sr) {
        var val = sr.data[idx]; if (val !== val) return;
        ctx.beginPath(); ctx.arc(x, Y(val), 3.5, 0, 6.2832);
        ctx.fillStyle = TH[sr.token]; ctx.fill(); ctx.lineWidth = 1.5; ctx.strokeStyle = TH.surface; ctx.stroke();
      });
      var fx = Math.min(W - 19, Math.max(1, x - 9));
      ctx.fillStyle = TH.mark; ctx.beginPath();
      if (ctx.roundRect) ctx.roundRect(fx, padT, 18, 17, 4); else ctx.rect(fx, padT, 18, 17);
      ctx.fill();
      ctx.font = FONT_FLAG; ctx.fillStyle = TH.surface; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(key, fx + 9, padT + 9);
    });
    ctx.restore();

    // tick labels
    ctx.font = FONT; ctx.textBaseline = 'middle'; ctx.textAlign = 'left';
    var ydec = Math.max(0, Math.ceil(-Math.log10(ys) - 1e-9));
    yt.forEach(function (e) { if (e[1] < padT + 8 || e[1] > padT + ph - 8) return; plate(ctx, minus(e[0].toFixed(ydec)), 6, e[1]); });
    ctx.textBaseline = 'alphabetic'; ctx.fillStyle = TH.muted;
    xt.forEach(function (e) {
      var lab = xLabel(e[0], xs), w = ctx.measureText(lab).width, x = e[1];
      if (x - w / 2 < 4 || x + w / 2 > W - 4) return;
      ctx.textAlign = 'center'; ctx.fillText(lab, x, H - 5);
    });
  }

  function drawMini() {
    var c = mini.canvas, ctx = mini.ctx, W = c._w, H = c._h;
    ctx.setTransform(c._dpr, 0, 0, c._dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    var f = full(), src = mini.series;
    if (!mini.cols || mini.cols.W !== W) {
      var mn = new Float32Array(W).fill(Infinity), mx = new Float32Array(W).fill(-Infinity), lo = Infinity, hi = -Infinity;
      for (var i = 0; i < DS.N; i++) {
        var v = src[i]; if (v !== v) continue;
        var px = Math.min(W - 1, Math.floor(DS.t[i] / f * W));
        if (v < mn[px]) mn[px] = v; if (v > mx[px]) mx[px] = v;
        if (v < lo) lo = v; if (v > hi) hi = v;
      }
      if (!(hi > lo)) { hi = lo + 1; }
      mini.cols = { W: W, mn: mn, mx: mx, lo: lo, hi: hi };
    }
    var m = mini.cols, y = function (v) { return 4 + (m.hi - v) / (m.hi - m.lo) * (H - 8); };
    ctx.strokeStyle = TH.muted; ctx.lineWidth = 1; ctx.beginPath();
    var pen = false;
    for (var x = 0; x < W; x++) {
      if (m.mn[x] === Infinity) continue;
      var a = y(m.mx[x]), b = y(m.mn[x]);
      if (pen) ctx.lineTo(x + 0.5, a); else { ctx.moveTo(x + 0.5, a); pen = true; }
      ctx.lineTo(x + 0.5, Math.max(b, a + 0.75));
    }
    ctx.stroke();
    drawBeeps(ctx, function (b) { return b / f * W; }, W, 0, H, false);
    ['A', 'B'].forEach(function (key) {
      if (marks[key] == null) return;
      var mxp = Math.round(DS.t[marks[key]] / f * W) + 0.5;
      ctx.strokeStyle = TH.mark; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(mxp, 0); ctx.lineTo(mxp, H); ctx.stroke();
    });
    var x0 = view.t0 / f * W, x1 = view.t1 / f * W;
    if (x1 - x0 < W - 0.5) {
      ctx.globalAlpha = 0.62; ctx.fillStyle = TH.bg;
      ctx.fillRect(0, 0, x0, H); ctx.fillRect(x1, 0, W - x1, H);
      ctx.globalAlpha = 1;
      var w = Math.max(3, x1 - x0), xs0 = Math.min(W - w, x0);
      ctx.strokeStyle = TH.ink; ctx.lineWidth = 1.5; ctx.strokeRect(xs0 + 0.75, 0.75, w - 1.5, H - 1.5);
    }
  }

  function hitMarker(x, W) {
    var span = view.t1 - view.t0, best = null, bd = 22;
    ['A', 'B'].forEach(function (key) {
      if (marks[key] == null) return;
      var d = Math.abs((DS.t[marks[key]] - view.t0) / span * W - x);
      if (d <= bd) { bd = d; best = key; }
    });
    return best;
  }

  function attach(p) {
    var c = p.canvas, pts = new Map(), g = null;
    function px(ev) { return ev.clientX - c.getBoundingClientRect().left; }
    function two() { var a = Array.from(pts.values()); return { d: Math.max(24, Math.hypot(a[0].x - a[1].x, a[0].y - a[1].y)), m: (a[0].x + a[1].x) / 2 }; }
    function timeAt(x) { return view.t0 + x / c._w * (view.t1 - view.t0); }

    c.addEventListener('pointerdown', function (ev) {
      if (ev.pointerType === 'mouse' && ev.button !== 0) return;
      try { c.setPointerCapture(ev.pointerId); } catch (e) {}
      var x = px(ev);
      pts.set(ev.pointerId, { x: x, y: ev.clientY });
      if (pts.size === 1) {
        var hit = hitMarker(x, c._w);
        g = { mode: hit ? 'mark' : 'tap', id: ev.pointerId, x0: x, time: performance.now(), t0: view.t0, span: view.t1 - view.t0, mark: hit };
        if (hit && active !== hit) { active = hit; changed(); }
      } else if (pts.size === 2) {
        var q = two();
        g = { mode: 'pinch', d0: q.d, span: view.t1 - view.t0, tm: timeAt(q.m) };
      }
    });
    c.addEventListener('pointermove', function (ev) {
      var pt = pts.get(ev.pointerId); if (!pt || !g) return;
      var x = px(ev); pt.x = x; pt.y = ev.clientY;
      if (g.mode === 'pinch') {
        if (pts.size < 2) return;
        var q = two(), ns = clampSpan(g.span * g.d0 / q.d);
        setView(g.tm - q.m / c._w * ns, ns);
        return;
      }
      if (ev.pointerId !== g.id) return;
      if (g.mode === 'mark') { var i = nearestIndex(timeAt(x)); if (i !== marks[g.mark]) setMark(g.mark, i); return; }
      if (g.mode === 'tap' && Math.abs(x - g.x0) > 8) g.mode = 'pan';
      if (g.mode === 'pan') setView(g.t0 - (x - g.x0) / c._w * g.span, g.span);
    });
    function end(ev, cancelled) {
      if (!pts.has(ev.pointerId)) return;
      var x = px(ev);
      pts.delete(ev.pointerId);
      if (!cancelled && g && g.mode === 'tap' && ev.pointerId === g.id && performance.now() - g.time < 600) placeMark(nearestIndex(timeAt(x)));
      if (pts.size === 1 && g && g.mode === 'pinch') {
        var rem = Array.from(pts.entries())[0];
        g = { mode: 'pan', id: rem[0], x0: rem[1].x, t0: view.t0, span: view.t1 - view.t0 };
      } else if (pts.size === 0) g = null;
    }
    c.addEventListener('pointerup', function (ev) { end(ev, false); });
    c.addEventListener('pointercancel', function (ev) { end(ev, true); });
    c.addEventListener('wheel', function (ev) {
      if (ev.ctrlKey || ev.metaKey) { ev.preventDefault(); zoom(Math.exp(ev.deltaY * 0.01), timeAt(px(ev))); }
      else if (Math.abs(ev.deltaX) > Math.abs(ev.deltaY)) { ev.preventDefault(); var sp = view.t1 - view.t0; setView(view.t0 + ev.deltaX / c._w * sp, sp); }
    }, { passive: false });
  }

  function attachMini() {
    var c = mini.canvas, down = false;
    function go(ev) {
      var x = ev.clientX - c.getBoundingClientRect().left, span = view.t1 - view.t0;
      setView(x / c._w * full() - span / 2, span);
    }
    c.addEventListener('pointerdown', function (ev) { down = true; try { c.setPointerCapture(ev.pointerId); } catch (e) {} go(ev); });
    c.addEventListener('pointermove', function (ev) { if (down) go(ev); });
    c.addEventListener('pointerup', function () { down = false; });
    c.addEventListener('pointercancel', function () { down = false; });
  }

  function buildPanels() {
    var host = $('panels'); host.innerHTML = ''; panels = [];
    DS.groups.forEach(function (g) {
      var sec = document.createElement('section'); sec.className = 'panel';
      var head = document.createElement('div'); head.className = 'panel-head';
      var h = document.createElement('h2'); h.innerHTML = esc(g.name) + (g.unit ? ' <small>' + esc(g.unit) + '</small>' : '');
      var chips = document.createElement('div'); chips.className = 'chips';
      var p = { group: g, chips: [], minRange: g.unit === 'g' ? 0.1 : g.unit === '°/s' ? 10 : g.unit === '°' ? 2 : g.unit === 'm/s' ? 0.5 : g.unit === 'm' ? 0.2 : 0.02 };
      g.series.forEach(function (s, si) {
        s.token = tokenFor(s.label, si);
        var b = document.createElement('button'); b.type = 'button'; b.className = 'chip';
        b.innerHTML = '<i style="color:var(--' + s.token + ')"></i><b>' + esc(s.label) + '</b><span></span>';
        b.addEventListener('click', function () {
          if (s.on && g.series.filter(function (q) { return q.on; }).length === 1) return;
          s.on = !s.on; updateChips(); draw();
        });
        chips.appendChild(b);
        p.chips.push({ el: b, val: b.lastChild, series: s });
      });
      if (g.name === 'Velocity') {
        [['level', 'Level ground', 'Pin vertical velocity to zero at the top of each flight, and height to zero at each landing'],
         ['rest', 'End at rest', 'Remove drift by assuming the sensor is still at the end of the window']].forEach(function (o) {
          var tb = document.createElement('button'); tb.type = 'button'; tb.className = 'chip';
          tb.setAttribute('aria-pressed', VEL[o[0]] ? 'true' : 'false');
          tb.setAttribute('title', o[2]); tb.setAttribute('data-vel', o[0]);
          tb.innerHTML = '<b>' + o[1] + '</b>';
          tb.addEventListener('click', function () { VEL[o[0]] = !VEL[o[0]]; if (o[0] === 'rest') VEL.restSet = true; tb.setAttribute('aria-pressed', VEL[o[0]] ? 'true' : 'false'); changed(); });
          chips.appendChild(tb);
        });
        var axb = document.createElement('button'); axb.type = 'button'; axb.className = 'chip';
        axb.setAttribute('title', 'Forward and Side: along the main direction of motion, or along the direction the sensor’s X axis pointed at the start');
        var axl = function () { axb.innerHTML = '<b>Axes: ' + (VEL.axes === 'sensor' ? 'sensor' : 'motion') + '</b>'; };
        axl(); axb.addEventListener('click', function () { VEL.axes = VEL.axes === 'sensor' ? 'motion' : 'sensor'; axl(); changed(); });
        chips.appendChild(axb);
      }
      head.appendChild(h); head.appendChild(hideButton(sec, g.name)); head.appendChild(chips);
      var cv = document.createElement('canvas');
      cv.setAttribute('role', 'img');
      cv.setAttribute('aria-label', g.name + ' against time. Tap to place a marker, drag to pan, pinch to zoom.');
      sec.appendChild(head); sec.appendChild(cv); host.appendChild(sec);
      p.canvas = cv; p.ctx = cv.getContext('2d'); p.sec = sec;
      panels.push(p); attach(p);
    });
    if (grp('Velocity')) build3d(host);
  }

  function hiddenSet() { try { return JSON.parse(localStorage.getItem('wtv-hidden') || '[]'); } catch (e) { return []; } }

  function hideButton(sec, name) {
    var b = document.createElement('button'); b.type = 'button'; b.className = 'hide';
    var set = function (hid) {
      sec.classList.toggle('collapsed', hid); b.textContent = hid ? 'Show' : 'Hide';
      b.setAttribute('aria-expanded', hid ? 'false' : 'true'); b.setAttribute('aria-label', (hid ? 'Show the ' : 'Hide the ') + name + ' panel');
    };
    set(hiddenSet().indexOf(name) >= 0);
    b.addEventListener('click', function () {
      var hs = hiddenSet(), i = hs.indexOf(name), hid = i < 0;
      if (hid) hs.push(name); else hs.splice(i, 1);
      try { localStorage.setItem('wtv-hidden', JSON.stringify(hs)); } catch (e) {}
      set(hid); resizeAll(); draw();
    });
    return b;
  }

  /* ---------- 3D view of the displacement, with the velocity as an arrow ----------
     Axes: Forward, Side and Up, as in the Velocity and Displacement panels. Drag sideways to turn
     the view, drag up and down with a mouse to tilt it; the buttons give the standard views.
     The arrow shows the velocity at the selected marker, or at the play head while playing. */
