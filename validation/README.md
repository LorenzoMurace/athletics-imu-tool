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
python3 validation/page_eval.py sh leg                  # ankle rule on the shank
python3 validation/pairing.py                           # pairing by order: coverage and summary per sensor
python3 validation/score.py validation/work/results_lb_fall.json
python3 validation/score.py validation/work/results_sh_leg.json --one-foot
python3 validation/fit_formula.py                       # refit and cross-validate the formula
python3 validation/regularities.py --like 694 178       # personal offset, left/right, similar steps
python3 validation/paper_stats.py                       # Table I of the paper, by speed, CIs -> work/paper_stats.json
python3 validation/threshold_sensitivity.py              # the level T fixed at 0-0.8 g (uses the trace cache)
python3 validation/change_between_trials.py             # error of a change between two trials of a runner (after paper_stats.py)
python3 validation/level_percentile.py                  # lower back: a bare percentile of af as the level, for comparison
python3 validation/margin_slopes.py                     # lower back: slopes at the crossings and flight excursions (what 0.5 g means)
python3 validation/paper_figs.py                        # figures (rule on one trial; error by speed and error of the change between two trials of one runner) -> paper/, not in the repo
python3 validation/real_recordings.py <folder>          # consistency checks on recordings made with the sensor (private folder)
python3 validation/real_sprints.py <folder> sledA1=f.txt …  # sprints with the sensor: plausibility, repeats at matched steps, rope disturbances
```

Each `page_eval.py` run takes ~20 s. `DATASET_DIR` overrides the dataset location.
`validation/work/` and `validation/Running_IMU/` are git-ignored.

Expected output (current code, pairing by order): lower back Original −8.6 ms / IQR 41.6 / 42% within 20 ms
(right foot, 375 steps, 93% coverage); Linear formula −1.0 / 24.6 / 73% cross-validated; ankle −4.0 / 13.0 / 87%
(304 steps, 76% coverage). If these move after a change, say so and update `docs/validation.md`.

Rules for honest numbers:
- Never report a figure measured on the data used for tuning as a test result. Use
  cross-validation over blocks of consecutive trials (`score.cv`) or held-out speeds, and say
  which.
- Score through the page, not through a Python re-implementation (they drift apart).
- Report median, IQR, within-20-ms share and trials aligned; note the between-trial vs
  within-trial split.
