  /* The 3D view of the sensor path: projection, playback, zoom and pan. */

  var V3 = { yaw: -0.6, pitch: 0.45, view: '3d', zoom: 1, panX: 0, panY: 0, play: false, t: null, speed: 1, last: 0, raf: 0 };

  var V3VIEWS = { '3d': ['3D', -0.6, 0.45], side: ['Side', 0, 0], front: ['Front', -Math.PI / 2, 0], top: ['Top', 0, Math.PI / 2 - 0.001] };

  function build3d(host) {
    var sec = document.createElement('section'); sec.className = 'panel p3';
    var head = document.createElement('div'); head.className = 'panel-head';
    var h = document.createElement('h2'); h.innerHTML = '3D path <small>m</small>';
    var chips = document.createElement('div'); chips.className = 'chips';
    var mk = function (label, title, fn) { var b = document.createElement('button'); b.type = 'button'; b.className = 'chip'; b.innerHTML = '<b>' + label + '</b>'; b.title = title; b.setAttribute('aria-label', title); b.addEventListener('click', fn); chips.appendChild(b); return b; };
    V3.playB = mk('Play', 'Play the window in time', function () { togglePlay(); });
    V3.spB = mk('1×', 'Playback speed', function () { V3.speed = V3.speed === 1 ? 0.25 : V3.speed === 0.25 ? 0.1 : 1; V3.spB.innerHTML = '<b>' + (V3.speed === 1 ? '1×' : V3.speed === 0.25 ? '¼×' : '⅒×') + '</b>'; });
    V3.viewB = {};
    Object.keys(V3VIEWS).forEach(function (key) {
      var v = V3VIEWS[key];
      V3.viewB[key] = mk(v[0], 'View from ' + (key === '3d' ? 'an angle' : v[0].toLowerCase()), function () { setView3d(key); });
    });
    mk('−', 'Zoom out', function () { zoom3d(1 / 1.5); });
    mk('+', 'Zoom in', function () { zoom3d(1.5); });
    mk('Reset', 'Reset zoom and position', function () { V3.zoom = 1; V3.panX = 0; V3.panY = 0; draw3d(); });
    head.appendChild(h); head.appendChild(hideButton(sec, '3D path')); head.appendChild(chips);
    var cv = document.createElement('canvas'); cv.setAttribute('role', 'img'); cv.setAttribute('aria-label', 'Path of the sensor in metres, with an arrow for its velocity. In the 3D view drag to turn it; in the flat views drag to move it. Pinch or use the mouse wheel to zoom.');
    var rd = document.createElement('div'); rd.className = 'p3-read'; rd.setAttribute('aria-live', 'off');
    sec.appendChild(head); sec.appendChild(cv); sec.appendChild(rd); host.appendChild(sec);
    V3.canvas = cv; V3.ctx = cv.getContext('2d'); V3.read = rd; V3.sec = sec; V3.play = false; V3.t = null;
    pressView3d();
    /* One finger or the mouse: turns the 3D view, moves the flat views (a vertical swipe still
       scrolls the page on a phone). Two fingers: pinch to zoom, drag to move. Wheel: zoom at the pointer. */
    var pts = {}, drag = null, pinch = null;
    var local = function (ev) { var r = cv.getBoundingClientRect(); return [ev.clientX - r.left, ev.clientY - r.top]; };
    var startPinch = function () {
      var ids = Object.keys(pts); if (ids.length < 2) { pinch = null; return; }
      var p = pts[ids[0]], q = pts[ids[1]];
      pinch = { d: Math.hypot(p[0] - q[0], p[1] - q[1]) || 1, m: [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2], zoom: V3.zoom, panX: V3.panX, panY: V3.panY };
      drag = null;
    };
    cv.addEventListener('pointerdown', function (ev) {
      pts[ev.pointerId] = local(ev);
      if (Object.keys(pts).length >= 2) { try { cv.setPointerCapture(ev.pointerId); } catch (e) {} startPinch(); return; }
      drag = { x: ev.clientX, y: ev.clientY, yaw: V3.yaw, pitch: V3.pitch, panX: V3.panX, panY: V3.panY, mouse: ev.pointerType === 'mouse', id: ev.pointerId };
    });
    cv.addEventListener('pointermove', function (ev) {
      if (pts[ev.pointerId]) pts[ev.pointerId] = local(ev);
      if (pinch) {
        var ids = Object.keys(pts); if (ids.length < 2) return;
        var p = pts[ids[0]], q = pts[ids[1]], d = Math.hypot(p[0] - q[0], p[1] - q[1]) || 1, m = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
        V3.zoom = pinch.zoom; V3.panX = pinch.panX; V3.panY = pinch.panY;
        zoomAt3d(d / pinch.d, pinch.m[0], pinch.m[1], true);
        V3.panX += m[0] - pinch.m[0]; V3.panY += m[1] - pinch.m[1];
        draw3d(); ev.preventDefault(); return;
      }
      if (!drag || ev.pointerId !== drag.id) return;
      var dxp = ev.clientX - drag.x, dyp = ev.clientY - drag.y;
      if (!drag.mouse && Math.abs(dyp) > Math.abs(dxp) * 1.5 && !drag.cap) return;   // vertical swipe scrolls the page
      if (!drag.cap) { drag.cap = true; try { cv.setPointerCapture(ev.pointerId); } catch (e) {} }
      if (V3.view === '3d') {
        V3.yaw = drag.yaw + dxp * 0.01;
        if (drag.mouse) V3.pitch = Math.max(-1.5, Math.min(1.5, drag.pitch + dyp * 0.01));
      } else { V3.panX = drag.panX + dxp; V3.panY = drag.panY + dyp; }
      draw3d();
    });
    ['pointerup', 'pointercancel'].forEach(function (e) { cv.addEventListener(e, function (ev) {
      delete pts[ev.pointerId];
      if (pinch) { pinch = null; drag = null; return; }
      drag = null;
    }); });
    cv.addEventListener('wheel', function (ev) {
      ev.preventDefault();
      var p = local(ev); zoomAt3d(Math.exp(-ev.deltaY * 0.0015), p[0], p[1]);
    }, { passive: false });
  }

  function pressView3d() { Object.keys(V3.viewB || {}).forEach(function (k) { V3.viewB[k].setAttribute('aria-pressed', V3.view === k ? 'true' : 'false'); }); }

  function setView3d(key) { var v = V3VIEWS[key]; V3.view = key; V3.yaw = v[1]; V3.pitch = v[2]; V3.panX = 0; V3.panY = 0; pressView3d(); draw3d(); }

  // zoom by k keeping the point under (sx, sy) in place
  function zoomAt3d(k, sx, sy, quiet) {
    var z = Math.max(0.25, Math.min(200, V3.zoom * k)); k = z / V3.zoom;
    var W = V3.canvas._w || V3.canvas.clientWidth, H = V3.canvas._h || V3.canvas.clientHeight;
    V3.panX = sx - W / 2 - (sx - W / 2 - V3.panX) * k; V3.panY = sy - H / 2 - (sy - H / 2 - V3.panY) * k; V3.zoom = z;
    if (!quiet) draw3d();
  }

  function zoom3d(k) { var W = V3.canvas._w || V3.canvas.clientWidth, H = V3.canvas._h || V3.canvas.clientHeight; zoomAt3d(k, W / 2, H / 2); }

  function togglePlay() {
    if (!VEL.p3) return;
    V3.play = !V3.play; V3.playB.innerHTML = '<b>' + (V3.play ? 'Pause' : 'Play') + '</b>';
    if (V3.play) {
      var P = VEL.p3, ta = DS.t[P.i0], tb = DS.t[P.i0 + P.n - 1];
      if (V3.t == null || V3.t >= tb) V3.t = ta;
      V3.last = performance.now();
      var step = function (now) {
        if (!V3.play) return;
        V3.t += (now - V3.last) / 1000 * V3.speed; V3.last = now;
        if (V3.t >= tb) { V3.t = tb; V3.play = false; V3.playB.innerHTML = '<b>Play</b>'; }
        draw(); draw3d();
        if (V3.play) V3.raf = requestAnimationFrame(step);
      };
      V3.raf = requestAnimationFrame(step);
    }
  }

  function cursor3d() {
    var P = VEL.p3; if (!P) return null;
    var tt = V3.t;
    if (tt == null) {
      var key = active || (marks.A != null ? 'A' : null);
      if (key && marks[key] != null) tt = DS.t[marks[key]];
    }
    if (tt == null) tt = DS.t[P.i0];
    var k = lowerBound(DS.t, tt) - P.i0; return Math.max(0, Math.min(P.n - 1, k));
  }

  function draw3d() {
    if (!V3.canvas || !DS || V3.sec.classList.contains('collapsed')) return;
    var c = V3.canvas, ctx = V3.ctx; sizeCanvas(c);
    var W = c._w, H = c._h; ctx.setTransform(c._dpr, 0, 0, c._dpr, 0, 0); ctx.clearRect(0, 0, W, H);
    var P = VEL.p3; if (!P) { V3.read.textContent = 'Needs acceleration and rotation data.'; return; }
    var n = P.n, k, step = Math.max(1, Math.floor(n / 1500));
    var lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
    for (k = 0; k < n; k += step) { var p = [P.pf[k], P.ps[k], P.pu[k]]; for (var j = 0; j < 3; j++) if (p[j] === p[j]) { if (p[j] < lo[j]) lo[j] = p[j]; if (p[j] > hi[j]) hi[j] = p[j]; } }
    var ext = Math.max(0.2, hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]), cen = [(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, (lo[2] + hi[2]) / 2];
    var cy = Math.cos(V3.yaw), sy = Math.sin(V3.yaw), cp = Math.cos(V3.pitch), sp = Math.sin(V3.pitch), flat = V3.view !== '3d';
    /* Framing: the floor grid covers the cells the path crosses (plus one when it would be a single
       cell), not a square as wide as the longest extent; the scale fits the projected box of grid
       and path into the canvas, leaving room for the labels, and the box is centred. So a straight
       run fills the width and a lift fills the height, whatever the angle. Zoom and pan act on top. */
    var gz = lo[2], gs = niceStep(ext / 4), g0, g1, sc, ox, oy, q;
    if (flat) {
      var FA = { side: [0, 2], front: [1, 2], top: [0, 1] }[V3.view];
      sc = Math.min((W - 70) / Math.max(0.2, hi[FA[0]] - lo[FA[0]]), (H - 50) / Math.max(0.2, hi[FA[1]] - lo[FA[1]])) * V3.zoom;
      ox = W / 2 + V3.panX; oy = H / 2 + V3.panY;
    } else {
      g0 = [Math.floor(lo[0] / gs) * gs, Math.floor(lo[1] / gs) * gs]; g1 = [Math.ceil(hi[0] / gs) * gs, Math.ceil(hi[1] / gs) * gs];
      for (q = 0; q < 2; q++) { if (g1[q] - g0[q] < 2 * gs - 1e-9) { g0[q] -= gs; g1[q] += gs; } }
      var ux = function (f, s, u) { var x = f - cen[0], y = s - cen[1], z = u - cen[2], yr = sy * x + cy * y; return [cy * x - sy * y, z * cp - yr * sp]; };
      var bx0 = Infinity, bx1 = -Infinity, by0 = Infinity, by1 = -Infinity;
      [[g0[0], g0[1]], [g0[0], g1[1]], [g1[0], g0[1]], [g1[0], g1[1]]].forEach(function (c) {
        [gz, hi[2]].forEach(function (u) { var v = ux(c[0], c[1], u); if (v[0] < bx0) bx0 = v[0]; if (v[0] > bx1) bx1 = v[0]; if (v[1] < by0) by0 = v[1]; if (v[1] > by1) by1 = v[1]; });
      });
      sc = Math.min((W - 116) / Math.max(1e-6, bx1 - bx0), (H - 56) / Math.max(1e-6, by1 - by0)) * V3.zoom;   // 52 px left for “Side, m”, 64 right for “Forward, m”
      ox = W / 2 - 6 + V3.panX - (bx0 + bx1) / 2 * sc; oy = H / 2 + 6 + V3.panY + (by0 + by1) / 2 * sc;
    }
    // orthographic: turn about Up by yaw, then tilt by pitch; screen x to the right, y up
    var proj = function (f, s, u) {
      var x = f - cen[0], y = s - cen[1], z = u - cen[2];
      var xr = cy * x - sy * y, yr = sy * x + cy * y;          // yr points away from the viewer
      return [ox + xr * sc, oy - (z * cp - yr * sp) * sc];
    };
    var fmtM = function (v, st) { var d = st >= 1 ? 0 : st >= 0.1 ? 1 : st >= 0.01 ? 2 : 3; return minus((Math.abs(v) < st / 1e3 ? 0 : v).toFixed(d)); };
    ctx.font = FONT; ctx.textBaseline = 'alphabetic';
    if (flat) {
      /* Flat views: a metre grid with labelled ticks. Horizontal and vertical world axes:
         Side view: Forward → right, Up ↑; Front: Side → right, Up ↑; Top: Forward → right, Side ↓. */
      var A = { side: [0, 1, 2, 1, 'Forward', 'Up'], front: [1, 1, 2, 1, 'Side', 'Up'], top: [0, 1, 1, -1, 'Forward', 'Side'] }[V3.view];
      var hi_ = A[0], hs = A[1], vi = A[2], vsg = A[3];
      var sX = function (w) { return ox + hs * (w - cen[hi_]) * sc; }, sY = function (w) { return oy - vsg * (w - cen[vi]) * sc; };
      var wX = function (x) { return cen[hi_] + (x - ox) / (hs * sc); }, wY = function (y) { return cen[vi] - (y - oy) / (vsg * sc); };
      var st = niceStep(Math.max(W, H) / sc / 6), x0 = Math.min(wX(0), wX(W)), x1 = Math.max(wX(0), wX(W)), y0 = Math.min(wY(0), wY(H)), y1 = Math.max(wY(0), wY(H));
      ctx.lineWidth = 1; ctx.strokeStyle = TH.grid; ctx.beginPath();
      for (q = Math.ceil(x0 / st) * st; q <= x1; q += st) { var xx = Math.round(sX(q)) + 0.5; ctx.moveTo(xx, 0); ctx.lineTo(xx, H); }
      for (q = Math.ceil(y0 / st) * st; q <= y1; q += st) { var yy = Math.round(sY(q)) + 0.5; ctx.moveTo(0, yy); ctx.lineTo(W, yy); }
      ctx.stroke();
      // zero lines a little stronger
      ctx.strokeStyle = TH.muted; ctx.globalAlpha = 0.45; ctx.beginPath();
      if (x0 <= 0 && x1 >= 0) { var zx = Math.round(sX(0)) + 0.5; ctx.moveTo(zx, 0); ctx.lineTo(zx, H); }
      if (y0 <= 0 && y1 >= 0) { var zy = Math.round(sY(0)) + 0.5; ctx.moveTo(0, zy); ctx.lineTo(W, zy); }
      ctx.stroke(); ctx.globalAlpha = 1;
      ctx.fillStyle = TH.muted; var lastX = -1e9;
      ctx.textAlign = 'center';
      for (q = Math.ceil(x0 / st) * st; q <= x1; q += st) { var lx = sX(q); if (lx < 34 || lx > W - 14 || Math.abs(lx - lastX) < 34) continue; ctx.fillText(fmtM(q, st), lx, H - 6); lastX = lx; }
      ctx.textAlign = 'left'; var lastY = -1e9;
      for (q = Math.ceil(y0 / st) * st; q <= y1; q += st) { var ly = sY(q); if (ly < 14 || ly > H - 22 || Math.abs(ly - lastY) < 18) continue; ctx.fillText(fmtM(q, st), 4, ly + 4); lastY = ly; }
      ctx.fillStyle = TH.ink; ctx.textAlign = 'right';
      ctx.fillText(A[4] + ', m ' + (hs > 0 ? '→' : '←'), W - 6, H - 20);
      ctx.textAlign = 'left';
      ctx.fillText(A[5] + ', m ' + (vsg > 0 ? '↑' : '↓'), 40, 14);
      ctx.fillStyle = TH.muted; ctx.textAlign = 'right'; ctx.fillText('grid ' + (st < 1 ? Math.round(st * 100) + ' cm' : st + ' m'), W - 6, 14); ctx.textAlign = 'left';
    } else {
      // 3D: floor grid at the lowest point, labelled in metres along two edges, and an Up scale
      ctx.lineWidth = 1; ctx.strokeStyle = TH.grid; ctx.beginPath();
      for (q = g0[0]; q <= g1[0] + 1e-9; q += gs) { var a1 = proj(q, g0[1], gz), b1 = proj(q, g1[1], gz); ctx.moveTo(a1[0], a1[1]); ctx.lineTo(b1[0], b1[1]); }
      for (q = g0[1]; q <= g1[1] + 1e-9; q += gs) { var a2 = proj(g0[0], q, gz), b2 = proj(g1[0], q, gz); ctx.moveTo(a2[0], a2[1]); ctx.lineTo(b2[0], b2[1]); }
      ctx.stroke();
      ctx.fillStyle = TH.muted; ctx.textAlign = 'center';
      var lastL = null;
      for (q = g0[0]; q <= g1[0] + 1e-9; q += gs) { var la = proj(q, g0[1], gz); if (lastL && Math.hypot(la[0] - lastL[0], la[1] - lastL[1]) < 30) continue; ctx.fillStyle = TH.sx; ctx.fillText(fmtM(q, gs), la[0], la[1] + 14); lastL = la; }
      lastL = null;
      for (q = g0[1] + gs; q <= g1[1] + 1e-9; q += gs) { var lb = proj(g0[0], q, gz); if (lastL && Math.hypot(lb[0] - lastL[0], lb[1] - lastL[1]) < 30) continue; ctx.fillStyle = TH.sy; ctx.fillText(fmtM(q, gs), lb[0] - 14, lb[1] + 4); lastL = lb; }
      // Up scale from the floor to the top of the path, at the grid corner
      var o = [g0[0], g0[1], gz], us = niceStep(Math.max(0.05, hi[2] - lo[2]) / 3), utop = gz + Math.max(us, Math.ceil((hi[2] - gz) / us - 1e-9) * us);
      var u0 = proj(o[0], o[1], gz), u1 = proj(o[0], o[1], utop);
      ctx.strokeStyle = TH.ink; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(u0[0], u0[1]); ctx.lineTo(u1[0], u1[1]); ctx.stroke();
      ctx.fillStyle = TH.ink; ctx.textAlign = 'right'; lastL = null;
      for (q = 0; gz + q <= utop + 1e-9; q += us) { var ut = proj(o[0], o[1], gz + q); ctx.beginPath(); ctx.moveTo(ut[0] - 4, ut[1]); ctx.lineTo(ut[0], ut[1]); ctx.stroke(); if (lastL && Math.abs(ut[1] - lastL) < 16) continue; ctx.fillText(fmtM(q, us), ut[0] - 6, ut[1] + 4); lastL = ut[1]; }
      ctx.textAlign = 'left';
      // axis names
      var ax = [['Forward', [gs, 0, 0], TH.sx], ['Side', [0, gs, 0], TH.sy]];
      ax.forEach(function (a) {
        var p0 = proj(o[0], o[1], o[2]), p1 = proj(o[0] + a[1][0], o[1] + a[1][1], o[2] + a[1][2]);
        ctx.strokeStyle = a[2]; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(p0[0], p0[1]); ctx.lineTo(p1[0], p1[1]); ctx.stroke();
      });
      // names at the far end of each labelled edge, clear of the tick numbers
      var fe = proj(g1[0] + gs * 0.15, g0[1], gz), se = proj(g0[0], g1[1] + gs * 0.15, gz);
      ctx.font = FONT_FLAG; ctx.fillStyle = TH.sx; ctx.fillText('Forward, m', fe[0] + 2, fe[1] + 14);
      ctx.fillStyle = TH.sy; ctx.textAlign = 'right'; ctx.fillText('Side, m', se[0] - 4, se[1] + 14); ctx.textAlign = 'left';
      ctx.fillStyle = TH.ink; ctx.fillText('Up, m', u1[0] + 4, u1[1] + 4); ctx.font = FONT;
      ctx.fillStyle = TH.muted; ctx.textAlign = 'right'; ctx.fillText('grid ' + (gs < 1 ? Math.round(gs * 100) + ' cm' : gs + ' m') + ' · Up from the lowest point', W - 6, 14); ctx.textAlign = 'left';
    }
    // path: shadow on the floor, then the path, darker up to the cursor
    var cur = cursor3d(), first = true;
    if (!flat) {
      ctx.strokeStyle = TH.grid; ctx.lineWidth = 1.5; ctx.beginPath();
      for (k = 0; k < n; k += step) { var f0 = proj(P.pf[k], P.ps[k], gz); if (first) { ctx.moveTo(f0[0], f0[1]); first = false; } else ctx.lineTo(f0[0], f0[1]); }
      ctx.stroke();
    }
    var seg = function (from, to, col, wd) {
      ctx.strokeStyle = col; ctx.lineWidth = wd; ctx.beginPath(); var st = false;
      var idx = []; for (k = from; k < to; k += step) idx.push(k); idx.push(to);
      idx.forEach(function (i) {
        if (P.pu[i] !== P.pu[i]) { st = false; return; }
        var pp = proj(P.pf[i], P.ps[i], P.pu[i]); if (!st) { ctx.moveTo(pp[0], pp[1]); st = true; } else ctx.lineTo(pp[0], pp[1]);
      });
      ctx.stroke();
    };
    ctx.globalAlpha = 0.35; seg(0, n - 1, TH.sv, 1.6); ctx.globalAlpha = 1; seg(0, cur, TH.sv, 2.2);
    // the point and the velocity arrow
    var pc = proj(P.pf[cur], P.ps[cur], P.pu[cur]);
    var vmax = 0; for (k = 0; k < n; k += step) { var vv = Math.hypot(P.vf[k], P.vs[k], P.vu[k]); if (vv > vmax) vmax = vv; }
    var vf = P.vf[cur], vs = P.vs[cur], vu = P.vu[cur], vm = Math.hypot(vf, vs, vu), al = vmax > 0 ? ext * 0.45 / vmax : 0;
    if (pc[0] === pc[0]) {
      if (vm > 0.01) {
        var pe = proj(P.pf[cur] + vf * al, P.ps[cur] + vs * al, P.pu[cur] + vu * al), ang = Math.atan2(pe[1] - pc[1], pe[0] - pc[0]), hl = Math.min(12, Math.hypot(pe[0] - pc[0], pe[1] - pc[1]) * 0.4);
        ctx.strokeStyle = TH.mark; ctx.fillStyle = TH.mark; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.moveTo(pc[0], pc[1]); ctx.lineTo(pe[0], pe[1]); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(pe[0], pe[1]); ctx.lineTo(pe[0] - hl * Math.cos(ang - 0.4), pe[1] - hl * Math.sin(ang - 0.4)); ctx.lineTo(pe[0] - hl * Math.cos(ang + 0.4), pe[1] - hl * Math.sin(ang + 0.4)); ctx.closePath(); ctx.fill();
      }
      ctx.fillStyle = TH.ink; ctx.beginPath(); ctx.arc(pc[0], pc[1], 4, 0, 2 * Math.PI); ctx.fill();
    }
    var f2 = function (x) { return minus(x.toFixed(2)); };
    V3.read.innerHTML = '<b>' + DS.t[P.i0 + cur].toFixed(2) + ' s</b> · speed <b>' + vm.toFixed(2) + ' m/s</b> (up ' + f2(vu) + ', forward ' + f2(vf) + ', side ' + f2(vs) + ') · arrow at full length = ' + vmax.toFixed(2) + ' m/s · position (forward ' + f2(P.pf[cur]) + ', side ' + f2(P.ps[cur]) + ', up ' + f2(P.pu[cur]) + ') m from the start' + (V3.zoom !== 1 ? ' · zoom ' + (V3.zoom < 10 ? V3.zoom.toFixed(1) : Math.round(V3.zoom)) + '×' : '');
  }
