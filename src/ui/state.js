  /* Shared state of the page: the loaded dataset and its devices, the view window, the marks,
   the panels, the theme colours, the analysis settings (AN) and the velocity settings (VEL),
   with the accessors every other module uses. */

  var DS = null, DEVICES = null, FILE = '', IS_SAMPLE = false;

  var view = { t0: 0, t1: 1 };

  var marks = { A: null, B: null }, active = null;

  var panels = [];

  var mini = { canvas: $('mini'), ctx: $('mini').getContext('2d'), cols: null };

  var TH = {};

  var raf = 0;

  function nearestIndex(tt) {
    var t = DS.t, i = lowerBound(t, tt);
    if (i <= 0) return 0; if (i >= DS.N) return DS.N - 1;
    return (tt - t[i - 1] <= t[i] - tt) ? i - 1 : i;
  }

  function full() { return Math.max(DS.dur, 1 / DS.fs); }

  function clampSpan(s) { var f = full(); return Math.min(f, Math.max(Math.min(f, 12 / DS.fs), s)); }

  function tDec() { return DS.fs >= 100 ? 3 : DS.fs >= 10 ? 2 : 1; }

  var AN = { mode: 'steps', place: 'trunk', method: 'fall', thMode: (window.__thMode || 'fixed'), thMargin: 0.5, lift: 'squat', curve: false, depth: null, thr: null, res: null };

  function accTotal() {
    var g = DS.groups.filter(function (q) { return q.name === 'Acceleration'; })[0];
    if (!g) return null;
    return (g.series.filter(function (q) { return q.label === 'Total'; })[0] || g.series[g.series.length - 1]).data;
  }

  function windowIdx() {
    if (marks.A != null && marks.B != null && marks.A !== marks.B) return [Math.min(marks.A, marks.B), Math.max(marks.A, marks.B), true];
    return [0, DS.N - 1, false];
  }

  var VEL = { rest: false, level: true, info: null };

  function grp(name) { return DS.groups.filter(function (q) { return q.name === name; })[0]; }
