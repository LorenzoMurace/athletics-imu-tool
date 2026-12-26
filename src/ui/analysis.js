  /* Running the analysis for the current mode and placement, and rendering it: the tables, the
   prose summary, the SVG profiles and the share text. */

  function rangeRows(groupName) {
    var g = DS.groups.filter(function (q) { return q.name === groupName; })[0]; if (!g) return null;
    var w = windowIdx(), rows = [];
    g.series.forEach(function (sr) {
      if (sr.label === 'Total') return;
      var mn = Infinity, mx = -Infinity, pk = 0;
      for (var i = w[0]; i <= w[1]; i++) { var v = sr.data[i]; if (v !== v) continue; if (v < mn) mn = v; if (v > mx) mx = v; if (Math.abs(v) > pk) pk = Math.abs(v); }
      if (mx >= mn) rows.push({ label: sr.label, min: mn, max: mx, range: mx - mn, peak: pk });
    });
    return { unit: g.unit, rows: rows };
  }

  /* One row per detected landing: time to the next one, the contact it belongs to
     (between the flight before and the flight after), the flight that follows,
     and the mean horizontal speed and distance until the next landing.
     A contact is the stretch between two flights, so it is one step's contact time only when
     one counted landing lies in it. Where two or more do (the first steps of a start, with no
     flight between them: 2026-12-17, set 5, one stretch of 554 ms over the landings at 3.54 and
     3.88 s was shown as the contact of both; or one landing counted twice), none of them gets
     a contact time (row.shared), and only the last one gets the flight that follows the
     stretch. Their intervals, speeds and lengths do not depend on the contact rule. */

  function stepRows(res, t) {
    var fl = res.jumps, ev = res.events, vg = grp('Velocity'), cs = VEL.contacts;
    var hz = vg && VEL.info && (VEL.info.still > 0 || (VEL.info.rest && VEL.restSet)) ? vg.series[3].data : null;
    var own = [], lastOf = [], x;
    if (cs) {
      for (x = 0; x < cs.length; x++) cs[x].steps = 0;
      ev.forEach(function (p, k) {
        own[k] = -1;
        for (var q = 0; q < cs.length; q++) {
          var lo = cs[q].td != null ? cs[q].td : t[cs[q].p] - 0.1, hi = cs[q].to != null ? cs[q].to : t[cs[q].p] + 0.1;
          if (t[p] >= lo - 0.03 && t[p] <= hi + 0.03) { own[k] = q; cs[q].steps++; lastOf[q] = k; break; }
        }
      });
    }
    var rows = ev.map(function (p, k) {
      var row = { t: t[p], interval: k < ev.length - 1 ? t[ev[k + 1]] - t[p] : null, contact: null, flight: null, speed: null, length: null, dist: null }, q;
      if (cs) {
        var best = own[k] >= 0 ? cs[own[k]] : null;
        if (best) {
          if (best.steps > 1) row.shared = true;
          else if (best.td != null && best.to != null) row.contact = best.to - best.td;
          if (lastOf[own[k]] === k) for (q = 0; q < fl.length; q++) if (fl[q].t0 === best.to) { row.flight = fl[q].flight; break; }
        }
      }
      if (hz && row.interval != null) {
        var sum = 0, cnt = 0;
        for (q = p; q < ev[k + 1]; q++) if (hz[q] === hz[q]) { sum += hz[q]; cnt++; }
        if (cnt) { row.speed = sum / cnt; row.dist = row.speed * row.interval; }
      }
      return row;
    });
    /* Step length: half the distance covered over the step and the one before it (the stride).
       A step is timed at its highest acceleration peak, which on many runners is the impact on
       one foot and the later push on the other, so successive intervals alternate short and long
       by tens of ms although the feet land evenly (2026-12-17, set 5: the peak comes about 22 ms
       after touchdown on one foot and 80 ms on the other; intervals 180 / 255 ms). The distance
       of one such interval, speed × interval, alternated with it (1.40 / 2.17 m). Timing at the
       touchdown of the contact rule is no better (135 photocell trials: alternation 30 ms against
       25 ms, validation/step_timing.py), so the left-to-right split cannot be read from this
       sensor; over the stride the offset cancels. A real difference between the two legs is
       averaged away with it. */
    // over two strides (the two intervals before and the two from this step on) where there are
    // that many: the peak also lands irregularly now and then (set 5: 220, 145, 265, 315, 190 ms
    // for five even steps), which one stride does not average out (a 2.79 m step)
    rows.forEach(function (r, k) {
      if (r.dist == null) return;
      var sum = 0, cnt = 0, q, lo = k - 2, hi = k + 1;
      if (lo < 0) { hi -= lo; lo = 0; }
      while (hi >= rows.length || (hi > k && rows[hi].dist == null)) { hi--; lo--; }
      for (q = Math.max(0, lo); q <= hi; q++) if (rows[q].dist != null) { sum += rows[q].dist; cnt++; }
      r.length = cnt ? sum / cnt : r.dist;
    });
    return rows;
  }

  /* The shank mostly rotates about one axis (knee and ankle bending). That axis is found
     as the direction in which the gyroscope varies most; its sign is set so the long,
     smooth forward swing of the leg is positive. */

  function thighHtml(res) {
    var C = (res.thigh || []).filter(function (c) { return c.ok; }), h = '';
    if (C.length < 2) return '<p class="empty">No repeated thigh swing found in this window. The thigh has to swing through at least 15° each way, and the window should start with you standing still.</p>';
    function col(f) { return stats(C.map(f)); }
    var T = col(function (c) { return c.time; }), R = col(function (c) { return c.rom; }), L = col(function (c) { return c.lift; }), F = col(function (c) { return c.flex; }), E = col(function (c) { return c.ext; });
    var fast = 0; C.forEach(function (c, q) { if (c.time < C[fast].time) fast = q; });
    h += '<div class="stats">';
    h += stat(C.length, '', 'cycles of this leg');
    h += stat((1 / T.mean).toFixed(2), '/s', 'mean cycle rate');
    h += stat((1 / T.min).toFixed(2), '/s', 'max cycle rate, no. ' + (fast + 1));
    h += stat((2 / T.mean).toFixed(2), '/s', 'steps per second, both legs');
    h += stat(ms(T.mean), 'ms', 'mean cycle');
    h += stat((100 * T.sd / T.mean).toFixed(1), '%', 'variation');
    h += stat(R.mean.toFixed(0), '°', 'mean range of motion');
    h += stat(R.min.toFixed(0) + '–' + R.max.toFixed(0), '°', 'smallest to largest range');
    h += stat(L.mean.toFixed(0), '°', 'mean knee-lift angle');
    h += stat(Math.round(F.mean), '°/s', 'mean peak lift speed');
    h += stat(Math.round(F.max), '°/s', 'fastest lift');
    h += stat(Math.round(E.mean), '°/s', 'mean peak drive-down speed');
    h += '</div>';
    h += '<table class="tbl"><thead><tr><th>Cycle</th><th>Time</th><th>Range</th><th>Lift</th><th>Up</th><th>Down</th></tr></thead><tbody>';
    C.forEach(function (c, q) {
      h += '<tr><td>' + (q + 1) + '</td><td>' + ms(c.time) + ' ms</td><td>' + c.rom.toFixed(0) + '°</td><td>' + c.lift.toFixed(0) + '°</td><td>' + Math.round(c.flex) + ' °/s</td><td>' + Math.round(c.ext) + ' °/s</td></tr>';
    });
    h += '</tbody></table>';
    return h + '<p class="empty">Each cycle runs from one top of the knee lift to the next, marked by the triangles. Range is how far the thigh rises from its lowest point to the top that follows. Lift is how far the thigh is tipped from where it was at the start of the window, so start standing upright. Up and Down are the peak rotation speeds while lifting and while driving the leg down. Not yet checked on a real thigh recording.</p>';
  }

  /* Trial length (sprints): the distance of the trial in metres, typed like the load of a lift.
     The steps of the set are then those that land before the sensor has travelled that far, so
     that the count, the rates, the contact and the flight are those of the trial and not of the
     slowdown after it.
     The distance is the horizontal displacement summed from the acceleration (computeVelocity),
     counted from the last still moment before the run: where two or more groups of steps are
     separated by still moments, the group with most steps is the run. It needs that still
     moment (a standing or crouch start in the window); a flying start has no line the sensor
     can know. The first step of the trial is the first one after that still moment, the last
     one is the last landing before the distance is reached.
     Accuracy: unvalidated. The summed distance has no reference recording yet; on the five
     sprints of 2026-12-17 three ways of summing it differed by about 15% at 20 to 25 m, which is
     two or three steps. A run that ends in a still moment (stand for a second before Stop) is
     corrected at both ends; one that does not is summed from the start only and is rougher. */

  // a sprint with both a load and a distance typed is a sled trial (maintainer, 2026-12-18)
  function sledNow() {
    var ld = parseFloat($('barLoad').value), d = trialNow();
    return AN.mode === 'steps' && AN.place !== 'thigh' && ld > 0 && d ? { load: ld, dist: d } : null;
  }

  function trialNow() { var el = $('trialLen'), v = el ? parseFloat(el.value) : NaN; return v > 0 ? v : null; }

  function trialCut(res, t) {
    var D = trialNow(), ev = res.events, P = VEL.p3, A = VEL.anchors || [], k, q;
    if (!D || ev.length < 1) return null;
    var T = { len: D, ok: false, why: '', far: null, first: 0, last: ev.length - 1 };
    if (!P || !A.length) { T.why = 'nostill'; return T; }
    // the run: the group of steps after a still moment that holds most steps
    var best = -1, bestN = 0;
    for (k = 0; k < A.length; k++) {
      var hi = k + 1 < A.length ? A[k + 1] : Infinity, c = 0;
      for (q = 0; q < ev.length; q++) if (ev[q] > A[k] && ev[q] <= hi) c++;
      if (c > bestN) { bestN = c; best = k; }
    }
    if (best < 0) { T.why = 'nostart'; return T; }
    var a = A[best], o = a - P.i0, x0 = P.pf[o], y0 = P.ps[o], far = 0, end = -1;
    for (k = o; k < P.n; k++) {
      var d = Math.sqrt((P.pf[k] - x0) * (P.pf[k] - x0) + (P.ps[k] - y0) * (P.ps[k] - y0));
      if (d > far) far = d;
      if (d >= D) { end = k; break; }
    }
    T.start = a; T.far = far;
    if (end < 0) { T.why = 'short'; return T; }
    T.end = P.i0 + end;
    var first = -1, last = -1;
    for (q = 0; q < ev.length; q++) if (ev[q] > a && ev[q] <= T.end) { if (first < 0) first = q; last = q; }
    if (first < 0) { T.why = 'nosteps'; return T; }
    // the first movement: where the horizontal speed last was under 0.5 m/s before the first step
    var mv = ev[first] - P.i0;
    while (mv > o && Math.sqrt(P.vf[mv] * P.vf[mv] + P.vs[mv] * P.vs[mv]) > 0.5) mv--;
    T.ok = true; T.first = first; T.last = last; T.before = first; T.after = ev.length - 1 - last;
    T.time = t[T.end] - t[P.i0 + mv];
    T.landings = AN.place === 'trunk' && VEL.contacts ? VEL.contacts.filter(function (c2) { return c2.p > a && c2.p <= T.end; }).length : null;
    // closed: a still moment follows the run, so the distance is corrected at both ends
    T.closed = best + 1 < A.length;
    return T;
  }

  function trialNote(T, many) {
    if (!T) return '';
    var m = function (x) { return (Math.round(x * 10) / 10) + ' m'; };
    if (T.ok) return 'Trial of ' + m(T.len) + ': the ' + many + ' counted are those that land before the sensor has travelled that far from the last still moment before the run. The time to ' + m(T.len) + ', ' + T.time.toFixed(2) + ' s, runs from the first movement (the last moment the sensor was slower than 0.5 m/s before the first ' + many.replace(/s$/, '') + ') to that distance: it carries the error of the summed distance, a few tenths of a second, so compare it between runs recorded the same way and do not read it as a stopwatch time. ' +
      (T.after ? T.after + ' later ' + (T.after === 1 ? 'one is' : 'ones are') + ' left out and shown in grey. ' : 'None came after it. ') +
      (T.landings != null && T.landings > T.last - T.first + 1 ? 'The contact rule sees ' + T.landings + ' landings in the trial, but only ' + (T.last - T.first + 1) + ' are hard enough to pass the threshold, usually because the first steps of a start land softer: lower the threshold with the − button to count them. ' : '') +
      'The distance is summed from the acceleration and has not been checked against a measured one: expect the cut to be off by two or three ' + many + (T.closed ? '.' : ', more here because no still moment follows the run (stand still for a second before stopping the recording).');
    if (T.why === 'short') return 'Trial length ' + m(T.len) + ' not applied: the summed distance only reaches ' + m(T.far) + ' in this window, so every ' + many.replace(/s$/, '') + ' is counted.';
    if (T.why === 'nosteps') return 'Trial length ' + m(T.len) + ' not applied: no ' + many.replace(/s$/, '') + ' lands within it.';
    return 'Trial length ' + m(T.len) + ' not applied: it is measured from a still moment before the run, and this window has none' + (T.why === 'nostart' ? ' before the first ' + many.replace(/s$/, '') : '') + '. Every ' + many.replace(/s$/, '') + ' is counted.';
  }

  // where the horizontal velocity stops being held: no still moment at all, or none after the motion
  function anchorNote() {
    var v = VEL.info, w = AN.res && AN.res.win; if (!v || !w || AN.mode === 'bar') return '';
    if (!v.still && !v.rest) return 'There is no still moment in this window, so horizontal velocity and distance are not anchored and are not to be trusted.';
    var tail = DS.t[w[1]] - DS.t[v.aLast];
    if (tail > 1) return 'The last still moment is at ' + DS.t[v.aLast].toFixed(1) + ' s, ' + tail.toFixed(1) + ' s before the end of the window: after it horizontal velocity and distance are summed without a correction and drift. Stand still for a second before stopping the recording.';
    return '';
  }

  // the page's own check of the horizontal sum: what it read at a still moment, where the truth is zero
  function residNote() {
    var v = VEL.info;
    return v && AN.mode !== 'bar' && v.resid != null && v.resid >= 0.5 ? 'Check of the horizontal sum: from one still moment to the next it came out ' + v.resid.toFixed(1) + ' m/s away from zero before the final correction, so expect errors of that order in the speeds in between.' : '';
  }

  // a summed speed no sprinter reaches says by itself that the velocity has drifted
  function driftNote() {
    var v = VEL.info;
    return v && AN.mode === 'steps' && (v.still > 0 || v.rest) && v.peakH > 12.5 ? 'The peak horizontal speed here is higher than any sprinter reaches, so the summed velocity has drifted: do not use the speeds and distances of this window.' : '';
  }

  // steps without a contact time because no flight separates them from a neighbouring landing
  function sharedNote(nos) {
    return 'No contact time for step' + (nos.length === 1 ? '' : 's') + ' ' + nos.join(', ') + ': no flight was found between ' + (nos.length === 1 ? 'it and a' : 'them and the') + ' neighbouring landing, as in the first steps of a start or when one landing is counted twice, so the time on the ground cannot be given to one step. ' + (nos.length === 1 ? 'It is' : 'They are') + ' left out of the mean contact.';
  }

  function analyse() {
    var s = accTotal(), t = DS.t, w = windowIdx(), res = { win: w, events: [], jumps: [] };
    if (!s) { AN.res = res; return res; }
    if (AN.mode === 'steps') {
      var ankle = AN.place === 'leg' && VEL.sag;
      if (AN.thr == null) AN.thr = ankle ? Math.max(2.5, Math.round((1 + 0.25 * (autoThr(s, w[0], w[1]) - 1) / 0.4) * 20) / 20) : autoThr(s, w[0], w[1]);
      res.thr = AN.thr; res.ankle = null;
      res.thigh = null;
      if (AN.place === 'thigh') { var tc = thighCycles(t, w[0], w[1]); res.events = tc.events; res.thigh = tc.cycles; res.thr = null; }
      else if (ankle) { var ak = ankleStrides(s, t, w[0], w[1], AN.thr); res.events = ak.events; res.ankle = ak.contacts; }
      else res.events = detectSteps(s, t, w[0], w[1], AN.thr);
      res.jumps = flightsNow(s, t, w);
      res.rows = stepRows(res, t);
      if (res.ankle) {
        res.rows.forEach(function (r, k) {
          r.contact = res.ankle[k].contact;
          r.flight = r.contact != null && r.interval != null ? r.interval - r.contact : null;
        });
      }
      // with a trial length, every number of the set is taken over the steps of the trial only
      res.trial = AN.place === 'thigh' ? null : trialCut(res, t);
      var e0 = 0, e1 = res.events.length - 1;
      if (res.trial && res.trial.ok) { e0 = res.trial.first; e1 = res.trial.last; }
      res.rows.forEach(function (r, k) { r.out = k < e0 || k > e1; });
      res.in = [e0, e1]; res.nIn = Math.max(0, e1 - e0 + 1);
      var iv = [], pk = [], inRows = res.rows.slice(e0, e1 + 1), k;
      for (k = e0 + 1; k <= e1; k++) iv.push(t[res.events[k]] - t[res.events[k - 1]]);
      for (k = e0; k <= e1; k++) pk.push(s[res.events[k]]);
      res.intervals = iv; res.iv = stats(iv); res.pk = stats(pk);
      if (e1 > e0) res.rate = (e1 - e0) / (t[res.events[e1]] - t[res.events[e0]]);
      // a step's flight and speed run on to the next landing, so the last step of the trial gives only its contact
      var body = res.trial && res.trial.ok ? inRows.slice(0, -1) : inRows;
      res.ctS = stats(inRows.filter(function (r) { return r.contact != null; }).map(function (r) { return r.contact; }));
      // steps whose stretch between two flights holds another landing too: no contact time (stepRows)
      res.shared = []; res.rows.forEach(function (r, q) { if (r.shared && !r.out) res.shared.push(q + 1); });
      res.flS = stats(body.filter(function (r) { return r.flight != null; }).map(function (r) { return r.flight; }));
      res.spS = stats(body.filter(function (r) { return r.speed != null; }).map(function (r) { return r.speed; }));
      // mean step length: the distance covered over the counted steps, divided by their number
      res.lnS = stats(body.filter(function (r) { return r.dist != null; }).map(function (r) { return r.dist; }));
      res.fast = -1; res.rows.forEach(function (r, q) { if (q >= e0 && q < e0 + body.length && r.speed != null && (res.fast < 0 || r.speed > res.rows[res.fast].speed)) res.fast = q; });
    } else if (AN.mode === 'bar') {
      res.bar = barReps();
    } else {
      res.jumps = flightsNow(s, t, w);
      res.fl = stats(res.jumps.map(function (j) { return j.flight; }));
      res.ht = stats(res.jumps.map(function (j) { return j.height; }));
      var withC = res.jumps.filter(function (j) { return j.contact != null; });
      res.ct = stats(withC.map(function (j) { return j.contact; }));
      res.rsi = stats(withC.map(function (j) { return j.rsi; }));
    }
    res.angles = rangeRows('Angle'); res.gyro = rangeRows('Angular velocity');
    AN.res = res;
    return res;
  }

  function renderAnalysis() {
    var res = analyse(), el = $('metrics'), html = '', w = res.win, t = DS.t;
    $('winLabel').textContent = w[2] ? 'A–B, ' + (t[w[1]] - t[w[0]]).toFixed(2) + ' s' : 'whole recording';
    $('placeSeg').style.display = AN.mode === 'steps' ? '' : 'none';
    $('loadBox').style.display = AN.mode === 'bar' || (AN.mode === 'steps' && AN.place !== 'thigh') ? '' : 'none';
    $('markBox').style.display = AN.mode === 'steps' && AN.place === 'trunk' ? '' : 'none';
    $('stopBox').style.display = AN.mode === 'steps' && AN.place === 'trunk' ? '' : 'none';
    $('trialBox').style.display = AN.mode === 'steps' && AN.place !== 'thigh' ? '' : 'none';
    $('methodSeg').style.display = AN.mode === 'steps' && AN.place === 'trunk' ? '' : 'none';
    $('lvlBox').style.display = AN.mode === 'steps' && AN.place === 'trunk' && AN.method !== 'benson' ? '' : 'none';
    lvlShow();
    var sq = AN.mode === 'bar' && (AN.lift === 'squat' || AN.lift === 'jump') && !curveOn();
    $('curveBox').style.display = AN.mode === 'bar' && AN.lift === 'squat' ? '' : 'none'; $('curveBtn').setAttribute('aria-pressed', AN.curve ? 'true' : 'false');
    $('loadLabel').textContent = AN.mode === 'steps' ? 'Sled load' : AN.lift === 'lpss' ? 'Moving mass' : 'Load';
    $('liftSeg').style.display = AN.mode === 'bar' ? '' : 'none';
    $('thrBox').style.display = sq || (AN.mode === 'steps' && AN.place !== 'thigh') ? '' : 'none';
    if (sq) $('thrVal').textContent = res.bar && res.bar.depthThr != null ? 'depth ≥ ' + Math.round(res.bar.depthThr * 100) + ' cm' : '';
    else if (res.thr != null && AN.place !== 'thigh') $('thrVal').textContent = res.thr.toFixed(2) + ' g';
    if (!accTotal()) { el.innerHTML = '<p class="empty">This file has no acceleration columns, so steps and jumps cannot be detected.</p>'; return; }

    if (AN.mode === 'steps' && AN.place === 'thigh') {
      html += thighHtml(res);
    } else if (AN.mode === 'steps') {
      var n = res.nIn, leg = AN.place === 'leg', one = leg ? 'stride' : 'step', many = leg ? 'strides' : 'steps', TR = res.trial, cutOn = !!(TR && TR.ok);
      if (res.events.length < 2) {
        html += '<p class="empty">' + (res.events.length ? 'One peak' : 'No peaks') + ' above ' + res.thr.toFixed(2) + ' g in this window. Lower the threshold, or place A and B around the part you want to analyse.</p>';
      } else if (n < 2) {
        html += '<p class="empty">Fewer than two ' + many + ' land within the trial length of ' + TR.len + ' m, so there is nothing to average. Check the length, or clear it to count every ' + one + '.</p>';
      } else {
        html += '<div class="stats">';
        html += stat(n, '', cutOn ? many + ' in the ' + (Math.round(TR.len * 10) / 10) + ' m trial' : many + ' detected');
        if (cutOn) html += stat(TR.time.toFixed(2), 's', 'time, rough');
        html += stat(res.rate.toFixed(2), '/s', 'mean ' + one + ' rate');
        var fastI = 0; res.intervals.forEach(function (x, q) { if (x < res.intervals[fastI]) fastI = q; });
        html += stat((1 / res.iv.min).toFixed(2), '/s', 'max ' + one + ' rate, no. ' + (res.in[0] + fastI + 1));
        if (leg) html += stat((2 * res.rate).toFixed(2), '/s', 'steps per second, both legs');
        html += stat(ms(res.iv.mean), 'ms', 'mean ' + one);
        html += stat(ms(res.iv.min) + '–' + ms(res.iv.max), 'ms', 'shortest to longest');
        html += stat((100 * res.iv.sd / res.iv.mean).toFixed(1), '%', 'variation');
        html += stat(res.pk.max.toFixed(1), 'g', 'hardest landing');
        if (res.ctS) html += stat(ms(res.ctS.mean), 'ms', 'mean contact');
        if (res.flS) html += stat(ms(res.flS.mean), 'ms', leg ? 'mean swing' : 'mean flight');
        if (res.spS) {
          html += stat(res.spS.mean.toFixed(2), 'm/s', 'mean speed');
          html += stat(res.rows[res.fast].speed.toFixed(2), 'm/s', 'top speed, ' + one + ' no. ' + (res.fast + 1));
          if (res.lnS && res.lnS.n) html += stat(res.lnS.mean.toFixed(2), 'm', 'mean ' + one + ' length');
        }
        html += '</div>';
        var sp = !!res.spS, cap = one.charAt(0).toUpperCase() + one.slice(1);
        html += '<table class="tbl"><thead><tr><th>' + cap + '</th><th>Interval</th><th>Contact</th><th>' + (leg ? 'Swing' : 'Flight') + '</th>' + (sp ? '<th>Speed</th><th>Length</th>' : '') + '</tr></thead><tbody>';
        res.rows.forEach(function (r, k) {
          html += '<tr' + (r.out ? ' class="out"' : '') + '><td>' + (k + 1) + '</td><td>' + (r.interval != null ? ms(r.interval) + ' ms' : '–') + '</td><td>' + (r.contact != null ? ms(r.contact) + ' ms' : '–') + '</td><td>' + (r.flight != null ? ms(r.flight) + ' ms' : '–') + '</td>' +
            (sp ? '<td>' + (r.speed != null ? r.speed.toFixed(2) + ' m/s' : '–') + '</td><td>' + (r.length != null ? r.length.toFixed(2) + ' m' : '–') + '</td>' : '') + '</tr>';
        });
        html += '</tbody></table>';
        var notes = [];
        if (TR) notes.push(trialNote(TR, many));
        if (leg) notes.push('Ankle strides are found from the “Sagittal” rotation trace: each long positive hump is a forward swing. Touchdown is the sudden jump in acceleration that follows it. Toe-off is where the rotation, after a small upward bump at push-off, dives as the heel comes up. The bars under the acceleration and rotation traces mark each contact; swing is the rest of the stride. Against published photocell data for running at 15 to 25 km/h, this rule’s contact times were within 20 ms in 85% of steps (median error −4 ms).');
        if (!sp) notes.push('Speed per ' + one + ' needs a still moment in the window, such as a standing start or stop, to anchor the horizontal velocity.');
        else notes.push('Speed and length come from the integrated horizontal velocity, so treat them as rough. Speed is the mean over the ' + one + ', and the top speed is the fastest ' + one + ': within one ' + one + ' the sensor itself swings about 1 m/s faster and slower than the body, so the instantaneous peak in the velocity table below reads higher and is not a running speed.' + (leg ? '' : ' Length is half the distance covered over the step and the one before it: the moment of a single step cannot be told well enough from this sensor to split a stride between the two legs, and doing so made the lengths alternate long and short.'));
        if (!leg) {
          if (VEL.method === 'benson') notes.unshift('Contact follows Benson et al. (2019): touchdown at the braking peak of the fore-aft acceleration, toe-off from the fore-aft signal before the next touchdown. The fore-aft axis was found from the data.');
          else if (AN.method === 'benson') notes.unshift('Benson’s rule needs at least three running steps in the window, so the free-fall rule was used here.');
          else if (VEL.method === 'cal') notes.unshift('Contact follows the linear formula: −15 ms + 0.367 × the original free-fall contact + 0.203 × the stride time (here ' + ms(calibrated.stride) + ' ms). Against published photocell data at 15 to 25 km/h, on runners left out of the fit, 76% of steps were within 20 ms (median error −1 ms), against 46% for the free-fall rule alone. It shrinks differences between runners to about 0.4 of their raw size, because about half of those raw differences come from the mounting, not the running. To follow one athlete over time with the same mounting, “Original” keeps changes at full size. Outside 15 to 25 km/h, as in sprinting, the correction is less certain.');
          else if (AN.method === 'cal') notes.unshift('The linear formula needs at least three steps in the window, so the original rule was used here.');
          else notes.unshift('Contact follows the original free-fall rule: on the ground while vertical acceleration is above the flight floor.');
          if (res.shared.length) notes.splice(1, 0, sharedNote(res.shared));
        }
        html += '<p class="empty">' + notes.join(' ') + '</p>';
      }
    } else if (AN.mode === 'bar') {
      html += barHtml(res);
    } else {
      var J = res.jumps;
      if (!J.length) {
        html += '<p class="empty">No flight phase found between two contacts. Flights show best with the sensor on the lower back or hip.</p>';
      } else {
        html += '<div class="stats">';
        html += stat(J.length, '', J.length === 1 ? 'flight phase' : 'flight phases');
        html += stat(ms(res.fl.mean), 'ms', 'mean flight');
        html += stat((100 * res.ht.mean).toFixed(1), 'cm', 'mean height');
        html += stat((100 * res.ht.max).toFixed(1), 'cm', 'best height');
        if (res.ct) { html += stat(ms(res.ct.mean), 'ms', 'mean contact'); html += stat(res.rsi.mean.toFixed(2), '', 'reactive strength, m/s'); }
        if (VEL.info && VEL.info.level && VEL.info.takeoff.length) html += stat((VEL.info.takeoff.reduce(function (x, y) { return x + y; }, 0) / VEL.info.takeoff.length).toFixed(2), 'm/s', 'mean take-off speed, integrated');
        html += '</div>';
        html += '<table class="tbl"><thead><tr><th>Jump</th><th>Contact</th><th>Flight</th><th>Height</th><th>RSI</th></tr></thead><tbody>';
        J.forEach(function (j, k) {
          html += '<tr><td>' + (k + 1) + '</td><td>' + (j.contact != null ? ms(j.contact) + ' ms' : '–') + '</td><td>' + ms(j.flight) + ' ms</td><td>' + (100 * j.height).toFixed(1) + ' cm</td><td>' + (j.rsi != null ? j.rsi.toFixed(2) : '–') + '</td></tr>';
        });
        html += '</tbody></table>';
      }
    }
    if (AN.mode !== 'bar' && res.angles && res.angles.rows.length) {
      html += '<table class="tbl"><thead><tr><th>Angle</th><th>Min</th><th>Max</th><th>Range</th>' + (res.gyro ? '<th>Peak rate</th>' : '') + '</tr></thead><tbody>';
      res.angles.rows.forEach(function (r, k) {
        var gy = res.gyro && res.gyro.rows.filter(function (q) { return q.label === r.label; })[0];
        html += '<tr><td>' + r.label + '</td><td>' + minus(r.min.toFixed(1)) + '°</td><td>' + minus(r.max.toFixed(1)) + '°</td><td>' + r.range.toFixed(1) + '°</td>' + (gy ? '<td>' + Math.round(gy.peak) + ' °/s</td>' : (res.gyro ? '<td>–</td>' : '')) + '</tr>';
      });
      html += '</tbody></table>';
    }
    if (AN.mode !== 'bar' && !(AN.mode === 'steps' && AN.place === 'thigh')) html += velocityHtml();
    el.innerHTML = html;
  }

  function summaryText() {
    var res = AN.res || analyse(), t = DS.t, w = res.win, L = [];
    var when = ''; try { when = new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: DS.naiveTime ? 'UTC' : undefined }).format(new Date(DS.startMs)); } catch (e) {}
    L.push(shortName(DS.device) + (when ? ', ' + when : '') + ', ' + fmtRate(DS.fs));
    L.push(w[2] ? 'Window A–B: ' + t[w[0]].toFixed(3) + '–' + t[w[1]].toFixed(3) + ' s (' + (t[w[1]] - t[w[0]]).toFixed(3) + ' s)' : 'Window: whole recording, ' + DS.dur.toFixed(2) + ' s');
    if (AN.mode === 'steps' && AN.place === 'thigh' && res.thigh) {
      var TC = res.thigh.filter(function (c) { return c.ok; });
      if (TC.length) {
        var tm = 0, rm = 0, tmin = Infinity; TC.forEach(function (c) { tm += c.time; rm += c.rom; if (c.time < tmin) tmin = c.time; }); tm /= TC.length; rm /= TC.length;
        L.push('Thigh: ' + TC.length + ' cycles, mean rate ' + (1 / tm).toFixed(2) + '/s, max ' + (1 / tmin).toFixed(2) + '/s, mean range ' + rm.toFixed(0) + '°');
        L.push('Per cycle (ms, range °, up °/s, down °/s): ' + TC.map(function (c) { return ms(c.time) + ' ' + c.rom.toFixed(0) + ' ' + Math.round(c.flex) + ' ' + Math.round(c.ext); }).join('; '));
      }
    }
    if (AN.mode === 'steps' && AN.place !== 'thigh' && res.nIn > 1) {
      var leg = AN.place === 'leg', one = leg ? 'stride' : 'step', TR = res.trial;
      var SI = VEL.info && VEL.info.stop;
      if (SI) {
        var gv = [];
        if (SI.given) gv.push('distance to the stop ' + SI.given + ' m' + (SI.sum != null ? ' (the sensor alone summed ' + SI.sum.toFixed(1) + ' m)' : ''));
        if (SI.mark) gv.push(SI.mark.d + ' m in ' + SI.mark.t.toFixed(2) + ' s' + (SI.markSum != null ? ' (the sensor alone was at ' + SI.markSum.toFixed(1) + ' m by then)' : ''));
        L.push('Measured: ' + gv.join('; ') + '. ' + (SI.used ? 'To agree, the speeds were multiplied by ' + SI.scale.toFixed(2) + (Math.abs(SI.add) >= 0.05 ? ', then ' + (SI.add < 0 ? 'lowered early and raised late' : 'raised early and lowered late') + ' in the run by up to ' + Math.abs(SI.add).toFixed(1) + ' m/s' : '') + '.'
          : 'Not used: ' + (SI.why === 'open' ? 'the run does not end in a still moment in this recording.' : SI.why === 'far' ? 'too far from what the sensor summed; check the numbers.' : SI.why === 'late' ? 'the run ends before that time.' : SI.why === 'close' ? 'the mark is too close to the start or the stop to be of use.' : 'no run found between still moments.')));
      }
      var sl = sledNow(); if (sl) L.push('Sled trial: ' + sl.load + ' kg on the sled over ' + sl.dist + ' m.');
      if (TR && TR.ok) L.push('Trial: ' + (Math.round(TR.len * 10) / 10) + ' m from the last still moment before the run. Time: ' + TR.time.toFixed(2) + ' s from the first movement to that distance (distance summed from the acceleration, rough: a few tenths of a second' + (TR.closed ? '' : ', no still moment after the run') + '). The numbers below are for its ' + res.nIn + ' ' + one + 's; ' + TR.after + ' later ' + one + (TR.after === 1 ? '' : 's') + ' left out.' + (TR.landings != null && TR.landings > res.nIn ? ' The contact rule sees ' + TR.landings + ' landings in the trial: ' + (TR.landings - res.nIn) + (TR.landings - res.nIn === 1 ? ' softer one is' : ' softer ones are') + ' under the threshold of ' + res.thr.toFixed(2) + ' g.' : ''));
      else if (TR) L.push(trialNote(TR, one + 's'));
      L.push(res.nIn + ' ' + one + 's, ' + res.rate.toFixed(2) + '/s' + (leg ? ' (about ' + (2 * res.rate).toFixed(2) + ' steps/s)' : '') + ', mean ' + ms(res.iv.mean) + ' ms, ' + ms(res.iv.min) + '–' + ms(res.iv.max) + ' ms, max rate ' + (1 / res.iv.min).toFixed(2) + '/s, variation ' + (100 * res.iv.sd / res.iv.mean).toFixed(1) + '%, peak ' + res.pk.max.toFixed(1) + ' g');
      L.push('Intervals (ms): ' + res.intervals.map(ms).join(' '));
      if (res.ctS && AN.place === 'leg') L.push('Contact, ankle: mean ' + ms(res.ctS.mean) + ' ms (' + ms(res.ctS.min) + '–' + ms(res.ctS.max) + ')' + (res.flS ? '; swing: mean ' + ms(res.flS.mean) + ' ms' : ''));
      if (res.ctS && AN.place !== 'leg') L.push('Contact (' + (VEL.method === 'benson' ? 'Benson 2019' : VEL.method === 'cal' ? 'linear formula' : 'original free-fall rule') + '): mean ' + ms(res.ctS.mean) + ' ms (' + ms(res.ctS.min) + '–' + ms(res.ctS.max) + ')' + (res.flS ? '; flight: mean ' + ms(res.flS.mean) + ' ms (' + ms(res.flS.min) + '–' + ms(res.flS.max) + ')' : ''));
      if (AN.place !== 'leg' && res.shared && res.shared.length) L.push(sharedNote(res.shared));
      if (res.spS) L.push('Speed per ' + one + ' (rough): mean ' + res.spS.mean.toFixed(2) + ' m/s, top speed ' + res.rows[res.fast].speed.toFixed(2) + ' m/s at no. ' + (res.fast + 1) + (res.lnS && res.lnS.n ? ', mean ' + one + ' length ' + res.lnS.mean.toFixed(2) + ' m' : '') + '; m/s: ' + res.rows.filter(function (r, q) { return !r.out && r.speed != null && !(TR && TR.ok && q === res.in[1]); }).map(function (r) { return r.speed.toFixed(2); }).join(' '));
    } else if (AN.mode === 'jumps' && res.jumps.length) {
      L.push(res.jumps.length + ' flight phases, mean flight ' + ms(res.fl.mean) + ' ms, mean height ' + (100 * res.ht.mean).toFixed(1) + ' cm, best ' + (100 * res.ht.max).toFixed(1) + ' cm' + (res.ct ? ', mean contact ' + ms(res.ct.mean) + ' ms, RSI ' + res.rsi.mean.toFixed(2) : ''));
      L.push('Jumps: ' + res.jumps.map(function (j, k) { return (k + 1) + ') ' + (j.contact != null ? ms(j.contact) + '/' : '') + ms(j.flight) + ' ms, ' + (100 * j.height).toFixed(1) + ' cm'; }).join('; '));
    }
    if (AN.mode === 'bar' && VEL.plate && VEL.plate.applied) L.push('Sensor on a plate, ' + (VEL.plate.dist * 100).toFixed(1) + ' cm from the bar axis (from ' + VEL.plate.turns.toFixed(1) + ' turns of spin at rest); the spin is taken out of the velocities');
    if (AN.mode === 'bar' && res.bar && res.bar.reps.length) {
      var BB = res.bar;
      L.push(BB.reps.length + (BB.curve ? ' pushes, squat force curve test' : BB.lift === 'squat' ? ' squats' : BB.lift === 'jump' ? ' jump squats' : BB.lift === 'snatch' ? ' snatches' : BB.lift === 'lpss' ? ' leg press pushes' : ' lifts') + (BB.load ? (BB.lift === 'lpss' ? ', moving mass ' : ' at ') + BB.load + ' kg' : '') + (BB.lift === 'lpss' && BB.lpss.incline != null ? ', rail incline ' + Math.round(BB.lpss.incline) + '°' : ''));
      BB.reps.forEach(function (r, i) {
        var x = (BB.lift === 'lpss' ? 'Push ' : 'Rep ') + (i + 1) + ': ';
        if (BB.lift === 'lpss') { L.push(x + 'push ' + ms(r.push) + ' ms, to peak ' + ms(r.tpk) + ' ms, release ' + r.v.toFixed(2) + ' m/s' + (r.air != null ? ', air ' + ms(r.air) + ' ms' : '') + (BB.load ? ', peak force ' + Math.round(r.Fpk) + ' N, mean ' + Math.round(r.Fmean) + ' N, impulse ' + r.Imp.toFixed(0) + ' N·s' : ', peak force ' + r.fpk.toFixed(2) + ' sled weights')); return; }
        if (BB.curve) { L.push(x.replace('Rep ', 'Beep ').replace(/\d+/, r.no) + [r.lo == null ? 'not lifted' : 'lifted at ' + ms(r.lo) + ' ms'].concat(CURVE.at.map(function (s) { return curveSay(curveAt(r, s), BB.load) + ' at ' + Math.round(s * 1000) + ' ms'; }), ['peak ' + curveSay(curveTop(r), BB.load)]).join(', ').replace(/&lt;/g, '<')); return; }
        if (BB.lift === 'jump') x += 'take-off ' + r.vto.toFixed(2) + ' m/s, flight ' + (r.flight != null ? ms(r.flight) + ' ms' : 'not found') + ', height ' + (r.hF != null ? (r.hF * 100).toFixed(1) + ' cm from flight time / ' : '') + (r.hV * 100).toFixed(1) + ' cm from take-off velocity' + (r.hDiff ? ' (heights disagree)' : '') + ', depth ' + (r.depth * 100).toFixed(0) + ' cm, descent ' + r.down.toFixed(2) + ' s, push ' + r.time.toFixed(2) + ' s, mean ' + r.mean.toFixed(2) + ' m/s, propulsive ' + r.prop.toFixed(2) + ', peak ' + r.peak.toFixed(2) + ' m/s';
        else if (BB.lift === 'snatch') x += 'peak ' + r.peak.toFixed(2) + ' m/s, peak height ' + (r.height * 100).toFixed(0) + ' cm' + (r.caught ? ', drop ' + (r.drop * 100).toFixed(0) + ' cm, catch ' + (r.catchH * 100).toFixed(0) + ' cm, finish ' + (r.finishH * 100).toFixed(0) + ' cm, recovery ' + r.recMean.toFixed(2) + ' m/s' : ', no catch found');
        else {
          x += 'mean ' + r.mean.toFixed(2) + ' m/s, propulsive ' + r.prop.toFixed(2) + ', peak ' + r.peak.toFixed(2) + ' m/s, range ' + (r.rom * 100).toFixed(0) + ' cm, ' + r.time.toFixed(2) + ' s';
          if (r.depth != null) x += ', depth ' + (r.depth * 100).toFixed(0) + ' cm, descent ' + r.down.toFixed(2) + ' s';
          if (r.off != null) x += ', bar off the shoulders ' + ms(r.off) + ' ms';
        }
        if (BB.load) x += ', mean power ' + Math.round(r.mp) + ' W, peak ' + Math.round(r.pp) + ' W';
        L.push(x);
      });
      return L.join('\n');
    }
    if (res.angles) res.angles.rows.forEach(function (r) {
      var gy = res.gyro && res.gyro.rows.filter(function (q) { return q.label === r.label; })[0];
      L.push('Angle ' + r.label + ': ' + r.min.toFixed(1) + ' to ' + r.max.toFixed(1) + '°, range ' + r.range.toFixed(1) + '°' + (gy ? ', peak ' + Math.round(gy.peak) + ' °/s' : ''));
    });
    // horizontal figures are given only when something anchors them, and with what is known about the anchoring
    var hOk = VEL.info && (VEL.info.still > 0 || VEL.info.rest), an = anchorNote();
    if (VEL.info) L.push('Velocity (integrated' + (VEL.info.rest ? ', end at rest' : '') + '): peak up ' + VEL.info.peakUp.toFixed(2) + ' m/s, peak down ' + VEL.info.peakDown.toFixed(2) + ' m/s' + (hOk ? ', peak horizontal ' + VEL.info.peakH.toFixed(2) + ' m/s' + (AN.mode === 'steps' && AN.place !== 'thigh' ? ' (instantaneous, at the sensor; the running speed is the speed per step)' : '') : ''));
    if (VEL.info) L.push('Displacement: highest ' + VEL.info.dUp.toFixed(2) + ' m, lowest ' + VEL.info.dDown.toFixed(2) + ' m' + (hOk ? ', horizontal at end ' + VEL.info.dEndH.toFixed(2) + ' m' : ''));
    if (an) L.push(an);
    if (residNote()) L.push(residNote());
    if (driftNote()) L.push(driftNote());
    return L.join('\n');
  }

  function share() {
    var txt = summaryText();
    if (navigator.share) { navigator.share({ text: txt }).catch(function () {}); return; }
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(txt).then(function () { toast('Summary copied'); }, function () { window.prompt('Copy the summary', txt); });
    else window.prompt('Copy the summary', txt);
  }

  function velocityHtml() {
    var v = VEL.info; if (!v) return '';
    var h = '<table class="tbl"><thead><tr><th>Integrated</th><th>Peak up</th><th>Peak down</th><th>Peak horiz.</th><th>End, up</th><th>End, horiz.</th></tr></thead><tbody>' +
      '<tr><td>Velocity, m/s</td><td>' + v.peakUp.toFixed(2) + '</td><td>' + minus(v.peakDown.toFixed(2)) + '</td><td>' + v.peakH.toFixed(2) + '</td><td>' + minus(v.endUp.toFixed(2)) + '</td><td>' + v.endH.toFixed(2) + '</td></tr>' +
      '<tr><td>Displacement, m</td><td>' + v.dUp.toFixed(2) + '</td><td>' + minus(v.dDown.toFixed(2)) + '</td><td>' + v.dH.toFixed(2) + '</td><td>' + minus(v.dEndUp.toFixed(2)) + '</td><td>' + v.dEndH.toFixed(2) + '</td></tr></tbody></table>';
    var warn = [];
    if (!v.still && !v.level) warn.push('Velocity starts from zero at the beginning of the window, and the sensor is never still in it. Include a still moment, or place marker A at one.');
    else { var an = anchorNote(); if (an) warn.push(an); }
    if (residNote()) warn.push(residNote());
    if (driftNote()) warn.push(driftNote());
    if (v.closure && v.closure.spans > 0 && v.closure.tilt >= 2) warn.push('Between still moments “up” had tipped by up to ' + v.closure.tilt.toFixed(0) + '°; that tilt is spread back over the motion before summing, which brings the speed at the closing still moment near zero but leaves the middle of the run rough.');
    if (AN.mode === 'steps' && AN.place !== 'thigh' && AN.res && AN.res.spS && AN.res.spS.n) warn.push('“Peak horiz.” is the highest instantaneous speed of the sensor. On a runner’s back it swings about 1 m/s above and below the body’s speed within every step, so the running speed is the speed per step in the table above (top speed ' + AN.res.rows[AN.res.fast].speed.toFixed(2) + ' m/s).');
    if (v.clipped) warn.push('The accelerometer reached its ±16 g limit in this window, so velocity after that point is unreliable.');
    if (v.level) warn.push('Vertical values are pinned at ' + v.flights + ' flight' + (v.flights === 1 ? '' : 's') + ', so they hold across them. Horizontal speed is only pinned where the sensor stands still, and stays rough in between.');
    else if (v.dur > 2 && !v.rest) warn.push('Integrated velocity drifts, and displacement drifts faster still. Keep the window to a second or two, or switch on “End at rest” if the sensor is still at the end.');
    if (warn.length) h += '<p class="empty">' + warn.join(' ') + '</p>';
    return h;
  }

  function profSvg(R, key, scale, label, whole) {
    if (!R.length) return '';
    var W = 360, H = 170, L = 44, Rr = 8, T = 10, Bm = 26, x1 = 0, y1 = 0, toks = ['ink', 'sx', 'sy', 'sz', 'sv', 'sf'];
    R.forEach(function (r) { x1 = Math.max(x1, r[key].length / DS.fs - r.pre); r[key].forEach(function (f) { y1 = Math.max(y1, f * scale); }); });
    var y0 = 0, xs = 0, X = function (x) { return L + (x - xs) / (x1 - xs || 1) * (W - L - Rr); }, Y = function (y) { return T + (1 - (y - y0) / (y1 - y0 || 1)) * (H - T - Bm); };
    var h = '<svg class="fprof" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="' + label + '">';
    var ys = niceStep((y1 || 1) / 4), xsT = niceStep((x1 - xs || 1) / 5), v;
    for (v = 0; v <= y1 + 1e-9; v += ys) h += '<line x1="' + L + '" x2="' + (W - Rr) + '" y1="' + Y(v).toFixed(1) + '" y2="' + Y(v).toFixed(1) + '" style="stroke:var(--grid)"/><text x="' + (L - 4) + '" y="' + (Y(v) + 4).toFixed(1) + '" text-anchor="end" style="fill:var(--muted);font-size:11px">' + (whole ? Math.round(v) : v.toFixed(v < 1 ? 2 : 1)) + '</text>';
    for (v = 0; v <= x1 + 1e-9; v += xsT) h += '<text x="' + X(v).toFixed(1) + '" y="' + (H - 8) + '" text-anchor="middle" style="fill:var(--muted);font-size:11px">' + Math.round(v * 1000) + '</text>';
    h += '<line x1="' + X(0).toFixed(1) + '" x2="' + X(0).toFixed(1) + '" y1="' + T + '" y2="' + (H - Bm) + '" style="stroke:var(--line)"/>';
    R.forEach(function (r, i) {
      var pts = r[key].map(function (f, j) { return X(j / DS.fs - r.pre).toFixed(1) + ',' + Y(Math.max(0, f * scale)).toFixed(1); }).join(' ');
      h += '<polyline points="' + pts + '" fill="none" style="stroke:var(--' + toks[i % toks.length] + ');stroke-width:1.6"/>';
      // rep numbers in the top right, each in the colour of its line
      h += '<text x="' + (W - Rr - 2 - 14 * (R.length - 1 - i)) + '" y="' + (T + 10) + '" text-anchor="end" style="fill:var(--' + toks[i % toks.length] + ');font-size:11px;font-weight:600">' + (i + 1) + '</text>';
    });
    h += '<text x="' + L + '" y="' + (H - 8) + '" style="fill:var(--muted);font-size:11px" text-anchor="start" dx="-40">ms</text></svg>';
    return h;
  }

  // force on the leg-press pad against time, one line per push
  function forceSvg(R, load) { return profSvg(R, 'prof', load ? load * 9.80665 : 1, 'Force against time for each push, from the start of the push', !!load); }

  // power against time for each lift, one line per rep: the load times (force per kilogram x velocity), or per kilogram of load when no load is entered
  function powerSvg(R, load) { return profSvg(R.filter(function (r) { return r.pprof; }), 'pprof', load || 1, 'Power against time for each rep, from the start of the rise', !!load); }

  function lpssHtml(B) {
    var R = B.reps, P = B.lpss, h = '', ld = B.load;
    if (!R.length) return '<p class="empty">No push found. A push is counted when the pad accelerates by at least 0.1 g along its rail. Fix the sensor to the moving pad, and hold still for a moment before the set.</p>';
    var tbl = function (head, row) { return '<table class="tbl"><thead><tr><th>Push</th>' + head.map(function (x) { return '<th>' + x + '</th>'; }).join('') + '</tr></thead><tbody>' + R.map(function (r, i) { return '<tr><td>' + (i + 1) + '</td>' + row(r).map(function (x) { return '<td>' + x + '</td>'; }).join('') + '</tr>'; }).join('') + '</tbody></table>'; };
    var bi = 0, k; for (k = 0; k < R.length; k++) if (R[k].v > R[bi].v) bi = k;
    var mp = 0; R.forEach(function (r) { mp += r.push; }); mp /= R.length;
    h += '<div class="stats">' + stat(R.length, '', R.length === 1 ? 'push' : 'pushes') + stat(R[bi].v.toFixed(2), 'm/s', 'best release speed, push ' + (bi + 1)) + stat(ms(mp), 'ms', 'mean push time');
    if (ld) { var bf = 0; for (k = 0; k < R.length; k++) if (R[k].Fpk > R[bf].Fpk) bf = k; h += stat(Math.round(R[bf].Fpk), 'N', 'best peak force, push ' + (bf + 1)); }
    else { var ba = 0; for (k = 0; k < R.length; k++) if (R[k].fpk > R[ba].fpk) ba = k; h += stat(R[ba].fpk.toFixed(2), '×', 'best peak force, in sled weights'); }
    if (P.incline != null) h += stat(Math.round(P.incline), '°', 'rail incline, from the data');
    h += '</div>';
    h += '<p class="empty" style="margin:10px 0 0">Force profile of each push, from its start (0 ms) to release, ' + (ld ? 'in newtons' : 'in multiples of the sled’s weight (enter the moving mass for newtons)') + ':</p>' + forceSvg(R, ld);
    h += tbl(['Push time', 'To peak', 'Release speed', 'Air time'].concat(R.some(function (r) { return r.vAir != null; }) ? ['Speed from air'] : []), function (r) {
      return [ms(r.push) + ' ms', ms(r.tpk) + ' ms', r.v.toFixed(2) + ' m/s', r.air == null ? '–' : ms(r.air) + ' ms'].concat(R.some(function (q) { return q.vAir != null; }) ? [r.vAir == null ? '–' : r.vAir.toFixed(2) + ' m/s'] : []); });
    if (ld) h += tbl(['Peak force', 'Mean force', 'Impulse', 'Peak RFD', 'Peak power'], function (r) { return [Math.round(r.Fpk) + ' N', Math.round(r.Fmean) + ' N', r.Imp.toFixed(0) + ' N·s', (r.RFD / 1000).toFixed(1) + ' kN/s', Math.round(r.Ppk) + ' W']; });
    else h += tbl(['Peak accel.', 'Peak force', 'Mean force'], function (r) { return [r.apk.toFixed(2) + ' g', r.fpk.toFixed(2) + ' ×', r.fmean.toFixed(2) + ' ×']; });
    var notes = ['Each push runs from the moment the pad starts to move to the release, where the force on it drops to zero; it is shaded strongly on the Velocity trace, and the pad’s flight back to the stops lightly. Force is the moving mass × (acceleration along the rail + g × sine of the incline); friction is ignored, so it reads a little low. The force you build up before the pad leaves the stops does not show: the sensor only feels the pad once it moves.'];
    if (!ld) notes.push('Enter the moving mass (sled plus plates) to get force, impulse, rate of force development and power.');
    else notes.push('Peak RFD (rate of force development) is the steepest rise in force over any 10 ms of the push, two samples at 200 Hz; over so short a span it follows the sharpest part of the rise, and is more sensitive to noise than a longer window.');
    notes.push('This setting is for a push and release, where the pad leaves the feet. It does not measure a normal, full-range leg press with the feet on the pad: there the force never drops to zero, so the push would be cut where the pad is fastest.');
    notes.push('“Air time” is from release to the pad’s return to the stops; with the incline, it gives an independent release speed (“Speed from air”). The two speeds should agree when the sensor is on the pad.');
    if (P.share < 0.8 || P.rot > 60) notes.unshift('The sensor is not moving along one line: only ' + Math.round(P.share * 100) + '% of its motion lies along the main axis, and it turned at up to ' + Math.round(P.rot) + ' °/s during the pushes. On a leg or foot it follows the limb, not the pad, so force and speed here are approximate. Fix it to the pad for force.');
    return h + '<p class="empty">' + notes.join(' ') + '</p>';
  }

  function barHtml(res) {
    var B = res.bar, h = '';
    if (!B) return '<p class="empty">This mode needs both acceleration and rotation data.</p>';
    var R = B.reps, sq = B.lift === 'squat', sn = B.lift === 'snatch', cm = function (x) { return (x * 100).toFixed(0) + ' cm'; };
    if (B.lift === 'lpss') return lpssHtml(B);
    if (B.curve) return curveHtml(B);
    if (B.lift === 'jump') return jumpHtml(B);
    if (!R.length) {
      if (sq) return '<p class="empty">No squat found. A rep is a descent of at least ' + cm(B.depthThr) + ' followed by a rise. Lower the depth with the − button, or stand still for a moment before the set so the velocity can be set to zero.</p>';
      if (sn) return '<p class="empty">No snatch found. A lift is counted when the bar rises at least 45 cm from rest and reaches 0.9 m/s. Start the recording with the bar motionless on the floor.</p>';
      return '<p class="empty">No lift found. A lift is counted when the bar rises at least 8 cm and reaches 0.2 m/s. Keep the bar motionless for a moment before and after each rep, so its velocity can be reset to zero.</p>';
    }
    var best = 0, bp = 0, k, offs = R.filter(function (r) { return r.off != null; });
    for (k = 0; k < R.length; k++) { if (R[k].mean > R[best].mean) best = k; if (R[k].peak > R[bp].peak) bp = k; }
    var avg = function (f) { var x = 0, c = 0; R.forEach(function (r) { var y = f(r); if (y != null) { x += y; c++; } }); return c ? x / c : null; };
    h += '<div class="stats">';
    h += stat(R.length, '', R.length === 1 ? 'lift' : 'lifts');
    if (sn) {
      h += stat(R[bp].peak.toFixed(2), 'm/s', 'best peak velocity, rep ' + (bp + 1));
      h += stat(avg(function (r) { return r.peak; }).toFixed(2), 'm/s', 'average peak velocity');
      h += stat((avg(function (r) { return r.height; }) * 100).toFixed(0), 'cm', 'mean peak height');
      var ad = avg(function (r) { return r.drop; }); if (ad != null) h += stat((ad * 100).toFixed(0), 'cm', 'mean drop under the bar');
    } else {
      h += stat(R[best].mean.toFixed(2), 'm/s', 'best mean velocity, rep ' + (best + 1));
      h += stat(avg(function (r) { return r.mean; }).toFixed(2), 'm/s', 'average mean velocity');
      if (R.length > 1) h += stat(Math.max(0, (R[best].mean - R[R.length - 1].mean) / R[best].mean * 100).toFixed(0), '%', 'velocity loss, best to last');
      h += stat(R[bp].peak.toFixed(2), 'm/s', 'best peak velocity, rep ' + (bp + 1));
      if (sq) h += stat((avg(function (r) { return r.depth; }) * 100).toFixed(0), 'cm', 'mean depth');
      else h += stat((avg(function (r) { return r.rom; }) * 100).toFixed(0), 'cm', 'mean range of motion');

    }
    if (B.load) {
      var bm = 0, bpk = 0; for (k = 0; k < R.length; k++) { if (R[k].mp > R[bm].mp) bm = k; if (R[k].pp > R[bpk].pp) bpk = k; }
      h += stat(Math.round(R[bm].mp), 'W', 'best mean power, rep ' + (bm + 1));
      h += stat(Math.round(R[bpk].pp), 'W', 'best peak power, rep ' + (bpk + 1));
    }
    h += '</div>';
    h += '<p class="empty" style="margin:10px 0 0">Power profile of each rep, from the start of the ' + (sn ? 'pull' : 'rise') + ' (0 ms), ' + (B.load ? 'in watts' : 'in watts per kilogram of load (enter the load for watts)') + ':</p>' + powerSvg(R, B.load);
    var tbl = function (head, row) { return '<table class="tbl"><thead><tr><th>Rep</th>' + head.map(function (x) { return '<th>' + x + '</th>'; }).join('') + '</tr></thead><tbody>' + R.map(function (r, i) { return '<tr><td>' + (i + 1) + '</td>' + row(r).map(function (x) { return '<td>' + x + '</td>'; }).join('') + '</tr>'; }).join('') + '</tbody></table>'; };
    var mps = function (x) { return x == null ? '–' : x.toFixed(2) + ' m/s'; }, sec = function (x) { return x == null ? '–' : x.toFixed(2) + ' s'; }, cmn = function (x) { return x == null ? '–' : cm(x); };
    if (sn) {
      h += tbl(['Peak vel.', 'Peak height', 'Drop', 'Catch', 'Finish'], function (r) { return [mps(r.peak), cm(r.height), cmn(r.drop), cmn(r.catchH), cmn(r.finishH)]; });
      h += tbl(['To peak vel.', 'Pull', 'Under', 'Recovery', 'Rec. mean'], function (r) { return [ms(r.tPeak) + ' ms', sec(r.pull), r.under == null ? '–' : ms(r.under) + ' ms', sec(r.recTime), mps(r.recMean)]; });
    } else {
      h += tbl(['Mean', 'Propulsive', 'Peak', 'Range', 'Time'], function (r) { return [mps(r.mean), mps(r.prop), mps(r.peak), cm(r.rom), sec(r.time)]; });
      if (sq) h += tbl(['Depth', 'Descent', 'Peak down'].concat(offs.length ? ['Off shoulders'] : []), function (r) { return [cm(r.depth), sec(r.down), mps(r.downPeak)].concat(offs.length ? [r.off == null ? '–' : ms(r.off) + ' ms'] : []); });
    }
    h += tbl(['Peak accel.', sn ? 'Total time' : 'To peak velocity'].concat(B.load ? ['Peak force', 'Mean power', 'Peak power'] : []), function (r) { return [r.acc.toFixed(1) + ' m/s²', sn ? sec(r.total) : ms(r.tPeak) + ' ms'].concat(B.load ? [Math.round(r.pf) + ' N', Math.round(r.mp) + ' W', Math.round(r.pp) + ' W'] : []); });
    var notes = [];
    if (sq) {
      notes.push('Each rep is a descent and the rise that follows it; the descent is shaded lightly on the Velocity trace and the rise more strongly. The velocity figures are for the rise only.');
      notes.push((AN.depth == null ? 'Reps are descents of at least ' + cm(B.depthThr) + ', half the deepest one found' : 'Reps are descents of at least ' + cm(B.depthThr)) + '; the − and + buttons change that depth.' + (B.skipped ? ' ' + B.skipped + ' smaller movement' + (B.skipped === 1 ? ' was' : 's were') + ' left out (taking the bar from the rack, steps, sinking after a landing).' : ''));
      if (offs.length) notes.push('In ' + (offs.length === R.length ? 'every rep' : offs.length + ' of the reps') + ' the bar left the shoulders at the top, carried by its own speed: the sensor felt free fall for the time shown. The rise ends where the bar left the shoulders, so its velocities are the ones the lifter gave it.');
    } else if (sn) {
      notes.push('Each lift runs from the floor to the highest point after the catch. Peak height is where the bar stops rising after the pull; Drop is how far it falls from there to its lowest point in the catch; Finish is the height where you stand up with it. Heights are measured from the bar’s resting position on the floor. This mode was built on a simulated lift and has not yet been checked on a real one.');
      if (B.skipped) notes.push(B.skipped + ' smaller movement' + (B.skipped === 1 ? ' was' : 's were') + ' left out.');
    } else notes.push('Each lift is the upward phase only, shaded on the Velocity trace.');
    notes.push('Velocity is set to zero wherever the bar is motionless or the lifter stands with it for half a second, so pause briefly before each rep.');
    notes.push(plateNote());
    notes.push('The power profile is force × velocity sample by sample along the ' + (sn ? 'pull' : 'rise') + ', so it shows when in the lift the power is applied; moments where the bar slows faster than gravity alone would slow it (no force on it) are drawn as zero.');
    if (!B.load) notes.push('Enter the load to get force and power in newtons and watts.'); else notes.push('Force and power are for the bar and plates only, not the lifter’s body.');
    if (!B.still) notes.push('The bar is never motionless in this window, so the velocities here are not anchored and may drift.');
    return h + '<p class="empty">' + notes.join(' ') + '</p>';
  }

  /* jump squat output: stats, tables and notes (rule in barReps, lift === 'jump') */
  function jumpHtml(B) {
    var R = B.reps, h = '', k, cm = function (x) { return x == null ? '–' : (x * 100).toFixed(0) + ' cm'; }, cm1 = function (x) { return x == null ? '–' : (x * 100).toFixed(1) + ' cm'; };
    var mps = function (x) { return x == null ? '–' : x.toFixed(2) + ' m/s'; }, sec = function (x) { return x == null ? '–' : x.toFixed(2) + ' s'; };
    if (!R.length) return '<p class="empty">No jump squat found. A rep is a descent of at least ' + cm(B.depthThr) + ' and a push that ends in a flight, where the bar falls freely for at least 0.12 s. Hold the bar tight on the shoulders, stand still for a moment before the set, or lower the depth with the − button.</p>';
    var best = function (f) { var b = -1; R.forEach(function (r, i) { var y = f(r); if (y != null && (b < 0 || y > f(R[b]))) b = i; }); return b; };
    var avg = function (f) { var x = 0, c = 0; R.forEach(function (r) { var y = f(r); if (y != null) { x += y; c++; } }); return c ? x / c : null; };
    var bF = best(function (r) { return r.hF; }), bV = best(function (r) { return r.hV; }), bM = best(function (r) { return r.mean; });
    h += '<div class="stats">';
    h += stat(R.length, '', R.length === 1 ? 'jump' : 'jumps');
    if (bF >= 0) h += stat((R[bF].hF * 100).toFixed(1), 'cm', 'best height from flight time, rep ' + (bF + 1));
    h += stat((R[bV].hV * 100).toFixed(1), 'cm', 'best height from take-off velocity, rep ' + (bV + 1));
    h += stat(R[bV].vto.toFixed(2), 'm/s', 'best take-off velocity, rep ' + (bV + 1));
    h += stat(avg(function (r) { return r.mean; }).toFixed(2), 'm/s', 'average mean velocity of the push');
    if (R.length > 1) h += stat(Math.max(0, (R[bM].mean - R[R.length - 1].mean) / R[bM].mean * 100).toFixed(0), '%', 'velocity loss, best to last');
    h += stat((avg(function (r) { return r.depth; }) * 100).toFixed(0), 'cm', 'mean depth');
    if (B.load) {
      var bm = 0, bpk = 0; for (k = 0; k < R.length; k++) { if (R[k].mp > R[bm].mp) bm = k; if (R[k].pp > R[bpk].pp) bpk = k; }
      h += stat(Math.round(R[bm].mp), 'W', 'best mean power, rep ' + (bm + 1));
      h += stat(Math.round(R[bpk].pp), 'W', 'best peak power, rep ' + (bpk + 1));
    }
    h += '</div>';
    h += '<p class="empty" style="margin:10px 0 0">Power profile of each rep, from the start of the push (0 ms) to take-off, ' + (B.load ? 'in watts' : 'in watts per kilogram of load (enter the load for watts)') + ':</p>' + powerSvg(R, B.load);
    var tbl = function (head, row) { return '<table class="tbl"><thead><tr><th>Rep</th>' + head.map(function (x) { return '<th>' + x + '</th>'; }).join('') + '</tr></thead><tbody>' + R.map(function (r, i) { return '<tr><td>' + (i + 1) + '</td>' + row(r).map(function (x) { return '<td>' + x + '</td>'; }).join('') + '</tr>'; }).join('') + '</tbody></table>'; };
    h += tbl(['Height, flight', 'Height, velocity', 'Take-off vel.', 'Flight'], function (r) { return [cm1(r.hF) + (r.hDiff ? ' *' : ''), cm1(r.hV), mps(r.vto), r.flight == null ? '–' : ms(r.flight) + ' ms']; });
    h += tbl(['Mean', 'Propulsive', 'Peak', 'Push time'], function (r) { return [mps(r.mean), mps(r.prop), mps(r.peak), sec(r.time)]; });
    h += tbl(['Depth', 'Descent', 'Peak down'], function (r) { return [cm(r.depth) + (r.depthFrom !== 'stand' ? ' †' : ''), sec(r.down), mps(r.downPeak)]; });
    h += tbl(['Peak accel.', 'To peak velocity'].concat(B.load ? ['Peak force', 'Mean power', 'Peak power'] : []), function (r) { return [r.acc.toFixed(1) + ' m/s²', ms(r.tPeak) + ' ms'].concat(B.load ? [Math.round(r.pf) + ' N', Math.round(r.mp) + ' W', Math.round(r.pp) + ' W'] : []); });
    var notes = [];
    notes.push('Each rep is a countermovement and the push that follows it, up to take-off. On the Velocity trace the descent is shaded lightly, the push more strongly, and the flight faintly. The velocity, force and power figures are for the push only.');
    notes.push('Take-off is where the bar starts to fall freely with the athlete (the sensor reads about 0 g); landing is the start of the impact. Both are timed on the unfiltered signal. This needs the bar held tight on the shoulders through the flight.');
    notes.push('Jump height is given two ways. From the flight time it is g × t² / 8, which assumes you land in the same position you took off in. From the take-off velocity it is v² / 2g, which assumes the summed velocity has not drifted.');
    var bad = R.map(function (r, i) { return r.hDiff ? i + 1 : 0; }).filter(function (x) { return x; });
    if (bad.length) {
      var hi = R.filter(function (r) { return r.hDiff && r.hF > r.hV; }).length;
      notes.push('* In ' + (bad.length === 1 ? 'rep ' + bad[0] : 'reps ' + bad.join(', ')) + ' the two heights differ by more than 3 cm or 20%, so treat both with care. ' +
        (hi ? 'When the flight-time height is the higher one, the usual cause is landing with more knee bend (or the heels lower) than at take-off: the flight lasts longer than the jump itself. ' : '') +
        'If the bar bounces on the shoulders, it is not in free fall with the athlete and the flight time is wrong. If the take-off velocity drifted, for instance with no still moment before the rep, the velocity height is wrong. Standing still for a second before each rep and landing on straight legs make the two agree.');
    }
    notes.push((AN.depth == null ? 'Reps are descents of at least ' + cm(B.depthThr) + ', half the deepest one found' : 'Reps are descents of at least ' + cm(B.depthThr)) + '; the − and + buttons change that depth. Depth is measured from standing height, not from where you land.' +
      (R.some(function (r) { return r.depthFrom !== 'stand'; }) ? ' † This descent started straight from a landing, so its depth is measured from the bar’s height at the last still moment before that jump, and is less certain.' : '') +
      (B.skipped ? ' ' + B.skipped + ' movement' + (B.skipped === 1 ? ' was' : 's were') + ' left out: rises that end without a flight (standing up after a landing, taking the bar from the rack) or shallower descents.' : ''));
    notes.push('Velocity is set to zero wherever the bar is motionless or the lifter stands with it for half a second, so pause briefly before each rep.');
    notes.push(plateNote());
    notes.push('The power profile is force × velocity sample by sample along the push, so it shows when before take-off the power is applied.');
    if (!B.load) notes.push('Enter the load to get force and power in newtons and watts.');
    notes.push('Which load to enter: the bar and plates give the bar’s power, comparable with velocity-based-training devices. The bar plus body mass gives the “system” power used in jump-squat research; it reads slightly high, because the bar on the shoulders travels a little more than the body’s centre of mass.');
    notes.push('This setting was built and checked on a simulated recording and has not yet been checked on a real jump squat.');
    if (!B.still) notes.push('The bar is never motionless in this window, so the velocities here are not anchored and may drift.');
    return h + '<p class="empty">' + notes.join(' ') + '</p>';
  }
