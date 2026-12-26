  /* The training day: sets of several athletes, their comparison, the charts, the files written
   as sets end, the roster of names kept on the device. */

  var DAY = { date: '', sets: [], loads: {} }, SHOWN = null, DAYCOLS = ['ink', 'sx', 'sy', 'sz', 'sv', 'sf'];
  /* The roster: the names used on this device, kept in IndexedDB across days so that the chips are
     there before the first set. A name joins it when a set of theirs is added, or on Enter in the
     name field; a chip of a name with no set today carries a small x to take it off the list. */

  var ROSTER = [];

  function rosterHas(nm) { var k = nm.toLowerCase(); return ROSTER.some(function (r) { return r.toLowerCase() === k; }); }

  function rosterAdd(nm) { nm = (nm || '').trim(); if (!nm || rosterHas(nm)) return false; ROSTER.push(nm); dirStore('readwrite', ROSTER.slice(), 'roster'); return true; }

  function rosterRemove(nm) { var k = nm.toLowerCase(); ROSTER = ROSTER.filter(function (r) { return r.toLowerCase() !== k; }); dirStore('readwrite', ROSTER.slice(), 'roster'); }

  function rosterRestore() { return dirStore('readonly', null, 'roster').then(function (v) { if (v && v.length) { ROSTER = v.slice(); renderDay(); } }); }

  function dayToday() { var d = new Date(); return d.getFullYear() + '-' + p2(d.getMonth() + 1) + '-' + p2(d.getDate()); }

  function dayDate(d) { try { return new Intl.DateTimeFormat(undefined, { weekday: 'short', day: 'numeric', month: 'short' }).format(new Date(d + 'T12:00:00')); } catch (e) { return d; } }

  function dayMetric() {
    var res = AN.res; if (!res) return null;
    var M = null, vals;
    if (AN.mode === 'bar' && res.bar) {
      var B = res.bar, R = B.reps;
      if (B.lift === 'lpss') M = { kind: 'LPSS release speed', unit: 'm/s', dec: 2, values: R.map(function (r) { return r.v; }), power: B.load ? R.map(function (r) { return r.Ppk; }) : null };
      else if (B.lift === 'snatch') M = { kind: 'Snatch peak velocity', unit: 'm/s', dec: 2, values: R.map(function (r) { return r.peak; }), power: B.load ? R.map(function (r) { return r.pp; }) : null };
      // each weight is a kind of its own, compared only with itself; a weight that never left the pins counts as "less than the weight"
      else if (B.curve) {
        var W = B.load ? B.load * 9.80665 : 1, up = R.filter(function (r) { return r.lo != null; });
        M = { kind: 'Force curve test ' + (up.length || !R.length ? 'peak force' : 'not lifted') + (B.load ? ', ' + B.load + ' kg' : ''), unit: B.load ? 'N' : '×', dec: B.load ? 0 : 2, below: !up.length, values: (up.length ? up : R).map(function (r) { return W * (r.fr || 1); }), curves: curveKeep(R), count: R.length };
      }
      else M = { kind: (B.lift === 'jump' ? 'Jump squat' : B.lift === 'squat' ? 'Squat' : 'Lift') + ' mean velocity', unit: 'm/s', dec: 2, values: R.map(function (r) { return r.mean; }), power: B.load ? R.map(function (r) { return r.pp; }) : null };
      M.load = B.load || null;
    } else if (AN.mode === 'steps') {
      if (AN.place === 'thigh' && res.thigh) { vals = res.thigh.filter(function (c) { return c.ok; }).map(function (c) { return 1 / c.time; }); M = { kind: 'Thigh cycle rate', unit: '/s', dec: 2, values: vals }; }
      // contacts read with another rule are another kind of number: Benson's run longer than the free-fall rule's, so the two are never compared
      else if (res.ctS) { vals = res.rows.filter(function (r) { return !r.out && r.contact != null; }).map(function (r) { return r.contact * 1000; }); M = { kind: (AN.place === 'leg' ? 'Ankle' : 'Lower back') + ' contact' + (AN.place === 'leg' ? '' : VEL.method === 'benson' ? ', Benson' : VEL.method === 'cal' ? ', linear formula' : ''), unit: 'ms', dec: 0, values: vals, lower: true }; }
      else if (res.intervals && res.intervals.length) M = { kind: 'Step rate', unit: '/s', dec: 2, values: res.intervals.map(function (x) { return 1 / x; }) };
    } else if (res.jumps && res.jumps.length) M = { kind: 'Jump height', unit: 'cm', dec: 1, values: res.jumps.map(function (j) { return j.height * 100; }) };
    if (!M || !M.values.length) return null;
    M.trial = AN.mode === 'steps' && res.trial && res.trial.ok ? res.trial.len : null;
    M.trialTime = M.trial ? res.trial.time : null;
    // load and distance both typed for a run: a sled trial, its own kind, compared with sled trials only
    var sl = sledNow(); if (sl) { M.sled = true; M.load = sl.load; M.trial = sl.dist; M.kind += ', sled'; }
    var st = stats(M.values); M.n = M.count || M.values.length; M.mean = st.mean; M.best = M.lower ? st.min : st.max;
    M.extra = dayExtra(res);
    return M;
  }

  // the other numbers of a set, for the comparison panel: one value each, over the reps
  function dayExtra(res) {
    var E = [], mn = function (arr) { var v = arr.filter(function (x) { return x != null && x === x; }); return v.length ? v.reduce(function (a, b) { return a + b; }, 0) / v.length : null; };
    var add = function (label, v, unit, dec, lower) { if (v != null && v === v) E.push({ label: label, v: v, unit: unit, dec: dec, lower: !!lower }); };
    if (AN.mode === 'bar' && res.bar) {
      var B = res.bar, R = B.reps;
      if (B.lift === 'lpss') {
        add('push time', mn(R.map(function (r) { return r.push * 1000; })), 'ms', 0, true);
        add('peak speed in the push', mn(R.map(function (r) { return r.vmax; })), 'm/s', 2);
        if (B.load) { add('peak force', mn(R.map(function (r) { return r.Fpk; })), 'N', 0); add('peak power', mn(R.map(function (r) { return r.Ppk; })), 'W', 0); }
      } else if (B.curve) {
        var lift = curveLift(R); if (lift >= 0) add('beep to lift', lift * 1000, 'ms', 0, true);
        curveNums(R).slice(0, -1).forEach(function (x, i) {
          if (x == null) return;
          add('force at ' + Math.round(CURVE.at[i] * 1000) + ' ms', Math.abs(x) * (B.load ? B.load * 9.80665 : 1), B.load ? 'N' : '×', B.load ? 0 : 2);
          if (x < 0) E[E.length - 1].below = true;
        });
      } else if (B.lift === 'snatch') {
        add('peak height', mn(R.map(function (r) { return r.height * 100; })), 'cm', 0);
        add('drop under the bar', mn(R.map(function (r) { return r.caught ? r.drop * 100 : null; })), 'cm', 0);
        add('catch height', mn(R.map(function (r) { return r.caught ? r.catchH * 100 : null; })), 'cm', 0);
        if (B.load) add('peak power', mn(R.map(function (r) { return r.pp; })), 'W', 0);
      } else {
        add('propulsive velocity', mn(R.map(function (r) { return r.prop; })), 'm/s', 2);
        add('peak velocity', mn(R.map(function (r) { return r.peak; })), 'm/s', 2);
        if (R.length > 1) { var bm = 0; R.forEach(function (r, k) { if (r.mean > R[bm].mean) bm = k; }); add('velocity loss, best to last', Math.max(0, (R[bm].mean - R[R.length - 1].mean) / R[bm].mean * 100), '%', 0, true); }
        if (B.lift === 'jump') { add('jump height (flight time)', mn(R.map(function (r) { return r.off != null ? 9.81 * r.off * r.off / 8 * 100 : null; })), 'cm', 1); add('take-off velocity', mn(R.map(function (r) { return r.offV; })), 'm/s', 2); }
        if (B.lift === 'squat' || B.lift === 'jump') add('depth', mn(R.map(function (r) { return r.depth != null ? r.depth * 100 : null; })), 'cm', 0);
        if (B.load) { add('mean power', mn(R.map(function (r) { return r.mp; })), 'W', 0); add('peak power', mn(R.map(function (r) { return r.pp; })), 'W', 0); }
      }
    } else if (AN.mode === 'steps') {
      if (AN.place === 'thigh' && res.thigh) { var ok = res.thigh.filter(function (c) { return c.ok; }); add('range of motion', mn(ok.map(function (c) { return c.rom; })), '°', 0); add('knee lift', mn(ok.map(function (c) { return c.lift; })), '°', 0); }
      else {
        // the time to the trial distance; the distance of each set is in the column heading
        if (res.trial && res.trial.ok) add('time', res.trial.time, 's', 2, true);
        if (res.flS && res.flS.n) add('flight', res.flS.mean * 1000, 'ms', 0);
        if (res.rate) add(AN.place === 'leg' ? 'stride rate' : 'step rate', res.rate, '/s', 2);
        if (res.spS && res.spS.n) { add('speed', res.spS.mean, 'm/s', 2); if (res.fast >= 0) add('top speed', res.rows[res.fast].speed, 'm/s', 2); }
        if (res.lnS && res.lnS.n) add(AN.place === 'leg' ? 'stride length' : 'step length', res.lnS.mean, 'm', 2);
      }
    } else if (res.jumps && res.jumps.length) {
      add('flight', res.fl.mean * 1000, 'ms', 0);
      if (res.ct && res.ct.n) { add('contact', res.ct.mean * 1000, 'ms', 0, true); add('reactive strength', res.rsi.mean, 'm/s', 2); }
    }
    return E;
  }

  function dayFileName(who, n, when, load, trial) {
    var d = new Date(when), lab = who.replace(/[\\\/:*?"<>|\u0000-\u001F\s]+/g, '-');
    return lab + '_set' + n + '_' + p2(d.getHours()) + '-' + p2(d.getMinutes()) + (load ? '_' + String(load).replace('.', ',') + 'kg' : '') + (trial ? '_' + String(trial).replace('.', ',') + 'm' : '') + '.txt';
  }
  /* What a set was analysed with: the settings that change its numbers. Tapping a set brings them
     back (dayShow). While a set of the day is on screen, changing any setting of the same analysis
     (contact rule, level, threshold, load, trial length, distance to the stop, time at a mark,
     window, velocity options) rewrites that set at once, so Today, the summary and the files
     always say what is on screen (daySync; maintainer, 2026-12-20). A different mode, placement
     or lift is looking at the recording another way and is not applied by itself:
     the "Add" button then reads "Update this set". */

  function daySig() {
    var w = windowIdx();
    return { mode: AN.mode, place: AN.place, lift: AN.lift, curve: curveOn(), method: AN.method, thMode: AN.thMode, thMargin: AN.thMargin, thr: AN.mode === 'steps' && AN.place !== 'thigh' ? AN.thr : null, depth: AN.depth,
      load: parseFloat($('barLoad').value) > 0 ? parseFloat($('barLoad').value) : null, trial: trialNow(), stop: stopNow(), mark: markNow(), win: w[2] ? [DS.t[w[0]], DS.t[w[1]]] : null, rest: !!VEL.rest, level: !!VEL.level };
  }

  // the settings as one text; without the contact rule and its level when rule is false
  function daySigKey(g, rule) {
    var steps = g.mode === 'steps', bar = g.mode === 'bar';
    return [g.mode, steps ? g.place : '', bar ? g.lift + (g.curve ? ' curve' : '') : '', steps && g.place === 'trunk' && rule ? [g.method, g.method === 'benson' ? '' : g.thMode, g.method !== 'benson' && g.thMode === 'manual' ? g.thMargin : ''].join('/') : '', steps ? g.thr : '', bar ? g.depth : '', bar || (steps && g.trial) ? g.load : '', steps ? g.trial : '',
      g.win ? g.win[0].toFixed(3) + '-' + g.win[1].toFixed(3) : '', bar ? '' : g.rest, bar ? '' : g.level, steps ? g.stop || '' : '', steps && g.mark ? g.mark.d + '/' + g.mark.t : ''].join('|');
  }

  function dayShownSet() { return SHOWN ? DAY.sets.filter(function (s) { return s.dev === SHOWN; })[0] || null : null; }

  function dayDiffers(set) { return !!(set && set.sig && DS && !IS_SAMPLE && daySigKey(daySig(), true) !== daySigKey(set.sig, true)); }

  function dayUpdateSet(set, auto) {
    var M = dayMetric(); if (!M) { if (!auto) toast('Nothing to count in this recording with the current setting.'); return false; }
    set.mode = AN.mode; set.place = AN.place; set.lift = AN.lift; set.curve = curveOn(); set.method = AN.method; set.load = M.load || null; set.trial = M.trial || null; set.trialTime = M.trialTime || null; set.sled = !!M.sled;
    set.kind = M.kind; set.unit = M.unit; set.dec = M.dec; set.lower = !!M.lower; set.values = M.values; set.power = M.power || null; set.best = M.best; set.mean = M.mean; set.count = M.n; set.extra = M.extra || []; set.curves = M.curves || null; set.below = !!M.below;
    set.summary = summaryText(); set.sig = daySig(); set.saved = null;
    dayStore(); renderDay();
    clearTimeout(dayUpdateSet.timer); dayUpdateSet.timer = setTimeout(function () { dayAutoSave(set.who); }, 800);
    toast('Set ' + set.n + ' of ' + set.who + ' in Today now reads: ' + dayWhat(set) + '.');
    return true;
  }

  function daySync() {
    if (DAY.busy || !DS || IS_SAMPLE) return;
    var set = dayShownSet(); if (!set) return;
    // a set from an older file carries no settings: the ones it is shown with are taken as its own
    if (!set.sig) { set.sig = daySig(); return; }
    var now = daySig();
    if (daySigKey(now, true) === daySigKey(set.sig, true)) { dayButton(); return; }
    // every setting of the same kind of analysis is followed (maintainer, 2026-12-20): the set and its
    // summary always say what is on screen. A different mode, placement or lift is not: that is
    // looking at the recording another way, and waits for "Update this set".
    if (now.mode === set.sig.mode && now.place === set.sig.place && now.lift === set.sig.lift && now.curve === !!set.sig.curve) { dayUpdateSet(set, true); return; }
    dayButton();
  }

  function dayButton() {
    var set = dayShownSet(), ab = $('dayAdd'), diff = dayDiffers(set);
    ab.disabled = !DS || IS_SAMPLE || !SHOWN || (!!set && !diff); ab.textContent = set ? (diff ? 'Update this set' : 'In today’s sets') : 'Add this recording';
  }

  function dayAddSet(auto) {
    var who = $('whoName').value.trim();
    if (!DS || IS_SAMPLE || !SHOWN) { if (!auto) toast('Record or open something first.'); return null; }
    if (!who) { if (!auto) toast('Type who’s going first.'); return null; }
    var have = dayShownSet();
    if (have) { if (!auto) { if (dayDiffers(have)) dayUpdateSet(have, false); else toast('This recording is already in today’s sets.'); } return null; }
    var M = dayMetric(); if (!M) { if (!auto) toast('Nothing to count in this recording with the current setting.'); return null; }
    var when = DS.startMs === DS.startMs ? localMs(DS.startMs, DS.naiveTime) : Date.now(), n = DAY.sets.filter(function (s) { return s.who.toLowerCase() === who.toLowerCase(); }).length + 1;
    var fromFile = FILE && FILE !== 'Live recording', set = {
      id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6), who: who, n: n, when: when, mode: AN.mode, place: AN.place, lift: AN.lift, curve: curveOn(), method: AN.method,
      load: M.load || null, trial: M.trial || null, trialTime: M.trialTime || null, sled: !!M.sled, sig: daySig(), kind: M.kind, unit: M.unit, dec: M.dec, lower: !!M.lower, values: M.values, power: M.power || null, best: M.best, mean: M.mean, count: M.n, extra: M.extra || [], curves: M.curves || null, below: !!M.below,
      summary: summaryText(), file: fromFile ? FILE : dayFileName(who, n, when, M.load, M.trial), saved: fromFile ? FILE : null, dev: SHOWN };
    if (!DAY.sets.length) DAY.date = dayToday();
    DAY.sets.push(set); if (M.load) DAY.loads[who] = M.load; rosterAdd(who);
    dayStore(); renderDay(); dayAutoSave(who);
    return set;
  }
  /* One file per athlete and day, "<Who>_<date>.sets.json": every set with its analysis and
     its recording, rewritten each time a set of theirs ends. Opening it later brings the sets
     back into Today, so a day can be consulted again. */

  function daySetsName(who) { return who.replace(/[\\\/:*?"<>|\u0000-\u001F\s]+/g, '-') + '_' + DAY.date + '.sets.json'; }

  function daySetsText(who) {
    var k = who.toLowerCase(), sets = DAY.sets.filter(function (s) { return s.who.toLowerCase() === k; }).sort(function (a, b) { return a.when - b.when; });
    return JSON.stringify({ format: 'witmotion-trace-viewer sets', version: 1, who: sets.length ? sets[0].who : who, date: DAY.date, sets: sets.map(function (s) {
      var o = {}; Object.keys(s).forEach(function (q) { if (q !== 'dev' && q !== 'saved') o[q] = s[q]; });
      o.recording = s.dev ? recText(s.dev) : null;
      return o;
    }) });
  }

  function daySetsFile(who) { return { name: daySetsName(who), blob: new Blob([daySetsText(who)], { type: 'application/json' }), who: who }; }

  function dayMarkSaved(who, name) { var k = who.toLowerCase(); DAY.sets.forEach(function (s) { if (s.who.toLowerCase() === k) s.saved = name; }); dayStore(); renderDay(); }

  function dayAutoSave(who) {
    var note = $('saveNote');
    if (!DIR.handle) { note.textContent = 'Listed in Today. Choose a folder to have each athlete’s sets file written as the sets end, or press “Save all” at the end.'; note.hidden = false; return; }
    var f = daySetsFile(who);
    saveToDir(f, true).then(function () { dayMarkSaved(who, f.name); note.textContent = 'Saved in ' + DIR.label + ' as ' + f.name + ' (all of ' + who + '’s sets today).'; note.hidden = false; })
      .catch(function () { note.textContent = 'The folder could not be written to; “Save all” in Today will try again.'; note.hidden = false; });
  }

  // a sets file opened later: its sets join the day (same id: replaced), and the last one is shown
  function dayLoadSets(o, name) {
    if (!o.sets.length) { notice('“' + name + '” holds no sets.'); return; }
    if (!DAY.sets.length) DAY.date = o.date || dayToday();
    var last = null;
    o.sets.forEach(function (s) {
      if (!s.dev) return;
      s.saved = name; s.extra = s.extra || []; s.power = s.power || null;
      var k = -1; DAY.sets.forEach(function (q, i) { if (q.id === s.id) k = i; });
      if (k >= 0) DAY.sets[k] = s; else DAY.sets.push(s);
      if (s.load) DAY.loads[s.who] = s.load; rosterAdd(s.who);
      last = s;
    });
    DAY.sets.sort(function (a, b) { return a.when - b.when; });
    dayStore(); $('whoName').value = last.who; renderDay(); dayShow(last);
    toast(o.sets.length + (o.sets.length === 1 ? ' set' : ' sets') + ' of ' + last.who + ' from ' + dayDate(o.date || DAY.date) + ' are in Today.');
  }

  // this set against the same person's previous set of the same kind, and their best so far
  function dayCompare(set) {
    var prev = null, best = null;
    DAY.sets.forEach(function (s) {
      if (s === set || s.who.toLowerCase() !== set.who.toLowerCase() || s.kind !== set.kind || s.when > set.when) return;
      if (!prev || s.when > prev.when) prev = s;
      if (!best || better(s.best, best.best, set.lower)) best = s;
    });
    return { prev: prev, dBest: prev ? set.best - prev.best : null, dMean: prev ? set.mean - prev.mean : null, beaten: !!(best && better(best.best, set.best, set.lower)) };
  }

  // a value of a set, with "<" where a bar on pins never lifted
  function dayVal(s, x) { return (s.below ? '< ' : '') + dayNum(x, s.dec); }

  function dayNum(x, dec, sign) { var s = x.toFixed(dec); if (sign && x > 0) s = '+' + s; return minus(s); }

  // what one value of a set is called: a step when running, a rep otherwise
  function dayReps(s) { return s.mode === 'steps' && s.place !== 'thigh' ? (s.place === 'leg' ? 'strides' : 'steps') : 'reps'; }

  function dayWhat(s) { return s.kind.replace(/^(Force curve test).*$/, '$1').replace(' mean velocity', '').replace(' peak velocity', '').replace(' release speed', '').replace(' contact', ' contact').replace(' cycle rate', '') .replace(', sled', '') + (s.load ? ', ' + (s.sled ? 'sled ' : '') + s.load + ' kg' : '') + (s.trial ? ', ' + s.trial + ' m' : ''); }

  function renderDay() {
    var who = $('whoName').value.trim(), names = [], seen = {}, has = DAY.sets.length > 0;
    DAY.sets.forEach(function (s) { var k = s.who.toLowerCase(); if (!seen[k]) { seen[k] = true; names.push(s.who); } });
    $('dayDate').textContent = has ? dayDate(DAY.date) + ', ' + DAY.sets.length + (DAY.sets.length === 1 ? ' set' : ' sets') : '';
    $('daySaveAll').hidden = !has; $('dayClear').hidden = !has;
    var today = names.slice();
    ROSTER.forEach(function (nm) { var k = nm.toLowerCase(); if (!seen[k]) { seen[k] = true; names.push(nm); } });
    var chips = $('dayWho'); chips.innerHTML = ''; chips.hidden = !names.length;
    names.forEach(function (nm) {
      var b = document.createElement('button'); b.type = 'button'; b.className = 'chip'; b.innerHTML = '<b>' + esc(nm) + '</b>';
      b.setAttribute('aria-pressed', nm.toLowerCase() === who.toLowerCase() ? 'true' : 'false');
      b.addEventListener('click', function () { $('whoName').value = nm; if (DAY.loads[nm] && !$('dayLoad').value) $('dayLoad').value = DAY.loads[nm]; renderDay(); });
      if (today.indexOf(nm) < 0) {
        var x = document.createElement('button'); x.type = 'button'; x.className = 'chip-x'; x.textContent = '×'; x.setAttribute('aria-label', 'Take ' + nm + ' off the list');
        x.addEventListener('click', function () { if (window.confirm('Take ' + nm + ' off the list of names? Their saved files are not touched.')) { rosterRemove(nm); if ($('whoName').value.trim().toLowerCase() === nm.toLowerCase()) $('whoName').value = ''; renderDay(); } });
        b.appendChild(x);
      }
      chips.appendChild(b);
    });
    $('whoList').innerHTML = names.map(function (nm) { return '<option value="' + esc(nm) + '">'; }).join('');
    dayButton();
    $('dayHint').textContent = has ? '' : 'Type who’s going (and the load for a lift, or the trial length for a sprint), then Start and Stop: each set is listed here with its best and mean, against that person’s previous set. Or open a file and “Add this recording”.';
    $('dayPanel').innerHTML = has ? dayPanel(who) : '';
    Array.prototype.forEach.call($('dayPanel').querySelectorAll('button[data-id]'), function (b) {
      b.addEventListener('click', function () { var st = DAY.sets.filter(function (s) { return s.id === b.getAttribute('data-id'); })[0]; if (st) dayShow(st); });
    });
    $('dayChart').innerHTML = has ? dayCharts() : '';
    $('dayTable').innerHTML = has ? dayTable() : '';
    $('dayCurves').innerHTML = has ? dayCurves(who) : '';
    Array.prototype.forEach.call($('dayTable').querySelectorAll('tr[data-id]'), function (tr) {
      tr.addEventListener('click', function () { var st = DAY.sets.filter(function (s) { return s.id === tr.getAttribute('data-id'); })[0]; if (st) dayShow(st); });
    });
  }

  // the sets of one person, side by side: the latest set, the ones before it, every number of the set
  function dayPanel(who) {
    var k = who.toLowerCase(), mine = DAY.sets.filter(function (s) { return s.who.toLowerCase() === k; });
    if (!mine.length) { var shown = DAY.sets.filter(function (s) { return s.dev === SHOWN; })[0]; if (!shown) return ''; k = shown.who.toLowerCase(); mine = DAY.sets.filter(function (s) { return s.who.toLowerCase() === k; }); }
    mine.sort(function (a, b) { return a.when - b.when; });
    var last = mine[mine.length - 1], S = mine.filter(function (s) { return s.kind === last.kind; });
    if (S.length > 5) S = S.slice(S.length - 5);
    var u = last.unit === 'ms' ? ' ms' : ' ' + last.unit, d = last.dec;
    var cell = function (v, dec, prev, lower, unit) {
      if (v == null) return '<td>–</td>';
      if (v.below) return '<td>&lt; ' + dayNum(v.v, dec) + (unit || '') + '</td>';
      if (prev && prev.below) prev = null;
      var h = dayNum(v, dec) + (unit || ''), dd = prev == null ? null : v - prev;
      if (dd != null) h += '<br><small class="' + (dd === 0 ? '' : (dd > 0) !== !!lower ? 'up' : 'down') + '">' + dayNum(dd, dec, true) + '</small>';
      return '<td>' + h + '</td>';
    };
    var h = '<div class="dpanel"><p class="empty" style="margin:0 0 6px"><b>' + esc(last.who) + '</b>, ' + esc(dayWhat(last).replace(/, .*$/, '') + (last.sled ? ', sled' : '')) + ' today: ' + (S.length === 1 ? 'first set, nothing to compare yet.' : 'the last set against the ones before (change from the set before in small print).') + '</p>';
    h += '<table class="tbl dcmp"><thead><tr><th></th>' + S.map(function (s, i) { return '<th' + (i === S.length - 1 ? ' class="last"' : '') + '>Set ' + s.n + '<br><small>' + fmtClock(s.when) + (s.load ? ', ' + (s.sled ? 'sled ' : '') + s.load + ' kg' : '') + (s.trial ? ', ' + s.trial + ' m' : '') + '</small></th>'; }).join('') + '</tr></thead><tbody>';
    var row = function (label, get, dec, lower, unit) {
      var cells = '';
      S.forEach(function (s, i) { var v = get(s), pv = i > 0 ? get(S[i - 1]) : null; cells += cell(v, dec, pv, lower, unit); });
      return '<tr><td>' + label + '</td>' + cells + '</tr>';
    };
    h += row(dayReps(last), function (s) { return s.count; }, 0, false, '');
    h += row('best', function (s) { return s.below ? { below: true, v: s.best } : s.best; }, d, last.lower, u);
    h += row('mean', function (s) { return s.below ? { below: true, v: s.mean } : s.mean; }, d, last.lower, u);
    var labels = [];
    S.forEach(function (s) { (s.extra || []).forEach(function (e) { if (labels.indexOf(e.label) < 0) labels.push(e.label); }); });
    labels.forEach(function (lab) {
      var ex = null; S.forEach(function (s) { (s.extra || []).forEach(function (e) { if (e.label === lab) ex = e; }); });
      h += row(lab, function (s) { var e = (s.extra || []).filter(function (q) { return q.label === lab; })[0]; return e ? e.below ? e : e.v : null; }, ex.dec, ex.lower, ex.unit === '%' ? '%' : ' ' + ex.unit);
    });
    h += '<tr><td></td>' + S.map(function (s) { return '<td><button class="small" type="button" data-id="' + s.id + '"' + (s.dev === SHOWN ? ' disabled' : '') + '>' + (s.dev === SHOWN ? 'Shown' : 'Show') + '</button></td>'; }).join('') + '</tr>';
    h += '</tbody></table></div>';
    return h;
  }

  function dayTable() {
    var h = '<table class="tbl"><thead><tr><th>Time</th><th>Who</th><th>What</th><th>Best</th><th>Mean</th><th>' + (function () { var w = DAY.sets.map(dayReps).filter(function (x, i, a) { return a.indexOf(x) === i; }); w = w.length === 1 ? w[0] : 'reps'; return w.charAt(0).toUpperCase() + w.slice(1); })() + '</th></tr></thead><tbody>';
    DAY.sets.forEach(function (s) {
      var c = dayCompare(s), cur = s.dev === SHOWN, u = s.unit === 'ms' ? '' : ' ' + s.unit;
      var cell = function (v, d) { return esc(dayVal(s, v)) + u + (d != null && !s.below ? ' <small>(' + dayNum(d, s.dec, true) + ')</small>' : ''); };
      h += '<tr data-id="' + s.id + '"' + (cur ? ' class="now"' : '') + '><td>' + fmtClock(s.when) + '</td><td>' + esc(s.who) + ' <small>' + s.n + '</small></td><td' + (s.sled ? ' style="white-space:normal"' : '') + '>' + esc(dayWhat(s)) + (s.unit === 'ms' ? ' <small>ms</small>' : '') + '</td>' +
        '<td' + (c.beaten || s.below ? '' : ' class="best"') + '>' + cell(s.best, c.dBest) + '</td><td>' + cell(s.mean, c.dMean) + '</td><td>' + s.count + (s.saved ? '' : ' <small>unsaved</small>') + '</td></tr>';
    });
    h += '</tbody></table><p class="empty">Best and mean of each set, with the change from that person’s previous set of the same kind in brackets; a green best is that person’s best of the day so far. Tap a row to see the recording.</p>';
    return h;
  }

  // one chart per kind of metric: every rep as a small dot, the set mean as a big one, lines through one person's means
  function dayCharts() {
    var kinds = [], who = [], h = '';
    DAY.sets.forEach(function (s) { if (kinds.indexOf(s.kind) < 0 && !s.curves) kinds.push(s.kind); var k = s.who.toLowerCase(); if (who.indexOf(k) < 0) who.push(k); });
    // sets sit at even steps in the order they were made (clock times as labels), so files from
    // other days and long breaks do not squash the chart
    var order = DAY.sets.slice().sort(function (a, b) { return a.when - b.when; }), NS = order.length;
    if (!kinds.length) return '';                  // force curve tests have their own graph (dayCurves)
    kinds.forEach(function (kind) {
      var S = DAY.sets.filter(function (s) { return s.kind === kind; }), y0 = Infinity, y1 = -Infinity;
      S.forEach(function (s) { s.values.forEach(function (v) { if (v < y0) y0 = v; if (v > y1) y1 = v; }); });
      var dec = S[0].dec, unit = S[0].unit, span = Math.max(y1 - y0, 20 * Math.pow(10, -dec)), mid = (y0 + y1) / 2;
      y0 = mid - span * 0.65; y1 = mid + span * 0.65;
      var W = 360, H = 150, L = 44, Rr = 8, T = 22, Bm = 24;
      var X = function (ms) { var i = 0; order.forEach(function (o, k) { if (o.when === ms) i = k; }); return L + (NS > 1 ? (i + 0.5) / NS : 0.5) * (W - L - Rr); }, Y = function (y) { return T + (1 - (y - y0) / (y1 - y0)) * (H - T - Bm); };
      h += '<svg class="dchart" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="' + esc(kind) + ' through the day, one dot per rep and a larger one per set"><text x="' + L + '" y="12" style="fill:var(--muted);font-size:11px">' + esc(kind) + ', ' + esc(unit) + '</text>';
      var ys = niceStep((y1 - y0) / 4), v;
      for (v = Math.ceil(y0 / ys) * ys; v <= y1 + 1e-9; v += ys) h += '<line x1="' + L + '" x2="' + (W - Rr) + '" y1="' + Y(v).toFixed(1) + '" y2="' + Y(v).toFixed(1) + '" style="stroke:var(--grid)"/><text x="' + (L - 4) + '" y="' + (Y(v) + 4).toFixed(1) + '" text-anchor="end" style="fill:var(--muted);font-size:11px">' + minus(v.toFixed(dec)) + '</text>';
      var every = Math.max(1, Math.ceil(NS / 7));
      var days = {}; order.forEach(function (o) { days[new Date(o.when).toDateString()] = 1; }); var multi = Object.keys(days).length > 1;
      order.forEach(function (o, k) { if (k % every === 0 || k === NS - 1) h += '<text x="' + X(o.when).toFixed(1) + '" y="' + (H - 8) + '" text-anchor="middle" style="fill:var(--muted);font-size:11px">' + (multi ? new Date(o.when).getDate() + '/' + (new Date(o.when).getMonth() + 1) + ' ' : '') + fmtClock(o.when) + '</text>'; });
      who.forEach(function (wk, wi) {
        var col = 'var(--' + DAYCOLS[wi % DAYCOLS.length] + ')', mine = S.filter(function (s) { return s.who.toLowerCase() === wk; }), pts = [];
        mine.forEach(function (s) {
          var x = X(s.when).toFixed(1);
          s.values.forEach(function (val) { h += '<circle cx="' + x + '" cy="' + Y(val).toFixed(1) + '" r="2.2" style="fill:' + col + ';opacity:.45"/>'; });
          h += '<circle cx="' + x + '" cy="' + Y(s.mean).toFixed(1) + '" r="4.5" style="fill:' + col + '"/>';
          h += '<circle cx="' + x + '" cy="' + Y(s.best).toFixed(1) + '" r="4" style="fill:none;stroke:' + col + ';stroke-width:1.5"/>';
          pts.push(x + ',' + Y(s.mean).toFixed(1));
        });
        if (pts.length > 1) h += '<polyline points="' + pts.join(' ') + '" fill="none" style="stroke:' + col + ';stroke-width:1.4;opacity:.7"/>';
      });
      var lx = W - Rr;
      who.slice().reverse().forEach(function (wk, ri) {
        var wi = who.length - 1 - ri, nm = DAY.sets.filter(function (s) { return s.who.toLowerCase() === wk; })[0].who;
        h += '<text x="' + lx + '" y="12" text-anchor="end" style="fill:var(--' + DAYCOLS[wi % DAYCOLS.length] + ');font-size:11px;font-weight:600">' + esc(nm) + '</text>';
        lx -= nm.length * 6.5 + 10;
      });
      h += '</svg>';
    });
    return h + '<p class="empty" style="margin-top:0">Small dots: every rep or step. Big dot: the set’s mean; ring: its best. Lines join one person’s sets.</p>';
  }

  function dayShow(set) {
    if (!set.dev) return;
    // sets of 26 December 2026, when the force curve test was a lift of its own
    if (set.lift === 'push') { set.lift = 'squat'; set.curve = true; if (set.sig) { set.sig.lift = 'squat'; set.sig.curve = true; } }
    // the buttons pressed here act on the recording still on screen: its set must not follow them
    DAY.busy = true;
    try {
      DEVICES = [set.dev]; FILE = set.file; IS_SAMPLE = false;
      var press = function (attr, val) { var b = document.querySelector('[' + attr + '="' + val + '"]'); if (b && b.getAttribute('aria-pressed') !== 'true') b.click(); };
      press('data-mode', set.mode); if (set.mode === 'steps') { press('data-place', set.place); if (set.method) press('data-method', set.method); } if (set.mode === 'bar') { press('data-lift', set.lift); if (set.lift === 'squat' && !!AN.curve !== !!set.curve) $('curveBtn').click(); }
      $('barLoad').value = set.load || ''; $('trialLen').value = set.trial || ''; $('stopLen').value = set.sig && set.sig.stop ? set.sig.stop : ''; $('markLen').value = set.sig && set.sig.mark ? set.sig.mark.d : ''; $('markTime').value = set.sig && set.sig.mark ? set.sig.mark.t : '';
      var g = set.sig;
      if (g) { AN.thMode = g.thMode; AN.thMargin = g.thMargin; VEL.rest = g.rest; VEL.restSet = true; VEL.level = g.level; }
      show(0);
      if (g) {
        var again = false;
        if (g.thr != null && AN.thr !== g.thr) { AN.thr = g.thr; again = true; }
        if (g.depth != null) { AN.depth = g.depth; again = true; }
        if (g.win) { marks.A = nearestIndex(g.win[0]); marks.B = nearestIndex(g.win[1]); again = true; }
        if (again) changed();
      }
    } finally { DAY.busy = false; }
    if (!set.sig) set.sig = daySig();
    dayButton(); window.scrollTo(0, $('meta').offsetTop - 8);
  }

  function dayText() {
    var L = ['Training day ' + dayDate(DAY.date) + ' (' + DAY.date + ')', ''], names = [];
    DAY.sets.forEach(function (s) { if (names.indexOf(s.who) < 0) names.push(s.who); });
    names.forEach(function (nm) {
      L.push(nm);
      DAY.sets.filter(function (s) { return s.who === nm; }).forEach(function (s) {
        var c = dayCompare(s);
        L.push('  Set ' + s.n + ', ' + fmtClock(s.when) + ', ' + dayWhat(s) + (s.trialTime ? ' in ' + s.trialTime.toFixed(2) + ' s' : '') + ': ' + s.count + ' ' + (s.count === 1 ? dayReps(s).replace(/s$/, '') : dayReps(s)) + ', best ' + dayVal(s, s.best) + ' ' + s.unit + (c.dBest != null ? ' (' + dayNum(c.dBest, s.dec, true) + ' vs set ' + c.prev.n + ')' : '') +
          ', mean ' + dayVal(s, s.mean) + ' ' + s.unit + (c.dMean != null ? ' (' + dayNum(c.dMean, s.dec, true) + ')' : '') + (c.beaten || s.below ? '' : ' — best of the day') + '. ' + dayReps(s).charAt(0).toUpperCase() + dayReps(s).slice(1) + ': ' + s.values.map(function (v) { return dayVal(s, v); }).join(' ') + (s.power ? '. Peak power W: ' + s.power.map(function (v) { return Math.round(v); }).join(' ') : '') + '. File: ' + s.file);
      });
      L.push('');
    });
    L.push('Details of each set:', '');
    DAY.sets.forEach(function (s) { L.push(s.who + ', set ' + s.n + ' (' + s.file + ')'); L.push(s.summary.split('\n').map(function (x) { return '  ' + x; }).join('\n')); L.push(''); });
    return L.join('\n');
  }

  function dayCsv() {
    var q = function (x) { return '"' + String(x == null ? '' : x).replace(/"/g, '""') + '"'; };
    var L = ['date,time,athlete,set,kind,load_kg,reps,best,mean,unit,best_change_vs_previous,mean_change_vs_previous,best_of_day,values,file,trial_m,trial_time_s'];
    DAY.sets.forEach(function (s) {
      var c = dayCompare(s);
      L.push([DAY.date, fmtClock(s.when), q(s.who), s.n, q(s.kind), s.load == null ? '' : s.load, s.count, s.best.toFixed(s.dec + 1), s.mean.toFixed(s.dec + 1), s.unit, c.dBest == null ? '' : c.dBest.toFixed(s.dec + 1), c.dMean == null ? '' : c.dMean.toFixed(s.dec + 1), c.beaten ? 0 : 1, q(s.values.map(function (v) { return v.toFixed(s.dec + 1); }).join(' ')), q(s.file), s.trial == null ? '' : s.trial, s.trialTime == null ? '' : s.trialTime.toFixed(2)].join(','));
    });
    return L.join('\r\n') + '\r\n';
  }

  function daySaveAll() {
    var files = [], note = $('dayNote'), names = [];
    DAY.sets.forEach(function (s) { var k = s.who.toLowerCase(); if (names.indexOf(k) < 0) { names.push(k); files.push(daySetsFile(s.who)); } });
    files.push({ name: 'Day_' + DAY.date + '_summary.txt', blob: new Blob([dayText()], { type: 'text/plain' }) });
    files.push({ name: 'Day_' + DAY.date + '.csv', blob: new Blob([dayCsv()], { type: 'text/csv' }) });
    var done = 0, k = 0;
    var next = function () {
      if (k >= files.length) { note.textContent = done + ' file' + (done === 1 ? '' : 's') + ' saved in ' + (DIR.handle ? DIR.label : 'Downloads') + ': one sets file per athlete (analysis and recordings), the summary and the table (CSV).'; note.hidden = false; dayStore(); renderDay(); return; }
      var f = files[k++];
      if (DIR.handle) saveToDir(f, !!f.who).then(function () { done++; if (f.who) dayMarkSaved(f.who, f.name); next(); }).catch(function (e) { note.textContent = 'Could not write ' + f.name + (e && e.message ? ' (' + e.message + ')' : '') + '.'; note.hidden = false; next(); });
      else { var a = document.createElement('a'); a.href = URL.createObjectURL(f.blob); a.download = f.name; document.body.appendChild(a); a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1500); done++; if (f.set) f.set.saved = f.name; setTimeout(next, 400); }
    };
    next();
  }

  // the day lives in IndexedDB between visits (recordings as Float32Array)
  function dayStore() {
    var copy = { date: DAY.date, loads: DAY.loads, sets: DAY.sets.map(function (s) {
      var o = {}; Object.keys(s).forEach(function (k) { if (k !== 'dev') o[k] = s[k]; });
      o.dev = s.dev ? { name: s.dev.name, naiveTime: s.dev.naiveTime, batches: s.dev.batches, cols: s.dev.cols, beeps: s.dev.beeps || [], syncs: s.dev.syncs || [], data: s.dev.data.map(function (a) { return Float32Array.from(a); }) } : null;
      return o;
    }) };
    return dirStore('readwrite', copy, 'day');
  }

  function dayRestore() {
    return dirStore('readonly', null, 'day').then(function (v) {
      if (!v || !v.sets || !v.sets.length) return;
      DAY = { date: v.date || dayToday(), loads: v.loads || {}, sets: v.sets };
      renderDay();
    });
  }

  function dayClear() {
    if (!DAY.sets.length) return;
    var unsaved = DAY.sets.filter(function (s) { return !s.saved; }).length;
    if (!window.confirm('Clear today’s ' + DAY.sets.length + ' sets?' + (unsaved ? ' ' + unsaved + ' of them ' + (unsaved === 1 ? 'is' : 'are') + ' not saved yet.' : ''))) return;
    DAY = { date: '', sets: [], loads: {} }; dirStore('readwrite', null, 'day'); $('dayNote').hidden = true; renderDay();
  }
