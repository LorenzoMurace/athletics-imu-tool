  /* The controls around the panels: readout, buttons, chips, the contact level and the depth
   threshold, re-theming. */

  function changed() { if (V3.play) togglePlay(); V3.t = null; if (DS) computeVelocity(); updateReadout(); updateChips(); updateButtons(); if (DS) renderAnalysis(); draw(); if (DS) daySync(); }

  function updateButtons() {
    var any = marks.A != null || marks.B != null, both = marks.A != null && marks.B != null;
    $('nudgeL').disabled = $('nudgeR').disabled = !active;
    $('clear').disabled = !any;
    $('fitAB').disabled = !both || marks.A === marks.B;
  }

  // “ 312 ms after the beep”, for a marker that follows one
  function fromBeep(i) {
    var b = beepBefore(DS.t[i]); if (b == null) return '';
    var d = DS.t[i] - b, n = DS.beeps.length > 1 ? ' ' + (DS.beeps.indexOf(b) + 1) : '';
    var pm = DS.beepPm[DS.beeps.indexOf(b)];
    return (d < 1 ? Math.round(d * 1000) + ' ms' : d.toFixed(tDec()) + ' s') + (pm != null ? ' (± ' + Math.max(1, Math.round(pm * 1000)) + ' ms)' : ' (link delay not measured)') + ' after beep' + n;
  }

  function updateReadout() {
    var el = $('readout'), a = marks.A, b = marks.B, t = DS.t, dec = tDec();
    if (a == null && b == null) { el.innerHTML = '<p class="hint">Tap the trace to place marker A.</p>'; return; }
    if (a == null || b == null) {
      var k = a != null ? 'A' : 'B', o = a != null ? 'B' : 'A';
      el.innerHTML = '<p class="hint">Marker ' + k + ' is at ' + t[marks[k]].toFixed(dec) + ' s' + (fromBeep(marks[k]) ? ', ' + fromBeep(marks[k]) : '') + '. Tap again to place ' + o + ' and measure the time between them.</p>';
      return;
    }
    var d = Math.abs(t[b] - t[a]), val, unit;
    if (d < 1) { var m = fmtMs(d).split(' '); val = m[0]; unit = 'ms'; } else { val = d.toFixed(dec); unit = 's'; }
    el.innerHTML =
      '<div class="delta"><span class="val">' + val + '</span><span class="unit">' + unit + '</span><span class="tol">± ' + fmtMs(1 / DS.fs) + '</span></div>' +
      '<div class="ab"><span><b class="m">A</b> ' + t[a].toFixed(dec) + ' s</span><span><b class="m">B</b> ' + t[b].toFixed(dec) + ' s</span>' +
      (d > 0 && d <= 5 ? '<span class="rate">' + (1 / d).toFixed(2) + ' per second</span>' : '') + '</div>' +
      (fromBeep(a) || fromBeep(b) ? '<div class="ab">' + (fromBeep(a) ? '<span><b class="m">A</b> ' + fromBeep(a) + '</span>' : '') + (fromBeep(b) ? '<span><b class="m">B</b> ' + fromBeep(b) + '</span>' : '') + '</div>' : '');
  }

  function updateChips() {
    var i = active ? marks[active] : null;
    panels.forEach(function (p) {
      p.chips.forEach(function (ch) {
        ch.val.textContent = i == null ? '' : fmtVal(ch.series.data[i], p.group.unit);
        ch.el.setAttribute('aria-pressed', ch.series.on ? 'true' : 'false');
      });
    });
  }

  function lvlShow() {
    var v = $('lvlVal'), th = findContacts.TH;
    if (AN.thMode === 'manual') v.textContent = 'floor +' + AN.thMargin.toFixed(2);
    else if (AN.thMode === 'flight') { var lf = (findContacts.levels || []).slice().sort(function (a, b) { return a - b; }); v.textContent = lf.length ? lf[0].toFixed(2) + '–' + lf[lf.length - 1].toFixed(2) + ' g' : ''; }
    else v.textContent = th != null ? th.toFixed(2) + ' g' : '';
    $('lvlFixed').setAttribute('aria-pressed', AN.thMode === 'fixed' ? 'true' : 'false');
    $('lvlFlight').setAttribute('aria-pressed', AN.thMode === 'auto' ? 'true' : 'false');
    $('lvlEach').setAttribute('aria-pressed', AN.thMode === 'flight' ? 'true' : 'false');
  }

  function lvlStep(d) { AN.thMode = 'manual'; AN.thMargin = Math.min(1.5, Math.max(0, Math.round((AN.thMargin + d) * 20) / 20)); changed(); lvlShow(); }

  function depthNow() { return AN.depth != null ? AN.depth : (AN.res && AN.res.bar && AN.res.bar.depthThr) || 0.2; }

  function retheme() { readTheme(); draw(); }
