# Validation against the Lubrano et al. 2026 dataset

Runs the page itself on 135 lower-back and 135 shank trials degraded to the WitMotion's limits,
and compares contact times with the OptoJump photocells. Method and results: `docs/validation.md`.

```bash
git clone https://github.com/MyriamLubrano/Running_IMU validation/Running_IMU   # once, ~300 MB, MIT licence
pip install -r requirements.txt && python3 -m playwright install chromium
python3 build.py --debug --out build/viewer-test.html
python3 validation/export_trials.py                     # -> validation/work/trials/ (270 files)
python3 validation/page_eval.py lb trunk fall           # Original
WTV_THMODE=auto python3 validation/page_eval.py lb trunk fall   # Original, Flight p95 level
python3 validation/page_eval.py lb trunk cal            # Linear formula
python3 validation/page_eval.py lb trunk benson         # Benson 2019
python3 validation/page_eval.py lb trunk lee            # Lee 2010, not offered in the page: set through the debug hook (a trial where the rule cannot run is stored as no events)
python3 validation/lee_port.py                          # Lee 2010: page against photocells, against the MATLAB events, and with the dataset's own axis -> work/lee_port.json
python3 validation/lee_real.py                          # the three lower-back rules on recordings made with the sensor: counts only
python3 validation/page_eval.py sh leg                  # ankle rule on the shank
python3 validation/pairing.py                           # pairing by order: coverage and summary per sensor
python3 validation/coverage_split.py                    # coverage split: first/last stance of a trial (cut signal) against stances inside it
python3 validation/score.py validation/work/results_lb_fall.json
python3 validation/score.py validation/work/results_sh_leg.json --one-foot
python3 validation/fit_formula.py                       # refit and cross-validate the formula
python3 validation/regularities.py --like 694 178       # personal offset, left/right, similar steps
python3 validation/paper_stats.py                       # Table I of the paper, by speed, CIs -> work/paper_stats.json
python3 validation/threshold_sensitivity.py              # the level T fixed at 0-0.8 g (uses the trace cache)
python3 validation/ic_walk_variants.py                  # lower back: other ways of reading initial contact (uses the trace cache)
python3 validation/change_between_trials.py             # error of a change between two trials of a runner (after paper_stats.py)
python3 validation/level_percentile.py                  # lower back: a bare percentile of af as the level, for comparison
python3 validation/margin_slopes.py                     # lower back: slopes at the crossings and flight excursions (what 0.5 g means)
python3 validation/paper_figs.py                        # figures (rule on one trial; error by speed and error of the change between two trials of one runner) -> paper/, not in the repo
python3 validation/real_recordings.py <folder>          # consistency checks on recordings made with the sensor (private folder)
python3 validation/real_sprints.py <folder> sledA1=f.txt …  # sprints with the sensor: plausibility, repeats at matched steps, rope disturbances
python3 validation/field_sprints_20261217.py [--steps]         # the five field runs of 2026-12-17: steps, contacts and flights in bounds, medians per block (the paper's figures)
```

`python3 validation/tilt_closure.py <recordings>` runs the page on running recordings with the
tilt closure off and on (add `--rest` for “End at rest”) and prints the page's own check, the peak
speed and the distance; results in `docs/validation.md`, “Tilt closure and trial length”.

`python3 validation/sum_shape.py <recordings>` compares the old horizontal sum (`window.__oldSum`)
with the new one on running recordings: sideways speed, fastest step and where, distance.

`python3 validation/learned_models.py` (needs scikit-learn) tests more cues, ridge and gradient-boosting
models, a personal offset and speed from step timing on the dataset, leave one runner out; results in
`docs/validation.md`, “Learned models and unexplored cues”.

`python3 validation/step_timing.py` compares two ways of timing a lower-back step (highest
acceleration peak, touchdown of the contact rule) on the dataset: alternation of successive step
intervals and stride time against the photocells.

Each `page_eval.py` run takes ~20 s. `DATASET_DIR` overrides the dataset location.
`validation/work/` and `validation/Running_IMU/` are git-ignored.

Expected output (current code, pairing by order, dataset as corrected on 2026-12-19): lower back Original
−2.9 ms / IQR 42.0 / 48% within 20 ms (right foot, 372 steps, 93% coverage), −3.5 / 41.3 / 48% with both feet
(708 steps, 92%; rule of 2026-12-22, before it −10.7 / 43.1 / 42% on 715 steps); Linear formula −0.9 / 24.3 / 73% cross-validated; ankle −4.0 / 13.0 / 87% (304 steps, 76% coverage). If these move after a change, say so and update `docs/validation.md`.

Rules for honest numbers:
- Never report a figure measured on the data used for tuning as a test result. Use
  cross-validation over blocks of consecutive trials (`score.cv`) or held-out speeds, and say
  which.
- Score through the page, not through a Python re-implementation (they drift apart).
- Report median, IQR, within-20-ms share and trials aligned; note the between-trial vs
  within-trial split.
- `lee_port.py`, `lee_real.py`: validation of the page’s port of Lee et al. 2010. The rule was taken out of the interface on 2026-12-21 (118 of 244 steps timed on real recordings); its code stays in `src/ui/steps.js` and these scripts set it through the debug hook `__viewer.rule('lee')`. `lee_port.py` needs `work/results_lb_lee.json` from `page_eval.py` and the MATLAB events of the published benchmark (`work/published/200/lb_Lee_2010_scaled.json`); it runs the page twice more through the debug hook `__viewer.lee` (the horizontal reading, and the dataset’s own fore-aft axis) and compares events contact by contact. Expected (2026-12-21): shipped rule 644 of 766 stances (84.1%), median −19.0 ms, IQR 24.3 ms, 41.0% within 20 ms; with the known axis 837 of 837 touchdowns and 799 of 799 toe-offs equal to MATLAB on the 125 trials where both return events. Results in `docs/validation.md`.
- `gurchiek2018.py`: re-implementation of the Gurchiek et al. 2018 sacrum-sensor sprint-speed algorithm, run on the maintainer’s sprints (needs the debug build and `data/private`); results in `docs/validation.md`.
- `benson_factors.py`: the Benson port’s core on the dataset with one factor changed at a time (800 or 200 Hz, each sensor axis as fore-aft, peak spacing and height); explains what does and does not separate the port from the figures of Lubrano et al.; results in `docs/validation.md`.
- `benson_original.py`, `benson_original_run.m`: run the code published with Benson et al. 2019 (downloaded separately, not in this repository) on the lower-back trials in MATLAB and score it with the page’s pairing.
- `published_benchmark.py`, `published_run.m`, `published_helpers/`: run the MATLAB functions released with the dataset on the same trials (800 Hz and reduced to 200 Hz, ±16 g) and score them with the page’s pairing; outputs in `work/published/`.
- `published_real.py`, `published_real_run.m`: the same functions on the maintainer’s lower-back recordings (private; file names inside, scrub before publishing), scored without a reference.
- `change_extended.py`: error of a change between trials with runner-level intervals, by stances averaged, by speed and across speeds (`WTV_RESULTS` selects the results folder).
- `sensor_limits.py`: the page on the trials at other rates, ranges, rotations and sensor sites (`--page` needs an absolute path).
- `field_first_sessions.py`, `field_sprints_20261217.py`: counts on the training recordings (private).
- `paper_figs.py bench`: the benchmark figure.
