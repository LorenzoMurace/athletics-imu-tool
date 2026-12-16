# Validation

How accurate each rule is, how it was measured, and on what. Reproduce with `validation/`
(see its README) and `tests/regression.py`.

## Reference dataset

Lubrano M. et al. (2026), J. Biomech. 206:113539, “contact time” study. Data:
https://github.com/MyriamLubrano/Running_IMU (MIT). 10 runners overground on a 10 m photocell
walkway at 15, 20 and 25 km/h; 800 Hz APDM OPAL sensors on the foot dorsum, heel, forefoot, shank (lateral and medial
tibia) and lower back; OptoJump photocell reference (stance and stride time per foot). The PDF is
in `data/private/` (copyrighted, not to be redistributed).

Paper's best methods: foot dorsum, Rossanigo 2025 template, 0 ms (IQR 22); shank, Schmidt 2016,
+4 ms (IQR 29); lower back, Benson 2019, −9 ms (IQR 26). Minimal detectable change of the
reference comparison: 17–35 ms.

## Method

- Each trial is degraded to look like the WitMotion (`validation/dataset.py: degrade`): low-pass at
  256 Hz, the sensor's bandwidth setting used for the maintainer's recordings (the chip's digital filter,
  applied before the output rate is reduced), then every 4th sample with no further anti-alias
  filter, so content between 100 and 256 Hz folds into the 200 Hz stream as it does in the sensor;
  clipped at ±16 g and ±2000 °/s. `export_trials.py --bw 98` reproduces the 98 Hz setting instead.
  Until 2026-12-16 the simulation used a 100 Hz anti-alias filter; see "Bandwidth of the
  simulation" below for the difference (small).
- Exported as WitMotion .txt files and run **through the page itself** in headless Chromium
  (`page_eval.py`), not through a Python copy.
- Alignment: page touchdowns are matched to photocell strides by stride time (tolerance 30 ms);
  trials that cannot be aligned are reported as not aligned.
- Error = page contact − photocell contact (ms). Reported: median (bias), IQR (spread), share of
  steps within 20 ms, 5th–95th percentile, n.
- Formula fits: 5-fold cross-validation over blocks of consecutive trial numbers (trials have no
  runner id; consecutive trials appear to belong to the same runner), each speed held out in
  turn, and the left foot (never in the fit) as an extra check.

## Results (page, 200 Hz, 16 g)

| Placement / rule | Median | IQR | Within 20 ms | 5–95% | Trials aligned | Notes |
|---|---|---|---|---|---|---|
| Ankle (shank) | −4 ms | 13 | 87% | −21..+24 | 111/135 | toe-off window was adjusted while looking at this data: slightly flattering; stride ±1 ms |
| Lower back, Original | −12 ms | 40 | 45% | −43..+33 | 128/135 | between-trial IQR 41, within-trial 7 |
| Lower back, Linear formula (CV) | −1 ms | 22 | 77% | −29..+25 | 128/135 | cross-validated |
| Lower back, Linear formula, left foot | +3 ms | 24 | 71% | | 107/135 | left foot not in the fit |
| Lower back, Benson 2019 | +14 ms | 28 | 61% | | 110/135 | true axis: +10, IQR 27 |

Earlier Python-port figures for the Original rule (−17 ms, IQR 36) differ slightly from the page
figures above (ground-frame vertical and the robust gyro offset); the page figures are the ones
to quote.

### Bandwidth of the simulation (Dec 2026)

The maintainer's sensor runs with the bandwidth setting at 256 Hz, where the output at 200 Hz is a plain
subsample of the chip's filtered stream, so impact content between 100 and 256 Hz aliases into the
recording. The simulation used a 100 Hz anti-alias filter until 2026-12-16, which is the 98 Hz
setting, not his. Both were run through the page (`paper_stats.py`, right foot, joint alignment):

| Rule | 100 Hz filter: median / IQR / within 20 ms | 256 Hz, subsampled: median / IQR / within 20 ms |
|---|---|---|
| Ankle | −4.0 / 13.0 / 84% (n 277) | −4.0 / 13.0 / 87% (n 276) |
| Lower back, Original | −11.4 / 42.0 / 47% (n 350) | −11.3 / 39.8 / 48% (n 345) |
| Lower back, linear formula, CV | −1.3 / 23.5 / 73% | −1.2 / 23.4 / 75% |
| Lower back, Benson 2019 port | +13.0 / 28.2 / 62% (n 276) | +13.0 / 27.0 / 63% (n 281) |

The aliased impacts change no bias and move the spread by 2 ms at most: the rules read the
10 Hz copy or the onset of a jump, neither of which depends on what sits above 100 Hz. Every
table in this file now carries the 256 Hz figures, except where a section says otherwise; the
level-distribution figures (clamp count, flight 10th percentile) were not recomputed.

### Linear formula held out by speed

| Held out | Median | IQR | Within 20 ms |
|---|---|---|---|
| 15 km/h | −17 ms | 20 | 53% |
| 20 km/h | +6 ms | 19 | 81% |
| 25 km/h | +10 ms | 26 | 68% |

Interpretation: inside the fitted range it works; extrapolated to an unseen speed it carries a
10–17 ms bias. Sprinting is outside the range.

## Regularities of the lower-back error (`validation/regularities.py`)

1. **Personal offset**: within one run the error is stable (halves of a run: correlation 0.84,
   median difference 7.5 ms); between runners it ranges from about −45 to +25 ms. Most of the
   spread is a per-runner (and per-mounting) offset, not step-to-step noise.
2. **Left ≠ right**: right-step error minus left-step error per trial: IQR 29 ms, > 15 ms in 50%
   of 46 trials. The lower back cannot measure left/right contact asymmetry.
3. **Cadence explains part of the offset** → the Linear formula. A model from cadence alone
   (no contact signal) already gives IQR 31 ms, close to the Original rule's 41: the Original rule
   adds limited absolute information, but it tracks changes within one athlete well.
4. For steps like the maintainer's run (stride ~694 ms, Original ~178 ms) the photocell said median
   197 ms, range 147–231 ms (n 45): the formula gives the dataset average; an individual can be
   far from it.

Practical consequence: one personal reference per athlete and mounting (a few steps at 240 fps,
or one run with the ankle sensor) would remove the offset. This fits the planned athlete accounts
(`roadmap.md`).

## Simulations with known answers (`tests/fixtures/README.md`)

| Case | Result |
|---|---|
| Velocity (synthetic jump) | peak up 1.95 vs 1.96 m/s; up displacement 0.788 vs 0.785 m; horizontal 1.45 vs 1.47 m/s |
| Bar, any lift | peak within 1%, mean ~5% high |
| Thigh drill | 3.00 cycles/s, 80°, 755 °/s exact |
| Snatch | peak 2.05 m/s, heights within 1 cm |
| Snatch, sensor on a plate 12.21 cm from the bar axis (`sim-snatch-plate.txt`, hand spin of 1.9 turns at rest, plates up to 3 turns/s in the lifts) | lever arm 12.20 cm (fit residual 0.005 g); corrected velocity within 0.021 m/s of the truth everywhere; peak 2.047 / 2.047 vs 2.05 m/s; peak height 1.09 / 1.09, drop 0.27 / 0.25, catch 0.82 / 0.84, finish 1.27 / 1.32 vs 1.091 / 0.255 / 0.836 / 1.304 m. Without the correction: peaks 2.05 / 2.93 m/s, heights 1.00 / 1.27 m. Nothing was tuned on this file except the simulation itself (a stepped spin-up was replaced by a smooth one). Not a test on a real plate |
| Leg press pad, 150 kg, 45° | peak force within 0.3%, release speed exact, push time +7..+11 ms, air-time speed −5% |
| Leg press pad, peak RFD (10 ms window) | 31.3 / 41.9 / 52.7 kN/s vs true peak dF/dt 31.2 / 42.1 / 53.2 (within 1%); the former 20 ms window gave 30.8 / 41.3 / 51.5. The simulated pushes are smooth, so this shows the window is unbiased, not how it behaves on noisy real pushes |
| Jump squat, 3 reps, 60 kg entered (`sim-jumpsquat.txt`) | take-off velocity 1.204 / 1.504 / 1.776 vs 1.2 / 1.5 / 1.8 m/s; flight 245 / 305 / 366 vs 245 / 306 / 367 ms; height from flight 7.4 / 11.4 / 16.4 vs 7.3 / 11.5 / 16.5 cm; from take-off velocity 7.4 / 11.5 / 16.1 cm; depth 35.2 / 39.7 / 45.4 vs 35 / 40 / 45 cm. One simulation, rules not tuned on it except the local velocity sum (§9a), which was added after the first run showed +0.10 m/s on rep 1. Not a test on real data |

## Maintainer's recordings (no reference; consistency only)

- Lower-back run `rec_20261114_122557`: 12 steps, 2.88 steps/s; Original 178 ms mean (SD 9);
  Linear formula 190 ms (SD 3); Benson 175–315 ms (unstable). No odd/even alternation.
- Ankle `rec_20261114_153626` (strides): contacts 230, 210, 220, 230, 290 ms; `…152904`
  (bounces): 250, 255, 315 ms.
- Squats (8 files, 3 lifters): 2 reps found in each, matching the maintainer's count. Peak bar speeds
  1.3–1.7 m/s, depths 36–55 cm.
- Leg press on ankle/thigh: share of motion on the main axis ~0.55; force unreliable (warning
  shown).

## Contact level: Flight p95 vs 0.5 g (Nov 2026)
`WTV_THMODE=auto python3 validation/page_eval.py lb trunk fall`, scored with score.py. No parameters were tuned on this data (30 ms and p95 were the maintainer's choice), so these are test figures.

| Level | Median | IQR | Within 20 ms | 5–95% | n / trials |
|---|---|---|---|---|---|
| 0.5 g (default) | −12.1 ms | 40.7 | 46% | −45..+32 | 354; 130/135 |
| Flight p95 | −14.1 ms | 45.1 | 41% | −51..+33 | 356; 130/135 |
| Left foot, 0.5 g | −8.5 ms | 32.7 | 48% | | 240 |
| Left foot, Flight p95 | −10.2 ms | 40.7 | 40% | | 241 |

Between-trial IQR rose from 41.7 to 45.1; within-trial stayed about 7. The level does not fix the spread between runners, which is the main error. Kept as an option.

| Each flight (per-flight p95; touchdown uses the flight before, toe-off the flight after) | −10.7 ms | 44.6 | 41% | −49..+36 | 359; 130/135 |

Each flight: left foot −7.7 ms / IQR 36.0 / 44%. Between-trial IQR 44.8, within-trial 7.3. Kept as the "Each flight" button, not the default.
The "Linear formula" button was removed from the page at the maintainer's request (too crowded); `calibrated()` stays in src/ui/steps.js, reachable with AN.method = 'cal'.

## Paper statistics (Dec 2026, `validation/paper_stats.py`, `validation/paper_figs.py`)

Recomputed for a conference paper (kept outside the repository). Three things changed in how the page is scored;
the page's rules did not change.

- **Joint left/right alignment (lower back).** `score.rows` aligns each foot on its own and could
  put the right- and left-foot references on the same contacts (59 of 105 trials). `paper_stats.rows_joint`
  assigns right-foot stances to every second contact and left-foot stances to the others, tries both
  assignments and keeps the one matching more strides. In 34 of 135 trials the two assignments tie on
  strides and the smaller stride-time difference decides.
- **Coverage** = matched steps / photocell stances of that foot in the 135 exported trials
  (402 right, 372 left). "Trials aligned" hid that the ankle rule matches only 69% of the stances:
  it needs a swing peak on both sides of a contact and returns one contact fewer than the photocells
  in 98 of 135 trials (each trial has only 2–4 reference stances per foot).
- **95% CI**: bootstrap over trials, 2000 resamples (steps of a trial are not independent). No runner
  id in the files, so runners cannot be resampled; the intervals are probably too narrow.

| Rule | Steps (coverage) | Median [95% CI] | IQR [95% CI] | Within 20 ms [95% CI] | 2.5–97.5% | Median at 15 / 20 / 25 km/h |
|---|---|---|---|---|---|---|
| Ankle | 276 (69%) | −4.0 [−6.0, −3.0] | 13.0 [10.0, 17.0] | 87% [83, 91] | −23..+34 | −5.0 / −4.0 / −3.0 (IQR 22 / 10 / 8; n 115 / 117 / 44) |
| Lower back, Original, right | 345 (86%) | −11.3 [−16.6, −4.0] | 39.8 [33.4, 43.4] | 48% [40, 54] | −50..+39 | −23.6 / −8.1 / +3.5 |
| Lower back, Original, left | 219 (59%) | −7.4 [−13.3, −0.5] | 36.8 [29.1, 49.2] | 47% [39, 54] | −52..+49 | −12.9 / −1.8 / −6.2 |
| Lower back, linear formula, right, CV (6 blocks of 12 trial numbers) | 345 | −1.2 [−3.6, +2.2] | 23.4 [18.7, 27.9] | 75% [69, 81] | −35..+30 | −9.3 / +2.2 / +10.2 |
| Lower back, linear formula, left (fit on right) | 219 | +4.3 [+0.9, +10.3] | 25.0 [20.6, 29.6] | 72% [64, 79] | −28..+37 | −1.7 / +10.3 / +6.9 |
| Lower back, Benson 2019 port, right | 281 (70%) | +13.0 [+10.0, +17.0] | 27.0 [21.0, 37.2] | 63% [57, 69] | −17..+116 | +15.0 / +11.5 / +14.0 |
| Lower back, Benson 2019 port, left | 176 (47%) | +19.0 [+14.5, +26.0] | 37.2 [29.0, 58.0] | 51% [41, 60] | −13..+135 | +19.0 / +20.5 / +12.0 |

Other figures: linear formula refitted on all right-foot steps with the joint alignment:
−9.5 ms + 0.352 × Original + 0.199 × stride (the page still carries −15.0, 0.3674, 0.2031; not
changed, the button is not in the page). One speed held out: −17.5 / +6.4 / +10.4 ms.
Original rule, right foot: between-trial IQR 40.2, within-trial 8.0. Right minus left error per
trial: IQR 23.2 ms, |difference| > 15 ms in 46% of 95 trials. Mean photocell contact: 201 / 172 /
149 ms. Level TH on the dataset: median 0.24 g, at the 0.2 g lower clamp in 57 of 135 trials; the
belt-mounted sensor reads well below 0 g in flight (10th percentile of the vertical about −0.7 g).

**New finding:** the Original rule's bias depends on speed (−24 ms at 15 km/h to +4 ms at
25 km/h), on top of the per-runner offset. It is usable for one athlete at one speed.

Real recordings (no reference, whole file): on the maintainer's run `rec_20261114_122557` Original and
Benson both return 16 complete contacts (Original 167–297 ms, Benson 165–375 ms). On bounds, triple
jump and rope files Benson returns far fewer complete contacts (2–5 of 10–12), but those are not
running and have no step count, so they are not evidence for the paper.

`window.__viewer.trace()` (debug build only) returns the vertical trace, its 10 Hz copy and the
level of the last `findContacts` call; `paper_figs.py` uses it for Fig. 1.

## Does the level TH matter? (Dec 2026, `validation/threshold_sensitivity.py`)

The script repeats `findContacts` in Python (0 disagreements with the page on 135 trials) and
scores it with TH fixed for every trial. Same data for every level: a sensitivity analysis, not a
test, and no level was adopted from it.

| Level | Steps (coverage), right | Median [95% CI] | IQR | Within 20 ms | Median at 15 / 20 / 25 km/h |
|---|---|---|---|---|---|
| page rule (floor + 0.5 g, 0.2–0.8 g) | 345 (86%) | −11.3 [−16.6, −4.8] | 39.8 | 48% | −24 / −8 / +4 |
| fixed 0.0 g | 329 (82%) | +5.3 [−5.6, +13.2] | 48.3 | 38% | −9 / +10 / +19 |
| fixed 0.1 g | 332 (83%) | −1.0 | 45.2 | 42% | −17 / +2 / +26 |
| fixed 0.2 g | 340 (85%) | −5.4 | 42.9 | 44% | −20 / −1 / +15 |
| fixed 0.3 g | 338 (84%) | −9.0 | 40.4 | 48% | −22 / −6 / +9 |
| fixed 0.4 g | 345 (86%) | −13.7 | 39.5 | 47% | −26 / −10 / +5 |
| fixed 0.5 g | 353 (88%) | −19.2 | 37.0 | 43% | −30 / −12 / +2 |
| fixed 0.6 g | 354 (88%) | −23.6 | 34.4 | 41% | −34 / −18 / 0 |
| fixed 0.8 g | 361 (90%) | −31.1 | 34.3 | 33% | −42 / −27 / −5 |

Reading: about −4 ms of median per +0.1 g; a higher level finds more steps and has a smaller
spread but a larger bias. A fixed 0 g is not better than the page rule. **The speed effect
(25 km/h minus 15 km/h = 30–39 ms) is there at every level**, so the level is not its cause.
Why the level is not simply 0 g: only the body's centre of mass is in free fall during flight; the
lower back moves relative to it while the legs swing and the belt moves on soft tissue. Mean
vertical acceleration over the flights of a trial: median −0.11 g, range −1.1 to +0.5 g.

### A single percentile instead of floor + 0.5 g? (Dec 2026, `validation/level_percentile.py`)

The maintainer asked whether T could simply be a percentile of af between the first and the last
peak. Same cached traces, same Python copy of the rule, right foot, joint alignment:

| Level | T median [5th–95th] | Steps | Median | IQR | Within 20 ms | Within-trial IQR | 15 / 20 / 25 km/h |
|---|---|---|---|---|---|---|---|
| page rule (p20 + 0.5 g, 0.2–0.8) | 0.24 [0.20, 0.72] | 345 (86%) | −11.3 | 39.8 | 48% | 8.0 | −24 / −8 / +4 |
| p30 of af | 0.06 [−0.07, 0.48] | 343 (85%) | +1.4 | 44.9 | 41% | 8.4 | −13 / +5 / +16 |
| p40 of af | 0.48 [0.18, 0.88] | 349 (87%) | −17.0 | 33.6 | 50% | 9.1 | −27 / −13 / 0 |
| p50 of af | 0.92 [0.41, 1.41] | 363 (90%) | −36.6 | 28.1 | 24% | 9.2 | −46 / −32 / −18 |
| p60 of af | 1.38 [0.94, 1.68] | 370 (92%) | −57.8 | 39.3 | 8% | 11.0 | −70 / −52 / −36 |
| p10 + 0.5 g | 0.20 [0.20, 0.43] | 343 (85%) | −6.5 | 42.6 | 46% | 8.7 | −20 / +1 / +12 |
| p30 + 0.5 g | 0.56 [0.43, 0.80] | 355 (88%) | −22.8 | 32.7 | 39% | 8.5 | −31 / −21 / −3 |

Reading: a bare percentile does about as well only around p40, and it is fragile there: between
p30 and p50 the level moves by 0.85 g and the median error by 37 ms, because those percentiles
fall on the steep part of the distribution, between the flight values and the stance values,
where the level depends on the share of the step spent in contact (56% at 15 km/h, 47% at 25 km/h
in this dataset; lower in bounds). The floor + margin form anchors the level on the flight plateau
(p10 to p20 move it by 0.04 g) and adds a margin in g that does not depend on the duty factor. The
speed effect is present in every variant. No variant was adopted from this table.

### What the 0.5 g margin is on the signal (Dec 2026, `validation/margin_slopes.py`)

Dataset, 135 lower-back trials, page contacts; median [10th, 90th percentile]:

| Quantity | Value |
|---|---|
| Rise of unfiltered av across the touchdown crossing, per 5 ms sample | 0.32 g [0.11, 0.76] (507 crossings) |
| Time from the start of that rise to the crossing of T | 13 ms [4, 50] |
| Fall of af (10 Hz) across the toe-off crossing, per sample | 0.18 g [0.11, 0.32] (786 crossings) |
| Time from the toe-off crossing down to the floor | 15 ms [10, 30] |
| Max of af above the floor inside the flight (15 ms after toe-off to 30 ms before touchdown) | 0.41 g [−0.06, 1.05]; above 0.5 g in 43% of flights, above 0.3 g in 60% |

Reading: both crossings sit on the flanks of the stance peak, where the trace moves by 0.2–0.3 g
per sampling interval, so the margin is one to three samples up the flank and each 0.1 g of level
moves the contact by about 4 ms (1.6 ms at touchdown + 2.8 ms at toe-off, matching the fixed-level
table). The margin cannot be much smaller: af rises above the floor by 0.41 g (median) inside the
flight itself, so a level near the floor would be crossed in mid-flight, which is what the fixed
0 g level does. 0.5 g is a choice on the flank, not a measured optimum.

## Recordings made with the sensor itself (Dec 2026, `validation/real_recordings.py`)

No reference instrument: consistency only. 39 distinct recordings (14 min) in the maintainer's private
folder: 29 at exactly 200 Hz, the others 182.6–198.8 Hz; 8 with gaps (28 gaps in all).
Six lower-back running recordings (one run with the sensor taped at the sacrum, five sled sprints):

- mean vertical acceleration over whole steps 0.989–1.003 g (must be 1 g: the vertical and the
  accelerometer scale are right);
- mean over the flights −0.27 to −0.70 g (below 0 g, as in the dataset); TH 0.23–0.55 g;
- Original rule: 23 contacts in the run, 31–37 per sprint; 0 of 187 step intervals above 1.6× or
  below 0.6× the median of its six neighbours (no missed or double steps by this criterion);
- Benson port: same steps in the run, contact 50 ms longer (median, IQR 16, 21 steps); in the
  sprints 21–24 contacts, step intervals about twice as long in the first half of each sprint and
  median contact 220–277 ms against a step interval of 239–255 ms from the Original rule.
  Caveat: the port finds the fore-aft axis from the step-to-step repetition, which a sprint from a
  standing start does not have; this is not a result on Benson's method with a known mounting.
- Nothing here says which contact time is right. In the run the Original rule gives 83–218 ms.
- Squat sets known to hold 2 reps (8 `squat_*` files): 2 reps found in all 8.

## Does the alignment matter? (Dec 2026, `validation/alignment_check.py`)

The shared dataset holds durations only (OptoJump stance and stride times per foot, IMU signals of
about 2 s per trial) and no common time base, so page contacts and photocell stances have to be
paired by stride time. Three checks, 256 Hz trials:

- **Tolerance.** With the matching tolerance at 20 / 30 / 40 / 60 ms the ankle gives −4.0 / 13.0 /
  87% in every case (n 270–280); the lower back, right foot, −12.7 / 40.6 / 46% to −12.3 / 41.2 / 43%
  (trials 121 to 132 of 135). The tolerance decides how many trials are used, not the result.
- **Uniqueness.** For the ankle the best offset is unique in 54 trials, tied in 57 (strides of one
  trial are alike within 30 ms, so a shift by one stride also fits) and absent in 24. Steps of the
  uniquely aligned trials alone: −5.0 / 12.0 / 89% (n 151), against −4.0 / 13.0 / 87% for all (n 276).
  A displaced pairing adds the step-to-step variation of the stance (SD ≈ 8 ms) to the spread, not
  a bias.
- **No alignment at all.** Trial median of the page contacts minus trial median of the photocell
  stances of the same feet: ankle (right foot) −3.0 ms, IQR 11.0, 95% of 113 trials within 20 ms,
  71% within 10 ms, 2.5–97.5% −21..+17; lower back, Original, both feet, −12.8 ms, IQR 33.7, 50% of
  135 trials within 20 ms; Benson port +16.0, IQR 25.5, 58%. With means instead of medians: ankle
  −2.3 / 10.3 / 95%; Original −5.5 / 36.3 / 55%; Benson +26.6 / 34.4 / 36%.

For a paper the alignment-free figures are the ones that cannot be contested; the step-level ones
add the within-trial spread and should be presented as such.

## Following one athlete (Dec 2026, `validation/within_athlete.py`)

The figures in this section are from the 100 Hz simulation. Rerun at 256 Hz on 2026-12-16 they move
by 2 ms or less (right-foot within-trial IQR 7.4 → 8.1 ms; neighbouring-trial difference 8.8 → 8.5 ms;
SD of a trial median 9.2 → 8.9 ms; smallest change between two runs at 20 steps, both feet,
12 → 11 ms, ankle 9 → 8 ms), so the text was not rewritten.

The dataset has no runner labels. Two indirect estimates (Original rule, right foot; ankle in brackets):

- **Within a trial**: step errors about the trial median: IQR 7.4 ms, SD 12.2 ms [ankle 6.0, 9.0].
  Step-to-step changes of the photocell contact (SD 8.7 ms) are **not** followed: slope 0.15,
  r 0.15 [ankle 0.39, 0.46]. A match displaced by one stride would lower these slopes.
- **Between trials of the same runner**: trial medians of the error differ by 8.8 ms (median
  |difference|, 104 pairs) between trials with consecutive numbers and by 23.7 ms between trials of
  the same speed more than six numbers apart [ankle 6.0 and 9.0]. So neighbours mostly share the
  runner, and the offset is personal. SD of one trial median (2–4 steps) about the personal offset:
  9.2 ms; smallest change between two trials detectable at 95%: 25 ms [ankle 6.3 and 17 ms].
  About one neighbour pair in six probably spans two runners, so these figures are a little too large.

**How the argument runs.** The within-trial figures need no assumption (a trial is one runner).
They predict the scatter of a trial median for one runner: 8.5 ms (both feet). Neighbouring trial
numbers give 8.9 ms (95% CI 7.0 to 11.9), so the prediction holds. That neighbours share the
runner is tested by shuffling the trial numbers within each speed (10 000 times): the median
|difference| is 8.5 ms in the real order and 20.5 ms shuffled (2.5th percentile 16.9), p 0.0001
[right foot alone 8.8 against 21.7; ankle 6.0 against 9.7, p 0.0004]. What this confirms is the
repeatability for trials of 2–4 steps. It does not confirm the longer runs below.

**Runs with more steps (estimate, `longer()` in the same script).** The dataset has 2–4 steps per
foot and trial, far fewer than a training run. The random error of one step is taken from inside
the trials (errors about the trial mean, both feet, corrected for the few steps): SD 17.6 ms
[right foot alone 14.4; ankle 10.9]. Drawing n such errors at random and taking their median
reproduces the observed scatter of a trial median (8.5 ms expected, 8.9 ms observed), which leaves
a run-to-run term of 2.4 ms. Smallest change between two runs detectable at 95%:

| Steps per run | Lower back, both feet | Lower back, 25 km/h trials only | Ankle |
|---|---|---|---|
| 3 | 26 ms | 28 ms | 17 ms |
| 10 | 16 ms | 14 ms | 10 ms |
| 20 | 12 ms | 9 ms | 9 ms |
| 40 | 10 ms | 6 ms | 9 ms |

Only the 3-step row is measured (the walkway is 10 m). The others assume independent step
errors, steady speed, a sensor that is not remounted, and no change of technique between runs;
none of this can be checked on 2 s trials.

**How sure is the 20-step figure?** The run-to-run term is poorly known. Taking it at the upper
95% limit of the neighbour scatter: lower back, all speeds, 12 ms becomes 25 ms (run-to-run up to
8 ms); lower back at 25 km/h (26 neighbour pairs only), 9 ms becomes 42 ms (up to 15 ms); ankle at
25 km/h (10 pairs), 7 ms becomes 22 ms. Per foot at 25 km/h the point estimates of the run-to-run
term are 13 ms (right, 17 pairs) and 9 ms (left, 18 pairs), against 0 with both feet together, so
at one speed the data cannot settle it. Quote the 25 km/h figure as "step error alone".

**Which speed.** 20 steps at constant speed are realistic at 25 km/h (about 38 m) and not in a
flying sprint. The step error does not shrink with speed at the lower back (17.7 / 17.4 / 17.5 ms
at 15 / 20 / 25 km/h, both feet); at the ankle it does (13.4 / 9.2 / 3.6 ms). Whether sharper
stance edges at sprint speed reduce it at the lower back is a hypothesis to test.

Use: one athlete, one speed. Not across speeds, athletes or legs. Whether the bias drifts with
fatigue is not tested.
