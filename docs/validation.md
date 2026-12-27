# Validation

How accurate each rule is, how it was measured, and on what. Reproduce with `validation/`
(see its README) and `tests/regression.py`.

The headline figures are in the sections “Method” and “Results”. The sections after them are a
dated record of the individual analyses, in the order in which they were made; a later section
supersedes an earlier one where they differ, and says so. Recordings made with the sensor itself
have no reference instrument and are reported for consistency only.

## Reference dataset

Lubrano M. et al. (2026), J. Biomech. 206:113539, “contact time” study. Data:
https://github.com/MyriamLubrano/Running_IMU (MIT). 10 runners overground on a 10 m photocell
walkway at 15, 20 and 25 km/h; 800 Hz APDM OPAL sensors on the foot dorsum, heel, forefoot, shank (lateral and medial
tibia) and lower back; OptoJump photocell reference (stance and stride time per foot). The PDF is
in `data/private/` (copyrighted, not to be redistributed).

Paper's best methods: foot dorsum, Rossanigo 2025 template, 0 ms (IQR 22); shank, Schmidt 2016,
+4 ms (IQR 29); lower back, Benson 2019, −9 ms (IQR 26). Minimal detectable change of the
reference comparison: 17–35 ms.

**Left-foot reference: corrected by the authors on 2026-12-19.** Until then the published
`data_OJ.mat` repeated the `stance_L`/`stride_L` lists over blocks of 2–7 consecutive trials (one
runner’s trials at a speed), and in 21 of 173 trials the right and left stance counts differed by
more than one. We reported it on 2026-12-17; the first author confirmed that the lists had been
mis-assigned when the repository was organised (their paper used the correct data, and the right
foot was always correct) and uploaded a corrected file (commits `ea36362`, `308d255`; the variable
is now `data_OJ_corretto`, which `validation/dataset.py` accepts). Checked on the new file: every
right-foot list is unchanged (173 of 173); 143 left-foot lists changed; no left list repeats the
previous trial’s; the right and left counts differ by more than one in 6 of 173 trials (at most
2), which the authors explain by their outlier filter (stance and stride values outside the
5th–95th percentile of the whole distribution are removed value by value, so a foot can lose
steps or be empty in a trial). All figures below were recomputed on 2026-12-21 with the corrected
file; the page’s contacts did not change (identical in all 405 runs), only the left references
and therefore the pairing. Also learned from the authors: the photocells and the IMUs were not
synchronised, so no event times exist (only durations), and the untrimmed IMU files are not
available for now. What moved, old → new: lower back both feet, median −8.8 → −10.7 ms, IQR
40.7 → 43.1 ms, coverage 691 of 755 → 715 of 766; same-runner change (mean contact, both feet,
95th percentile) 25.6 → 23.8 ms; between runners 58.7 → 62.9 ms; halves of a trial r 0.60 → 0.71.
`validation/check_left_foot.m` documents the old defect and reads the old variable name.

## Method

- Each trial is degraded to look like the WitMotion (`validation/dataset.py: degrade`): low-pass at
  256 Hz, the sensor's bandwidth setting used for the field recordings (the chip's digital filter,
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
  out (1 lower-back trial). The stride misfit is the page's own touchdown jitter (median 23 ms at
  the lower back, 3 ms at the ankle) and is not a reason to drop a trial. Until Dec 2026 the pairing
  required stride agreement within 30 ms and silently dropped the trials where the page was worst;
  those figures are withdrawn. A left-foot reference whose stride list does not match its stance
  list, or whose count differs from the right foot’s by more than one (10 trials in all), is not counted. Coverage = paired steps / reference stances.
- Error = page contact − photocell contact (ms). Reported: median (bias), IQR (spread), share of
  steps within 20 ms, 5th–95th percentile, n.
- Formula fits: cross-validation over blocks of consecutive trial numbers (which belong to one
  runner, see "runner identification" below), each speed held out in turn, and the left foot
  (never in the fit) as an extra check.

## Results (page, 256 Hz bandwidth, 200 Hz, ±16 g; pairing by order, Dec 2026)

Right foot unless said; 135 trials per sensor; 402 right-foot and 364 usable left-foot stances (corrected left-foot file of 2026-12-19).

| Placement / rule | Steps (coverage) | Median [95% CI] | IQR [95% CI] | Within 20 ms [95% CI] | 2.5–97.5% | Median at 15 / 20 / 25 km/h |
|---|---|---|---|---|---|---|
| Ankle (shank above the lateral malleolus) | 304 (76%) | −4.0 [−6.0, −3.0] | 13.0 [11.0, 17.0] | 87% [83, 91] | −23..+35 | −5 / −4 / −3 (IQR 23 / 10 / 9; n 118 / 127 / 59) |
| Lower back, Original, both feet (rule of 2026-12-22) | 708 (92%) | −3.5 [−7.6, +1.9] | 41.3 [37.1, 44.9] | 48% [43, 53] | −53..+48 | −16.5 / +3.3 / +4.5 |
| Lower back, Original, right (rule of 2026-12-22) | 372 (93%) | −2.9 [−7.6, +3.2] | 42.0 [35.5, 44.9] | 48% [42, 55] | −49..+45 | −14.6 / +1.3 / +10.5 |
| Lower back, Original, left (rule of 2026-12-22) | 336 (92%) | −3.7 [−8.5, +1.9] | 40.7 [35.2, 47.8] | 48% [41, 55] | −55..+54 | −16.5 / +4.2 / −1.0 |
| Lower back, Original, both feet, before 2026-12-22 | 715 (93%) | −10.7 [−15.3, −3.7] | 43.1 [39.0, 48.2] | 42% [37, 47] | −55..+43 | −22.8 / −1.1 / −0.2 |
| Lower back, Linear formula (CV), right | 379 (94%) | −0.9 [−4.0, +1.6] | 24.3 [20.1, 28.2] | 73% [66, 78] | −40..+32 | −11.8 / +1.3 / +8.0 |
| Lower back, Linear formula, left (not in the fit) | 336 | +3.1 [−0.7, +6.5] | 26.4 [22.2, 30.3] | 68% [62, 75] | −35..+38 | −6.7 / +8.9 / +8.9 |
| Lower back, Benson 2019 port (0.20 s spacing), right | 315 (78%) | +13.0 [+9, +18] | 34.5 [26.0, 43.0] | 60% [53, 66] | −15..+119 | +15 / +15 / +9 |
| Lower back, Benson 2019 port, both feet | 611 (80%) | +15.0 [+12, +18] | 34.0 [26.3, 43.0] | 57% [52, 63] | −17..+130 | +18 / +16 / +10 |

- **Ankle coverage.** The 98 missing stances are the first stance of 92 trials and the last of 6:
  the trial is cut at the walkway and the rule needs a swing peak before a contact (and a trough
  after it). In a continuous recording only the first step is affected. The 22 trials at 20–25 km/h
  with a single detected contact are paired from the recording's span.
- **Lower back.** Between-trial IQR of the error 43.2 ms (right), within-trial IQR 9.5 ms (one
  foot; both feet pooled: 35.8 between, 15.2 within, because the two feet carry different offsets). Halves of a
  trial, both feet: r 0.71, median |difference| 12 ms (123 trials). Right minus left error per
  trial: median +1.6 ms, IQR 26 ms, |d| > 15 ms in 44% of 124 trials. The foot order of 47 trials
  (equal stance counts) rests on the stride fit and can be wrong within the jitter; the pooled
  figures do not depend on it.
- **Benson port: why it does not reproduce [3] (2026-12-21, `validation/benson_factors.py`).**
  Lubrano et al. report −9 ms (IQR 26), 2% missed, by speed −15 (81) / −7 (24) / −8 (18); the page
  gives +15 ms / IQR 34 / 80% coverage with both feet. Tested one factor at a time, with a Python
  copy of the port’s core and the page’s pairing (a diagnosis, not a score of the page):
  - *Percentile filter.* The authors removed reference values outside the 5th–95th percentile
    (the published references span 119–239 ms). Keeping only our estimates inside that range:
    +9 ms, IQR 21, 74% within 20 ms, 75% of the paired stances kept; by speed +5 / +12 / +8.
    Trimming our estimates or our errors to their own 5th–95th percentile: +15 ms, IQR 29. The
    filter explains the spread, not the sign.
  - *Sampling.* 800 Hz as recorded against 200 Hz and ±16 g: +11.0 against +11.0 ms (IQR 31 / 30).
    The consumer sensor’s rate costs nothing here (the method low-passes at 10 Hz).
  - *Axis.* With the sensor’s own fore-aft axis (the known mounting) +11 ms, IQR 30–31, 80–81%
    coverage, 63–64% within 20 ms; the page’s reconstructed axis gives +15 / 34 / 57%. The
    reconstruction costs about 4 ms of bias and 4 ms of IQR. The wrong horizontal axis or sign
    gives −25 to +38 ms with IQR 52–140, so the result is not an axis mistake.
  - *Peak spacing and height.* Published 0.25 s and no height against the shipped 0.20 s and
    1.5 g: +13.5 ms / IQR 40 / 59% against +11.0 / 31 / 64% (the published spacing fails at
    25 km/h: IQR 106).
  - *Code lineage: tested, and not the cause.* Lubrano et al. ran the code published with Benson
    et al. 2019; our port follows its adaptation in Kiernan et al.’s REID package. The original
    (Supplementary Files of Sensors 19:1483, read 2026-12-21) has the same event rules in
    `findeventsback.m` (10 Hz low-pass done beforehand, vertical peaks ≥ 0.25 s apart, touchdown at
    the ranked braking minimum of the fore-aft signal, toe-off at an earlier minimum or the jerk
    peak) and adds what REID and our port leave out: resampling to 200 Hz, 2 s windows sliding
    by 0.02 s whose candidate events are pooled, and a pruning pass (`evalconsecIC`,
    `evalconsecTO`: of two touchdowns closer than 0.25 s the one with the larger vertical signal
    is kept; of two toe-offs before the next touchdown, one is dropped by its delay after
    touchdown, 0.25 s and 0.5 s, or by the vertical signal).
  - *The original code, unchanged, on the published trials* (`validation/benson_original.py`,
    MATLAB R2026b, sensor’s own fore-aft axis, our pairing): **+19 ms, IQR 42 ms, 51% within
    20 ms**; by speed +14 (40) at 15 km/h and +21 (41) at 20 km/h. It returns nothing for 49 of
    135 trials, all those shorter than its 2 s window (every usable 25 km/h trial among them),
    and pairs 53% of the reference stances. With the window shrunk to the trial: +19 ms, IQR
    43, 72% of stances; by speed +14 (40) / +19 (37) / +27 (104). With the fore-aft sign
    reversed: +121 ms, so the sign is right. Kiernan et al. 2023 report for their adaptation
    +19.2 ms at initial contact and +26.6 ms at terminal contact against force plates.
  Conclusion: on the public files the published code reads contact about 19 ms long, our port
  11 ms long with the same axis and 15 ms with the page’s own axis. The port is not less
  faithful than the original; it is slightly closer to the photocells and works on short
  trials. The −9 ms (IQR 26, 2% missed) of [3] cannot be reproduced from the public data with
  the published code, whatever the sampling rate, axis, spacing or percentile filter. What we
  cannot test: the authors ran it on the untrimmed recordings (the 2 s windows need them; the
  public files are cut to the walkway, median 2.1 s), matched strides from video, and aligned
  the sensor their own way. Only they can say which of these gives −9; worth asking for the
  per-trial Benson estimates or a few untrimmed lower-back files. No change to the port is
  indicated: adding the sliding windows and pruning would move it away from the photocells and
  make it fail on recordings under 2 s. The paper may say that Benson’s method is implemented
  following its published code and reads contact 15 ms long (IQR 34) at consumer-sensor limits,
  against −9 ms (IQR 26) reported in [3] on the untrimmed recordings, and that the published
  code itself gives +19 ms on the public files.
- Linear formula fitted on all right-foot steps (re-paired with the corrected left references): contact = −7.2 ms + 0.299 × Original +
  0.207 × stride (the page keeps its coefficients); held out by speed: 15 km/h −19 ms / IQR 22 / 50%, 20 km/h +6 / 17 / 85%,
  25 km/h +10 / 25 / 59%. Cadence alone (no contact signal) gives IQR 30 ms (CV), the Original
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
4. For steps like the field run (stride ~694 ms, Original ~178 ms) the photocell said median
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

## Squat and Jump squat, force curve test, simulation only (2026-12-26)

Fixtures `sim-forcecurve-20`, `-60`, `-100` and `-160.txt`: one simulated athlete (1500 N maximum, time
constant 0.12 s), three pushes per weight. 160 kg exceeds the athlete's maximum.

| Measure | Result against the known answer |
|---|---|
| Time from the beep to lift-off | 2–7 ms late, inside the stated ± of the beep (17–21 ms) |
| Difference in lift-off from 20 kg | +3.6 ms at 60 kg, +2.4 ms at 100 kg |
| End of the push | 3–10 ms late |
| Time to peak | within 7 ms at 100 kg; undefined at 20 and 60 kg, whose simulated force has a flat top |
| Force at 300 and 500 ms | within 60 N in 14 of 15 readings during the push; the other lifted 2 ms before 300 ms and read “< 981 N” for 991 N |
| Peak force; peak velocity | within 1%; within 0.01 m/s |
| Weight that is never lifted | “< 1569 N” at every time |
| From lift: force 50 / 100 / 200 ms after the lift | 20 kg 356 / 357 / 356 N (true 356); 60 kg 894 / 1070 / 1069 N (true 899 / 1068 / 1068); 100 kg 1151 / 1268 / 1400 N (true 1158 / 1274 / 1402) |
| Smooth, bar on an 11.5 Hz spring, 40 kg jumps (`sim-forcecurve-ripple-jump-40.txt`; ripple ± 40% of the weight, far more than on the real bar) | ripple found at 11.2 Hz in all three; peak 774–778 N (push without the vibration 712 N; as measured 902–903 N); force 250 ms after the lift 632–663 N (as measured 818–826 N) |
| Smooth, faint 7 Hz ripple, 100 kg squats (`sim-forcecurve-ripple-100.txt`) | no clear ripple, only the 30 Hz cut: peak 1495–1497 N (push 1435 N) |
| Smooth, pushes without a ripple (`sim-forcecurve-20`, `-60`, `-100`, `-jump-60`) | no ripple found; only the 30 Hz cut, forces within 10 N of the measured ones |
| Smooth on real pushes (8 jumps, 28 kg guided bar, private) | ripple found in all, 10.2–11.0 Hz; peak 544–595 N against 568–646 N as measured (plateau 514–541 N); rise 10–90% 28 ms against 20 ms; ripple left on the plateau 14 N of 30 N. No reference force, so this shows what the filter does, not that the result is right |
| Jumps from pins, 60 kg (`sim-forcecurve-jump-60.txt`) | lift-off 4–8 ms late, end of the push 3–8 ms late, force at 300 and 500 ms within 50 N, peak force within 1%, peak velocity within 0.01 m/s |

The lift-off rule was chosen on this fixture, after a fixed level (0.02 g on a 25 Hz copy) had put
100 kg 12 ms late against 20 kg. It was then checked on six other simulated athletes
(`gen_forcecurve.py`; maxima 1100–2600 N, time constants 0.06–0.30 s): errors of the difference from
20 kg were −1.7 to +2.6 ms at 60 kg and −5.6 to +6.1 ms at 100 kg (five athletes; the sixth could not
lift 100 kg by 5 cm). The simulated bar is rigid: bending on the pins, rattling plates and pushes that
start before the beep are not covered.

## Field recordings (no reference; consistency only)

- Lower-back run `rec_20261114_122557`: 12 steps, 2.88 steps/s; Original 178 ms mean (SD 9);
  Linear formula 190 ms (SD 3); Benson 175–315 ms (unstable). No odd/even alternation.
- Ankle `rec_20261114_153626` (strides): contacts 230, 210, 220, 230, 290 ms; `…152904`
  (bounces): 250, 255, 315 ms.
- Squats (9 files, 3 lifters): 2 reps found in each, matching the count noted at recording. Peak bar speeds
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
`WTV_THMODE=auto python3 validation/page_eval.py lb trunk fall`, scored with score.py. No parameters were tuned on this data (30 ms and p95 were set beforehand), so these are test figures.

| Level | Median | IQR | Within 20 ms | 5–95% | n / trials |
|---|---|---|---|---|---|
| 0.5 g (default) | −12.1 ms | 40.7 | 46% | −45..+32 | 354; 130/135 |
| Flight p95 | −14.1 ms | 45.1 | 41% | −51..+33 | 356; 130/135 |
| Left foot, 0.5 g | −8.5 ms | 32.7 | 48% | | 240 |
| Left foot, Flight p95 | −10.2 ms | 40.7 | 40% | | 241 |

Between-trial IQR rose from 41.7 to 45.1; within-trial stayed about 7. The level does not fix the spread between runners, which is the main error. Kept as an option.

| Each flight (per-flight p95; touchdown uses the flight before, toe-off the flight after) | −10.7 ms | 44.6 | 41% | −49..+36 | 359; 130/135 |

Each flight: left foot −7.7 ms / IQR 36.0 / 44%. Between-trial IQR 44.8, within-trial 7.3. Kept as the "Each flight" button, not the default.
The "Linear formula" button was removed from the page to keep the interface uncluttered; `calibrated()` stays in src/ui/steps.js, reachable with AN.method = 'cal'.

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

The question was whether T could simply be a percentile of the filtered vertical acceleration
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

No reference instrument: consistency only. 39 distinct recordings (14 min) in the private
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

No reference instrument: consistency only, on private field recordings (lower back taped at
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
- Lifts (`real_recordings.py` results; squat sets from three athletes, snatch sets from one athlete): 11 barbell squat sets known to hold 2 reps: 2 found in
  all; mean velocity 0.57–0.82 m/s; two sets at 85 kg: set means 0.77 and 0.76 m/s. Four snatch
  sets, each a deadlift followed by two snatches: the page returned 3 lifts in each, the deadlift
  included (its peak 2.03–2.16 m/s; the snatch mode does not tell a deadlift from a snatch). Snatch
  peak velocity 2.67–2.71 m/s at 50 kg, 2.27–2.42 m/s at 60 kg (set means 2.37, 2.35, 2.31).
- Stream: 41 recordings (887 s): 31 at exactly 200 Hz, 10 at 182.6–198.8 Hz, 8 with gaps (28).
  Observed in use: reception degrades when the back of the phone is covered.


- **Benson port on the same sprints (2026-12-17):** 21–24 contacts of 220–277 ms because its
  0.25 s minimum peak spacing merges two sprint steps; not an axis problem (forced axes 0–165°
  give the same; the found axis is 90–100° on every run of subject 1). At 0.20 s spacing it finds
  every step with median contacts within 15 ms of the free-fall rule's but a 2–3× wider spread
  (details and numbers: `docs/algorithms.md` §4c). Since 2026-12-17 the shipped port uses 0.20 s
  (design decision); on the dataset this moved the Benson row above from 319 steps (79%),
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
straddles the slow-down). The mean was kept (design decision); the median would resist a
single mis-detected step better and would cost nothing.

## Speed along the body's forward direction, soft first steps (2026-12-18, `validation/sum_shape.py`)

No reference instrument: consistency checks only. Sprints of 2026-12-17 (lower back, End at rest)
and the two sled examples in `data/examples/`. “Old” is the committed sum (`window.__oldSum`).

| Recording | Fastest step, old | new | Distance, old | new | Speed left at the closing still moment (new) |
|---|---|---|---|---|---|
| set 1 (stops mid-run) | 6.39 m/s | 6.81 | 32 m | 35 m | – |
| set 2 | 8.17 | 7.51 | 47 | 44 | 1.3 m/s |
| set 4 (sled) | 7.81 | 7.91 | 53 | 55 | 2.8 m/s |
| set 5 (progressive, about 40 m, then slowdown) | 8.74 | 9.05 | 73 | 71 | 0.9 m/s |
| sled example, unloaded | 10.40 | 5.98 | 67 | 36 | |
| sled example, 10 kg | 8.77 | 7.06 | 62 | 46 | |

- What it repairs. Set 5, step lengths after the top: 2.4–2.5 m with the sum of 3b, 1.65 falling
  to 0.9 m now; the longest single value 2.79 m is gone (two-stride mean). In the Python
  prototype the forward speed left at the closing still moment, before any final correction and
  with the end gravity closed, was −0.2, 2.4 and −1.7 m/s (sets 5, 4, 2) along the body, against
  6 to 32 m/s in a fixed compass direction. The gyroscope's heading of the forward axis moved
  55, 25 and 25 degrees within those runs.
- Simulation (`sim-sprint.txt`, truth test): fastest step 6.89 m/s (true 7.77), 16 steps in 20 m
  (true 15), 4.04 s (true 3.70): unchanged by this step, because the simulated gyroscope has no
  heading error. So the heading part has **no test with a known answer**; only the test that no
  step after the fastest is longer than the longest before it.
- What is still wrong or unknown. The closing speeds of 1–3 m/s are the size of the error to
  expect in mid-run. Set 5 reads its fastest step at about 23 m and 8.6–9.0 m/s from 15 to 35 m,
  falling after about 35 m; the account from the session is a rise up to about 40 m and about
  10 m/s. Distance to the first irregular steps (where the slowdown begins) sums to 43 m, which
  agrees; the speed does not rise as described and is probably 1 m/s low late in the acceleration.
  Steps 7 and 8 of set 5 still read 2.3 m (intervals of 390 and 485 ms: bounding steps, or one
  soft step missed). The unloaded sled example now reads slower than the 10 kg one, which is
  implausible if both were full efforts by the same runner; neither has a reference.
- Soft first steps: steps added before the first counted one: set 5 six, set 4 two, set 2 two,
  set 1 two, `run_lower_back.txt` three (golden changed), `sim-sprint.txt` none (34 of 34 true).
  Contact accuracy on the 135 photocell trials is identical with and without it (median −8.6 ms,
  IQR 41.6, 42% within 20 ms, 134 of 135 paired), which shows only that it does no harm there:
  those trials are trimmed to steady running and have no start.
- Needed to settle it: one sprint with timing gates or 240 fps video over marked distances
  (10, 20, 30, 40 m), sensor on the lower back, standing still before and after.

## Why the simulated sprint reads 11% low, and a gyroscope calibration that failed (2026-12-19)

**The 11% is a uniform scale, and it is an artefact of the simulation.** Page speed per step
against the true mean speed over the same step, `sim-sprint.txt`: the ratio is 0.885 in steps
5–15 and 0.881 in steps 20–30 (fastest step 6.83 against 7.71 m/s), the same with and without
the along-body sum. The cause: the simulated trunk leans forward by 0.9 × atan(a / g), and the
simulated gyroscope has invented scale errors of +14% and −12%. A scale error turns a lean into
a tilt error proportional to the lean, so gravity leaks in proportion to the acceleration:
speed × (1 − 0.9 × 0.12) = 0.89. The error is gone when the trunk is upright again, so nothing
is left at the still moments and no closure can see it. A real gyroscope's scale error is 1–3%,
which would cost 1–3%, so **this number is not evidence about real runs** (an earlier note
used it as such; that was wrong). What does carry over: any tilt error that comes
and goes with the trunk lean is invisible to the still moments.

**Can the tilt be calibrated away as a fixed error of this sensor's gyroscope?** No.
`WT901BLE67`, 23 recordings, 50 stretches between two still moments (tilt of “up” at the second
one: median 1.3°, 90th percentile 6.4°, largest 18.2°). Models of the gyroscope error fitted on
22 files and tested on the one left out (each in turn), RMS tilt left, all stretches / the 9
stretches over 3°:

| Model | Parameters | All (3.72° before) | Over 3° (8.3° before) |
|---|---|---|---|
| offset | 3 | 3.84° | 8.2° |
| scale | 3 | 3.27° | 7.0° |
| offset + scale | 6 | 3.84° | 8.4° |
| + cross-axis | 12 | 4.73° | 10.0° |
| + sign asymmetry | 15 | 10.5° | 24.0° |
| + acceleration sensitivity | 21 | 5.94° | 11.5° |

None generalises; the sprint of 2026-12-17 (set 2) goes from 18° to 25° with the 12-parameter
model. The tilt is not a fixed linear error of the gyroscope. Do not re-propose without new
evidence (for example a turntable calibration).

**Where the real runs stand.** Step rate at top speed is measured well: 4.65 steps/s in set 5,
4.44 in set 2. The page's 9.0 and 7.5 m/s then mean steps of 1.94 and 1.67 m. 1.67 m is short
for a flat sprint of this runner, so set 2 is probably 15–20% low; there is no reference.

## Sprint speed from one trunk sensor: what is published, and one more course tried (2026-12-19)

Literature (abstracts from PubMed and Consensus unless noted; numbers as reported there):

- Gurchiek et al. 2018 (Sports Eng 21:389, doi:10.1007/s12283-018-0285-y): sacrum sensor, 40 m
  sprints, photocells. Drift removed by fitting v(t) = v0 (1 − e^(−t/τ)). Instantaneous speed
  mean absolute error 0.45 m/s (7.0%), peak 0.63 m/s (7.8%); limits of agreement widen from
  −0.59/+0.34 m/s (0–10 m) to −1.32/+1.59 m/s (30–40 m).
- Setuain et al. 2018 (doi:10.1111/sms.12946): lumbar sensor, 20 m, force plates; r = 0.88–0.94,
  with photocell split times used against drift.
- Apte et al. 2020 (doi:10.3389/fbioe.2020.00838, read in full): upper back, satellite positioning
  fused with the sensor, radar reference; 6–8% RMS, top speed −0.16 m/s (−1.20/+0.89).
- de Ruiter & van Dieën 2019 (doi:10.3390/sports7090202): exponential fitted to the 30 m and 60 m
  times, times the sensor's step durations: step length RMSE 8 cm.
- de Ruiter et al. 2016 (doi:10.1371/journal.pone.0163023): speed from contact time with a
  personal calibration, 2.5% median error, endurance speeds and foot sensors only.
- Lin 2023, de Ruiter 2022: pelvis orientation from a sensor is poor at sprint speed, in line
  with the 10–25° found here.

No published method gives sprint speed from one trunk sensor alone to better than about
0.5 m/s; every better result adds a time at a mark, a distance, a speed model, satellite
positioning or a foot sensor. The trunk has no moment of known velocity inside the run.

Tried here on 2026-12-19, not adopted:

- **Length of the stride-averaged force vector** (it equals sqrt(g² + a²) whatever the
  orientation error): per stride it scatters between 0.70 and 1.37 g on the real sprints and
  0.98–1.09 g on the simulation, because peaks do not mark exact periods. Useless per stride.
- **Time course of the tilt read from the sideways leak of gravity** (no true sideways
  acceleration on a straight, direction of travel from the body axis). Simulation: RMS speed
  error 0.60 → 0.51 m/s. Set 5: the tilt appears within about a second, 5–6 s into the run
  (where the steps turn irregular), and the speed then rises to 11.1 m/s at 48 m, as
  reported from the session. But set 2 stays at 6.9 m/s, and set 4 and the unloaded sled example
  break (sideways part of the final tilt too small: 15% and 52% of samples usable; speeds of
  5.9 and 3.5 m/s). Fits one recording; not shipped.

## Distance to the stop (2026-12-19, regression case `sprint`)

Simulation `sim-sprint.txt`, true distance still to still 42.17 m (the sensor alone sums 37.3 m):

| | Without | With 42.17 m | True |
|---|---|---|---|
| Fastest step | 6.83 m/s | 7.94 | 7.71 |
| Time to 20 m | 4.04 s | 3.71 | 3.70 |
| RMS speed error over the run (Python prototype) | 0.60 m/s | 0.15 | |

Prototype, same file, other ways to meet the distance (RMS / worst error, m/s): multiply by
D / sum 0.02 / 0.05; parabola in time 0.12 / 0.24; parabola in rotation energy (shipped)
0.15 / 0.27. With the distance wrong by ∓1.2 m: scale 0.14, parabola in energy 0.15 and 0.27.
The scale wins here because this simulation's error is a pure scale by construction (see the
section on the 11%), so that result says nothing about real runs. The parabola was chosen
because on real runs the first metres are the reliable part (Gurchiek 2018: limits of agreement
three times wider at 30–40 m than at 0–10 m) and a scale changes them most. The tolerances of
the three truth tests (±0.15 m, ±0.35 m/s, ±0.15 s) were set after seeing these results.

Set 5 of 2026-12-17, distance to the stop reported as about 80 m (sensor alone:
70.7 m, fastest step 9.05 m/s):

| Distance typed | Fastest step | After | Longest step (two-stride mean) | Mean step |
|---|---|---|---|---|
| 78 m | 9.87 m/s | 29 m | 2.41 m | 1.74 m |
| 80 m | 10.13 | 29 m | 2.43 | 1.79 |
| 82 m | 10.40 | 29 m | 2.45 | 1.83 |

So ±2 m on the distance is ±0.27 m/s on the top speed. 10.1 m/s agrees with the
estimate made at the session of about 10 m/s, which is a consistency check with one recording, not a validation.
Open: the fastest step comes at about 29 m (steps 14–18 are level at 9.8–10.1 m/s, to about
40 m), and steps 7–8 read 2.4 m. Still needed: a time at a marked distance.

## The 2.3–2.6 m steps at the start of set 5 (2026-12-20)

Raw signal, 4.8–5.9 s: landings of 5.5 g at 4.82 s, 6.0 g at 5.21 s, 5.2 g at 5.47 s, 7.6 g at
5.70 s, 8.1 g at 5.90 s; threshold 6.15 g. The first step over the threshold was the one at
5.70 s. Searching backwards for the soft first steps, the page took the highest peak within
0.6 s, the one at 5.21 s, and jumped over 5.47 s. That one gap of 485 ms among steps of about
240 ms was read as one step: 6.7 m/s × 0.485 s = 3.2 m, which the two-stride mean spread over
four steps as 2.3 m (2.6 m with the 80 m scale). No free-fall phase exists in those steps (one
stretch under 0.5 g in the first 4 s), so the contact rule could not help.

After the recheck of the gaps: 46 steps (45 before), intervals 335 390 295 225 390 255 230 200
…; step lengths with 80 m rise from 1.36 to 2.19 m at top speed without a hump (longest 2.19 m;
without the distance 1.94 m). Sets 1, 2, 4, the running example and the simulation (34 of 34)
are unchanged; no golden value moved. Tuned on this one recording: a first version with the
ordinary factor of 1.6 also split a 390 ms step into 260 + 130 ms, hence 1.8 and the rule that a
new step leaves 0.6 of the median on either side. Not checked against video.

Still open in set 5: two single steps of 390 ms (steps 2 and 5), which the two-stride mean
smooths but which may each be a long bounding step or a missed landing; and the irregular
intervals 220, 145, 265, 315, 190 ms where the slowdown begins.

## Form of the correction: scale, not parabola (2026-12-20)

Speed per step against the true mean speed of the same step, `sim-sprint.txt` (33 steps):

| Typed | Correction | RMS error | Worst step | Fastest step (true 7.71) |
|---|---|---|---|---|
| nothing | – | 0.65 m/s | −0.89 | 6.83 |
| stop 42.17 m | parabola (version of 2026-12-19) | 0.17 | +0.26 | 7.94 |
| stop 42.17 m | scale | 0.011 | +0.02 | 7.72 |
| 20 m in 3.70 s | scale | 0.020 | −0.03 | 7.69 |
| both | scale + early/late term | 0.018 | +0.04 | 7.74 |
| stop 41 m (1.2 m short) | scale | 0.16 | −0.21 | 7.51 |
| 20 m in 3.80 s (0.1 s slow) | scale | 0.22 | −0.30 | 7.41 |
| both, mark 0.1 s slow | scale + early/late term | 0.24 | +0.37 | 7.90 |
| both, stop 1.2 m short | scale + early/late term | 0.21 | −0.40 | 7.43 |

The 0.2 m/s left on the simulation was the parabola's shape, nothing else. The scale is
exact here because the simulated error is a scale; on real runs the form is still untested, and
the rows with wrong inputs show what a measuring error costs: 1.2 m or 0.1 s is 0.2–0.3 m/s, and
with two measurements an error in one is not averaged out, it is fitted (0.4 m/s at worst).
The sections of 2026-12-19 and the first table below give the parabola's numbers and are kept as
the record of that version. Set 5 with the scale: 78 / 80 / 82 m give a fastest step of 9.97 /
10.23 / 10.49 m/s, after 26 m; the early steps 7–8 are scaled up with the rest and read 2.6 m.

## Time at a mark (2026-12-20, regression case `sprint`)

Simulation, truth: 20 m in 3.70 s from the first movement; 42.17 m to the stop; fastest step 7.71 m/s.

| Typed | 20 m time | Fastest step | Distance to the stop |
|---|---|---|---|
| nothing | 4.04 s | 6.83 m/s | 37.3 m |
| 20 m in 3.70 s | 3.71 | 7.94 | 42.18 |
| 42.17 m | 3.71 | 7.94 | 42.17 |
| both | 3.71 | 7.94 | 42.17 |

(Parabola version; with the scale the fastest step is 7.69–7.74, see the section above.)

The mark alone predicts the stop distance to 1 cm, and the stop distance alone the 20 m time to
0.01 s. That is because this simulation's error is one scale factor (see above): any single
measurement fixes it. It shows the arithmetic is right, not how well one measurement predicts
the other on a real run. No real recording with a measured time exists yet. Tolerances were set
after seeing the results.

## Tilt closure and trial length (Dec 2026, `validation/tilt_closure.py`, regression case `sprint`)

**Diagnosis on the five sprints of 2026-12-17** (lower back, `data/private/sprint_20261217_set*.txt`),
with an independent Python re-implementation of the sum that reproduces the page (set 2: peak
11.59 against 11.57 m/s, 62.1 against 61.9 m):

| Set | Still before / after the run | “Up” off at the end | Horizontal speed at the end, before correction (true ≈ 0) | Page before: peak, distance |
|---|---|---|---|---|
| 1 | yes / no (recording stops while slowing) | 13° | 3.1 m/s | 7.4 m/s, 31 m |
| 2 | yes / yes | 11° | 16.1 m/s | 11.6 m/s, 62 m |
| 3 | no / no (starts mid-run) | – | – | 9.0 m/s, 41 m (not anchored at all) |
| 4 (sled) | yes / nearly (End at rest on) | 9° | 8.7 m/s | 11.2 m/s, 67 m |
| 5 | yes / nearly (End at rest on) | 16° | 31.9 m/s | 15.2 m/s, 126 m |

Sample rate 198.6–198.8 Hz in all five (no lost packets); gyroscope peak 1668 °/s, acceleration
peak 15.0 g (no clipping). With the gyroscope alone the tilt at the end is 12–26°.

**Known truth** (`tests/fixtures/sim-sprint.txt`: peak 7.77 m/s, 42.17 m, 34 steps, 20 m reached
3.70 s after the first movement with 15 landings; gyroscope error invented to give 8.75° of tilt
at the end, not built the way the correction assumes):

| | Peak speed | Distance | Steps within 20 m | Time to 20 m |
|---|---|---|---|---|
| true | 7.77 m/s | 42.2 m | 15 | 3.70 s |
| closure off | 4.79 (−38%) | 24.9 (−41%) | 21 | 5.26 s |
| closure on | 6.77 (−13%) | 36.7 (−13%) | 16 | 4.02 s |

One simulation, one error model: this shows the step does what it is meant to, not how large the
error is on a real sprint.

**Real recordings, no reference** (page, Steps / Lower back; “check” = `VEL.info.resid`):

| Recording | Tilt found | Check off → on (m/s) | Peak off → on (m/s) | Distance off → on (m) |
|---|---|---|---|---|
| sprint set 2 | 10.2° | 16.0 → 6.1 | 11.6 → 9.3 | 62 → 47 |
| sprint set 4, sled, End at rest | 7.2° | 8.9 → 0.7 | 11.2 → 9.2 | 67 → 53 |
| sprint set 5, End at rest | 15.2° | 32.2 → 12.3 | 15.2 → 9.8 | 126 → 73 |
| WitMotion_2026-11-16_18-14-27 | 18.5° | 9.3 → 8.9 | 6.4 → 5.3 | 6 → 20 |
| run_lower_back (example) | 4.5° | 3.0 → 2.3 | 18.3 → 14.0 | 69 → 50 |
| rec_20261114_122557 | 8.0° | 1.1 → 1.4 | 3.8 → 4.6 | 15 → 20 |
| Triplo-buono | 4.1° | 1.2 → 2.5 | 8.7 → 10.1 | 11 → 16 |
| sled sprint 10 kg (example) | 3.9° | 0.6 → 1.0 | 7.5 → 7.8 | 27 → 34 |

Over the 16 recordings that have a check the median is 0.63 m/s without and 0.76 m/s with the
closure (lower with it in 10): it removes most of the error where the error was large (the
three sprints) and changes little, in either direction, where it was already under about 1 m/s.
The check understates the error without the closure: there “up” is the average over the still
moments before and after the run, so the tilt error changes sign half-way and its effect on the
speed partly cancels at the end while staying in the middle (in the simulation: check 1.6 m/s,
peak 3.0 m/s low).

The estimate made at the session for these runs (2026-12-17): set 5 “around 10 m/s”, set 4 (sled) lower.
Page now: 9.8 m/s instantaneous peak and 8.7 m/s for the fastest step in set 5; 9.2 and 7.8 m/s
in set 4. The running speed is the second of each pair (see “Which number is the running speed”
below): about 13% under the runner’s estimate, which is not a measurement either. `run_lower_back` (easy run, 9 dropouts)
still reads 14 m/s, which is wrong: dropouts break the sum.

Without a still moment after the run nothing is corrected: set 5 without “End at rest” reads
32.8 m/s and 179 m (flagged by the page as drift), set 1 has no usable end.

**Trial length on the real sprints** (no reference; step threshold automatic): 20 m gives 15, 13,
14 steps in sets 1, 2, 4 and 30 m gives 21, 17, 22; the contact rule sees 14 and 20 landings in
set 2, so the threshold misses one to three soft steps. Mean contact over a 20 m trial against the
whole recording: 127 / 135, 121 / 130, 132 / 141 ms.

**Time to the distance** (from the first movement; no reference on the real runs; values with
the sum of 2026-12-18, section “Where the speed error enters”). Simulation: 4.04 s to 20 m
against a true 3.70 s (+0.3 s, because the summed distance is 12% short).

| Set | 10 m | 20 m | 30 m |
|---|---|---|---|
| 1 (no still moment after the run) | 2.27 s | 3.74 s | 5.12 s |
| 2 | 2.08 s | 3.39 s | 4.66 s |
| 3 | not available (no still moment before the run) | | |
| 4 (sled, End at rest) | 2.02 s | 3.28 s | 4.45 s |
| 5 (End at rest) | no counted step within 10 m | 3.40 s | 4.50 s |

Session notes (2026-12-18): set 5 was a progressive acceleration, so a slower time to 20 m than
set 4 (sled, full start) is expected; the 20 → 30 m splits (1.10 s in set 5 against 1.27 and
1.17 s) put set 5 ahead at speed, as the runner describes. The order of the sets is therefore plausible;
the size of the times is still unverified (a few tenths of a second, from the simulation).

**Which number is the running speed** (2026-12-18). Three different speeds had been shown for
set 5: 11.20 m/s (mean speed per step in the summary stored with the set, written before the tilt
closure), 9.79 m/s (“peak horizontal”: the highest instantaneous speed of the sensor) and
8.74 m/s (fastest step: the mean over one step). Within the fastest step the sensor’s horizontal
speed runs from 7.76 to 9.79 m/s (set 2: 7.23–9.29; set 4: 6.79–9.05), a swing of ±1 m/s that a
body’s centre of mass does not have (a few tenths of a m/s in sprinting): it is the sensor moving
with the pelvis and the tilt error within the step. The peak of the speed averaged over a stride
is 8.60, 8.15 and 7.80 m/s in sets 5, 2 and 4, the same as the fastest step. So the running speed
the page can state is the speed per step: **8.7 m/s** top speed in set 5, against the
estimated “around 10 m/s”, about 13% low, the same shortfall as on the simulation. The earlier
sentence here that 9.8 m/s agreed with the runner’s estimate compared the wrong number. The page now says
“top speed” for the fastest step and marks the instantaneous peak as not a running speed.

**Where the speed error enters, and the new sum** (2026-12-18, `validation/sum_shape.py`;
prototype in Python on the raw rows, then the page). Session notes: set 5 is a progressive
acceleration over about 40 m and then a slowdown, about 10 m/s; the page had its top speed at
step 8 (12 m) and falling from there.

- Raw rows: arrival time minus sample number / 200 Hz rises evenly by 7.2 ms per second in all
  five files, with no step, so no sample was lost and the true rate is 198.6 Hz. Largest value on
  one axis: 11.2 g and 1668 °/s. A constant gyroscope rate error fitted on two sets leaves the
  third at 7–21° (held out), so it is not an offset.
- Summing from the start anchor alone with the gyroscope alone, set 5 reads 0.8, 5.0, 6.4, 7.7,
  9.5 m/s at 1–5 s into the run, then drifts: forward −3 m/s and sideways −38 m/s at the end.
  The sideways speed, true value about zero, shows “up” at 1–3° off until 4 s, 6° at 5 s, 12° at
  6 s, 16° at 7 s, 24° at 8 s and 21–29° from there on (set 2: about 0° until 3 s, 12–13° from
  4 s on). The gravity read at the end agrees (22.6° about the forward axis in set 5).
- Which measure of effort follows that course (R² of the sideways-tilt course on the cumulative
  measure, mean of sets 5, 2, 4): time 0.42; Σ|ω|² 0.51; Σ|ω|⁴ 0.51; rotation over 600 °/s 0.52;
  Σ|a|² 0.51; Σ|a|⁴ 0.53; rotation jerk 0.49. Any effort measure beats time, none beats another;
  Σ|ω|² (already used by the tilt closure) was kept.
- Forward speed, stride-averaged top and where (prototype, End at rest):

| | set 5 | set 4 (sled) | set 2 (true still end) | unloaded sled sprint |
|---|---|---|---|---|
| straight-line removal, no end gravity | 11.7 m/s at 58 m | 10.7 at 29 m | 10.7 at 27 m | 5.9 at 21 m |
| straight-line removal, end gravity (≈ old page) | 7.5 at 38 m | 7.7 at 22 m | 7.7 at 20 m | 10.5 at 34 m |
| shaped removal, no end gravity | 9.6 at 48 m | 8.4 at 24 m | 7.8 at 17 m | 6.8 at 24 m |
| shaped removal, end gravity (new page) | 9.7 at 48 m | 8.5 at 24 m | 7.8 at 21 m | 6.7 at 22 m |

  With the straight line the answer depends on whether the end gravity is used (up to 4.6 m/s
  apart); with the shaped removal the two agree within 0.1 m/s. In set 2, whose end is truly
  still, the end gravity alone (no speed information) brings the forward speed at the end from
  −11.2 to +0.5 m/s with the Σ|ω|² course and to −1.9 with a straight line.
- Page, fastest step and the distance before it, old → new: set 5 8.74 m/s at 12 m → 9.66 at
  35 m; set 4 7.81 at 17 m → 8.72 at 29 m; set 2 8.17 at 14 m → 8.09 at 19 m; set 1 (stops
  mid-run, not anchored) 6.39 → 7.48; 10 kg sled sprint 8.77 → 8.15; unloaded sled sprint
  10.40 → 6.92; `sim-sprint.txt` 6.70 → 6.83 (true peak 7.77: peak 6.77 → 6.89, distance
  36.7 → 37.3 of 42.2 m, time to 20 m 4.02 → 4.04 s of 3.70).
- Sideways speed on the page (largest half-second mean, Forward/Side fitted per sum): lower with
  the new sum in 7 of 10 recordings, by 0.1–0.3 m/s; it does not separate the two page versions,
  because the old page already used the end gravity.

What this supports: the shape of set 5 now matches the session notes (rising to
9.66 m/s at 35 m, then falling; the sled run lower), and the result no longer hangs on a
quarter-second reading of gravity at a walking end. What it does not: there is still no measured
speed. The simulation, whose error is of another kind (a gyroscope scale error that follows the
trunk’s lean), gains only 0.1 m/s and stays 11% low. The unloaded sled sprint now reads slower
(6.9 m/s) than the 10 kg one (8.2 m/s), against 10.4 and 8.8 before; neither pair is checked, and
the old 10.4 m/s came from the end-gravity reading that the first row of the table contradicts.
In the slowdown of set 5 the step length reads 2.4–2.5 m, longer than at top speed (2.0 m);
that may be floating strides or speed read too high there. Expect ±1 m/s until a run over cones
is recorded.

**Alternating step lengths** (2026-12-18; set 5 read 1.40 / 2.17 m on successive steps). A step is
timed at its highest peak of total acceleration. In set 5 that peak comes about 22 ms after
touchdown on one foot and about 80 ms on the other (impact on one side, push on the other), so
the intervals alternate 180 / 255 ms and length = speed × interval alternated with them; the
speed per step did not (8.3, 8.2, 8.7, 8.2, 8.5 m/s). Timing the step at the touchdown of the
contact rule instead was tested on the photocell dataset (`validation/step_timing.py`, 120 of 135
lower-back trials with four or more consecutive paired steps, Original rule): alternation of
successive intervals, median per trial, 25.0 ms (IQR 36.9) with the peak and 30.2 ms (IQR 47.1)
with touchdown, lower with touchdown in 50 of 120; stride time against the photocell stride of
the right foot −2.0 ms (IQR 20.5) and −2.5 ms (IQR 25.1), 457 strides. Touchdown is not better,
so the timing was not changed. The dataset has no left-to-right reference, so how much of the
alternation is real is unknown; constant-speed running makes tens of ms unlikely. The length of a
step is now half the distance over the stride (set 5: 1.85, 1.88, 1.85, 1.80 m where it read
1.48, 2.27, 1.44, 2.17), which hides a real difference between the legs. A missed step still
doubles a length (2.89 m in set 5, at a 470 ms interval).

**To validate**: a sprint over a measured distance (cones at 10, 20, 30 m), standing still for
1–2 s before the start and again before Stop, with a stopwatch or 240 fps video for the time at
each cone, and the true trial length of the five sets above.

## Learned models and unexplored cues (2026-12-18, `validation/learned_models.py`)

Question: can more cues from the signal, a learned model, a personal offset or step regularities
improve contact time (and through it speed) beyond the current rules? Everything below is
cross-validated **leaving one runner out** (10 folds; runners from the mounting signature, whose
order is the same at the three speeds), right foot only (375 lower-back steps, 304 ankle steps).
Nothing was tuned and then tested on the same runner.

**Lower back, cues.** 20 per-step cues from the page's own vertical acceleration and from the
degraded three axes and gyroscope: width of the acceleration peak at 30/50/70% of its height,
peak height, time to peak, a spring-mass (half-sine impulse) contact, the area under the step,
fore-aft braking/propulsion peaks and their times, jerk, sideways and rotation ranges, the flight
level, and trial medians. **Within a trial no cue follows the photocell contact**: correlation of
step-to-step deviations −0.08 to +0.15 (the Original rule +0.12). Between trials the step time
explains most (pooled r 0.74). Each cue added to the stride time, linear: IQR 26.0–32.1 ms, none
better than the Original rule plus stride (24.1 ms, 73% within 20 ms; the Linear formula form).

| Leave one runner out | Median | IQR | Within 20 ms |
|---|---|---|---|
| Original rule, no fit | −8.6 | 41.6 | 42% |
| Stride time only | +0.6 | 30.7 | 65% |
| Original + stride (Linear formula form) | −0.9 | 24.1 | 73% |
| Ridge regression, 20 cues | −0.5 | 24.4 | 75% |
| Gradient boosting, 20 cues | −1.5 | 23.0 | 74% |
| Same boosting, random folds (runners leak) | −0.6 | 14.9 | 90% |

The last row is not a result: with the runner in both training and test the model learns the
runner's offset. It shows how much a learned model looks better without subject-wise validation.

**Personal offset** (Linear formula + the median error of one other trial of the same runner,
photocell reference): at the **same speed** IQR 17.0 ms, 86% within 20 ms; at **another speed**
IQR 35.1 ms, 56% (worse than none): the runner's offset changes with speed, so a calibration holds
only near the speed it was made at. Offset from a run with the sensor at the ankle and a run at the
lower back at the same speed (no photocells): IQR 23.6 ms, 74%, no gain, because two separate runs
add their run-to-run variation.

**Ankle.** Error between trials IQR 10.0 ms, within trials 4.0 ms, below the 5 ms sample interval:
the rule is near the limit set by the rate and the reference. Rule + stride, linear, leave one
runner out: IQR 17.6 ms (worse than the rule alone, 13.0).

**Speed from step timing** (dataset speeds are the targets 15/20/25 km/h, not measured; per trial).
Contact length (speed × photocell contact) is not constant within a runner: 0.76–0.98 m at
15 km/h, 0.93–1.16 m at 25 km/h. Leave one runner out, speed from photocell step frequency: RMSE
0.80 m/s (15%); from 1/contact 0.75; both 0.77; from the sensor's step frequency and Linear
formula contact 0.84, with peak acceleration 0.79. With one trial of known speed per runner,
keeping contact length constant: 1.19 m/s (photocell contact), 1.24 (sensor); keeping stride length
constant: 1.13. Step timing alone cannot give sprint speed to better than about 15% even with
perfect timing.

**Published learned models** (checked 2026-12-18; abstracts or full text as marked in the session
notes):
- Friedl et al. 2026 (Sensors 26:342): 1D-CNN on two shank IMUs, 12 sprinters, first 15 m. Contact bias +0.9 ± 7.0 ms against 250 fps video, but tested on only 2 unseen athletes. Code without weights or licence.
- Bogaert et al. 2024 (Front Bioeng Biotechnol): Lasso on pelvis-IMU features plus anthropometrics, 43 runners on a force treadmill at 2.2–3.3 m/s, 7 held-out runners. RMSE 10.1 ms. No code, data restricted.
- Bach et al. 2022: event error 22 ms with a random split, 64 ms leave-one-trial-out.
- None is available with weights for our placement, rate and range, and none was tested on sprint speeds at the lower back.

**Conclusion.**
- A learned model trained on this dataset is not productive. The lower-back error is a per-runner offset, ten runners give about ten examples of it, and the models do not beat the two-term formula.
- The ankle has no margin left at 200 Hz.
- The productive routes are:
  1. A personal offset measured against photocells or 240 fps video at the speed of use (expected IQR about 17 ms).
  2. A per-step model of the Bogaert type (pelvis-IMU features plus leg length and body mass, plain linear, easy in ES5), trained on a large public sacrum dataset (Bath, Carter et al. 2024, doi:10.15125/BATH-01341, 50 runners on a force treadmill, CC BY 4.0) degraded to 200 Hz and ±16 g, and tested externally on this dataset with the figures above as the bar to beat. Sprint speeds would stay untested.
- Speed does not follow from step timing. It needs the outside measurements already in the page (distance to the stop, time at a mark).

## Gyroscope drift: is its linear part removable? (2026-12-18)

Why it matters: one degree of tilt in “up” leaks 0.17 m/s² of gravity into the horizontal sum,
about 1 m/s every 6 s. Without any correction, the tilt found at the next still moment after a
stretch of motion (gyroscope-only orientation from the previous still moment, one gyroscope
offset per recording as in the page) was median 3.6°, 90th percentile 11.8°, largest 27.7° (16
stretches of 1–12 s in 10 distinct recordings of the WT901BLE67 with fully quiet still blocks at
both ends; with all still blocks, 44 stretches: median 3.3°, largest 36.1°).

The page already removes the two linear parts:
1. **A constant offset.** It is measured over fully quiet still blocks and subtracted. A constant
   offset is what makes the tilt grow linearly in time.
2. **The tilt closure.** It removes the tilt found at each still moment, spread back to the
   previous one in proportion to rotation energy (algorithms §3a).

Tried on top of these (scratch analysis, numbers only):
- **An offset that changes linearly in time,** measured at the still moments at both ends of each
  stretch. It is worse: end tilt median 9.1° (12.5° with the offset re-measured at the start of
  each stretch) against 3.6° with one offset per recording. Between two still moments the measured
  offset changes by a median 4.4 °/s, far more than a gyroscope's own offset drifts: even quiet
  standing includes slow body rotation of a few °/s, which cannot be told apart from the offset.
- **Spreading the closure linearly in time instead of by rotation energy.**
  - Held-out middle still moments (12 cases with three still moments in a row): tilt error after
    interpolation 1.8° (time) and 1.9° (energy) mean, 0.8° and 1.6° median; no difference that
    these data can resolve.
  - On the page (temporary debug switch, removed): the speed left at the closing still moment,
    whose truth is 0 and which the closure does not use, was lower with energy in 4 of 5 cases
    (set 2 1.30 against 3.89 m/s, set 5 0.85 against 3.65, run example 2.56 against 7.43,
    simulated sprint 0.02 against 0.39; set 4 2.76 against 0.82).
  - On the simulated sprint with known speed (true end 42.2 m), the distance was 37.3 m with
    energy and 35.5 m with time.
  - The energy shape is kept.

What the shape alone does to a real run: set 5’s peak speed is 10.15 m/s with the energy shape
and 11.41 m/s with the time shape, distance 70.8 against 76.9 m, from the same end correction.
This is the size of the uncertainty that the still moments cannot remove. What is left is not
linear in time or energy:
- tilt errors that come and go with the trunk’s lean (a scale error of the gyroscope turns the
  lean into a tilt error, invisible at still moments, see “Why the simulated sprint reads 11%
  low”);
- errors that no fixed model of this gyroscope explains (the calibration test above).

The outside measurements (distance to the stop, time at a mark) are the way to constrain it. A
direct test of the gyroscope’s scale error per axis would be to turn the sensor through a known
number of full turns on a flat surface and compare with the integrated angle. If the scale error
is several percent, a per-axis scale factor would be worth trying on the sprints.

## Gurchiek et al. 2018 sprint-speed algorithm, re-implemented (2026-12-18, `validation/gurchiek2018.py`)

Gurchiek et al. 2018 (Sports Eng 21:389–399) estimate sprint speed from one sacrum sensor in
three steps:
1. orientation from a Kalman filter;
2. a linear detrend of the heading, which is taken to be zero-mean over a straight sprint;
3. a correction of the summed speed, step by step, towards the curve v = vm(1 − e^(−t/τ)), fitted
   to the stretch from the start to the contact whose fit error is smallest.

Their validation: 28 subjects, 74 maximal 40 m sprints from a four-point start, photocells at 10,
15, 20, 30 and 40 m. Mean absolute error was 0.45 m/s (7.0%) for instantaneous speed and 0.63 m/s
(7.8%) for peak speed. The authors limit it to maximal, straight 40 m sprints. Their sensor was a
YEI 3-Space at 450 Hz, ±24 g.

What could not be reproduced as published:
- The Kalman filter is described only in an online appendix that is not in the article. The
  re-implementation uses gyroscope integration from the 1-s still interval, with the
  accelerometer used, optionally, only when the total reading is within 0.1 g of 1 g.
- The magnetometer sets only the initial heading against the track. The field
  recordings have none (6-axis mode), so the track direction is taken as the mean heading, which
  the detrend imposes anyway. The forward axis is taken as the direction of the horizontal speed
  summed over the first second.
- Foot contacts come from the page’s lower-back rule (the paper uses Wixted 2010).
- The bounds on vm and τ are the paper’s own photocell means ± 3 SD (4.97–11.75 m/s,
  0.49–1.51 s), because the values derived from its references are not given.

Results on the field sprints of 2026-12-17 (no reference; the page’s values are shown for
comparison only):

| Recording | Raw peak before step 3 | Model fitted up to | Peak after step 3 | Time at 40 m | Page peak / distance |
|---|---|---|---|---|---|
| set 5 (flat, about 80 m) | 14.8 m/s | contact 3 | 8.44 m/s | 6.93 s | 10.15 m/s / 70.8 m |
| set 5, accelerometer update KP 2 | 11.8 | contact 3 | 6.32 | 9.27 | |
| set 5, with the page’s tilt closure | 15.6 | contact 3 | 8.57 | 6.85 | |
| set 3 | 16.0 | contact 5 | 9.55 | 5.95 | 8.96 / 40.7 |
| set 4 (sled) | 41.3 | contact 7 | 21.8 | 8.29 | 7.91 (step) / 54.7 |

Why it fails here:
- **Step 1 is not good enough with this gyroscope.** The summed speed climbs almost linearly, to
  15 m/s by 40 m on set 5, because the tilt of “up” drifts and lets gravity leak in. That makes
  the speed–time curve a ramp the model cannot fit: τ sits on its upper bound for every subset.
- **The best fit then comes from the earliest subset** (contacts 1–3, the first 1.4 s on set 5).
  Its extrapolated vm (7.1 m/s) pulls every later step down. Set 5’s 40 m time of 6.9 s is
  implausible for a runner whose step rate at top speed is 4.65 steps/s.
- **The result depends strongly on the accelerometer gain.** Peak speed ranged from 6.3 to 8.4 m/s
  across gains, and some settings diverged, with peaks above 25 m/s after the last correction.
  Nothing in the paper fixes this gain.
- **The algorithm does not apply to several of the trials:**
  - the model has no slowdown, and corrections stop at 40 m;
  - set 4 is a sled run, outside the model’s assumptions.

Verdict:
- The algorithm is not adopted.
- A re-implementation on another sensor, with a substituted orientation filter, cannot borrow the
  paper’s validation. Citing it would not validate the page’s speeds.
- It shows the same thing as the drift study above: with a consumer gyroscope, the
  first-orientation estimate is the limit. A constraint from a speed–time model does not remove
  a tilt error of 10–25°.

**Correction (2026-12-18): sets 1–4 of 2026-12-17 were all sled-resisted** (15, 5, 2
and 2 kg); set 5 was a progressive acceleration followed by a slowdown. Earlier notes in this
file call sets 1–3 sprints and only set 4 a sled run. The speed notes above should be read with
that in mind: a heavier sled explains slower runs, and it does not change the drift results.
With the current page (steps 7–18), the median step time was 253 ms at 15 kg against 220–225 ms
at 5 and 2 kg. Median contact time was 134–146 ms, less than the detectable change, with no
order by load.

## Change between two trials of one runner, corrected left references (2026-12-21, `change_between_trials.py`)

Mean contact per trial, software change minus photocell change, 95th percentile of the absolute
difference (the figures the paper quotes):

| | Same runner, same speed | signed median / IQR | Different runners |
|---|---|---|---|
| Lower back, both feet | 23.8 ms (CI 22–28; 295 pairs of trials with 2–8 stances) | +0.6 / 16.7 ms | 62.9 ms |
| Lower back, right foot | 39.5 ms (CI 35–47) | +0.2 / 21.3 ms | 64.4 ms |
| Ankle, right foot | 21.3 ms (CI 19–27; 301 pairs) | +1.5 / 11.2 ms | 35.7 ms |

By speed (median per trial, both feet): 23 / 15 / 37 ms at 15 / 20 / 25 km/h. These pairs are not
a cross-validated prediction but a direct measurement; the runner blocks come from the sensor’s
tilt and magnetic vector, not from labels. Earlier sections of this file that quote 26 ms for the
same-runner change with both feet were computed with the defective left references.

## Two steps of 554 ms at the start of set 5: one stretch given to two steps (2026-12-21, `validation/field_sprints_20261217.py`)

Set 5 of 2026-12-17 (lower back, contact rule Original, End at rest on) showed a contact of
554 ms for step 1 and again for step 2.

- Cause. Not the filling of the soft first steps (`detectSteps`), which only adds landings. The
  contact rule (`findContacts`) returns the stretches between two flights. Between the landings
  at 3.54 s and 3.88 s the 10 Hz vertical acceleration does not go under 0.61 g (level 0.26 g;
  raw minimum 0.50 g), so the rule has one stretch from 3.442 s to 3.996 s with both landings in
  it. The table (`stepRows` in `src/ui/analysis.js`) gave each step the first stretch its peak
  lies in, with nothing to stop two steps from taking the same one: 554 ms twice. Its start, at
  3.442 s, is not a touchdown either: the trace is at 0.2–0.4 g just before the first push.
  From step 2 on every step is followed by 75–100 ms of the 10 Hz trace under the level, so the stretches of steps
  3 to 6 (236, 251, 201, 170 ms) are single contacts by the rule. The note of 2026-12-20 that
  no free-fall phase exists in the first steps holds for steps 1 and 2 only.
- Fix. A stretch that holds two or more counted steps gives a contact time to none of them
  (“–” in the table, no bar under the trace, named in a note and in the share summary, left out
  of the mean contact and of the set of the day). The flight after the stretch stays with the
  last of its steps only; before, it was shown for each of them. `findContacts`, `detectSteps`,
  step count, step time, speed and length are untouched.
- Regression suite: 237 checks before, all passing; the same 237 after, none changed, no golden
  value moved (126 truth checks). `sim-sprint.txt` still counts 34 of 34 steps. A new case,
  `shared-contact`, adds 12 checks (249, all passing) on the tracked bounds example and on set 5.
- Photocell dataset: `results_lb_fall.json` rewritten with the new build is identical to the
  one before in all 135 trials (937 contacts, largest difference 0 s), because the scoring reads
  the rule’s own list. So bias, spread and share within 20 ms are those already reported; the
  change has no accuracy of its own to cross-validate, and nothing was tuned.
- What changes on screen in ordinary running. In 5 of the 135 lower-back trials (v20 no. 2;
  v25 no. 23, 37, 50, 52) one landing is counted as two steps 90–145 ms apart and the two shared
  one contact of 122–199 ms: 10 contacts, 20 of 772 step rows with a contact time. Those rows
  now show “–”; before, the contact was listed twice. The mean contact shown for those five
  trials moves by −20 to +14 ms. Neither is right: the contact is real and belongs once; the
  page cannot tell this case from two landings without a flight (roadmap).
- Other recordings (step tables before and after, 21 files, 342 steps; step time, speed and
  length identical everywhere): sets 1 and 3, `run_lower_back.txt` and the two simulations
  unchanged. Sets 2 and 4 and the two sled examples: step 1 loses a flight time (121, 102, 126,
  121 ms) that was the flight after step 2 shown twice; step 1 and 2 already had no contact
  time there (their stretch has no touchdown or no toe-off). `bounds_lower_back.txt`: steps 3 and 4 (155 ms apart, one
  contact of 177 ms) now show “–”; mean contact 182.9 → 184.1 ms.

The five sets with the final build (bounds as in the paper: contact 100–300 ms, flight
30–250 ms; a median of twelve is the mean of the middle two):

| Set | Steps | With a contact time | Contacts in bounds | Flights in bounds | Outside | Step time, steps 7–18 | Contact, steps 7–18 |
|---|---|---|---|---|---|---|---|
| 1 (15 kg) | 25 | 24 (from step 2) | 22/24 | 24/24 | 90, 96 ms | 252.5 ms | 135.0 ms |
| 2 (5 kg) | 31 | 29 (from step 3) | 25/29 | 30/30 | 93, 90, 89, 85 ms | 225.0 | 145.8 |
| 3 (2 kg) | 33 | 32 (from step 2) | 31/32 | 33/33 | 90 ms | 220.0 | 138.4 |
| 4 (2 kg) | 36 | 34 (from step 3) | 33/34 | 35/35 | 91 ms | 222.5 | 133.8 |
| 5 (progressive) | 46 | 44 (from step 3) | 41/44 | 45/45 | 90, 98, 97 ms | 220.0 | 122.6 |
| All | 171 | 163 | 152/163 | 167/167 | 11 short, 85–98 ms | | |

Before the fix the same script gave 152 of 165 contacts and 170 of 170 flights, the two
contacts of 554 ms being the other two outside. The steps without a contact time are the first
one or two of each run: in sets 1 and 3 the rule has no touchdown for step 1, in sets 2, 4 and
5 steps 1 and 2 share a stretch.

Set 5 in blocks of six steps (median step time / median contact time / summed speed, which has
no reference): 1–6 315.0 ms / 218.4 ms from four steps (243.4 ms before the fix, with the two
554 ms) / 2.4–6.6 m/s; 7–12 220.0 / 153.0 / 6.9–8.2; 13–18 217.5 / 117.7 / 8.6–9.0 (the
fastest step is no. 15); 19–24 235.0 / 113.7; 25–30 252.5 / 107.8; 31–36 272.5 / 117.2; 37–42
307.5 / 127.6; 43–46 365.0 / 159.6 / 1.8–2.6 m/s. The shortest median step time over six
consecutive steps is 200 ms (steps 11–16, contact 122.6 ms). The shortest contact block
(25–30) is ten steps after the fastest one, while the step time is already lengthening, so
“contact fell to 108 ms” is not a statement about top speed; at the fastest steps (13–18) the
median is 117.7 ms. Whether contact really keeps shortening into the slowdown or the rule
reads short there (on the dataset its bias is most negative at the slowest speed) needs video.
The contact times of steps 3 to 6 are single stretches by the rule and have no reference either.

## Lee 2010 tried as a third lower-back contact rule, and removed (2026-12-21, `validation/lee_port.py`, `validation/lee_real.py`)

**The rule is not in the page.** It was offered as the button “Lee 2010” on 2026-12-21 and taken
out of the interface the same day, because on the recordings made with the
sensor it gave a contact time to 118 of 244 steps (table below). The figures of this section are
kept as the record of that trial. The code of the port remains in `src/ui/steps.js` for validation
and runs only in a debug build, where `__viewer.rule('lee')` sets it; `page_eval.py lb trunk lee`,
`lee_port.py` and `lee_real.py` use that hook and reproduce every number here (rerun after the
removal: identical result files). Where the text below says “shipped”, it means the reading that
was offered on that day.

The comparison of published methods on the dataset is in `validation/work/published/` (`SUMMARY.md`,
`tables.md`; scripts `published_benchmark.py`, `published_run.m`). Of the lower-back methods run
there, the authors' MATLAB re-implementation of Lee et al. 2010 followed a change of contact time
across speeds best, and it was ported to the page as the rule “Lee 2010” (`algorithms.md` §12).
Nothing was tuned: every constant is that of the published code, with its peak distance kept as a
time. One choice was made on this dataset and is therefore not an independent result, namely which
signal the rule reads once the page has found the fore-aft direction (below).

Method: the page itself (debug build, 390 px) on the 135 lower-back trials at 200 Hz and ±16 g
(`page_eval.py lb trunk lee`), scored with the pairing of `pairing.pair_lb` on both feet and the
functions of `published_benchmark.py` and `change_extended.py`; intervals are 95% from 2000
bootstrap resamples of trials. A trial in which the rule cannot run, where the page shows the
free-fall contacts, counts as no events.

### Against the photocells

| Events from | Trials with events | Trials paired / broken | Paired stances | Median [95% CI], ms | IQR [95% CI], ms | Within 20 ms | Median (IQR) at 15 / 20 / 25 km/h | Change between two trials of one runner, p95 / median abs (pairs) | 15→20 km/h: photocells / rule / right sign (pairs) |
|---|---|---|---|---|---|---|---|---|---|
| Page as shipped (direction found, nearest sensor axis read) | 128 | 116 / 12 | 644 of 766 (84.1%) | −19.0 [−21.0, −17.0] | 24.3 [21.0, 30.0] | 41.0% | −20.0 (29.0) / −19.0 (20.0) / −16.0 (36.5); n 223 / 298 / 123 | 45.2 / 8.3 ms (241) | −32.8 / −35.8 ms / 96% (211) |
| Page, horizontal direction read (debug option) | 124 | 95 / 29 | 517 of 766 (67.5%) | −6.0 [−10.0, −1.0] | 36.0 [29.0, 46.0] | 53.6% | −7.5 (44.7) / −7.0 (26.5) / 0.0 (52.5); n 154 / 240 / 123 | 49.4 / 10.0 ms (179) | −33.5 / −35.0 ms / 98% (136) |
| Port fed the dataset's fore-aft axis | 128 | 121 / 7 | 668 of 766 (87.2%) | −20.0 [−21.0, −18.0] | 24.0 [20.0, 28.0] | 42.1% | −20.0 (29.0) / −20.0 (20.0) / −18.0 (33.7); n 223 / 293 / 152 | 55.8 / 8.5 ms (260) | −32.8 / −35.8 ms / 96% (211) |
| MATLAB `Lee_2010.m`, peak distance scaled | 129 | 120 / 9 | 663 of 766 (86.6%) | −20.0 [−21.0, −18.0] | 24.0 [20.0, 27.0] | 42.2% | −20.0 (29.0) / −20.0 (20.0) / −18.0 (33.7); n 223 / 288 / 152 | 54.8 / 8.5 ms (259) | −32.8 / −35.8 ms / 96% (211) |

For comparison, the Original rule on the same pairing: 715 stances (93%), median −10.7 ms, IQR
43.1 ms, 42% within 20 ms, by speed −23 / −1 / 0 ms, change between two trials 23.8 ms (95th
percentile), 15→20 km/h −18 ms (figures of `validation/work/published/SUMMARY.md`).

Reading. The shipped rule reads contact about 19 ms short at the three speeds alike, with a
spread of 24 ms, and reproduces the shortening from 15 to 20 km/h (−35.8 ms against −32.8 ms by the
photocells). Its share within 20 ms equals that of the Original rule because of the constant
bias. It pairs fewer stances (84% against 93%), and the change between two trials of the same
runner at one speed is less certain than with the Original rule (45 ms against 24 ms at the 95th
percentile): its errors have a long tail (2.5th to 97.5th percentile −90 to +103 ms). The 45.2 ms
of the shipped rule is lower than the 55.8 ms of the port with the known axis only because other
trials are lost, and should not be read as an improvement.

### Port against MATLAB, contact by contact

| Page events | MATLAB touchdowns | Page touchdowns | Within 5 ms of a MATLAB touchdown | Toe-offs in both | Toe-offs within 5 ms | Median difference, touchdown / toe-off / contact | Trials with every event the same |
|---|---|---|---|---|---|---|---|
| Port fed the dataset's fore-aft axis | 845 | 854 | 837 (99.1%) | 799 | 799 (100%) | 0.0 / 0.0 / 0.0 ms | 128 of 135 |
| Page as shipped | 845 | 843 | 779 (92.2%) | 761 | 742 (97.5%) | 0.0 / 0.0 / 0.0 ms | 118 of 135 |
| Page, horizontal direction read | 845 | 773 | 639 (75.6%) | 636 | 346 (54.4%) | 0.0 / +5.0 / +5.0 ms | 11 of 135 |

Fed the same axis, the port reproduces MATLAB exactly wherever both return events: 837 of 837
touchdowns and 799 of 799 toe-offs on 125 trials. The seven other trials differ for reasons
outside the rule. In three (`v20_39`, `v20_43`, `v25_28`) the MATLAB function stops with “Data
set must contain at least 3 samples”, because the last touchdown lies within 0.08 s and three
samples of the end of the trial, and the benchmark recorded no events; the port keeps those trials
(17 touchdowns). In four (`v15_33`, `v15_34`, `v15_35`, `v20_41`) MATLAB returns one to three
touchdowns with at most one plausible contact, and the page, which asks for two complete contacts
before it uses the rule, falls back to the free-fall rule (8 MATLAB touchdowns). In three more
trials (`v15_36` to `v15_38`) neither returns anything: the fore-aft signal never exceeds 15 m/s²
(largest values 14.9, 12.3 and 14.7 m/s²).

### What the axis finding costs

The directions found by the page were compared with the dataset's known axes (`lee_port.py`):
the horizontal fore-aft direction is off by 5.5° at the median (95th percentile 25.5°, largest
63.2°), and forwards and backwards are exchanged in 11 of 135 trials (none at 15 km/h, 2 at 20,
9 at 25), all of them with the sign taken from braking and push, since a treadmill trial has no
still moment to give the direction of travel. With the direction exchanged the rule fails, as the
benchmark's reversed-axis diagnostic shows (12% coverage, +66 ms). In three trials at 25 km/h
the nearest sensor axis came out as y instead of z. These fourteen trials (one is in both groups)
hold the stances the shipped rule loses against the known axis (13 in the exchanged trials and 13
in the three read on y; 644 against 668 in all) and explain the smaller count at 25 km/h (123
against 152).

The dataset's fore-aft sensor axis is not horizontal: it leans 19.5° at the median (5.7 to 30.7°)
with the pelvis, so the published signal contains part of the vertical impact. Read along the
true horizontal direction the same rule gives different events (toe-off 5 ms later at the median,
fewer peaks above 15 m/s²), pairs 67.5% of the stances and has a spread of 36 ms. The page
therefore reads the sensor axis closest to the direction found (z in 132 trials, y in 3). This
choice between two readings was made on the dataset that is also the test, so the 84% and 24 ms
of the shipped rule are the result of a selection between two options and not a blind test; the
constants were not touched. The consequence for use is that the rule depends on how the sensor
leans on the body, as the published one does.

### Recordings made with the sensor (no reference; counts only, `validation/lee_real.py`)

Eight lower-back recordings: the tracked running example, the two tracked sled sprints and the
five field runs of 2026-12-17 (private). The step table has 244 counted landings in all.

| Rule | Steps with a contact time | Landings before the first contact time | Contact times within 100–300 ms | Touchdown against the highest landing peak, median |
|---|---|---|---|---|
| Original | 232 of 244 | 12 | 212 | −29 ms |
| Benson 2019 | 224 of 244 | 9 | 216 | −60 ms |
| Lee 2010 (shipped) | 118 of 244 | 15 | 109 | +30 ms |
| Lee 2010, horizontal direction read | 119 of 223 (it did not run on the running example) | 24 | 98 | +20 ms |

On these recordings Lee's rule gives a contact time to about half of the steps (48%), where the
Original rule gives one to 95% and Benson's to 92%. On the tracked running example (21 steps of an
easy run) it finds six touchdowns and one step receives a contact time. Its touchdown lies about
30 ms after the highest acceleration peak of the landing, where the Original rule's lies about
30 ms before it, and a counted landing that falls more than 30 ms before the rule's touchdown is
not given its contact. A likely cause, not checked against a reference, is the lean of the
sensor: the axis read leans 2 to 40° from the horizontal in these recordings (median about 20°),
so in a sprint its highest peak within a step can be the vertical push in mid-stance instead of
the braking at landing. The direction of running came from the direction of travel in seven
recordings and from braking and push in one (set 3, which has no still moment); in that one the
axis came out opposite to the other four runs of the same day, with the backward axis tipping
down where it tips up in the seven others and in the dataset, so it is probably reversed. None of this has a reference; it
shows that the rule segments real sprints less completely than the Original rule and is not a
replacement for it there.

### Tests

`tests/regression.py -k lee`: a simulated steady run with known events (`sim-run-foreaft.txt`: 16
touchdowns and toe-offs found with 0 ms error, contact 150 ms) as truth checks, and the rule’s own
contacts on the tracked running example as golden values, with the rule set through the debug
hook. The checks of the button, the notes, the summary and the Today kind went with the control;
the `ui` case now checks that two contact rules are offered and that the page shows no “Lee”.

## Published algorithms on the same reduced signals (2026-12-21, `validation/published_benchmark.py`, `published_run.m`, `published_real.py`)

Question: do the page’s own contact rules deserve their place next to published ones? The MATLAB
functions released with the dataset (three of its eight lower-back methods, four of its fourteen
shank ones; the others are not in the release) were run on the 135 trials per position, at 800 Hz and
reduced to 200 Hz, ±16 g, and scored with the same pairing and bootstrap as the page. Nothing was
tuned. Full tables, the harness check against the dataset paper and every patch needed for a
function to run: `validation/work/published/SUMMARY.md`.

| 200 Hz, ±16 g | Stances paired | Median [95% CI] ms | IQR [95% CI] ms | Within 20 ms | Change between trials, p95 | 15→20 km/h read (photocells −33) |
|---|---|---|---|---|---|---|
| Lower back, Original (page, rule of 2026-12-22) | 708 of 766 (92%) | −3.5 [−7.6, +1.9] | 41.3 [37.1, 44.9] | 48% | 23.3 | −18 |
| Lower back, Original (page, before 2026-12-22) | 715 of 766 (93%) | −10.7 [−15.1, −3.8] | 43.1 [38.8, 48.3] | 42% | 23.8 | −18 |
| Lee 2010 (released function, peak distance in time) | 663 (87%) | −20.0 [−21, −18] | 24.0 [20, 27] | 42% | 54.8 | −36 |
| Patoz 2022 (released function, 70 kg) | 616 (80%) | −27.0 [−30, −22] | 33.0 [27, 38] | 39% | 16.9 | −16 |
| Benson 2019 (page port) | 611 (80%) | +15.0 [+12, +18] | 34.0 [26.5, 43] | 57% | 62.2 | −39 |
| Ankle rule (page), right foot | 304 of 402 (76%) | −4.0 [−6, −3] | 13.0 [11, 17] | 87% | 21.3 | −33 (photocells −30) |
| Schmidt 2016 (released function, patched, °/s) | 402 (100%) | +1.0 [−3.5, +3.5] | 40.0 [32, 80] | 59% | 67.5 | −22 |
| Yang 2022 (released function) | 218 (54%) | +20.5 [+6, +28] | 68.2 [53.5, 98.8] | 27% | 124.2 | −22 |

- On the stances paired by both, the Original rule’s IQR is 18.9 ms wider than Lee’s [13.2, 23.3] and
  12.5 ms wider than Patoz’s [5.0, 20.7]. Its bias moves with speed (−23 / −1 / 0 ms); Lee’s does not.
- The released Patoz function gives a contact time that is 0.46 of step time (IQR 0.03); with step
  time regressed out its correlation with the photocell contact is 0.06 (Original 0.43, Lee 0.29,
  Benson port 0.20). Its low between-trial figure is therefore that of step time. The function
  subtracts the mean before the 20 N threshold and may not be the published method.
- Schmidt’s function stops on an undefined variable, Aubol’s too (and gives touchdown only);
  Mo & Chow gives −112 ms against −14 ms in the dataset paper (unresolved); Donahue needs a toolbox
  orientation filter and a magnetometer (with identity orientation: −17 ms, IQR 29, 87%).
- **Real lower-back recordings** (15, no reference; published functions fed the axes the page finds;
  409 landings by the page’s own step detector, which favours the Original rule): landings given a
  contact 96% (Original), 95% (Benson port), 85% (Patoz), 72% (Lee: nothing returned in one sled
  sprint and in the jog); irregular step intervals 4 of 393 (1%), 10%, 4%, 15%; contacts within
  100–300 ms 94%, 93%, 80%, 79%. The observation that the Original rule segments runs
  more regularly holds; completeness is equal to the Benson port’s.
- Verdict: the Original rule stays the default for segmentation with unknown mounting; it is less
  precise per step than Lee and reads half of a change across speeds. The ankle rule is far ahead of
  the released shank functions, **but it is in-sample** (next section).

## Where the two own rules come from (2026-12-21)

- **Original (lower back)** is a variant of the sacral vertical-acceleration threshold methods (Day et
  al. 2021, Patoz et al. 2022): the level is set per recording and both events are timed on the
  unfiltered signal. Neither change is shown to reduce error (T sits at its 0.2 g floor in 57 of 135
  trials). Its constants have not changed since the first commit; level and toe-off variants were
  scored on the dataset and not adopted, so its figures are close to, but not strictly, out of sample.
- **Ankle rule** combines published parts (swing-peak segmentation, Aminian et al. 2002; axis by
  principal component, Kiernan et al. 2023; touchdown close to Yang et al. 2022) with its own toe-off
  criterion. It was preferred to Schmidt 2016 on this dataset and its toe-off window was adjusted
  while looking at it: **−4 ms / IQR 13 / 87% is an in-sample figure**, with no held-out test. This
  caveat had been dropped from this file on 2026-12-17 and is restored here.

## Change within a runner, extended (2026-12-21, `validation/change_extended.py`)

Run with `WTV_RESULTS=validation/work/frozen python validation/change_extended.py`. Lower back, both
feet: 295 same-runner same-speed pairs, 95th percentile of the error of a change 23.8 ms; the
interval from resampling runners is 21–38 ms (the earlier 22–28 ms resampled pairs that share trials
and was too narrow). On the 60 trials with six consecutive paired stances: 52.8 / 31.3 / 26.7 / 23.1 /
20.7 / 19.8 ms for one to six stances averaged. By speed 21.9 / 19.8 / 40.5 ms. Between different
runners 61.8 ms. Ankle: 301 pairs, 21.3 ms (16–32), other runners 36.0. From 15 to 20 km/h within
runner (247 pairs): photocells −33.5 ms, Original −17.9 ms (right sign in 84%), ankle −32.5 against
−30.0 (98%).

## Sensor limits and mounting; contact-rule windows now in time (2026-12-21, `validation/sensor_limits.py`)

The first run showed the ankle rule worse at 800 Hz (−18.4 ms, IQR 19.3) and the lower-back rule
losing coverage at 100 Hz (78%): both rules counted some windows in samples. Those windows are now
written in seconds (`ankleStrides`: 40 ms, 20 ms and a 5 ms jerk step; `findContacts`: 50 ms). The
change was made after seeing that result, changes nothing at 200 Hz (135 of 135 trials identical for
both rules and the Benson port) and tunes nothing. With it (tables in
`validation/work/limits/SUMMARY.md`; its hand-written “Reading” block predates the change):

| Signal | Lower back, Original | Ankle rule |
|---|---|---|
| 800 Hz as recorded, unclipped | −4.2 ms, IQR 41.0, 93% (before 2026-12-22: −11.7, 43.6, 93%) | −3.6 ms, IQR 16.1, 76% |
| 200 Hz, ±16 g (baseline) | −3.5, 41.3, 92% (before: −10.7, 43.1, 93%) | −4.0, 13.0, 76% |
| 200 Hz, ±8 g | −3.5, 41.0, 93% (before: −10.6, 43.1, 94%) | −4.0, 14.0, 76% |
| 100 Hz (98 Hz bandwidth) | −1.8, 41.9, 93% (before: −5.6, 45.5, 92%) | −5.0, 14.0, 74% |
| 50 Hz (42 Hz bandwidth) | +7.7, 42.8, 91% (before: +6.5, 45.8, 91%) | +5.0, 22.0, 72% |
| random rotation of the axes (3 seeds) | identical | −4.0, 13.0, 76% |

The shank signal exceeds ±16 g in 92% of trials (peak 67 g), the lower back in 1%. Medial-tibia
sensor with the ankle rule: −3.0 ms, IQR 12.0, 89% (same runners, so a transfer check only; its
between-trial change is 47 ms). Foot sensors fail (−39 to −52 ms). These are simulations of the
sensor’s rate and range; the WT9011DCL itself has not been compared with a reference.


### Lower-back rule with the level fixed at 0 g (2026-12-21)

`python validation/paper_figs.py speed` (figure `fig_speed_change.png`, not tracked). The Original rule run with the level fixed at
0 g, the level of the published threshold methods, on the same 135 trials (200 Hz, ±16 g; Python copy of the rule checked against
the page in `threshold_sensitivity.py`): 672 of 766 stances paired (88%), median error +8 ms (−8, +15, +24 ms at 15, 20, 25 km/h),
IQR 51 ms; error of a change between two trials of one runner at one speed, 95th percentile 33 ms (271 pairs). With the level of
the page: 715 (93%), −11 ms, IQR 43 ms, 24 ms (295 pairs). This is a comparison on the data on which the level rule was kept,
not a test of it.

## Is the Patoz function wrong, or is contact a fixed share of step time? (2026-12-23)

`python validation/step_share.py`, same 135 lower-back trials and pairing;
step time is half the trial's median stride from the method's own touchdowns. In-sample description, no fit.

| | Patoz 2022 function (616 stances) | Photocell, same stances | Our rule (708) |
|---|---|---|---|
| Contact / step time, median (IQR) | 0.455 (0.037) | 0.535 (0.088) | 0.539 (0.162) |
| at 15 / 20 / 25 km/h | 0.453 / 0.457 / 0.456 | 0.561 / 0.516 / 0.516 | 0.529 / 0.544 / 0.554 |
| range of the runners’ medians | 0.44–0.46 | 0.47–0.60 | 0.42–0.68 |
| between runners at one speed, r with the photocell share (15 / 20 / 25) | 0.01 / 0.34 / 0.46 | – | 0.81 / 0.85 / 0.11 |

The photocell contact is not a fixed share of step time: the share differs between runners (0.47–0.60) and
falls from 15 to 20 km/h. The Patoz function returns 0.44–0.46 for every runner at every speed, so it is
27 ms short in the median and does not show which runner has the longer contact for a given step time.

Changes between two trials of one runner (trial means), 95th percentile of the absolute error:

| Predictor of the photocell change | Same speed, Patoz set (203 pairs) | Same speed, our set (295 pairs) | Different speeds, Patoz set (433) | Different speeds, our set (627) |
|---|---|---|---|---|
| the method | 16.9 | 23.3 | 40.3 | 57.9 |
| 0.46 × change in step time | 16.6 | 18.1 | 39.9 | 41.9 |
| no change at all | 21.4 | 19.4 | 75.9 | 72.0 |

- The Patoz function and “0.46 × step time” are the same predictor (r 0.76 at one speed, 0.94 across speeds).
  It is right about changes to the extent that step time is: the photocell change correlates 0.62 with the
  change in step time and 0.60 with the Patoz change (partial correlation given step time 0.25).
- At one speed the real changes are small (SD of the photocell change 10 ms, 95th percentile 19–21 ms). Our
  rule’s 23 ms is therefore not smaller than the error of assuming that nothing changed. The same-speed test
  bounds the noise a method adds; it does not show that a real change is detected. Our rule’s change follows
  the photocell’s with r 0.47, slope 0.61 (partial given step time 0.35).
- Across speeds, where the real change is large, step time alone gives 40–42 ms and our rule 58 ms.
- Between runners at 15 and 20 km/h our rule orders the runners’ contact share as the photocells do (r 0.81,
  0.85); at 25 km/h it does not (r 0.11, 8 runners).

### Error within a trial against natural step-to-step variability (2026-12-23)

Same pairing, our lower-back rule. For the 172 series of one foot in one trial with at least three paired
stances: SD of the photocell contact time within the series, median 7.6 ms (IQR 3.6–12.5); SD of our error
within the series, median 11.8 ms (IQR 7.6–19.8); the error SD is the larger in 72% of the series. With both
feet of a trial together (123 trials with at least four stances): 7.5 ms against 17.9 ms, larger in 85%. The
error of one stance is therefore larger than the natural variation between the steps of a run, and differences
between single steps of one run cannot be read. In-sample description.

## Lower-back rule: where initial contact is read (2026-12-22)

Question: where the walk back from the 2 g sample stops above the level T at a
sample that fails to decrease, should initial contact be moved down to T? `validation/ic_walk_variants.py`
repeats the page's rule in Python (0 disagreements with the page on 135 trials) with other ways of going
back; toe-off is unchanged. Same 135 lower-back trials, 200 Hz, ±16 g, pairing of the paper. All variants
are compared on the data on which the rule was developed, so this is a sensitivity analysis.

| Initial contact | Stances | Median | IQR | Within 20 ms | By speed (15/20/25) | Change, p95 |
|---|---|---|---|---|---|---|
| page (stops at the first sample that fails to decrease) | 715 | −10.7 | 43.1 | 42% | −23 / −1 / 0 | 23.8 |
| always the crossing of T | 714 | +13.2 | 39.3 | 43% | +1 / +19 / +22 | 37.2 |
| passes over up to 3 such samples | 703 | +4.1 | 42.2 | 46% | −1 / +7 / +8 | 32.9 |
| stop above T: slope to the 2 g sample extended down to T | 708 | −3.5 | 41.3 | 48% | −16 / +3 / +5 | 23.3 |
| stop above T: middle between the stop and the crossing of T | 720 | +3.6 | 38.2 | 50% | −9 / +12 / +13 | 25.1 |

The walk stops above T in 44% of contacts. Those stances are read short but tightly by the page
(296 stances: median −20.3 ms, IQR 23.7); moved to the crossing of T they are read long and loosely
(+18.3 ms, IQR 39.8), because the last crossing of T before the rise is a median 33 ms earlier with an
IQR of 92 ms. Stances where the walk reaches T have median +6.0 ms and IQR 46.5 ms under either rule.
Picking the variant by IQR on nine runners and scoring on the tenth: 713 stances, median +4.1 ms,
IQR 42.0 ms, 47% within 20 ms, so the gain in spread does not hold out of sample; the smaller bias does.
The change between 15 and 20 km/h stays under-read by every variant (−14 to −25 ms against −33 ms).

**Adopted on 2026-12-22 (design decision): the slope extension.** It is now the page's rule
(`findContacts`); run through the page it reproduces the Python variant exactly: 708 of 766 stances
(92%), median −3.5 ms [−7.6, +1.9], IQR 41.3 ms [37.1, 44.9], 48% within 20 ms [43, 53], by speed
−16.5 / +3.3 / +4.5 ms; error of a change between two trials of one runner at one speed 23.3 ms
(95th percentile, 295 pairs; CI over runners 19–36). Spread between trials 32 ms, within a trial
16 ms. With the level fixed at 0 g the new rule gives 671 stances (88%), +13.8 ms, IQR 45.6 ms,
change 28.9 ms (271 pairs). The variant was chosen on this dataset, so these are in-sample figures;
the leave-one-runner-out line above is the only out-of-sample indication, and it supports the
smaller bias, not a smaller spread. The midpoint variant was compared directly on the 694 stances
common to both: IQR −3.0 ms [−6.9, +1.7], within 20 ms +1.7 points [−2.0, +5.5], better in four
runners and worse in three, change 25.1 against 23.3 ms; the two cannot be told apart, and the
slope extension was kept because it has no fitted constant.

Change between speeds, same runner (median change of mean contact; photocells / page): 15→20 km/h
−33.1 / −18.0 ms (247 pairs, 10 runners); 20→25 km/h −15.7 / −13.4 ms (226 pairs, 8 runners);
15→25 km/h −43.6 / −20.1 ms (154 pairs, 8 runners). Other methods at 15→25: ankle rule −40.5 / −35.4;
Lee 2010 with the axis found −44.5 / −54.8 (87 pairs, 6 runners); Benson port −40.3 / −59.4;
Patoz function −42.0 / −35.0 (112 pairs).

Recordings made with the sensor (no reference): the 15 sacral recordings keep 391 of 409 landings
with a contact, 4 of 393 irregular intervals and 382 of 407 contacts within 100–300 ms; the five
field sprints keep 232 of 244 steps with a contact time. Golden values that moved: bounds, two
flights and two contacts by 2–4 ms; shared set 5, one contact 170 → 188 ms and its flight 98 → 81 ms.

## Coverage: stances at the cut ends of a trial and stances inside it (2026-12-22)

An unpaired stance whose signal is incomplete is a different thing from
one missed inside a trial, where the full signal is available. The published trials are cut to the
walkway, so the first and the last photocell stance of each trial (both feet taken together at the
lower back) sit at the ends of the IMU signal. `validation/coverage_split.py` counts them apart; the
split is by position in the trial and does not depend on the algorithm. 135 trials per sensor, 200 Hz,
±16 g, pairing by order.

| Sensor, method | All stances | End stances (first or last of a trial) | Inside stances | Unpaired in trials left out |
|---|---|---|---|---|
| Shank, ankle rule | 304/402 (76%) | 172/270 (64%) | 132/132 (100%) | 0 |
| Shank, Schmidt 2016 (patched, °/s) | 402/402 (100%) | 270/270 (100%) | 132/132 (100%) | 0 |
| Shank, Yang 2022 | 218/402 (54%) | 150/270 (56%) | 68/132 (52%) | 0 |
| Lower back, Original | 708/766 (92%) | 215/270 (80%) | 493/496 (99%) | 5 (1 trial) |
| Lower back, Lee 2010, axis known | 663/766 (87%) | 230/270 (85%) | 433/496 (87%) | 93 (15 trials) |
| Lower back, Lee 2010, axis found | 644/766 (84%) | 220/270 (81%) | 424/496 (85%) | 110 (19 trials) |
| Lower back, Patoz 2022 | 616/766 (80%) | 216/270 (80%) | 400/496 (81%) | 150 (27 trials) |
| Lower back, Benson 2019 port | 611/766 (80%) | 128/270 (47%) | 483/496 (97%) | 15 (4 trials) |

Where the page's unpaired stances are (estimated from the nearest detected contact and the photocell
strides): the ankle rule misses 92 first stances, for which the recording starts a median 164 ms
(99 to 254) before initial contact, so the swing peak that the rule segments on is not recorded, and
6 last stances that end 292 to 411 ms after the recording. Schmidt's function times all of these, so
the stance itself is in the signal; what is missing is the swing before it. The lower-back rule
misses 53 last stances, all with a detected touchdown and no toe-off: the recording ends a median
1 ms (−96 to +89) from where the toe-off would be. It misses no stance inside a paired trial; its 3
unpaired inside stances are in the one trial left out. Inside coverage by speed (15 / 20 / 25 km/h):
Original 100 / 100 / 97%, Benson port 99 / 99 / 90%, Lee axis known 84 / 90 / 88%, Lee axis found
84 / 94 / 72%, Patoz 89 / 76 / 76%. The error statistics are unchanged: they still include the paired
end stances. For the methods that lose whole trials (a missed or doubled contact breaks the order),
the loss is counted by position like any other.
