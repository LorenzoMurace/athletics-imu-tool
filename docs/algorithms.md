# Algorithms

Every rule the page uses, with its parameters and the reason for them. Function names refer to
`src/ui/` (steps.js, jumps.js, orientation.js, velocity.js, lifts.js, legpress.js). Accuracy figures are in `validation.md`.

## Contents
1. Time axis and dropouts
2. Orientation, “up”, gravity removal
3. Velocity and displacement
4. Steps, lower back: Original (free fall), Linear formula, Benson 2019
5. Steps, ankle
6. Steps, thigh (rapidity drills)
7. Jumps
8. Lifting (internally “bar”): zero-velocity anchors
8a. Lifting: sensor on a plate (lever arm)
9. Lifting: Squat, Snatch, Any lift
9a. Lifting: Jump squat
10. Lifting: LPSS, leg press push and release
10a. Lifting: Squat and Jump squat, force curve test
11. 3D view and Forward/Side axes
12. Things tried and rejected
13. Training day: the number per rep

## 1. Time axis and dropouts (`core.buildTimeline`)

The phone app stamps each Bluetooth burst, not each sample, so many rows share a timestamp. The
page rebuilds an even axis at the nominal rate closest to the observed rate (e.g. 200 Hz), and
detects dropouts where the stamps jump: those spans become gaps (shaded, no data). Live recordings
are stamped the same way.

### 1a. Start beep (`beep.js`, `core.beepTimes`, 2026-12-26)

While recording, “Beep” sounds a 1.5 kHz tone on the operator's touch (pointer down; touches less
than 300 ms apart count once). The beep's time is the moment the browser reports the sound at the
output (`getOutputTimestamp`; otherwise the scheduled time plus `outputLatency`), on the clock that
stamps the arrivals. The lag between touch and sound therefore does not enter the mark; an error in
the browser's figure does.

**Delay of the link.** For 1.5 s after a beep the page asks the sensor for a register every 200 ms
(`FF AA 27 xx 00`, a read that changes no setting; datasheet 6.2.1). The register goes round
0x30–0x3F, so that each answer names its question and a lost one does no harm. The answer
(`55 71 xx 00`…) comes in the same stream as the samples. With c = computer or phone clock − time
axis, near the beep:
- c ≤ smallest (arrival − time of the burst's last sample), bursts within ±1.5 s;
- c ≥ largest (time a question was sent − time of the first sample behind its answer), questions
  within ±1.7 s.

The mark uses the middle, and the ± shown is half the bracket (at least 2.5 ms). The second bound
assumes that the sensor queues the answer behind the samples already waiting. If the bounds cross by
more than 5 ms, or no question was answered, only the first bound is used, no ± is shown and the page
gives the reason. The same questions are sent once on connecting, and the live line reports whether
the delay can be measured. Over the USB dongle they go through the serial port.

**Accuracy.** Simulation only (samples 40–100 ms late, questions 10–30 ms on the way): the true
moment was inside the ± each time (`tests/test_core.js`, regression case `beep`). Neither the
sensor's answers nor the audio latency reported by the browser has been verified on hardware. Times
from the beep include the athlete's reaction.

## 2. Orientation, “up”, gravity removal

**Whole-recording orientation (`recOrient`)**: the gyroscope is integrated from the first sample
(quaternion, trapezoid of successive readings) after removing its offset. **Still stretches** are
0.25 s blocks (0.3 s in bar mode) with total acceleration within 0.08 g of 1 g, its SD < 0.03 g
(< 0.02 in bar mode) and rotation RMS < 25 °/s (bar mode: gyro SD < 3 °/s). **Up** is the average
gravity direction over all still stretches anywhere in the recording, carried back to the first
sample with the gyroscope. If there is no still stretch, it averages the first 60 s.

Why: an athlete cannot be assumed to stand still for the first seconds of a recording, and noise at a
window start used to tip the vertical axis (contact times changed by ~27 ms with the window
start; after the fix ~1 ms).

**Gyroscope offset**: three candidates, kept in this order unless a later one makes the still
blocks’ gravity, turned back to the first sample, agree better by more than 0.05° (mean angle to
their mean): the median over still blocks where gravity also stays fixed in the sensor (first-half
minus second-half mean acceleration < 0.004 g on every axis, at least two such blocks, no axis
over 2 °/s), the median over still blocks turning under 2 °/s on every axis (at least two), and no
offset. The agreement check is what makes it safe: on this sensor (rest noise 0.01–0.02 g per
sample) the fixed-gravity test is passed by chance, and the one block that passed it in
`squat_a_5.txt` was the plate turning at 1.6 °/s; that offset turned “up” by 38° over the 30 s set
and the reps were lost. The check exposes the chosen offset and the agreement as `spread`
(degrees) in the test hook.

**Within the window (`computeVelocity`)**: orientation starts from “up” at the window start and is
tracked with a Mahony-style filter (gain KP = 0.05) that gently pulls toward the measured gravity.
Each acceleration sample is rotated into the ground frame; subtracting gravity gives the motion.

## 3. Velocity and displacement (`computeVelocity`, `pinned`)

- Trapezoid integration of ground-frame acceleration (m/s²).
- **Zero-velocity anchors**: still stretches (1 g steady, gyro < 25 °/s, 0.25 s) reset velocity to
  zero; the error between anchors is removed linearly (`pinned`).
- **Level ground** (default on, Steps/Jumps): vertical velocity is pinned to zero at the middle of
  every flight (apex) and vertical position at landings.
- **End at rest** (option): treat the last sample as still (Lifting: the window’s last sample).
- Lifting uses its own anchors (section 8) and sums the **whole recording**, not the window: the
  window only chooses which lifts are shown (section 9). A window that started after the last
  still moment before a rep had no anchor there, and the error of its first anchor was taken off
  the stretch before it as a constant, so the same rep was found or lost with the window start.
- Validated on a synthetic jump: peak up 1.95 vs 1.96 m/s, displacement 0.788 vs 0.785 m
  (regression case `velocity`).
- Horizontal velocity is rough: gravity leaking through a 1° tilt error adds ~0.17 m/s² of fake
  acceleration; impacts and bias drift add more. Step speed and length are shown only when a still
  moment anchors the window, and are labelled rough.

### 3a. Tilt closure between still moments (`tiltClosure`, Dec 2026; Steps and Jumps, not Lifting)

Why: on the sprints of 2026-12-17 the page gave peak speeds of 11.6, 11.2 and 15.2 m/s and
distances up to 126 m. Cause: while the body runs, the orientation kept from the gyroscope drifts
by 1–2 °/s; at the next still moment “up” was 4–19° off (10° after a 10 s sprint and slowdown).
One degree leaks 0.17 m/s² of gravity into the horizontal acceleration, so the summed horizontal
velocity read 16 m/s at the final still moment instead of 0 (32 m/s in the worst run), and the
straight-line removal of that error by `pinned` cannot give back the shape in between. No samples
were lost (198.6–198.8 Hz in every file) and neither sensor reached its limit (gyroscope peak
1668 °/s of 2000, acceleration 15 g of 16); the drift is the sensor’s, not a fault in the sum.

Rule: at every still block the mean ground-frame acceleration must point straight up; the small
rotation that brings it there is the block’s tilt error (about the two horizontal axes; heading
cannot be seen). Between two still blocks the error is interpolated in proportion to the rotation
energy passed (Σ|ω|²), and each acceleration sample is turned back by it before the sum. Before
the first and after the last still block the nearest block’s error is kept, so a run that does not
end in a still moment is not corrected. With “End at rest” on, the last 0.25 s counts as a still
block when its mean total acceleration is within 0.15 g of 1 g. The “Vertical” trace and the
contacts read on it are not touched (contact times are unchanged). `window.__noClosure = true`
switches it off.

`VEL.info.resid` is the largest horizontal speed built up from one still moment to the next
before `pinned` removes it; the page prints it (from 0.5 m/s) as its own check of the window.
`VEL.info.aLast` is the last anchor: the page and the share summary say when the motion runs on
after it (not anchored), give no horizontal figures when the window has no anchor at all, and
flag a peak above 12.5 m/s as drift.

Accuracy (validation.md, “Tilt closure”): one simulation with known truth (peak speed −38% → −13%,
distance −41% → −13%); real sprints plausible but with no measured reference. Still **rough**.

### 3b. The horizontal sum in running and jumps (Dec 2026: second orientation, `pinnedShaped`, End at rest by default)

Diagnosis on the raw rows of the sprints of 2026-12-17 (validation.md, “Where the speed error
enters”): no sample is missing (arrival times drift evenly against the sample count, 198.6 Hz true
rate), no axis reaches its limit (acceleration 11.2 g per axis, rotation 1668 °/s), and no
constant gyroscope offset explains the tilt (fitted on two sets it does not reduce the third).
“Up” tips by 10–25° within the one or two hardest seconds of a sprint and then stays. Three
things followed from the way the sum was built:

1. *The acceleration was listened to all the time* (KP 0.05). While a runner speeds up the
   acceleration leans forward and “up” follows it, so part of the push is read as tilt: set 5
   reached 8.4 instead of 9.5 m/s five seconds into the run. Now a second orientation, used for
   the velocity sum only, listens to the acceleration inside still blocks alone. The first one
   still feeds the Vertical trace and the contacts (unchanged), and is the only one when the
   window has no still block.
2. *The speed left at the closing still moment was taken off as a straight line in time*
   (`pinned`). The error builds up where the tilt does, late and fast. `pinnedShaped` takes it
   off in that shape: tilt ∝ s = rotation energy passed so far in the span (Σ|ω|²), speed error
   ∝ running sum of s. Vertical velocity keeps `pinned`.
3. *An end that is walking gives a poor reading of “up”* over a quarter second; with the
   straight-line removal that reading decided the result (unloaded sled sprint: 10.5 m/s with it,
   5.9 without). With the shaped removal the result is the same with and without it (6.7 / 6.8;
   set 5: 9.7 / 9.6; set 4: 8.5 / 8.4; set 2: 7.8 / 7.8), so the two routes check each other.

“End at rest” is on by default in Steps (lower back, ankle) when the window has a still block and
its last quarter second is quiet (total acceleration within 0.15 g of 1 g on average, rotation
under 120 °/s); a recording that stops mid-run keeps it off and the page says the end is not
anchored. Once the switch is touched it stays as set (`VEL.restSet`); a set of the day restores
its own. `window.__oldSum = true` brings back the old sum for comparison.

Accuracy: still **no measured reference**. See validation.md for what supports it and what does not.

### 3c. Running on the lower back: speed along the body's forward direction (Dec 2026, 2026-12-18)

The sum of 3b keeps a compass direction from the gyroscope alone. In a sprint that direction
swings in the same hard seconds in which "up" tips: on the sprints of 2026-12-17 the runner's
forward axis, as the page saw it, ended 25 to 58 degrees away from the direction of the first
steps although the runs were straight. The braking was then subtracted in another direction than
the one the speed had been built in, the speed stayed too high through the slowdown (step
lengths of 2.4 m after a top of 2.0 m in set 5), and several m/s were left at the closing still
moment for the final correction to spread.

For Steps on the lower back the horizontal speed is therefore summed along the body:

1. Per stretch between two still moments (and after the last one) in which the sum of 3b reaches
   2 m/s. Other stretches keep 3b.
2. The direction of travel over the first 1.5 s after that (mean horizontal velocity of 3b, when
   drift is still small) is turned into the sensor's frame with the gyroscope-only orientation
   and averaged: a forward axis fixed in the sensor, and so in the pelvis.
3. At every sample that axis is turned back into the ground frame; its horizontal part, averaged
   over 0.6 s (the pelvis swings within a stride), is the direction of travel now.
4. The horizontal acceleration (after the tilt closure of 3a) along that direction is summed.
   Between two still moments the speed left at the second is removed with the shape of 3b
   (`pinnedShaped`); `info.resid` reports it before removal.
5. The velocity shown is that speed in the fixed early direction (the path is drawn straight).
   The sideways part is not summed.

It assumes the sensor stays put on the belt and the pelvis points, on average over a stride,
where the runner goes. The change of trunk lean from the start (deep) to upright running is a
rotation about the side axis: it does not move the horizontal direction of the forward axis, and
its effect on gravity is what 3a closes at the still moments. What it cannot repair: a tilt
error about the side axis in mid-run still leaks into the forward speed (about 0.17 m/s per
degree and second). Debug switch `window.__noAlong`. Accuracy on real runs: not measured against
a reference; see docs/validation.md.

### 3d. Distance to the stop (`stopNow`, 2026-12-19; Steps, lower back)

A trunk sensor has no moment of known speed inside a run, so the speed in mid-run is uncertain by
1–3 m/s whatever the integration does, and every published method that does better adds a
measurement from outside (docs/validation.md). The field “Distance to the stop” takes one: the
measured distance in metres from the start to where the runner stands still again.

- Applied to the stretch of 3c with the longest summed distance, and only when that stretch ends
  in a still moment (or End at rest closes it).
- Form of the correction (changed 2026-12-20 because the first form left 0.2 m/s on
  the simulation). One measurement: the speed is multiplied by a = measured / summed. A tilt
  error that follows the trunk lean leaks gravity in proportion to the acceleration, which is a
  scale on the speed, and a scale keeps the speed at zero where it is zero. The first version
  (2026-12-19) added a parabola c · s(1 − s) instead; it left 0.17 m/s RMS per step on the
  simulation against 0.01 for the scale, and was a choice argued from real runs without data.
- Not applied when the factor is outside 0.6–1.67 (typing error, wrong stretch); the summary
  says so. `info.stop` = {given, mark, sum, markSum, used, why, scale, add}. The summary states
  what was given, the sensor's own sum and the factor.
- The setting is part of a set's settings (“Update this set” after typing it).

**Time at a mark** (`markNow`, 2026-12-20): a marked distance d (m) and the measured time T (s)
from the first movement to it. First movement = the last sample under 0.5 m/s before the speed
passes 2 m/s, the same start the trial time uses. It fixes ∫v dt = d over [start, start + T].

- Alone: the factor a = d / (distance summed up to T).
- With the distance to the stop: two conditions, two terms, a · v + c · s(1 − s)(1 − 2s), s the
  share of the stretch's rotation energy. The second term raises the first half and lowers the
  second (or the reverse). A plain parabola cannot be separated from the factor when the mark
  is near the middle of the run.
- Not used when T is after the end of the stretch (`late`), when the mark is too close to the
  start or the stop to separate the terms (`close`), or when the factor is outside 0.6–1.67 or the
  second term exceeds 40% of the fastest speed (`far`). `info.stop.mark`, `.markSum` (where the sensor alone was at T).
- A hand stopwatch started on the “go” includes the reaction time; the page's start is the first
  movement. 0.1 s on 20 m is about 0.2 m/s on the speed up to the mark.

Accuracy: on the simulation only (below); on real runs unvalidated.

## 4. Steps, lower back

Sensor on the sacrum (taped to skin) or waistband. Landings = peaks of total acceleration above an
adjustable threshold (`autoThr`: max(1.5 g, 1 + 0.4 × (max − 1)), steps of 0.05 g; buttons −/+/Auto),
at least 0.12 s apart (`detectSteps`). Step rate = 1 / interval; table per step: interval, contact,
flight, speed and length (rough).

### 4a. Original (free-fall rule, `findContacts`) — default

*A variant of the sacral vertical-acceleration threshold methods (Day et al. 2021; Patoz et al. 2022), with the level set per recording and both events timed on the unfiltered signal.*

On the ground-frame vertical acceleration `av` (g), 10 Hz low-pass `af`:
- Peaks of `af` > 1.5 g, ≥ 0.15 s apart.
- Flight floor: `TH` = 20th percentile of `af` between first and last peak + 0.5 g, clamped to
  0.2–0.8 g (default 0.3).
- **Toe-off**: first downward crossing of `TH` after the peak on `af`, then re-timed on the raw
  signal (nearest raw crossing within ±40 ms). The low-pass only chooses which fall it is.
- **Touchdown**: walk back from the peak to where `af` < `TH`; then, on the raw signal, take the
  first sample above 2 g (searched from 50 ms before that point) and follow the rise back while
  each earlier sample is lower. If the rise reaches `TH`, touchdown is the interpolated crossing.
  If it starts above `TH` (a single sample that fails to decrease stops the walk; 44% of dataset
  contacts), the mean slope from that sample to the 2 g sample (over at least two samples where
  the rise continues) is extended down to `TH`, never earlier than the last upward crossing of
  `TH` before it (since 2026-12-22; before, touchdown was the sample where the walk stopped,
  which read those contacts 20 ms short). Comparison of variants: `docs/validation.md`, “Lower-back
  rule: where initial contact is read”.
- Flights = toe-off to next touchdown (`flightsFrom`).
- Which step a contact belongs to (`stepRows`, 2026-12-21): a contact is the stretch between two
  flights, and a step takes the first stretch its landing peak lies in (30 ms of margin either
  side). A stretch that holds one counted step is that step’s contact time. A stretch that holds
  two or more is nobody’s: those steps show “–” for contact (`row.shared`), only the last of
  them keeps the flight that follows the stretch, the stretch gets no bar under the trace, and
  the steps are named in a note and in the share summary (`sharedNote`, `res.shared`). The mean
  contact, the set of the day and its file take the steps with a contact time only. Step count,
  step time, speed and length do not depend on it. This happens in the first steps of a start,
  where the vertical acceleration does not fall to the flight floor between two landings, and
  where one landing is counted as two steps (two peaks of total acceleration over the threshold
  inside one contact); the page cannot tell the two cases apart. Before this date every step in
  the stretch showed the whole stretch as its contact (validation.md, 2026-12-21). `findContacts`
  and the list it returns (`VEL.contacts`, what the validation scores) are unchanged.
Same family as Patoz 2022 and Wixted 2010 thresholds. It is precise within a runner (step-to-step
spread ~7 ms), but each runner gets an offset (−45 to +25 ms), see validation.

### 4b. Linear formula (`calibrated`)

`contact = −15.0 ms + 0.3674 × Original contact + 0.2031 × stride time`, where stride time is
twice the median step interval in the window (needs ≥ 3 steps, intervals 0.15–1 s). Touchdown is
kept; toe-off is moved. Fitted on the dataset (`validation/fit_formula.py`). Better absolute
accuracy at 15–25 km/h, but only ~1/3 of the number comes from the athlete's own signal: it pulls
everyone toward the dataset's average runner at that cadence and shrinks real differences
between athletes to ~0.4×. Less certain outside 15–25 km/h (held-out speeds: −17 to +10 ms bias).
On a field run 190 ms was judged too high; for trained sprinters the Original reading may
be closer. Kept as a separate button, not the default.

### 4c. Benson 2019 (`bensonContacts`, `bensonCore`)

Ported from the REID MATLAB adaptation (GPL-3.0) of Benson et al., Sensors 19:1483. 10 Hz
4th-order zero-phase low-pass; vertical peaks ≥ 1.5 g, ≥ 0.20 s apart (0.25 s in the published
code; 0.20 s since 2026-12-17, see below); touchdown = braking minimum
of fore-aft acceleration between peaks (rank rule); toe-off = earlier minimum ≥ 0.1 s after the
previous contact, else jerk peak. The page finds the fore-aft axis itself: the horizontal
direction whose pattern repeats each step (5° search); sign from travel direction if anchored,
else braking-before/push-after (88% correct). Unstable on a field run with the sensor in the waistband (175–315 ms):
small fore-aft signal (±0.5 g), several braking dips per step, side-to-side wobble.

**Why it fails on sprints (checked 2026-12-17).** On the sled sprints it returns 21–24 contacts of
220–277 ms where the free-fall rule finds 31–38 of 130–165 ms. The cause is not the fore-aft axis:
the axis search gives 90–100° on every setting for subject 1 (a clean, step-repeating trace; the
perpendicular alternates), and forcing any axis from 0° to 165° at the published spacing gives the
same step-long contacts (median 220–275 ms). The cause is the published minimum spacing of the
vertical peaks, 0.25 s, sized for running at up to 4 steps/s: at a sprint step time of 222–241 ms
every other step is dropped, each interval then holds two braking dips, the rank rule takes one as
touchdown and the "latest earlier minimum" rule takes the other step's dip as toe-off, so contact ≈
step time. With the spacing at 0.20 s (debug build: `__viewer.benson(th, minGap)`) the port finds
every step (all seven sprints: 30–36 contacts against the free-fall rule's 31–37 for athlete A,
19–25 against 20–26 for B) with per-sprint median contacts within −24 to +42 ms of the free-fall
rule's, touchdown 10–29 ms earlier, toe-off within ±29 ms, IQR 70–94 ms against 32–46 (A). Even then its touchdown sits on a shallow
dip: on a sled sprint there is little braking at landing, so the method's premise is weak. Decision (2026-12-17): the shipped port uses 0.20 s. On the dataset (15–25 km/h,
step time ≥ 0.26 s) this changes 28 of 135 trials slightly and the figures not at all in substance:
right foot median +14 ms (was +15), IQR 29 (was 33), 59% within 20 ms (was 57%), 131 of 135 trials
paired (was 135; four sequences now hold a double detection). The port remains a published
comparison for steady running, not the sprint rule. Debug-build hooks: `bensonContacts(..., forceTh)` and `__viewer.benson(th, minGap)` rerun
the port with a forced fore-aft angle and peak spacing and return its signals (`ap`, `vt`, `h1`,
`h2`, `P`, `res`); `bensonContacts.debug` is set only on the `__viewer` line that `build.py` strips.

## 5. Steps, ankle (`sagittalGyro`, `ankleStrides`)

*2026-12-21: the windows of this rule and of `findContacts` that were counted in samples (8, 4 and 1 samples; 10 samples) are now written in time (40 ms, 20 ms, 5 ms; 50 ms), identical at 200 Hz. Sources of the parts: swing-peak segmentation as in Aminian et al. 2002, axis by principal component as in Kiernan et al. 2023, touchdown close to Yang et al. 2022; the toe-off criterion is the page’s own. Its accuracy on the dataset is in-sample (see `docs/validation.md`).*

Sensor taped above the outer malleolus, on bone. Recommended for contact time.
- **Sagittal rotation**: the axis along which the gyroscope varies most (power iteration on the
  covariance), signed so the long forward swing is positive; 5 Hz copy `s5`, 25 Hz copy `sl`.
- **Swing peaks**: `s5` peaks ≥ max(100 °/s, half the 99th percentile), ≥ 0.3 s apart.
- **Touchdown**: within 0.35 s after a swing peak, the biggest sample-to-sample jump of the
  acceleration vector (≥ 0.5 g per 5 ms); touchdown is the start of that jump (first sample above
  max(0.3, 0.2 × jump) in the 8 samples before), at the half-sample. The impact must exceed the
  landing threshold.
- **Toe-off**: find the early-swing trough by walking back from the next swing peak to where `s5`
  stops falling; between touchdown + 50 ms and that trough, take the push-off bump (max of the
  raw rotation), then the steepest fall of `sl` within 80 ms after it. Contact accepted if
  50–450 ms.
- Stats: contact and swing per stride, one leg only.
Limits: tested at 15–25 km/h on the shank; bounds with an active free-leg swing may miss the
0.35 s touchdown window; impacts reach 21–40 g at the shank, so the 16 g sensor clips
(timing unaffected, “hardest landing” capped).

## 6. Steps, thigh (`thighCycles`)

For rapidity drills (skipping). Sagittal angle = integrated main-axis rotation with 0.3 Hz drift
removal, 12 Hz low-pass. Turning points where the angle reverses by ≥ 15°. A cycle runs from one
top of the knee lift to the next (0.12–1.5 s). Per cycle: time, **Range = top minus the
immediately previous low** (the definition used in coaching these drills), Lift (3D tilt from the standing start), Up/Down
peak °/s. Stats: cycle rate mean/max, both-legs rate (×2). The first lift is not listed (no
previous top) — offered to add, not requested. Simulation: 3.00/s, 80°, 755 °/s exact.

## 7. Jumps (`detectJumps`)

Total acceleration: flight where it stays below 1 g and dips below 0.7 g for 0.08–1.5 s; bumps
under 2 g shorter than 50 ms inside a flight are ignored; spans with dropouts are rejected.
Contact = time between flights (≤ 1.5 s). Height = g·t²/8; RSI = height / contact; take-off
speed from integration when anchored.

## 8. Bar: zero-velocity anchors (`barAnchors`, `barCorrect`)

A bar moving at constant speed also reads 1 g, so bar mode is stricter:
- **Strict** stillness: 0.3 s blocks, SD < 0.02 g, gyro SD < 3 °/s.
- **Loose**: vertical acceleration smoothed at 1.5 Hz within 0.025 g of gravity for ≥ 0.5 s with
  smoothed rotation < 15 °/s (a lifter standing with the bar).
- **Consistency guard**: a candidate is accepted only if the velocity summed since the last
  accepted anchor is small (< min(0.35, 0.08 + 0.03 × Δt) m/s), or if an impact (free fall
  ≥ 0.12 s, total < 0.45 g at 10 Hz) lies between them. Long quiet stretches (≥ 3 strict blocks
  or ≥ 1 s loose; 2 s before 2026-12-16) are always accepted: a lifter standing with the bar for a
  second is at rest whatever the sum says, and the sum drifts by up to 0.03 g when the
  accelerometer’s offsets turn with the plate. Four or more rejected candidates that agree with each other
  for 2 s are accepted together (the sum went wrong earlier, e.g. re-racking).
- **Correction**: between anchors the error is removed linearly, except across an impact, where
  it is placed at the landing (weighted by fall duration, over 0.25 s), because sharp landings
  are where the sensor's limits corrupt the sum.

## 8a. Lifting: sensor on a plate, lever arm (`plateArm`, `plateNote`)

The sensor is often mounted on a plate. A plate spins on the sleeve, and a sensor on its face sits
at a distance r from the bar axis, so on top of what a sensor on the axis would read it feels
α × r + ω × (ω × r) (ω the rotation rate and α its change, both in the sensor's frame), and its
velocity differs from the bar's by ω × r. The sensor's own turning was already handled by the
orientation tracking (§2); the lever arm was not.
- **Measuring r**: from a stretch of plate spin with the bar at rest (the lifter spins the plate by
  hand before the set). There the reading is gravity, which turns in the sensor's frame as the
  plate turns, plus the two lever-arm terms, which do not turn. Linear least squares over the
  stretch for gravity (3 unknowns in the first-sample frame, through the gyroscope-only
  orientation of `recOrient`) and r in the plane across the spin axis (2 unknowns; the part along
  the axis cannot be seen from a spin about that axis, and is zero on a plate's face).
- **Spin stretches**: rotation rate (5 Hz smoothed) > 120 °/s for ≥ 0.4 s, ≥ 300° in all, about a
  steady axis (mean unit vector > 0.9). Used only if the fit's residual is < 0.08 g (that is,
  the bar really was at rest); several stretches are combined weighted by 1/residual². The
  turnover of a snatch (120° in 0.3 s, `sim-snatch.txt`) is too short to count, so a sensor on the
  bar is not affected.
- **Correction**: applied to every sample of the window when r ≥ 2 cm and its uncertainty (from
  the residual through the normal matrix) is < r/3. Rates are smoothed at 25 Hz (zero phase)
  before taking α by central differences. The corrected series feed the still detection, the
  orientation filter and the velocity sum; the raw series are untouched.
- **Output**: a sentence in the Lifting notes (distance ± uncertainty, seconds and turns of spin
  used), a line in the share summary; with no usable spin, a sentence saying how to get one.
  Test hook: `state().plate`. `window.__plateOff = true` disables the correction (tests only).
- **Validation** (`sim-snatch-plate.txt`, r = 12.21 cm, hand spin of 1.9 turns, plates spinning
  up to 3 turns/s in the lifts): r measured 12.20 cm; corrected velocity within 0.021 m/s of the
  truth throughout; peak 2.047 / 2.047 vs 2.05 m/s, heights within 2 cm. Without the correction
  the page reads peaks of 2.05 / 2.93 m/s and heights 1.00 / 1.27 m (true 1.09). **Not yet
  checked on a real plate**: the real sensor's internal filtering, a plate that wobbles on the
  sleeve, and a sensor not flat on the plate face are not in the simulation.
Limits: the correction gives the velocity of the bar axis at the plate, so bar whip and tilt
(one end higher than the other) still show as they do for a sensor on the collar. If the plate is
spun while the bar moves (a sleeve spinning during a drop), no stretch qualifies and the
sensor is taken to be on the axis, which the note then says.

## 9. Bar: Squat, Snatch, Any lift (`barReps`, `powerSvg`)

Upward phases: velocity > 0.03 m/s, extended to where it falls below 0.01 m/s, over the whole
recording; the window keeps those whose rise starts inside it (the descent may begin before A).
For each lift, `phase()` gives: mean velocity (range / time), mean propulsive velocity (up to
where the bar first decelerates faster than gravity), peak velocity, time to peak, range, peak
acceleration, and with the load: force = load × g × (vertical acc in g), power = force × velocity,
mean/peak power, peak force. Velocity loss = best mean to last mean.
- **Power profile**: `phase()` also keeps power per kilogram of load sample by sample along the
  rise (`pprof` = g × vertical acc in g × velocity, W/kg). `powerSvg` draws it against time from
  the start of the rise (0 ms), one line per rep, numbered and coloured; × load when the load is
  entered (W), else in W/kg. Negative values (bar slowing faster than gravity, no force on it)
  are drawn as zero. Peak and mean of the profile × load equal the peak and mean power in the
  table (checked in `tests/regression.py`, bar-any case, within 0.5 W).

**Any lift**: every upward phase ≥ 0.15 s, ≥ 8 cm, peak ≥ 0.2 m/s.

**Squat** (default): each qualifying rise with the descent before it (back through a pause of up
to 1.5 s at the bottom). Depth = drop from the start of the descent to the bottom. Depth threshold
adjustable (−/+ in 5 cm, Auto = half the deepest descent, min 10 cm). Auto also drops rises
slower than 35% of the best peak, and sink-and-stand after a landing unless ≥ 50% of the best.
**Bar off the shoulders**: if free fall starts during the rise, the bar left the shoulders through
its own speed (not a jump squat); the rise ends there and the off time
is reported. Tuned on 8 real recordings: exactly 2 reps found in each (count known); a ninth
(`squat_a_5.txt`, 105 kg) checks that the window start does not change the result.

**Snatch**: an upward phase ≥ 45 cm with peak ≥ 0.9 m/s from the bar at rest. Peak height = top
of the pull; catch = first low point after the top that the bar then rises from by ≥ 4 cm; drop =
peak height − catch; finish = highest point after the catch; recovery speed; under = time from
top of pull to catch; lift over when the bar is back below 30% of peak height (controlled
lowering, the bar is not dropped). Simulation: within 1 cm and 0.01 m/s. **Not yet checked on a
real snatch.**

## 9a. Lifting: Jump squat (`barReps` with `lift === 'jump'`, `jumpHtml`)

For jump squats with the bar held tight on the shoulders, so bar and athlete fly together and the
sensor is in free fall (about 0 g) during the flight. Kept separate from Squat, whose “bar off the
shoulders” uses the same free fall for a different movement (the recorded squat files are squats,
not jump squats).
- **Rep** = an upward phase (as in §9, peak ≥ 0.2 m/s, ≥ 0.1 s) whose free fall (`B.falls`: 10 Hz
  total < 0.45 g for ≥ 0.12 s) starts inside it, with the descent before it. Rises with no flight
  (standing up after a landing, unracking) are left out and counted in “left out”.
- **Take-off and landing** are timed on the unfiltered vertical acceleration (in g, divided by the
  gravity level): flight level = median of the middle half of the fall; take-off = where the
  straight line through the falling-edge samples between flight level + 0.5 g and + 0.15 g reaches
  the flight level; landing = the same on the rising edge of the impact. Fractional sample index.
  Flight time = landing − take-off.
- **Velocity per rep**: summed again from the last still moment (bar anchor, §8) before the descent,
  with velocity zero there and gravity measured as the mean vertical acceleration within ±0.15 s of
  it. Used when that moment is ≤ 3 s before the descent and no free fall lies in between. Reason: the
  recording-wide gravity level and anchor correction leave a small gravity error uncorrected until
  take-off, because across a landing all the drift is moved to the landing (§8). On the simulation
  the recording-wide level came out 0.8% low (its still-block test accepted the smooth simulated
  stand-ups), which gave +0.10 m/s at the first take-off; with the local sum, +0.004 m/s.
- **Push** = from the bottom (last sample before take-off with velocity ≤ 0) to take-off: mean
  velocity (rise / push time), mean propulsive velocity (until acceleration < −g, normally the whole
  push), peak velocity, time to peak, peak acceleration; with the load: force = load × g × (vertical
  acc / gravity), mean and peak power, peak force. Take-off velocity = velocity at take-off,
  interpolated. The power profile (W/kg per sample, as in §9) is kept on the rep and drawn by
  `powerSvg` from the bottom to take-off (checked against peak power in the jumpsquat case).
- **Heights**: g·t²/8 from the flight time (assumes landing in the take-off position) and v²/2g from
  the take-off velocity (assumes no drift). Flagged (*) when they differ by > 3 cm or > 20% of the
  larger; the note names the causes: landing with more knee bend than at take-off (flight-time
  height high), the bar bouncing on the shoulders (flight time wrong), velocity drift.
- **Descent and depth**: walk back from the bottom through a pause (|v| < 0.03 m/s, ≤ 1.5 s), then
  the descent (v < −0.01 m/s). Depth = height at the start of the descent − height at the bottom,
  i.e. from standing. If the descent starts from a landing (a free fall that began rising,
  v > 0.2 m/s, and ends in the descent: going straight into the next jump), the recording-wide
  velocity is used, the descent is timed from touchdown, and depth is measured from the bar's height
  at the last still moment before that flight (marked † in the table); without such a moment, from
  touchdown. A fall that begins while the bar is going down (a very fast unweighting) is not taken
  as a landing.
- **Depth threshold**: as Squat (Auto = half the deepest, min 10 cm; −/+ in 5 cm).
- **Load**: the existing Load field. Bar + plates gives bar power (comparable with velocity-based-
  training devices); bar + body mass gives “system” power as in jump-squat research, slightly high
  because the bar travels more than the centre of mass. No body-mass field (not requested).
- Stats: best height (both ways), best take-off velocity, average mean velocity, velocity loss
  (best to last mean), mean depth, best mean and peak power.

Simulation (`sim-jumpsquat.txt`): take-off velocity within 0.025 m/s, flight time within 2 ms,
heights within 0.5 cm, depth within 0.4 cm. **Not yet checked on a real jump squat.** The
straight-into-the-next-jump branch has not been tested on any recording.

## 10. Lifting: LPSS, leg press push and release (`legPress`, `forceSvg`, `lpssHtml`)

The button reads “LPSS”, not “Leg press”: the rule is valid only for a push and release, where the
pad leaves the feet. In a normal full-range press the feet stay on the pad, the force never drops
to zero, so “release” falls back to the first zero of the acceleration (the pad's peak speed) and
the push is cut there; release speed, air time, mean force, impulse and mean power would be wrong.

`forceSvg` and `powerSvg` share `profSvg`, which draws one array per rep against time.

For a sensor **fixed on the moving pad**. Frame: the sensor at the first sample, tracked with the
gyroscope only (the tilt correction would lean the frame during a long push). Gravity-free
acceleration low-passed at 20 Hz.
- **Rail axis**: principal direction of the acceleration where |a| > 0.1 g (power iteration),
  signed so the first excursion > 0.1 g is positive. `share` = fraction of motion along it.
- **Incline**: sin θ = rail axis · gravity direction (reported in degrees).
- **Push**: starts where `a` rises above 0.1 g, walked back to its foot (0.02 g); peak; **release**
  where `a + sin θ ≤ 0.03` (force on the pad back to ~zero; within 0.8 s).
- **Return**: next rising crossing of max(0.15 g, 0.4 × peak) within 1.5 s (pad hitting the
  stops). Air time = release → return.
- Release speed = ∫a over the push; push displacement xp; **speed from air time** =
  (½·g·sin θ·t² − xp)/t (the pad rises, stops, and slides back past the release point).
- With the moving mass m (sled + plates): F = m·g·(a + sin θ); peak and mean force, impulse,
  peak RFD (steepest 10 ms slope, two samples at 200 Hz; was 20 ms until 2026-11-18), peak power F·v. Without mass: force in multiples of the sled's weight.
- **Force profile**: SVG overlay of every push from its start to release + 60 ms.
- Warning if share < 0.8 or rotation > 60 °/s: the sensor is on a limb, not the pad.
Limits: force built up before the pad leaves the stops is invisible; friction ignored (force
reads a little low). Simulation (150 kg, 45°): peak force within 0.3%, release speed exact, push
time 7–11 ms long, air-time speed within ~5%. On the leg-press recordings taken at the ankle and the thigh the sensor turned
at up to 340 °/s and moved far less than the pad (0.15 vs ~1 m/s), so leg placement cannot give
force.

## 10a. Lifting: Squat and Jump squat, force curve test (`AN.curve`; `forcecurve.js`: `forceCurve`, `curveAt`, `dayCurves`, `curveSvg`; 2026-12-26)

A switch of Squat and Jump squat. The lift starts from pins, without a descent (a concentric-only squat,
as in Suchomel et al. 2018, Sports): the
resting bar is pushed as fast as possible at a beep (§1a), one push per beep. Reported: the
time from the beep to lift-off, the force on the bar at three times after the beep (`CURVE.at`;
300, 500 and 700 ms until changed), the peak force and the time from the beep to it. While the bar lies on the pins the sensor registers nothing, so the push is only
known to be below the bar's weight (“< weight”). After lift-off, force = load × g × (vertical
acceleration / gravity).

- **Gravity**, per push: mean vertical acceleration over the 0.5 s before the beep. A push is left out
  if the SD there is above 0.05 g, if less than 0.3 s was recorded before the beep, or if Bluetooth
  dropped out.
- **Velocity** is summed from the beep, starting at zero. **Push** = the first rise that reaches
  0.1 m/s, 5 cm and 0.05 g within 3 s and before the next beep; the bar stops at the top of the rise.
- **Choosing the times**: the three time lines of the graph are dragged (pointer events; the nearest line
  within 18 px follows, rounded to 10 ms, and the page still scrolls up and down over the graph). On
  release the choice is kept on the device, and the tables, the comparison panel and the summaries of
  all sets follow it (`curveSetAt`, `curveRefresh`). There are always three lines.
- **From beep / From lift** (`CURVE.from`, from the beep at first, kept on the device): where the times of
  the graph and of every reading start. From the beep they include the reaction, so pushes of one weight
  lie apart by as much as the reaction varies (163–324 ms in ten real pushes on 27 December 2026) and the
  median push reads “< weight” at a time when most had not lifted. From the lift, each push is shifted
  by its own lift-off: the curves lie on each other, the readings are “force t after the bar left the
  pins” and the time to peak counts from the lift. What the legs did before the lift is not seen, and a
  heavier bar lifts later in the push, so curves of different weights do not share a start of the push.
  Each choice has its own three times (300, 500, 700 ms; 50, 100, 200 ms).
- **Smooth** (`CURVE.smooth`, off at first, kept on the device; `curveRippleF`, `curveA`): a bar that vibrates
  on the body or on its machine adds a regular wave to the force (10.4–11.6 Hz, about ± 30 N, on a 28 kg
  guided bar on 27 December 2026; lined up at lift-off the waves of all pushes are in step, so the
  vibration starts when the bar is picked up).
  *Ripple of a push*: from 30 ms after the lift to the end, the force is fitted by a curve of the fourth
  degree plus a sine of each frequency from 6 to 16 Hz in steps of 0.2 Hz. The best sine is the ripple
  if it removes at least 40% of what the curve alone leaves, is at least 5% of the bar's weight, makes
  at least 2.5 waves within the push and is not at the edge of the range. Otherwise the push has no clear
  ripple and keeps its band (the simulated pushes without vibration do; so does a faint 7 Hz one).
  *Filter*: a second-order band-stop centred on that frequency, f / 1.5 wide (about 7 Hz at 11 Hz), run
  forwards and backwards (no shift in time) over the push alone, from lift-off to its end, both ends held
  by odd mirroring. Nothing before the lift is touched; lift-off, the end of the push and velocity are
  not moved. Peak, time to peak, the set of the day and the summaries follow the switch.
  *Low-pass*: then, on every lifted push, a second-order Butterworth low-pass at 30 Hz (`CURVE.LOW`), run
  the same way over the push alone, takes out the fine jitter: on the eight real pushes 8 N of it became
  3 N, with the rise still 28 ms and the peak within 3 N; a cut at 20 Hz slowed the rise to 35 ms. At 200
  samples a second the recording holds nothing above 100 Hz, so a cut there would do nothing.
  *Why this one* (maintainer's choice, on the eight real pushes): the rise from 10% to 90% stays at 28 ms
  (20 ms as measured), where a mean over one ripple period, tried first, made it 75 ms; the ripple left on
  the plateau is 14 N of 30 N (9 N with the mean). A band narrower than about 3 Hz cannot act within a
  push of a third of a second (a 2 Hz notch left 24 N); the same band-stop over the whole signal drew a
  false wave of ± 40 N before the lift; a one-spring model and a fitted fading sine removed little.
  Velocity needs none of this: summing acceleration divides a wave of frequency f by 2πf, so ± 1.5 m/s²
  at 11 Hz is ± 0.02 m/s.
- **End of the push**: the last velocity peak that stands out by 0.05 m/s on both sides, where the force
  falls back to the weight. A dip at a sticking point is therefore kept inside the curve. What follows,
  the bar slowing down to the top, is neither drawn nor read: a dash in the tables.
- **Lift-off**: the line through the 40 Hz low-passed acceleration at hi = 0.2 g (half the peak if
  less) and hi/4 (at least 3 × the noise), extended back to zero. Lift-off less than 50 ms after the
  beep is a false start and is left out.
- **Not lifted**: no such rise, none above 1 cm, and at least 0.6 s recorded after the beep. The
  result is “< weight” at every time and for the peak. Rises of 1–5 cm are left out and listed.
- **Medians** over pushes: “< weight” ranks below every number and a push already over above; either is
  the result when it falls in the middle.
- **Squat and jump** are read by the same rule: in a jump the push ends just before take-off, so flight and
  landing do not enter. They are kept apart in Today, with a graph and a table each, because in a squat
  the athlete eases off before the top. Neither may start with a dip: the bar has to rest at the beep.
- **Time to peak** is the time of the highest single sample, so it is uncertain where the force stays flat
  near its top.
- **Sets of one weight** (`CURVE.open`, `CURVE.hi`, not kept between visits): in the table under the graph a
  weight with more than one set opens on a tap into one line per set (number, time, pushes, and the same
  columns from that set's pushes alone); a tap on a set draws its curves strongly and fades the others.
- **Today**: the value of a set is its peak force, compared only between sets at the same weight.
  Below the table, one athlete's pushes are superimposed from the beep, one colour per weight, with
  a dotted level while the bar is on the pins and a dot at each median force. “Highest” is the best
  of the lines above it at each time, the sets of an opened weight included; where no bar had lifted, the lightest unlifted
  weight is the upper bound.

Times include the reaction, about 200 ms, which is why the first force is read at 300 ms. An error in
the position of the beep changes the force where the curve is steep: about 65 N per 10 ms for the
simulated 60 kg at 300 ms. Accuracy: validation.md, “Squat and Jump squat, force curve test” (simulation only).

## 11. 3D view and Forward/Side axes

Horizontal velocity is rotated by a fixed angle for the whole window: **Axes: motion** (default)
= principal direction of horizontal velocity (sign so net motion is positive); **Axes: sensor** =
the sensor's X axis at the window start projected horizontally. Side = across it, positive left.
No magnetometer is used, so heading drifts slowly. The 3D panel draws the displacement (orthographic,
drag sideways to turn, mouse drag also tilts; preset views 3D/Side/Front/Top), the floor shadow,
a grid sized by `niceStep`, and the velocity arrow at the selected marker or the play head (Play at
1×, ¼×, ⅒×). The play head is also drawn on the traces.

## 13. Training day: the number per rep (`dayMetric`, `dayCompare`)

Each set of the day is summarised by one value per rep, chosen by the setting it was analysed
with: Squat, Jump squat, Any lift → mean velocity of each rep (m/s); Snatch → peak velocity;
LPSS → release speed; lower back or ankle → contact time per step (ms, shorter is better; step
rate per step when no contact could be read); thigh → cycle rate (/s); Jumps → height (cm).
Best = max (min for contact) and mean over the reps. A set is compared only with the same
person's earlier sets of the same kind: change of best and of mean from the previous one, and
whether its best is the person's best of the day so far. Lower-back contacts read with Benson's
rule are their own kind (“Lower back contact, Benson”), never compared with the free-fall rule's:
the two differ by tens of ms on the same steps. With a trial length (§14) the values are those of
the trial's steps. Each set keeps the settings it was analysed with (`sig`, from `daySig`);
tapping it restores them. While a set is on screen, a change of the contact rule or its level
rewrites the set, its summary and its file (`daySync`, `dayUpdateSet`); any other difference only
turns the button into “Update this set”, because load, mode or trial length are often being set
for the next athlete. With a load, peak power per rep is kept
too. Each set also keeps the other numbers of the analysis as one value over the reps
(`dayExtra`): propulsive and peak velocity, velocity loss, depth, mean and peak power for lifts
(plus jump height and take-off velocity for the jump squat); peak height, drop and catch height
for the snatch; push time, peak speed, peak force and power for LPSS; flight, step or stride rate
and speed for running; range of motion and knee lift for the thigh; flight, contact and reactive
strength for jumps. The comparison panel lines up the person's sets of the latest kind (last
five) with these numbers and the change from the set before. These are the page's own values,
so their accuracy is that of the mode (§§4–10).

## 14. Trial length for sprints (`trialNow`, `trialCut`, `trialNote`, Dec 2026)

Field “Trial length” (m) in the analysis (Steps, lower back or ankle) and “m” in Today, mirrored
like the load. Empty = every step counts (as before).

- Distance = horizontal displacement from the last still moment before the run (`VEL.anchors`;
  with several groups of steps between still moments, the group with most steps is the run).
- Steps of the trial = landings after that still moment and before the distance is reached
  (`res.in`, `res.nIn`; `rows[k].out` marks the others, shown grey). Count, rates, intervals,
  hardest landing, contact, flight and speed, the share summary and the set of the day are taken
  over them only. The last step of the trial gives its contact but not its flight or speed, which
  run on to the next landing.
- Not applied, with the reason shown, when the window has no still moment before the run, or the
  summed distance never reaches the length.
- Step length (`stepRows`): half the distance covered over the step and the one before it. One
  interval’s distance (speed × interval, `row.dist`) alternates long / short because the step is
  timed at its highest acceleration peak, early in the contact on one foot and late on the other
  (validation.md, “Alternating step lengths”). “Mean step length” (`res.lnS`) is the distance over
  the counted steps divided by their number. “Top speed” is the fastest step (mean speed over one
  step), not the instantaneous “peak horizontal”, which swings about 1 m/s within a step.
- Soft landings between counted ones (`detectSteps`): where a gap between two steps is over 1.6
  times the median of the two intervals before and the two after it, the highest peak in the
  middle of the gap (30–70%) is counted as a step if it reaches half the threshold and 2 g. On
  the sprints of 2026-12-17 this fills one step in set 5 (470 ms → 260 + 210) and two in set 2
  (465, 485 ms); `sim-sprint.txt` keeps its 34.
- “Time to D m” (`res.trial.time`) is the time from the last sample under 0.5 m/s before the
  first step to the distance; it inherits the error of the distance. It is shown as a number of
  the analysis and of the share summary, kept with the set of the day (`set.trialTime`; row
  “time” of the comparison panel; the distance of each set is in its column heading; the set's line in the
  day text) and written as the last column, `trial_time_s`, of the
  day's table file. It is not a stopwatch time: it starts at a speed threshold, not at a gun or a
  first twitch, and it exists only when at least one counted step lands within the distance.
- When the contact rule sees more landings inside the trial than pass the step threshold, the note
  says so: the automatic threshold (40% of the hardest landing) misses the softer first steps of
  a start (2026-12-17: 13 of 14 and 11 of 17 counted). The − button lowers it.

- Soft first steps (`detectSteps`, 2026-12-18): from the first counted step backwards, the highest
  peak 0.15 to 0.6 s earlier is counted if it reaches a third of the threshold and 2 g, until half
  a second passes without one. A progressive start lands far below 40% of the hardest landing:
  set 5 of 2026-12-17 had its first counted step about 10 m into the run, so a 45 m trial showed
  16 steps; it now shows 26.
- The backward search takes the highest peak up to 0.6 s back and can jump over a landing, so
  the gaps among the added steps (and the one to the first step over the threshold) are checked
  again (2026-12-20): a gap over 1.8 times the median of its neighbours gets the highest peak in
  its middle if that reaches a third of the threshold and 2 g. In both gap rules the new step
  must leave 0.6 of the median interval on either side.
- A soft first step is a step like any other for the contact rule: it has a contact time when a
  flight comes before and after its landing, and none when it shares its stretch with another
  step (§4a, `stepRows`). In set 5 of 2026-12-17 steps 1 and 2 have none; contact times begin
  at step 3.
- Step length is the mean distance per step over two strides (the two steps before, this one and
  the next), because the peak is also late now and then (220, 145, 265, 315, 190 ms for five even
  steps gave a 2.79 m step with the one-stride mean).
- Sled trial (`sledNow`, 2026-12-18): in Steps (not thigh) a load in kg together with a trial
  length makes the set a sled trial: its kind ends in “, sled”, so it is compared with sled
  trials only; the summary, the day text, the table file (`load_kg`) and the file name carry the
  load. The load is cleared when switching between Lifting and Steps.

Accuracy: **unvalidated on real runs**. On `sim-sprint.txt` (true: 15 steps, 3.70 s to 20 m) the
page gives 16 steps and 4.0 s (21 steps and 5.3 s without the tilt closure). Expect two or three
steps of error; more when no still moment follows the run. Needs a sprint over a measured distance.

## 12. Things tried and rejected (do not re-propose without new evidence)

- **Schmidt 2016 (shank)**: could not reproduce the paper; published code breaks after the first
  stride. Page's own ankle rule is better on the dataset.
- **Lee 2010 (lower back, fore-aft)**: an early trial gave −20 ms and IQR 24 with the true axis,
  but IQR 44 when the axis was found automatically. On 2026-12-21 the method was implemented as a
  third selectable rule of the page and taken out of the interface the same day.
  - *What was built.* `leeCore`, `leeContacts` and `localMaxima` in `steps.js`, a port of the
    MATLAB function `Lee_2010.m` released with the dataset (Lubrano, repository `Running_IMU`, MIT
    licence; method of Lee, Mellifont and Burkett, J Sci Med Sport 13 (2010) 270–273). Touchdown is
    every local maximum of the unfiltered fore-aft acceleration (backwards positive) above 15 m/s²,
    the higher of two peaks 0.1875 s apart or closer being kept; toe-off is the highest local
    maximum from 0.08 s after the touchdown to 0.05 s before the next one. No constant was tuned;
    the peak distance, written as 150 samples at 800 Hz in the published code, is kept as a time.
    Given the dataset’s own fore-aft axis, the port reproduces MATLAB: 837 of 837 touchdowns and
    799 of 799 toe-offs within 5 ms on the 125 trials where both return events. The port departs
    from the published code in dropping a toe-off that would give a contact under 0.05 s or over
    0.6 s, and in giving no toe-off to a last touchdown within 0.08 s of the end, where the
    published function stops with an error.
  - *The axis.* The page takes the fore-aft direction and its sign from the Benson port
    (`bensonContacts.axis`) and reads the sensor axis closest to it, because the published signal is
    the axis out of the runner’s back, which leans with the pelvis (19.5° at the median on the
    dataset). Read along the horizontal fore-aft direction itself the rule fails: 67.5% coverage
    and IQR 36.0 ms. The running direction is found the wrong way round in 11 of 135 trials (9 at
    25 km/h), and the rule then returns almost nothing.
  - *On the dataset*, with the axis found by the page: 644 of 766 stances paired (84.1%), median
    −19.0 ms [−21, −17], IQR 24.3 ms [21, 30], 41% within 20 ms, and a change from 15 to 20 km/h
    of −35.8 ms against −32.8 ms by the photocells.
  - *On eight real recordings* (running example, two sled sprints, five field sprints) it gave a
    contact time to 118 of 244 steps, where the Original rule gave one to 232 and Benson’s to 224;
    its touchdown lies about 30 ms after the highest landing peak. This is the reason for the
    removal: a rule that times half of the steps of a sprint is of no use to the coach, whatever
    its figures on steady treadmill running.
  - *What remains.* The page offers no control for it and no text mentions it. The code stays in
    `steps.js` and the branch in `computeVelocity`, so that the comparison can be repeated; it
    runs only in a debug build, through `__viewer.rule('lee')` (and `__viewer.lee(fwd, level, peek)`
    for a known axis or the horizontal reading). To repeat the figures: `python build.py --debug
    --out build/viewer-test.html`, then `python validation/page_eval.py lb trunk lee`,
    `python validation/lee_port.py` and `python validation/lee_real.py`; `tests/regression.py -k lee`
    holds the port to a simulated run with known events. Numbers in full: `validation.md`, “Lee 2010
    tried as a third lower-back contact rule, and removed”. Do not offer it again without a
    reference measurement on sprints showing that it times the steps.
- **Bergamini 2012 (trunk, 2nd derivative of gyro magnitude)**: paper lacks feature details;
  nothing consistent on the field recordings.
- **Lowering the free-fall level**: removes bias but widens spread (floor + 0.0 g: 0 ms, IQR 50).
- **Tangent extrapolation / other toe-off levels on the lower back**: shift bias only; spread
  stays 36–40 ms because it is between runners, not between steps.
- **Correction of the ankle rule with cadence**: makes it worse (IQR 13 → 15–18).
- **Averaging left+right pairs on the lower back**: helps the Original rule (IQR 37 → 29) but adds
  nothing after the Linear formula.
- **Calibration with more signal features** (mean acceleration in contact, time to peak, …): IQR
  18 vs 21 for the two-term formula in cross-validation; not worth the complexity.

- Calibrating the gyroscope (offset, scale, cross-axis, sign asymmetry, acceleration sensitivity)
  from the tilt found at still moments, to stop “up” from tipping in sprints (2026-12-19): no
  model improved held-out recordings (docs/validation.md).

## Lower-back contact level (Nov 2026)
The level TH has three settings, shown as "Level" under the contact rule:
- **0.5 g** (default): floor + 0.5 g, clamped 0.2–0.8 g. Floor = 20th percentile of the 10 Hz signal between first and last peak.
- **− / +**: floor + margin in 0.05 g steps (0–1.5 g), no clamp except ≥ 0.05 g. Manual, for comparing.
- **Flight p95**: run the rule once, take the raw samples of every flight from toe-off to 30 ms before the next touchdown (the landing edge is excluded; nothing is trimmed after toe-off, by design), set TH at their 95th percentile (0.05–0.8 g), then detect touchdown and toe-off again.
On the field run rec_20261114_122557 each −0.05 g adds about 2 ms of contact; Flight p95 gave 0.13 g and about +6 ms.
Flight p95 is not the default: on the dataset it was worse (see validation.md).
