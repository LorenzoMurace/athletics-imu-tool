  /* Opening recordings (files, drops, the embedded sample), choosing the dataset shown, saving
   and sharing recordings, the folder handle and the IndexedDB store. */

  function show(index) {
    SHOWN = DEVICES[index];
    DS = buildDataset(DEVICES[index], FILE);
    addVelocity();
    marks = { A: null, B: null }; active = null; AN.thr = null; AN.depth = null; AN.res = null;
    view = { t0: 0, t1: full() };
    var acc = DS.groups.filter(function (g) { return g.name === 'Acceleration'; })[0] || DS.groups[0];
    mini.series = (acc.series.filter(function (s) { return s.label === 'Total'; })[0] || acc.series[0]).data;
    mini.cols = null;

    var when = '';
    if (DS.startMs === DS.startMs) {
      try { when = new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit', timeZone: DS.naiveTime ? 'UTC' : undefined }).format(new Date(DS.startMs)); } catch (e) {}
    }
    var whole = Math.round(DS.dur);
    var dur = DS.dur < 60 ? DS.dur.toFixed(2) + ' s long' : Math.floor(whole / 60) + ' min ' + (whole % 60) + ' s long';
    $('meta').innerHTML = (DS.file && DS.file !== 'Live recording' && !IS_SAMPLE ? '<span>' + esc(DS.file) + '</span>' : '') + '<b>' + esc(shortName(DS.device)) + '</b>' + (when ? '<span>' + esc(when) + '</span>' : '') + '<span>' + dur + '</span><span>' + fmtRate(DS.fs) + '</span>';

    var dv = $('devices');
    if (DEVICES.length > 1) {
      dv.hidden = false; dv.innerHTML = '';
      DEVICES.forEach(function (d, i) {
        var b = document.createElement('button'); b.type = 'button'; b.className = 'chip';
        b.setAttribute('aria-pressed', i === index ? 'true' : 'false');
        b.innerHTML = '<b>' + esc(shortName(d.name)) + '</b>';
        b.addEventListener('click', function () { show(i); });
        dv.appendChild(b);
      });
    } else dv.hidden = true;

    var msgs = [], step = fmtMs(1 / DS.fs);
    if (DS.assumed) msgs.push('This file has no usable time stamps, so the time scale assumes 200 Hz.');
    else if (DS.fs < 100) msgs.push('This recording is at ' + fmtRate(DS.fs) + ', one sample every ' + step + '. For contact and flight times, set the output rate to 200 Hz in the WitMotion app.');
    if (DS.gaps.length) msgs.push('Bluetooth dropped out ' + (DS.gaps.length === 1 ? 'once' : DS.gaps.length + ' times') + ' during this recording. The missing ' + (DS.gaps.length === 1 ? 'stretch is' : 'stretches are') + ' shaded.');
    notice(msgs.join(' '));

    $('note').innerHTML =
      (IS_SAMPLE ? '<p>This is a sample recording, taken with the sensor at rest. “Open file” takes the .txt file the WitMotion app saves, or the .wplay file.</p>' : '') +
      '<p>“Connect USB” reads the sensor through WitMotion’s USB dongle, where the browser can open serial ports (Chrome or Edge on a computer). The dongle has to be paired with the sensor already, and no other program may be using it.</p>' +
      '<p>“Connect sensor” records straight from the sensor, in Chrome on Android. Close the WitMotion app first, because the sensor accepts one connection at a time, and keep the phone within range of the sensor while recording. WitMotion advertises about 50 metres in open air; with the sensor strapped to a moving body, expect less. Dropouts show as shaded gaps in the recording.</p>' +
      '<p>Pinch to zoom, drag to pan, and drag a marker to move it. The arrow buttons move the selected marker one sample at a time. With both markers placed, the analysis covers only the span between them.</p>' +
      '<p>“Beep”, while recording, sounds a start signal as you touch it and marks it in the recording: a vertical black line in every trace, and a “Beep” column in the saved file. With a marker placed after a beep, its time from the beep is shown. The page asks the sensor a few questions right after each beep and times the answers; that brackets the delay of the link, and the ± next to the time is half of that bracket. If the sensor does not answer, the page says that the link delay was not measured, and the link’s smallest delay stays in the time. The delay of the phone’s own sound is taken from what the browser reports and is not checked, and the time includes the athlete’s reaction, so compare trials recorded with the same phone. Keep the phone’s own loudspeaker on, since Bluetooth headphones or speakers play the sound late.</p>' +
      '<p>Velocity and Displacement are shown along three fixed directions of the outside world: Up, and two horizontal ones. With “Axes: motion”, Forward is the horizontal direction in which the sensor moved most, and Side is across it (positive to the left); with “Axes: sensor”, Forward is where the sensor’s X axis pointed at the start of the window. Without a compass in the sensor, the horizontal directions slowly drift over long recordings. The 3D path draws the displacement with the velocity as an arrow, at the selected marker or, with Play, moving through the window; drag sideways to turn it. Every panel has a Hide button, and the page remembers which panels you hid.</p>' +
      '<p>Velocity: the page rebuilds the sensor’s orientation from the gyroscope, turns acceleration into the ground frame, removes gravity, and sums from the start of the window, where velocity is taken as zero. Wherever the sensor stands still (steady 1 g and hardly any rotation for a quarter of a second), velocity is reset to zero. With “Level ground” on, vertical velocity is also set to zero at the top of every flight and height to zero at every landing, which removes vertical drift in hops and running. Horizontal speed has no such reference while you move, because a steady lean and a steady acceleration look the same to the sensor: while you sprint, the “up” the page keeps from the gyroscope tips over, mostly within the hardest second or two of the run (10 to 25 degrees on real sprints), and each degree leaks gravity into the horizontal speed. So, for running and jumps, the page reads how far “up” has tipped at every still moment (there the sensor shows gravity again) and spreads that tilt back over the motion between two still moments before summing. On a simulated sprint with a known speed, whose gyroscope drifts as much as the real one was found to, the peak speed read 38% low without this step and 11% low with it. What is still left of the speed at the closing still moment is then taken off in the shape the tilt builds up, little at first and most where the run is hardest, not evenly in time; and while you move the page no longer lets the acceleration pull “up” towards it, which had made a runner who speeds up read slow. It works only between two still moments: stand still for a second before the run and again before stopping the recording. For a run, “End at rest” is on by itself when the recording starts from a still moment and ends quietly (walking slowly counts); it stays off when the recording stops in the middle of the run. A run that does not end in a still moment is summed from its start only, and its speeds and distances are not to be trusted after the first few seconds. Speed in the middle of a real run has not been checked against a measured one. Under the velocity table the page gives its own check: how far from zero the sum came out at a still moment before the last correction; expect errors of that order in between. “Up” is vertical; “Horizontal” is speed along the ground in any direction. Displacement is that velocity summed once more: “Up” is height above the starting point, “Horizontal” is distance from it along the ground. Both drift, displacement fastest, so trust them over a second or two, not over a whole run.</p>' +
      '<p>Lifting mode is for a sensor fixed to a barbell. “Squat” counts each descent followed by a rise, and suits any lift that goes down first; “Jump squat” counts each countermovement and push that ends in a flight, and gives take-off velocity, flight time and jump height two ways (from the flight time and from the take-off velocity), with the bar held tight on the shoulders; “Snatch” follows the bar from the floor through the pull, the catch and the stand; “LPSS” (leg press, push and release) is for a sensor on the pad of a leg press that is pushed off and let fly, and draws the force profile of each push, but it does not measure a normal leg press where the feet stay on the pad; The switch “Force curve test” of Squat and Jump squat is for a squat or a jump that starts from pins, without the descent: press “Beep” while recording, the athlete pushes at the sound, and the page gives the time from the beep to the lift, the force on the bar at three times after the beep, set by dragging the lines of the graph, and its peak (“Smooth” takes out the ripple of a vibrating bar and the fine jitter; “From lift” counts the times from the moment the bar leaves the pins, without the reaction), or “less than the weight” while the bar has not lifted; sets with different weights are laid over each other in Today; “Any lift” counts every upward movement. For the rise it reports mean velocity (range divided by time), mean propulsive velocity (up to the point where the bar slows faster than gravity alone would slow it), peak velocity, and velocity loss across the set. With the load entered, force is load × (acceleration + g) and power is force × velocity; the power profile of each rep is drawn against time, so you can see when in the rise the power is applied.</p>' +
      '<p>The sensor can also go on a plate. A plate spins on the sleeve, and a sensor on its face then swings round the bar axis, which would be summed as bar motion. Spin that plate by hand for two or three turns while the bar rests, before the set: the page measures the sensor’s distance from the axis from that spin and takes the plate’s turning out of every sample, so the velocities are those of the bar axis.</p>' +
      '<p>For running with the sensor on the lower back, contact can be read three ways. “Original” (the default) is this page’s own free-fall rule on vertical acceleration. “Linear formula” corrects it with the stride time: contact = −15 ms + 0.367 × original contact + 0.203 × stride time, fitted on published photocell data; on runners left out of the fit, 76% of steps were within 20 ms, against 46% for the original rule, but it shrinks differences between athletes and is less certain outside 15 to 25 km/h. “Benson 2019” is a published method (Sensors 19, 1483) that uses the fore-aft acceleration. Tested on published photocell data at 15 to 25 km/h, resampled to this sensor’s limits, Benson’s read contact about 14 ms long at the median with 59% of steps within 20 ms, and the free-fall rule about 9 ms short with 42% within 20 ms (both feet: 44%). Benson’s paired fewer of the steps (81% against 92%), it is meant for steady running, not for the first and last steps of a run, and its vertical peaks are taken at least 0.20 s apart (0.25 s in the published method) so that sprint steps are not merged.</p>' +
      '<p>“Trial length” (Steps, lower back or ankle; also the “m” field in Today) is the distance of a sprint in metres. With it, the steps, rates, contact and flight of the analysis, of the summary and of the set in Today are those of the trial only: the steps that land before the sensor has travelled that far from the last still moment before the run. The steps after it, the slowdown, stay in the table in grey and are left out of every number. The time to that distance, from the first movement, is shown with them and kept with the set in Today (and in the day’s table file), so sets over the same distance can be compared. It needs a still moment before the run in the recording. “Distance to the stop” (lower back) is the measured distance from the start to where the runner stands still again. One sensor on the trunk cannot tell a lean from an acceleration, so its speed in mid-run can be off by 1 to 3 m/s; with this distance all speeds of the run are multiplied by one factor so that the distance agrees. Two metres more or less on an 80 m run change the top speed by about 0.3 m/s. It needs the runner to stand still before and after in the recording. “Time at a mark” is a second measurement of the same kind: a marked distance and the time to it from the first movement (a gate, a video, a stopwatch). It fixes how far the runner was at that moment; together with the distance to the stop it also settles whether the metres belong early or late in the run. Whatever you change here while a set of Today is on screen is taken over by that set at once. With a sled load in kilograms typed as well, the set is kept as a sled trial and compared with sled trials only. For the lower back the speed is summed along the direction the pelvis points, which the page follows through the run, and the soft first steps of a start are counted even when they land well under the threshold. The distance is summed from the acceleration and has not yet been checked against a measured distance, so the cut can be off by two or three steps and the time by a few tenths of a second; it is more reliable when the recording also ends with a still moment. Leave the field empty to count every step.</p>' +
      '<p>In Today, tapping a set shows its recording with the settings it was analysed with. While it is on screen, changing the contact rule (Original or Benson 2019) or its level rewrites that set, its summary and its file with the new rule, and sets read with Benson’s rule are listed as their own kind, because the two rules do not give comparable contact times. After any other change (trial length, load, threshold, markers) the button next to the name reads “Update this set”: press it to store the analysis as it is on screen.</p>' +
      '<p>Steps are counted from peaks in total acceleration above the dashed threshold, marked with triangles. With the sensor on the lower back, the unshaded stretch around each triangle is that step’s contact, also marked by a magenta bar under the trace; with it on the ankle, the bar alone marks the estimated contact. Contact and flight are read from the “Vertical” trace: acceleration turned into the ground frame, with gravity still in it, so standing reads 1 g and a body in the air about 0. Touchdown is the foot of the steep rise at landing. Toe-off is the final fall of the trace to half a g above the flight floor, timed on the unfiltered signal; a low-pass copy is used only to tell that fall apart from the ripple after push-off. That copy is the “Vertical 10 Hz” trace, and the dotted line is the level it is compared with. Flights are shaded grey. Where no flight separates two counted steps, as in the first steps of a start, the time on the ground cannot be given to either: their contact shows “–”, they have no bar, and they are left out of the mean contact. Jump height comes from the flight time, and RSI is height divided by the contact time before it. Against published photocell data for running at 15 to 25 km/h (Lubrano et al., 2026), this lower-back rule read contact about 17 ms short at the median, with half of the steps within 21 ms; differences between steps, and between sessions with the same mounting, are more reliable than the absolute value.</p>' +
      '<p>The app stamps samples in bursts, as they arrive over Bluetooth. This page spaces them evenly at the sensor’s rate instead: ' + fmtRate(DS.fs) + ', one sample every ' + step + '. Markers snap to samples, so a time between two markers can be off by up to ' + step + '.</p>';

    buildPanels(); resizeAll(); changed(); renderDay();
  }

  function loadBuffer(buf, name, sample) {
    var devs;
    if (/\.json$/i.test(name) || new Uint8Array(buf, 0, 1)[0] === 123) {
      var text = new TextDecoder('utf-8').decode(new Uint8Array(buf));
      if (isSetsText(text)) {
        try { dayLoadSets(parseSets(text), name); } catch (e) { notice('“' + name + '” is a sets file this page cannot read (' + (e && e.message ? e.message : 'unknown error') + ').'); }
        return;
      }
    }
    try { devs = parseFile(buf, name); }
    catch (e) {
      notice('“' + name + '” has no sensor rows this page can read. Open the .txt file the WitMotion app saves when you record.');
      return;
    }
    DEVICES = devs; FILE = name; IS_SAMPLE = !!sample;
    show(0);
    window.scrollTo(0, 0);
  }

  function handleFile(file) {
    if (!file) return;
    var r = new FileReader();
    r.onload = function () { loadBuffer(r.result, file.name, false); };
    r.onerror = function () { notice('“' + file.name + '” could not be read. Try opening it again.'); };
    r.readAsArrayBuffer(file);
  }

  function recText(dev) {
    var L = ['time\tDeviceName\tAccX(g)\tAccY(g)\tAccZ(g)\tAsX(°/s)\tAsY(°/s)\tAsZ(°/s)\tAngleX(°)\tAngleY(°)\tAngleZ(°)'], i = 0;
    // beeps: a last column, only in recordings that have one; each beep's own time stands on the first row that arrived after it
    var beeps = (dev.beeps || []).slice().sort(function (a, b) { return a - b; }), nb = 0, syncs = (dev.syncs || []).filter(function (s) { return s.i < dev.data[0].length; }), ns = 0, asked = beeps.length > 0 && syncs.length > 0, marked = beeps.length > 0, N = dev.data[0].length;
    if (marked) L[0] += '\tBeep';
    // sync: the time a question went to the sensor, on the first row that came after its answer
    if (asked) L[0] += '\tSync';
    var dec = [4, 4, 4, 3, 3, 3, 3, 3, 3], naive = dev.naiveTime;
    function stamp(ms) {
      var d = new Date(ms), msr = naive ? d.getUTCMilliseconds() : d.getMilliseconds();
      var st = naive ? d.getUTCFullYear() + '-' + p2(d.getUTCMonth() + 1) + '-' + p2(d.getUTCDate()) + 'T' + p2(d.getUTCHours()) + ':' + p2(d.getUTCMinutes()) + ':' + p2(d.getUTCSeconds())
        : d.getFullYear() + '-' + p2(d.getMonth() + 1) + '-' + p2(d.getDate()) + 'T' + p2(d.getHours()) + ':' + p2(d.getMinutes()) + ':' + p2(d.getSeconds());
      return st + '.' + (msr < 10 ? '00' : msr < 100 ? '0' : '') + msr;
    }
    dev.batches.forEach(function (b) {
      var st = stamp(b.ms);
      for (var q = 0; q < b.n; q++, i++) {
        var row = st + '\t' + dev.name;
        for (var k = 0; k < 9; k++) { var x = dev.data[k][i]; row += '\t' + (x === x ? x.toFixed(dec[k]) : ''); }
        if (marked) row += '\t' + (nb < beeps.length && (b.ms >= beeps[nb] || i >= N - (beeps.length - nb)) ? stamp(beeps[nb++]) : '');
        if (asked) row += '\t' + (ns < syncs.length && i >= syncs[ns].i ? stamp(syncs[ns++].ms) : '');
        L.push(row);
      }
    });
    return L.join('\r\n') + '\r\n';
  }

  function recFile() {
    var dev = LIVE.last; if (!dev) return null;
    var d0 = new Date(dev.batches[0].ms);
    // a typed name is used as it is (minus characters a file name cannot hold); without one, the date and time
    var lab = $('recName').value.replace(/[\\\/:*?"<>|\u0000-\u001F]+/g, '-').replace(/\.txt$/i, '').replace(/^[\s.]+|[\s.]+$/g, '');
    var name = lab ? lab + '.txt' : 'WitMotion_' + d0.getFullYear() + '-' + p2(d0.getMonth() + 1) + '-' + p2(d0.getDate()) + '_' + p2(d0.getHours()) + '-' + p2(d0.getMinutes()) + '-' + p2(d0.getSeconds()) + '.txt';
    return { name: name, blob: new Blob([recText(dev)], { type: 'text/plain' }) };
  }
  /* A chosen folder (where the browser offers folder access): recordings are written
     straight into it. The choice is remembered between visits. */

  var DIR = { handle: null, label: '' };

  function dirSupported() { return typeof window.showDirectoryPicker === 'function'; }

  function dirStore(mode, value, key) {
    key = key || 'dir';
    return new Promise(function (resolve) {
      try {
        var rq = indexedDB.open('witmotion-viewer', 1);
        rq.onupgradeneeded = function () { rq.result.createObjectStore('kv'); };
        rq.onerror = function () { resolve(null); };
        rq.onsuccess = function () {
          try {
            var tx = rq.result.transaction('kv', mode), st = tx.objectStore('kv'), r = mode === 'readwrite' ? (value == null ? st.delete(key) : st.put(value, key)) : st.get(key);
            r.onsuccess = function () { resolve(r.result || null); }; r.onerror = function () { resolve(null); };
          } catch (e) { resolve(null); }
        };
      } catch (e) { resolve(null); }
    });
  }

  function setDir(h, parentName) {
    DIR.handle = h; DIR.label = h ? (parentName && parentName !== h.name ? parentName + ' / ' + h.name : h.name) : '';
    updateLive();
  }

  function pickDir() {
    window.showDirectoryPicker({ mode: 'readwrite', startIn: 'documents' }).then(function (parent) {
      return { h: parent, p: '' };
    }).then(function (r) {
      setDir(r.h, r.p); dirStore('readwrite', { handle: r.h, parent: r.p });
      $('saveNote').textContent = 'Recordings will be saved in ' + DIR.label + '.'; $('saveNote').hidden = false;
    }).catch(function (e) {
      if (e && e.name === 'AbortError') return;
      $('saveNote').textContent = 'That folder could not be used' + (e && e.message ? ' (' + e.message + ')' : '') + '. Pick another one, such as Documents.'; $('saveNote').hidden = false;
    });
  }

  // never write over an earlier recording that has the same name: add (2), (3), ... instead
  function freeName(h, name, k) {
    var cand = k ? name.replace(/(\.txt)?$/i, ' (' + (k + 1) + ')$1') : name;
    return h.getFileHandle(cand).then(function () { return k > 98 ? cand : freeName(h, name, k + 1); }, function () { return cand; });
  }

  function saveToDir(f, overwrite) {
    var h = DIR.handle;
    return Promise.resolve(h.queryPermission ? h.queryPermission({ mode: 'readwrite' }) : 'granted').then(function (p) {
      return p === 'granted' ? p : h.requestPermission({ mode: 'readwrite' });
    }).then(function (p) {
      if (p !== 'granted') throw new Error('permission was not given');
      return overwrite ? f.name : freeName(h, f.name, 0);
    }).then(function (nm) {
      f.name = nm;
      return h.getFileHandle(nm, { create: true });
    }).then(function (fh) { return fh.createWritable(); }).then(function (w) { return w.write(f.blob).then(function () { return w.close(); }); });
  }

  function saveRec() {
    var f = recFile(); if (!f) return;
    if (DIR.handle) {
      saveToDir(f).then(function () {
        saved(f.name);
        $('saveNote').textContent = 'Saved in ' + DIR.label + ' as ' + f.name + '.'; $('saveNote').hidden = false;
      }).catch(function (e) {
        downloadRec(f, 'The folder could not be written to' + (e && e.message ? ' (' + e.message + ')' : '') + ', so the file went to Downloads instead, as ' + f.name + '.');
      });
      return;
    }
    saved(f.name);
    downloadRec(f, 'Saved in the phone’s Downloads folder as ' + f.name + '. Open the Files app and choose Downloads to find it.');
  }

  function downloadRec(f, msg) {
    var a = document.createElement('a'); a.href = URL.createObjectURL(f.blob); a.download = f.name;
    document.body.appendChild(a); a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1500);
    $('saveNote').textContent = msg;
    $('saveNote').hidden = false;
  }

  function shareFile(f) {
    try { return new File([f.blob], f.name, { type: 'text/plain' }); } catch (e) { return null; }
  }

  function canShareFiles() {
    try { var probe = new File(['x'], 'x.txt', { type: 'text/plain' }); return !!(navigator.canShare && navigator.canShare({ files: [probe] })); } catch (e) { return false; }
  }

  function shareRec() {
    var f = recFile(); if (!f) return;
    var file = shareFile(f); if (!file) return;
    navigator.share({ files: [file], title: f.name }).catch(function () {});
  }

  /* ---------- a training day: sets, people, comparisons ----------
     Several sets in one session, from several people who alternate. Each set is one recording.
     When a recording stops (or an opened file is added) the current analysis is boiled down to
     one number per rep, "the metric": mean velocity of each rep for Squat, Jump squat and Any
     lift; peak velocity for Snatch; release speed for LPSS; contact time per step for running
     with the sensor on the lower back or ankle (shorter is better); cycle rate for thigh drills;
     height per jump. The set is listed with its best and mean, against the same person's
     previous set of the same kind and their best of the day, and drawn on a chart of the day.
     The day (recordings included) is kept in IndexedDB, so a reload or a closed tab loses
     nothing. Each athlete's sets of the day live in one file, "<Who>_<date>.sets.json" (analysis
     and recordings), rewritten in the chosen folder the moment a set of theirs ends; "Save all"
     writes those files, a summary text and a CSV (or downloads them). Opening a sets file later
     brings its sets back into Today. */
