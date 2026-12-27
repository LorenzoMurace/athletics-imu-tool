# Architecture

## Contents
1. Build and files
2. Data flow
3. Global state
4. Code map of `src/ui/`
5. Code map of `src/core.js`
6. Page structure (element ids)
7. Analysis modes: how a setting is wired
8. Test hook `window.__viewer`
9. Conventions
10. Browser features and where they work

## 1. Build and files

`build.py` reads `src/template.html` and replaces `/*__CORE__*/` with `src/core.js`, `/*__UI__*/`
with the modules of `src/ui/` joined in the order of its `MODULES` list inside one closure, and
`__SAMPLE_NAME__` / `__SAMPLE_B64__` with the embedded sample recording. Without `--debug` it
strips the `window.__viewer = …` line from the wiring and the `module.exports` line from core.js.
Output: `interface.html` (~300 kB), the entire app.

The page script is ES5 (`var`, `function`) in one closure, so every module sees the others'
functions and state without imports; function declarations are hoisted, and the `var` objects
(`AN`, `V3`, `LIVE`, `DAY`, …) are assigned in module order, before `main.js` wires the page.
Only `main.js` runs code at load time.

## 2. Data flow

```
file (.txt/.wplay) ─► core.parseFile ─► devices[] ─► core.buildDataset ─► DS
                                                         (even time axis at the sensor rate,
                                                          dropouts as gaps, groups of series)
DS ─► addVelocity() adds Velocity and Displacement groups (filled later)
   ─► buildPanels() one canvas panel per group + 3D panel
   ─► changed()  ─► computeVelocity()  (orientation, ground-frame acceleration, velocity,
                                        displacement, contacts, bar data, sagittal rotation)
                ─► analyse() ─► AN.res (events, rows, jumps, ankle, thigh, bar)
                ─► renderAnalysis() (stats + tables HTML) and draw()
```

`changed()` is called after anything that alters the window or a setting (markers, buttons,
mode). It recomputes everything for the current window: whole recording, or A–B when both markers
are set (`windowIdx()`).

Live recording fills a ring buffer (`LIVE.ring`) from Bluetooth/USB packets (`ingest()`), draws
a scrolling trace (`drawLive`), and on Stop builds a .txt file (`recFile()`), saves it, and loads
it into the viewer like any opened file.

The training day ("Today" block): with a name in "Who's going", Stop also calls `dayAddSet`,
which boils the current analysis down to one number per rep (`dayMetric`: mean rep velocity for
Squat / Jump squat / Any lift, peak velocity for Snatch, release speed for LPSS, contact per step
for lower back / ankle, cycle rate for thigh, height per jump), stores the set with its share
summary and the recording itself (`DAY.sets`, persisted in IndexedDB by `dayStore`, and written
per athlete and day to `<Who>_<date>.sets.json` by `dayAutoSave`/`daySetsText`, read back by
`parseSets` in core.js and `dayLoadSets`), names the
file `<who>_set<n>_<HH-MM>[_<load>kg].txt` and writes it into the chosen folder. `renderDay`
draws the people chips (today's names plus the roster, `ROSTER`, kept in IndexedDB key `roster`
by `rosterAdd`/`rosterRemove`/`rosterRestore`; a name joins on its first set or on Enter in the
name field, and a chip without a set today carries an × to remove it), the comparison panel (`dayPanel`: the sets of the person in "Who's
going" of the latest kind, side by side, with reps, best, mean and the set's other numbers from
`dayExtra`, the change from the set before in small print, and a Show button per set), one chart
per kind of metric (`dayCharts`) and the table (`dayTable`), each set compared with that person's
previous set of the same kind and best of the day (`dayCompare`). `daySaveAll` writes the unsaved recordings, `Day_<date>_summary.txt`
(`dayText`) and `Day_<date>.csv` (`dayCsv`). Tapping a row (`dayShow`) loads that recording with
the settings it was analysed with. "Add this recording" does the same for an opened file.

## 3. Global state (in `src/ui/state.js` and the owning modules)

| Name | Holds |
|---|---|
| `DS` | dataset: `t` (Float64Array of times), `fs`, `N`, `dur`, `gaps`, `groups[]` each `{name, unit, series:[{label, data, on}]}` |
| `view`, `marks`, `active` | visible time span; marker sample indices `{A, B}`; which marker is selected |
| `panels[]` | one per plot: `{g, canvas, ctx, sec}` |
| `AN` | analysis settings and results: `mode` (steps/jumps/bar), `place` (trunk/leg/thigh), `method` (fall/cal/benson; `lee` only from a debug build, for validation), `lift` (squat/snatch/lpss/up), `depth`, `thr`, `res` |
| `VEL` | velocity results and options: `rest`, `level`, `axes` (motion/sensor), `info`, `contacts`, `flights`, `bar`, `sag`, `p3`, `method`, `win` |
| `DS._ori` | cached whole-recording orientation from `recOrient()` (key `r` normal, `b` bar mode) |
| `V3` | 3D view: `yaw`, `pitch`, `play`, `t` (play head), `speed` |
| `LIVE`, `BLE`, `DIR` | live connection state; Bluetooth UUIDs; chosen save folder |
| `DAY`, `SHOWN` | the training day: `date`, `sets[]` (each `{who, n, when, mode, place, lift, load, kind, unit, values[], best, mean, summary, file, saved, dev}`), `loads` (last load per person); `SHOWN` is the device object of the recording on screen |
| `TH` | theme colours read from CSS variables (`readTheme()`) |

## 4. Code map of `src/ui/`

| Module | Holds |
|---|---|
| `util.js` | `$`, `esc`, formatting (`fmtVal`, `fmtMs`, `fmtRate`, `minus`, `fmtClock`), `lowerBound`, `niceStep`, filters (`lowpass` 2nd-order zero-phase, `lowpass4`, `peaksApart`, `stats`), `solve5`/`inv5`, `toast`, `notice`, `stat`, `ms` |
| `state.js` | `DS`, `FILE`, `view`, `marks`, `panels`, `mini`, `TH`, `AN` (analysis settings and results), `VEL` (velocity results), accessors `full`, `clampSpan`, `nearestIndex`, `windowIdx`, `accTotal`, `grp` |
| `plot.js` | `readTheme`, `tokenFor`, `sizeCanvas`, `draw` (one rAF for all panels, the strip and 3D), `drawPanel`, `drawMini`, `hitMarker`, `attach` and `attachMini` (pointer, pinch, wheel), `setView`, `zoom`, `setMark`, `placeMark`, `nudge`, `buildPanels`, `hideButton` (localStorage key `wtv-hidden`) |
| `controls.js` | `changed` (recompute after any change of window or setting), `updateButtons`, `updateReadout`, `updateChips`, contact level (`lvlShow`, `lvlStep`), `depthNow`, `retheme` |
| `steps.js` | `findContacts` (lower-back free-fall rule), `calibrated` (linear formula), `flightsFrom`, `flightsNow`, Benson 2019 (`bensonCore`, `bensonContacts`), `detectSteps`, `autoThr`, `sagittalGyro`, `ankleStrides`, `thighCycles`; and the port of Lee 2010 (`leeCore`, `leeContacts`, `localMaxima`), not offered in the page and kept for validation (algorithms §12) |
| `jumps.js` | `detectJumps` |
| `orientation.js` | `recOrient` (Mahony filter, still-moment gravity, the up axis, ground-frame acceleration) |
| `velocity.js` | `addVelocity` (Up/Forward/Side series), `computeVelocity` (the pipeline), `pinned` (drift correction through anchors; `pinnedShaped` for horizontal speed in running and jumps), `tiltClosure` (tilt of “up” closed between still moments) |
| `lifts.js` | `barAnchors`, `barCorrect`, `plateArm`, `plateNote` (sensor on a plate), `barReps` (squat, jump squat, snatch, any lift) |
| `legpress.js` | `legPress` |
| `analysis.js` | `analyse` (dispatch by mode and placement), `renderAnalysis`, tables (`rangeRows`, `stepRows`, `thighHtml`, `jumpHtml`, `barHtml`, `velocityHtml`, `lpssHtml`), SVG profiles (`profSvg`, `forceSvg`, `powerSvg`), `summaryText`, `share`, the trial length (`trialNow`, `trialCut`, `trialNote`) and the velocity notes (`anchorNote`, `residNote`, `driftNote`) |
| `view3d.js` | `V3`, `build3d`, `draw3d`, `togglePlay`, `cursor3d`, views, zoom and pan |
| `files.js` | `show` (a device into the page), `loadBuffer`, `handleFile`, `recText`, `recFile`, the folder (`DIR`, `pickDir`, `setDir`, `freeName`, `saveToDir`), `dirStore` (IndexedDB), `saveRec`, `downloadRec`, `shareRec` |
| `forcecurve.js` | the force curve test of Squat and Jump squat (`AN.curve`): `forceCurve` (rule), `curveAt`, `curveLift`, `curveNums` (what is read off), `curveSetAt`, `curveRefresh` (the chosen times), `curveRippleF`, `curveFit`, `curveA` (Smooth), `curveLifted`, `curveWhen`, `curvePeakT` (times from the beep or from the lift), `curveHtml`, `dayCurves` and `curveSvg` (graph under the day's table), `curveKeep` (what a set keeps, `set.curves`) |
| `beep.js` | `BEEP`, `beepNow` (sound and its time), `beepHeardMs`, `ASK`, `askSensor`, `askAnswered`, `askTest`, `askMissing`, `findTx` (delay of the link), `updateBeep`, `drawBeeps`, `beepBefore` |
| `live.js` | `BLE`, `SCALE`, `LIVE`, `connect` (Web Bluetooth), `connectSerial` (Web Serial), `ingest` (packet parser), `recStart`, `recStop`, `drawLive`, `liveLoop`, `wake` |
| `day.js` | `DAY`, `ROSTER`, the sets (`dayAddSet`, `dayMetric`, `dayExtra`, `dayCompare`), their settings and updates (`daySig`, `daySync`, `dayUpdateSet`, `dayButton`), rendering (`renderDay`, `dayPanel`, `dayCharts`, `dayTable`, `dayShow`), files (`daySetsText`, `dayAutoSave`, `dayLoadSets`, `daySaveAll`, `dayText`, `dayCsv`), storage (`dayStore`, `dayRestore`) |
| `main.js` | every listener and observer, the restore of stored state, the sample load, and the `window.__viewer` test hook (stripped in normal builds) |

## 5. Code map of `src/core.js`

`parseStamp`, `parseTxt` (header-driven, tab or comma), `parseWplay` (blocks of raw packets),
`parseFile` (by extension/content), `median`, `buildTimeline(batches, N)` (even time axis at the
nominal sensor rate from bursty timestamps; detects dropouts), `buildDataset(dev, fileName)`.
Exports for Node at the end (`module.exports`), used by `tests/test_core.js`.

## 6. Page structure (ids in `template.html`)

Top: `connect` (Bluetooth), `connectUsb`, `open`, `file` (hidden input), `notice`. Live block:
`live`, `liveInfo`, `liveDisc`, `recBtn`, `recClock`, `beepBtn`, `recName`, `saveBtn`, `dirBtn`,
`shareFileBtn`, `saveNote`, `liveCanvas`. Training day: `day`, `dayDate`, `daySaveAll`,
`dayClear`, `dayWho` (chips), `whoName` (+ `whoList`), `dayLoad`, `dayAdd`, `dayHint`,
`dayChart`, `dayTable`, `dayNote`. Viewer: `meta`, `devices`, `readout`, `nudgeL`,
`nudgeR`, `clear`, `zoomOut`, `zoomIn`, `fitAB`, `fitAll`, `mini`, `panels` (host for plot
panels). Analysis: `analysis`, `winLabel`, `placeSeg`, `methodSeg`, `liftSeg`, `thrBox`
(`thrDown`, `thrVal`, `thrUp`, `thrAuto`), `loadBox` (`loadLabel`, `barLoad`), `trialBox` (`trialLen`; mirrored by `dayTrial` in the day row), `metrics`,
`share`. Then `note` (help text, written in `show()`), `toast`.

## 7. Analysis modes: how a setting is wired

A setting appears in several places; missing one gives silent bugs. For a new lift or placement:

1. Markup: a button in the right segment of `template.html` (`data-mode`, `data-place`,
   `data-method` or `data-lift`).
2. State: default in `AN`; listener in the wiring section updates `AN` and calls `changed()`.
3. Computation: in `computeVelocity()` (if it needs ground-frame data) and/or `analyse()` /
   `barReps()`.
4. Visibility of rows: `renderAnalysis()` shows/hides `placeSeg`, `methodSeg`, `liftSeg`,
   `thrBox`, `loadBox` and sets `loadLabel`.
5. Output: stats and tables HTML (e.g. `barHtml`, `lpssHtml`, `thighHtml`), notes explaining
   rules and limits in plain words.
6. Share text: `summaryText()`.
7. Help paragraph in `show()` (the `note` element).
8. Debug hook: make sure results are reachable through `window.__viewer.state()`.
9. Tests: a truth case (simulation with known answer) and, if real recordings exist, golden
   values in `tests/regression.py`.

The `change-analysis` skill walks through this.

## 8. Test hook `window.__viewer` (debug builds only)

- `set(ta, tb)`: place markers A and B at times (s); `null` clears.
- `state()`: `{view, marks, active, fs, N, file, live, dur, groups, gaps, vel: VEL.info,
  method: VEL.method, benson, contacts: VEL.contacts, an: {thigh, events, ankle, bar, rows, thr,
  jumps: [[flight ms, contact ms]…], rate, iv}}`.

Examples: `an.rows[i].contact` (s) for lower-back steps; `an.ankle[i].td/.to` for the ankle;
`an.bar.reps[i]` for lifts (fields in `algorithms.md`); `an.bar.lpss` for leg press axis info.

## 9. Conventions

- No libraries. Signal helpers are written out (`lowpass` = 2nd-order Butterworth applied forward
  and backward; `lowpass4` for Benson's 4th order).
- Sensor frame vs ground frame: raw series are in the sensor's axes; Vertical, Velocity,
  Displacement, Forward/Side are in the ground frame.
- Units: acceleration in g in the data, converted with G = 9.80665 where m/s² are needed.
- Times are seconds internally, shown in ms for contacts.
- Visible text: see CLAUDE.md rule 6.
- Colours: `--sx --sy --sz --sv --sf --ink --muted --line --grid --mark --band --gap` etc. on
  `:root`, with dark values under `prefers-color-scheme: dark`.

## 10. Browser features and where they work

| Feature | API | Works |
|---|---|---|
| Connect sensor | Web Bluetooth | Chrome on Android (and desktop Chrome); not inside in-app browsers or the Claude app's iframe |
| Connect USB | Web Serial (115200 baud) | Chrome/Edge on a computer; button hidden when `navigator.serial` is missing |
| Choose folder | File System Access (`showDirectoryPicker`), handle kept in IndexedDB | Chrome on Android and desktop; confirmed on an Android phone with the local file |
| Share file | Web Share Level 2 (`navigator.canShare({files})`) | Android Chrome; untested on real hardware |
| Keep screen on | Wake Lock | Chrome |
| Remember hidden panels | localStorage | everywhere, try/catch guarded |
| Keep the training day and the roster | IndexedDB (`kv` store, keys `day` and `roster`, recordings as Float32Array) | everywhere IndexedDB works; checked in headless Chromium on `file://` |

## 3D path panel: scales, zoom and pan (Nov 2026)
`V3.view` ('3d' | 'side' | 'front' | 'top'), `V3.zoom` (0.25–200×), `V3.panX/panY` (screen px).
- Units are metres, positions from the start of the window; Up is measured from the lowest point in 3D.
- Flat views draw a labelled metre grid (equal scale on both axes) with axis names: Side = Forward → / Up ↑, Front = Side → / Up ↑, Top = Forward → / Side ↓ (same handedness as the 3D view).
- 3D labels the floor grid along two edges and draws an Up scale at the grid corner.
- Framing (Dec 2026): the floor grid covers the grid cells the path crosses on each axis (at least two), not a
  square as wide as the longest extent; the scale fits the projected box of grid and path (floor to the path's
  top) into the canvas, with 52 px left and 64 px right for the axis names and 18 px above and below for the
  grid note and tick labels, and centres it. A straight run therefore fills the width and a lift the height
  whatever the viewing angle. Flat views fit the path's own two extents the same way. Zoom and pan act on top.
- Gestures: one finger or mouse drag turns the 3D view and moves the flat views (a vertical swipe still scrolls the page); two fingers pinch-zoom and move; wheel zooms at the pointer; chips −, +, Reset. Changing view resets the position, keeps the zoom.
