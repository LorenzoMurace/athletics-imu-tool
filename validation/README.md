# Validation scripts

These scripts run the page itself on the open dataset of Lubrano et al. (J. Biomech. 206, 2026,
113539): 135 lower-back and 135 shank trials reduced to the limits of the WitMotion sensor, with
contact times compared against the OptoJump photocells. Method and results are in
[`docs/validation.md`](../docs/validation.md).

## Setup

```bash
git clone https://github.com/MyriamLubrano/Running_IMU validation/Running_IMU   # once, ~300 MB, MIT licence
pip install -r requirements.txt && python3 -m playwright install chromium
python3 build.py --debug --out build/viewer-test.html
python3 validation/export_trials.py                     # -> validation/work/trials/ (270 files)
```

`DATASET_DIR` overrides the dataset location. `validation/work/` and `validation/Running_IMU/`
are git-ignored. Each `page_eval.py` run takes about 20 s.

## Main results

```bash
python3 validation/page_eval.py lb trunk fall           # lower back, Original rule
python3 validation/page_eval.py lb trunk benson         # lower back, Benson 2019 port
python3 validation/page_eval.py lb trunk cal            # lower back, Linear formula
python3 validation/page_eval.py sh leg                  # ankle rule on the shank
python3 validation/pairing.py                           # pairing by order: coverage and summary per sensor
python3 validation/coverage_split.py                    # coverage: first/last stance of a trial against stances inside it
python3 validation/score.py validation/work/results_lb_fall.json
python3 validation/score.py validation/work/results_sh_leg.json --one-foot
python3 validation/paper_stats.py                       # table of errors by speed with confidence intervals -> work/paper_stats.json
python3 validation/change_between_trials.py             # error of a change between two trials of a runner (after paper_stats.py)
python3 validation/paper_figs.py                        # figures: the rule on one trial; error by speed; error of a change
```

Expected output with the current code (pairing by order, dataset as corrected by its authors on
2026-12-19):

| Rule | Stances (coverage) | Median | IQR | Within 20 ms |
|---|---|---|---|---|
| Lower back, Original, both feet | 708 (92%) | −3.5 ms | 41.3 ms | 48% |
| Lower back, Original, right foot | 372 (93%) | −2.9 ms | 42.0 ms | 48% |
| Lower back, Linear formula (cross-validated) | | −0.9 ms | 24.3 ms | 73% |
| Ankle, right foot | 304 (76%) | −4.0 ms | 13.0 ms | 87% |

If these figures move after a change, state it and update `docs/validation.md`.

## Rules for reporting

- A figure measured on the data used for tuning is never reported as a test result. Use
  cross-validation over blocks of consecutive trials (`score.cv`) or held-out speeds, and say
  which.
- Score through the page, not through a Python re-implementation: the two drift apart.
- Report the median, the IQR, the share within 20 ms and the trials aligned, and note the split
  between and within trials.

## Sensitivity analyses on the dataset

| Script | What it does |
|---|---|
| `fit_formula.py` | refits and cross-validates the Linear formula |
| `regularities.py --like 694 178` | personal offset, left against right, steps similar to a given one |
| `threshold_sensitivity.py` | the lower-back level T fixed at 0–0.8 g (uses the trace cache) |
| `level_percentile.py` | a bare percentile of the filtered signal as the level, for comparison |
| `margin_slopes.py` | slopes at the crossings and flight excursions (what 0.5 g means) |
| `ic_walk_variants.py` | other ways of reading initial contact at the lower back (uses the trace cache) |
| `step_share.py` | contact time as a share of step time, and baselines for the error of a change |
| `change_extended.py` | error of a change with runner-level intervals, by stances averaged, by speed and across speeds (`WTV_RESULTS` selects the results folder) |
| `sensor_limits.py` | the page on the trials at other rates, ranges, rotations and sensor sites (`--page` needs an absolute path) |
| `step_timing.py` | two ways of timing a lower-back step (highest peak, touchdown of the contact rule): alternation of step intervals and stride time against the photocells |
| `learned_models.py` | further cues, ridge and gradient-boosting models, a personal offset and speed from step timing, leaving one runner out (needs scikit-learn) |
| `WTV_THMODE=auto page_eval.py lb trunk fall` | Original rule with the Flight p95 level |

## Published algorithms

| Script | What it does |
|---|---|
| `published_benchmark.py`, `published_run.m`, `published_helpers/` | run the MATLAB functions released with the dataset on the same trials (800 Hz, and reduced to 200 Hz and ±16 g) and score them with the page's pairing; outputs in `work/published/` |
| `benson_factors.py` | the core of the Benson port on the dataset with one factor changed at a time (rate, fore-aft axis, peak spacing and height) |
| `benson_original.py`, `benson_original_run.m` | run the code published with Benson et al. 2019 (downloaded separately, not in this repository) in MATLAB and score it with the page's pairing |
| `page_eval.py lb trunk lee`, `lee_port.py` | the page's port of Lee et al. 2010, which is not offered in the interface and is set through the debug hook `__viewer.rule('lee')`: page against photocells, against the MATLAB events, and with the dataset's own fore-aft axis. Expected: 644 of 766 stances (84.1%), median −19.0 ms, IQR 24.3 ms, 41.0% within 20 ms; with the known axis, 837 of 837 touchdowns and 799 of 799 toe-offs equal to MATLAB on the 125 trials where both return events |
| `gurchiek2018.py` | re-implementation of the sprint-speed algorithm of Gurchiek et al. 2018 for a sacrum sensor |
| `check_left_foot.m` | documents the defect of the left-foot photocell lists as first published (since corrected by the authors) |

## Recordings made with the sensor

These scripts need recordings of your own (in `data/private/`, git-ignored) and have no reference
instrument: they report counts and consistency only. Scripts that name specific recordings read
their file names from `validation/private_files.json`, which is git-ignored.

| Script | What it does |
|---|---|
| `real_recordings.py <folder>` | consistency checks on a folder of recordings |
| `real_sprints.py <folder> label=file.txt …` | sprints: plausibility, repeats at matched steps, rope disturbances |
| `field_sprints_20261217.py [--steps]`, `field_first_sessions.py` | steps, contacts and flights of the field sessions reported in `docs/validation.md` |
| `lee_real.py`, `published_real.py`, `published_real_run.m`, `published_real_ankle.m` | the lower-back rules of the page and the published functions on field recordings |
| `tilt_closure.py <recordings>` | running recordings with the tilt closure off and on (`--rest` for “End at rest”): the page's own check, peak speed and distance |
| `sum_shape.py <recordings>` | the earlier horizontal sum against the current one: sideways speed, fastest step and where, distance |
