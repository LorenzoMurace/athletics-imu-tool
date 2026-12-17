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

**Open issue (found 2026-12-17, to be fixed): the left-foot reference is not per trial.** In the
published `data_OJ.mat` the `stance_L`/`stride_L` arrays are bit-identical over blocks of 2–7
consecutive trials (15 km/h: 16 distinct lists in 57 trials, blocks 0–4, 7–9, 11–15, 16–21, 22–27,
29–32, 34–38, 39–44, 46–50, 51–56; 20 km/h: 16 in 62; 25 km/h: 15 in 54), while every right-foot
list differs, and in 21 of 173 trials the right and left stance counts differ by more than one,
which one pass of alternating feet cannot give (e.g. 3 right and 0 left; 1 right and 3 left). The
blocks are the size of one runner's trials at a speed, so the left foot was most likely written once
per runner by the export. Consequence: every "both feet" figure below (lower-back row of the paper's
Table I, Fig. 2b, the 26 ms same-runner change, the stance coverage) uses left references from
another trial of the same runner; the right foot is the only trial-specific reference. The earlier
check (13 trials whose left stride list does not match its stance list) caught only part of this.
To do: rerun the lower-back figures right-foot only (`pairing.py` already supports `nL < 0`),
move the numbers here and into the paper, and state the dataset limitation; the authors have been
asked (draft, in Italian, in `paper/mail_lubrano_left_foot.md`). Check: `validation/check_left_foot.m` (MATLAB, for the authors) tests exact equality of
the left arrays between consecutive trials and |nR − nL| ≤ 1.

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
- Pairing (`pairing.py`, Dec 2026): the IMUs and the photocells were not synchronised (the
  authors matched strides from video) and the trials are trimmed to the walkway, so the page's
  contacts are paired with the photocell stances **by order**: the photocell steps, which alternate
  feet, are laid onto the detected contacts with the offset (and, when both feet have the same
  count, the foot order) under which every step falls inside the recording and the stride times
  agree best. Contact times play no part. Only a detected sequence with a gap or a double is left
  out (1 lower-back trial). The stride misfit is the page's own touchdown jitter (median 35 ms at
  the lower back, 3 ms at the ankle) and is not a reason to drop a trial. Until Dec 2026 the pairing
  required stride agreement within 30 ms and silently dropped the trials where the page was worst;
  those figures are withdrawn. A left-foot reference whose stride list does not match its stance
  list (13 trials) is incomplete and not counted. Coverage = paired steps / reference stances.
- Error = page contact − photocell contact (ms). Reported: median (bias), IQR (spread), share of
  steps within 20 ms, 5th–95th percentile, n.
- Formula fits: cross-validation over blocks of consecutive trial numbers (which belong to one
  runner, see "runner identification" below), each speed held out in turn, and the left foot
  (never in the fit) as an extra check.

## Results (page, 256 Hz bandwidth, 200 Hz, ±16 g; pairing by order, Dec 2026)

Right foot unless said; 135 trials per sensor; 402 right-foot and 353 usable left-foot stances.

| Placement / rule | Steps (coverage) | Median [95% CI] | IQR [95% CI] | Within 20 ms [95% CI] | 2.5–97.5% | Median at 15 / 20 / 25 km/h |
|---|---|---|---|---|---|---|
| Ankle (shank above the lateral malleolus) | 304 (76%) | −4.0 [−6.0, −3.0] | 13.0 [11.0, 17.0] | 87% [83, 91] | −23..+35 | −5 / −4 / −3 (IQR 23 / 10 / 9; n 118 / 127 / 59) |
| Lower back, Original, both feet | 691 (92%) | −8.8 [−14.2, −3.7] | 40.7 [36.1, 44.6] | 44% [39, 49] | −53..+48 | −20.5 / −1.6 / −1.0 |
| Lower back, Original, right | 375 (93%) | −8.6 [−14.4, −3.1] | 41.6 [37.2, 47.2] | 42% [36, 49] | −54..+42 | −22.9 / −0.4 / +2.4 |
| Lower back, Original, left | 316 (90%) | −9.7 [−14.9, −4.6] | 37.8 [31.3, 45.0] | 46% [39, 52] | −49..+50 | −18.5 / −2.2 / −9.7 |
| Lower back, Linear formula (CV), right | 375 (93%) | −1.0 [−3.6, +2.1] | 24.6 [20.1, 28.4] | 73% [67, 78] | −40..+33 | −10.5 / +2.2 / +8.2 |
| Lower back, Linear formula, left (not in the fit) | 316 | +3.1 [−0.2, +6.3] | 25.9 [21.6, 29.4] | 73% [67, 78] | −28..+33 | |
| Lower back, Benson 2019 port (0.20 s spacing) | 326 (81%) | +14.0 [+10, +17] | 28.7 [23.0, 37.0] | 59% [53, 65] | −22..+124 | |

- **Ankle coverage.** The 98 missing stances are the first stance of 92 trials and the last of 6:
  the trial is cut at the walkway and the rule needs a swing peak before a contact (and a trough
  after it). In a continuous recording only the first step is affected. The 22 trials at 20–25 km/h
  with a single detected contact are paired from the recording's span.
- **Lower back.** Between-trial IQR of the error 39.5 ms (right), within-trial IQR 9.8 ms (one
  foot; 17.9 ms with both feet pooled, because the two feet carry different offsets). Halves of a
  trial, both feet: r 0.60, median |difference| 13 ms (121 trials). Right minus left error per
  trial: median −0.9 ms, IQR 27 ms, |d| > 15 ms in 45% of 121 trials. The foot order of 43 trials
  (equal stance counts) rests on the stride fit and can be wrong within the jitter; the pooled
  figures do not depend on it.
- **Benson port.** Lubrano et al. report 2% missed stances, median −9 ms and IQR 26 ms for the same
  method at 800 Hz; our port (automatic fore-aft axis, 200 Hz) is not that implementation and is
  no longer compared in the paper.
- Linear formula fitted on all right-foot steps: contact = −6.5 ms + 0.313 × Original +
  0.203 × stride; held out by speed: 15 km/h −19 ms / IQR 23 / 51%, 20 km/h +6 / 18 / 83%,
  25 km/h +10 / 28 / 62%. Cadence alone (no contact signal) gives IQR 30 ms (CV), the Original
  rule 42: the rule adds limited absolute information.

### Bandwidth of the simulation

The sensor's bandwidth setting is 256 Hz, where the output at 200 Hz is a plain subsample of the
chip's filtered stream, so impact content between 100 and 256 Hz aliases into the recording. With a
100 Hz anti-alias filter instead (the 98 Hz setting): lower back right −8.7 / 43.8 / 41% (n 374),
left −9.0 / 38.0 / 45%; ankle −4.0 / 13.0 / 84% (n 304). The aliased impacts change no bias.

## Regularities of the lower-back error (`validation/regularities.py`)

1. **Personal offset**: within one run the error is stable (halves of a run: correlation 0.89,
   median difference 7.4 ms, 15 trials with enough steps); between runners it ranges from about −45 to +25 ms. Most of the
   spread is a per-runner (and per-mounting) offset, not step-to-step noise.
2. **Left ≠ right**: right-step error minus left-step error per trial: IQR 28 ms, > 15 ms in 46%
   of 121 trials. The lower back cannot measure left/right contact asymmetry.
3. **Cadence explains part of the offset** → the Linear formula. A model from cadence alone
   (no contact signal) already gives IQR 30 ms, close to the Original rule's 42: the Original rule
   adds limited absolute information.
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
- Squats (9 files, 3 lifters): 2 reps found in each, matching the maintainer's count. Peak bar speeds
  1.3–1.7 m/s, depths 36–55 cm. The ninth (`squat_a_5.txt`, 105 kg, sensor on a plate) is also
  the window check: the same two reps (depth 53 cm, 0.69 and 0.60 m/s) with the window over the
  whole file or starting at 5, 10, 14.5 or 15 s. Before 2026-12-16 it gave one rep of 16 cm over
  the whole file and two reps only with some window starts: the gyroscope offset had been read
  from one block in which the plate turned at 1.6 °/s, so “up” drifted 38° over the set (the
  still stretches’ gravity, turned back to the first sample, disagreed by 11–38°; by 0.3–1.3°
  without that offset), and the velocity was summed per window.
- Leg press on ankle/thigh: share of motion on the main axis ~0.55; force unreliable (warning
  shown).

## Contact level: Flight p95 vs 0.5 g (Nov 2026)

(Figures of this section predate the pairing by order of Dec 2026 and the 256 Hz pipeline; the
comparison, not the absolute values, is what it records.)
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

The paper (v7, 2026-12-17) states the between-trial change for the **mean** contact per trial, the quantity the
page reports: same runner, both feet 95th 26 ms (signed median +1, IQR 17), ankle 21 ms (+2, IQR 11); between
runners 59 and 36 ms. With the median per trial the 95th percentiles are 26 / 21 / 57 / 35 ms
(`change_between_trials.py` prints both). The CIs of these percentiles are not quoted in the paper.

`paper_stats.py` writes the table above and the per-step errors to `work/paper_stats.json`
(`paper_figs.py` draws Fig. 2a from it, and Fig. 2b from the per-pair errors that `change_between_trials.py` keeps in `work/change_between_trials.json`). 95% CIs: bootstrap over trials, 2000 resamples (steps of a
trial are not independent; runners are not resampled, so the intervals are somewhat narrow). The
figures quoted in the paper are these, with the pooled-feet row for the lower back.

**Runner identification** (used by `change_between_trials.py` and the formula folds). The dataset
has no runner label and the paper gives no trials per runner (ten participants, 1034 strides). The
lower-back sensor keeps its mounting over a runner's session, so its mean acceleration direction
(tilt) and mean magnetic vector in the sensor frame are constant within a runner and jump at the
next: at 15 km/h the magnetic azimuth is −155° for trials 0–4, +163° for 5–9, −159° for 10–15,
and the tilt 76°, 72°, 68°. `change_between_trials.py` prints every trial's signature
(`work/trial_signatures.json`); the boundaries read from it (`BOUNDS`) give ten blocks of 4–10
trials at each speed, within-block range ≤ 4° in tilt and ≤ 6° in the magnetic angles. Two runners
with alike mountings (20 km/h, trials 17–26 and 27–32) are told apart by the photocell stance
times, the second having the longest of all runners.

## Does the level TH matter? (Dec 2026, `validation/threshold_sensitivity.py`)

The script repeats `findContacts` in Python (0 disagreements with the page on 135 trials) and
scores it with TH fixed for every trial, right foot. Same data for every level: a descriptive
sensitivity analysis, not a test, and no level was adopted from it.

| Level | Steps (coverage), right | Median [95% CI] | IQR | Within 20 ms | Median at 15 / 20 / 25 km/h |
|---|---|---|---|---|---|
| page rule (floor + 0.5 g, 0.2–0.8 g) | 375 (93%) | −8.6 [−15.6, −2.6] | 41.6 | 42% | −23 / 0 / +2 |
| fixed 0.0 g | 353 (88%) | +7.5 [−1.3, +15.0] | 50.5 | 37% | −6 / +16 / +19 |
| fixed 0.1 g | 359 (89%) | +1.7 | 48.7 | 40% | −13 / +12 / +24 |
| fixed 0.2 g | 365 (91%) | −2.2 | 45.7 | 41% | −17 / +10 / +15 |
| fixed 0.3 g | 372 (93%) | −6.8 | 43.7 | 44% | −21 / +2 / +9 |
| fixed 0.4 g | 374 (93%) | −9.6 | 40.9 | 44% | −26 / −6 / +6 |
| fixed 0.5 g | 381 (95%) | −15.7 | 38.2 | 44% | −30 / −10 / +1 |
| fixed 0.6 g | 381 (95%) | −21.3 | 37.6 | 41% | −34 / −14 / −2 |
| fixed 0.8 g | 384 (96%) | −28.6 | 35.7 | 35% | −41 / −22 / −7 |

Reading: about −4.5 ms of median per +0.1 g; a higher level finds more steps and has a smaller
spread but a larger negative bias, a trade-off, and the page's adaptive level sits inside the
range. **The speed effect (25 km/h minus 15 km/h = 25–37 ms) is there at every level**, so the
level is not its cause. Why the level is not simply 0 g: only the body's centre of mass is in free
fall during flight; the lower back moves relative to it while the legs swing and the belt moves on
soft tissue. Mean vertical acceleration over the flights of a trial: median −0.11 g, range −1.1 to
+0.5 g.

### A single percentile instead of floor + 0.5 g? (Dec 2026, `validation/level_percentile.py`)

The maintainer asked whether T could simply be a percentile of the filtered vertical acceleration
between the first and last peak. Right foot, same trials:

| Level | T median [5–95%] | Steps (coverage) | Median | IQR | Within 20 ms | Median at 15 / 20 / 25 km/h |
|---|---|---|---|---|---|---|
| page rule (p20 + 0.5 g, clamped) | 0.24 [0.20, 0.72] | 375 (93%) | −8.6 | 41.6 | 42% | −23 / 0 / +2 |
| p30 of af | 0.06 [−0.07, 0.48] | 375 (93%) | +2.5 | 47.4 | 38% | −9 / +11 / +6 |
| p40 of af | 0.48 [0.18, 0.88] | 381 (95%) | −13.2 | 34.8 | 49% | −27 / −9 / −3 |
| p50 of af | 0.92 [0.41, 1.41] | 386 (96%) | −35.3 | 31.0 | 26% | −45 / −31 / −21 |
| p40 clamped 0.2–0.8 | 0.48 | 381 (95%) | −13.0 | 35.1 | 48% | −27 / −9 / −2 |
| p10 + 0.5 g clamped | 0.20 [0.20, 0.43] | 374 (93%) | −4.7 | 46.2 | 40% | −17 / +6 / +5 |
| p30 + 0.5 g clamped | 0.56 [0.43, 0.80] | 384 (96%) | −21.0 | 35.2 | 41% | −30 / −16 / −4 |

A bare percentile moves along the same bias–spread trade-off as the fixed levels (p40 ≈ fixed
0.5 g); none removes the speed effect. The page rule was kept.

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
- Benson port (at the published 0.25 s spacing, before 2026-12-17): same steps in the run, contact
  50 ms longer (median, IQR 16, 21 steps); in the sprints 21–24 contacts, median contact 220–277 ms,
  as long as the step (see algorithms §4c for the cause). At the shipped 0.20 s spacing, on all
  seven sled sprints: 30–36 contacts where the Original rule finds 31–37 (athlete A), 19–25 against
  20–26 (athlete B); per-sprint median contact 130–190 ms against 133–148 (A) and 140–165 against
  164 (B), i.e. −24 to +42 ms from the Original rule's; IQR 70–94 against 32–46 ms (A); touchdown
  10–29 ms earlier than the Original rule's, toe-off within ±29 ms. The fore-aft axis came out at
  85–100° on every sprint. Caveat: this is not a result on Benson's method with a known mounting.
- Nothing here says which contact time is right. In the run the Original rule gives 83–218 ms.
- Squat sets known to hold 2 reps (9 `squat_*` files): 2 reps found in all 9.

## Sprints with the sensor itself (Dec 2026, `validation/real_sprints.py`)

No reference instrument: consistency only, on the maintainer's private recordings (lower back taped at
the sacrum, sled behind on a tensioned rope, four-point stance start). Athlete A: five sprints, two
unloaded (A1, A2) and three with 10 kg on the sled (A3, A4, A6). Athlete B: three sprints (2 kg, 7 kg
twice). Plus one jog at the sacrum (athlete A) and one sled sprint with the sensor at the ankle.

| recording | contacts | contact ms: steps 1–3 / 10–20 / last 5 | flight 10–20 | step 10–20 | contact 80–300 | flight 30–250 | flights with raw a_v > T |
|---|---|---|---|---|---|---|---|
| A1 unloaded | 32 | 119 / 144 / 199 | 98 | 241 | 32/32 | 31/31 | 13/31 |
| A2 unloaded | 31 | 134 / 149 / 178 | 90 | 239 | 31/31 | 30/30 | 11/29 |
| A3 +10 kg | 36 | 118 / 144 / 198 | 87 | 231 | 36/36 | 35/35 | 13/35 |
| A4 +10 kg | 37 | 111 / 132 / 196 | 90 | 222 | 37/37 | 36/36 | 13/36 |
| A6 +10 kg | 34 | 123 / 137 / 187 | 98 | 234 | 33/34 | 33/33 | 12/32 |
| B 2 kg | 23 | 158 / 147 / 185 | 163 | 310 | 22/23 | 21/22 | 19/21 (T 0.59 g) |
| B 7 kg (1) | 20 | 138 / 165 / 160 | 120 | 285 | 20/20 | 18/19 | 5/19 |
| B 7 kg (3) | 26 | 154 / 160 / 213 | 110 | 270 | 25/26 | 25/25 | 7/25 |
| A jog, sacrum | 23 | 137 / 141 / 196 | 195 | 336 | 23/23 | 21/22 | 1/22 |

- Completeness: the rule missed the first seven impacts of B's 2 kg sprint (noisy start, a_v SD
  1.5 g before the first detected contact), so that sprint is discarded (the paper reports seven).
  Over the other seven: 214 of 216 contacts within 80–300 ms, 208 of 209 flights within 30–250 ms,
  one step-interval outlier (> 40% from the median of the six neighbours), in B's 7 kg (1). In A's
  sprints at most one impact precedes the first contact.
- Profile along the sprint: the step interval is 222–241 ms over steps 10–20 (4.1–4.5 steps/s)
  and 340–390 ms in the last five steps (deceleration), where contact rises to 178–199 ms. In A's
  sprints contact averages 110–133 ms over the first six steps and 132–149 ms over steps 10–20
  at a step interval of 222–233 and 222–241 ms, so the computed flight is **longer** at the start
  (100–117 ms) than at full speed (87–98 ms); the first contacts are **shorter** than at full speed. Unloaded, support time
  falls steeply over the first four steps and reaches its minimum (0.09 s) near the 20th step
  (Nagahara et al. 2014, Biol. Open 3:689), and a sled lengthens it at every stage (Cronin et al.
  2008, Sports Biomech. 7:160): a first-step contact of 110–130 ms is shorter than anything
  reported, so the rising profile is most likely the rule reading short while the trunk leans
  forward (the dataset bias is also most negative at the slowest speed), not the athlete adapting
  to the load. Only video can settle it.
- Repeats at matched step number (steps 3–20): difference SD 23.4 ms (A1 vs A2), 34.2 / 23.8 /
  24.6 ms (A3 vs A4, A3 vs A6, A4 vs A6), 21.5 ms (B 7 kg 1 vs 3); typical error of one step
  SD/√2 = 17–25 ms (15 ms for B), with the true step-to-step variability included (within-sprint
  SD of contact 14–25 ms). The dataset step error is 17–20 ms at 15–25 km/h: the same size.
- Load: 10 kg changed neither contact (steps 3–20: 141 ms unloaded, n 36, vs 132 ms, n 54: −8 ms)
  nor step interval (235 vs 227 ms); per-sprint means 135, 146 vs 138, 129, 130 ms. Two against
  three sprints cannot detect less than about 13 ms.
- Rope: the raw a_v rises above T during 11–13 of 29–36 flights per sprint of athlete A (90th
  percentile of the flight maximum 0.5–1.4 g; athlete B 5–19 of 19–25) against 1 of 22 in the jog,
  with no false contact: the rule reads
  the 10 Hz signal and only refines the crossing on the raw one.
- Jog at the sacrum (3.0 steps/s, 9 gaps in the stream): contact drifts 155 → 83 → 218 ms over
  23 steps at a constant step interval. Not credible for a jog; the low-speed split is not usable.
- Ankle sled sprint: the phone was isolated from the sensor, so the stream arrived at 182.6 Hz with
  three gaps and the ankle rule gave 7 complete contacts (106–170 ms) of about 30 steps. Not a
  result on the rule (left out of the paper); it needs a clean swing peak on each side of a contact.
- Lifts (`real_recordings.py` results; squat sets from three athletes, snatch sets the maintainer's): 11 barbell squat sets known to hold 2 reps: 2 found in
  all; mean velocity 0.57–0.82 m/s; two sets at 85 kg: set means 0.77 and 0.76 m/s. Four snatch
  sets, each a deadlift followed by two snatches: the page returned 3 lifts in each, the deadlift
  included (its peak 2.03–2.16 m/s; the snatch mode does not tell a deadlift from a snatch). Snatch
  peak velocity 2.67–2.71 m/s at 50 kg, 2.27–2.42 m/s at 60 kg (set means 2.37, 2.35, 2.31).
- Stream: 41 recordings (887 s): 31 at exactly 200 Hz, 10 at 182.6–198.8 Hz, 8 with gaps (28).
  The maintainer's observation: reception degrades when the back of the phone is covered.


- **Benson port on the same sprints (2026-12-17):** 21–24 contacts of 220–277 ms because its
  0.25 s minimum peak spacing merges two sprint steps; not an axis problem (forced axes 0–165°
  give the same; the found axis is 90–100° on every run of subject 1). At 0.20 s spacing it finds
  every step with median contacts within 15 ms of the free-fall rule's but a 2–3× wider spread
  (details and numbers: `docs/algorithms.md` §4c). Since 2026-12-17 the shipped port uses 0.20 s
  (maintainer's decision); on the dataset this moved the Benson row above from 319 steps (79%),
  +15.0 / 32.5 / 57% to 326 (81%), +14.0 / 28.7 / 59%, 131 of 135 trials paired. Its coverage is below the free-fall
  rule's 92% because touchdown is searched between two vertical peaks, so the step of the first peak
  has no touchdown and the first stance of a trimmed trial is lost (absent in 127 of 135 trials, the
  last in 11), plus the 4 broken trials; one stance of about seven per trial.

## Smallest change between two runs, measured directly (Dec 2026, `validation/change_between_trials.py`)

For two trials of one runner at one speed, the change in median contact time measured by the page
is compared with the change measured by the photocells; the error of that change is recorded and
its 95th percentile (absolute) is the smallest change that can be trusted. Any bias the runner's
signal shape shares between the two trials cancels. Runners from the sensor signature (above); all
pairs within a runner; random pairs across runners for the between-runner figure. 256 Hz pipeline,
pairing by order, 2–7 steps per trial. An earlier estimate from resampled step errors (21 / 7 ms)
assumed independent step errors and constant contact times within a trial and is withdrawn.

| Pairs | n | median \|error\| | 90th | 95th (bootstrap CI) | 97.5th | both trials ≥ 3 steps: n, 95th |
|---|---|---|---|---|---|---|
| Lower back, both feet, same runner | 295 | 7 ms | 21 | 26 (23–33) | 35 | 291, 27 |
| Lower back, both feet, other runners | 5398 | 21 | 48 | 57 | 63 | |
| Lower back, right foot, same runner | 295 | 12 | 34 | 50 (35–59) | 61 | 156, 56 |
| Lower back, right foot, other runners | 5418 | 25 | 57 | 66 | 74 | |
| Ankle, same runner | 301 | 6 | 17 | 21 (18–23) | 25 | 75, 18 |
| Ankle, other runners | 5335 | 10 | 29 | 35 | 39 | |

With trial means instead of medians: both feet 26 ms, right foot 41, ankle 21. The signed error of
the change has median +0.2 ms and IQR 14 ms with both feet, +1.0 ms and IQR 11 ms at the ankle
(no bias in a change, as expected). The paper reports the both-feet figures only.

Reading: with both feet the lower-back algorithm measures a change between two short runs of one
runner to within 7 ms half of the time and 26 ms at the 95th percentile; one foot alone is worse
(50 ms) because its label is uncertain in a third of the trials and it has half the steps. The ankle
gives 21 ms. Between runners the lower back is at 57 ms and the ankle at 35 ms: the runner bias is
what the IQR of the table measures. Lubrano et al. report a minimal detectable change of 23 ms for
the Benson lower-back method on the same data at 800 Hz (Weir 2005 method). Longer windows were not
tested (the dataset has none).

## Mean or median over a window? (Dec 2026)

The page summarises the contact times of a window as mean (min–max); the statistics above use
medians. Per trial (pairing by order), the two summaries of the page's own contacts differ by
2.3 ms (median), 9.9 ms (90th), 21 ms at most at the lower back with both feet, and by 0.0 / 3.3 /
17 ms at the ankle. Against the photocells, trial mean error −5 ms (IQR 36) versus trial median
error −12 ms (IQR 36) at the lower back; −3 (IQR 11) versus −4 (IQR 12) at the ankle. The change
between two runs is the same with means (26 ms) and medians (26 ms) with both feet. On the sled
sprints, 6-step windows: |mean − median| 3.6 ms median, 6.8 ms 90th, 14 ms at most (a window that
straddles the slow-down). The mean was kept (maintainer's decision); the median would resist a
single mis-detected step better and would cost nothing.

