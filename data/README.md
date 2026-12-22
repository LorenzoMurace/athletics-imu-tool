# Data

`data/examples/` is **tracked and public**: ten recordings chosen by the maintainer as examples
of every function of the page, renamed to say what they contain and free of personal data (the
files carry only the sensor's name and time stamps). `README.md` says how to open each one.

| File | What | Sensor position | Known results |
|---|---|---|---|
| `sled_sprint_lower_back_unloaded.txt` | sled sprint, four-point start, no load (A1 in `docs/validation.md`) | sacrum, taped | 33 contacts; step time 222–241 ms from step 10 |
| `sled_sprint_lower_back_10kg.txt` | the same with 10 kg on the sled (A3) | sacrum, taped | 37 contacts |
| `run_lower_back.txt` | easy run, 28 s, 9 dropouts | sacrum, taped | 23 contacts (Original), 83–218 ms |
| `bounds_lower_back.txt` | = `rec_20261114_101300.txt` below | lower back | 9 flights 337–573 ms, contact 134–222 ms, 2 dropouts |
| `strides_ankle.txt` | = `rec_20261114_153626.txt` below | ankle | 5 contacts 210–290 ms |
| `skipping_drill_thigh.txt` | skipping drill, 17 s | thigh | cycles with range of motion 26–88° |
| `snatch_60kg.txt` | deadlift + two snatches at 60 kg | bar | 3 lifts; snatch peak 2.3–2.7 m/s |
| `squat_105kg_plate.txt` | = `squat_a_5.txt` below | plate | 2 reps, depth 53 cm |
| `legpress_ankle.txt`, `legpress_thigh.txt` | = the files of the same name below | ankle, thigh | see below |

`data/private/` holds real recordings and a copyrighted paper. It is **git-ignored**: it stays on
the computer where it was made and is never pushed. The regression suite uses these files when
present and skips the cases otherwise. Keep the file names free of people's names.

| File | What | Sensor position | Known results |
|---|---|---|---|
| `20261113204915.txt` | sensor at rest, 1000 samples (same as the embedded sample) | table | 200 Hz, no dropouts |
| `rec_20261114_101300.txt` | alternate single-leg bounds | unknown (probably lower back) | 2 Bluetooth dropouts; peaks to 16.7 g; flight ~455–525 ms, contact 180–320 ms |
| `rec_20261114_122557.txt` | short run | waistband, lower back; mounted upside down vs the bounds | 12 steps, 2.88 steps/s; Original contact 178 ms mean, Linear formula 190 ms; true run length unknown |
| `rec_20261114_152904.txt` | small bounces | ankle | ankle contacts 250, 255, 315 ms |
| `rec_20261114_153626.txt` | strides | ankle | ankle contacts 230, 210, 220, 230, 290 ms; strides ~830 ms; swing up to 3–4 g at the ankle |
| `sprint_20261217_set1…5.txt` | five runs of one session, taken from that day's sets file; sets 1–4 sled-resisted (15, 5, 2 and 2 kg), set 5 a progressive acceleration followed by a slowdown (maintainer, 2026-12-18); set 1 stops while slowing, set 3 starts mid-run, sets 4–5 end walking | lower back | no measured speed or distance; maintainer's estimate: set 5 about 10 m/s, set 4 lower; trial lengths not yet known; used for the tilt closure (`docs/validation.md`) |
| `squat_a_1…4.txt` | back squats, 2 reps per set; bar leaves the shoulders at the top | barbell | 2 reps each; depth 39–55 cm |
| `squat_a_5.txt` | back squat at 105 kg, 2 reps; sensor on a plate, hand spin before the set | barbell (plate) | 2 reps, depth 53 cm; the plate turned 1.6 °/s in the one block the gyro-offset estimate trusted, so “up” drifted 38° and one rep of 16 cm was found until the offset self-check (2026-12-16); also the window-independence check |
| `squat_b_1…3.txt` | back squats, 2 reps per set | barbell | 2 reps each; bar off the shoulders 170–250 ms |
| `squat_c_1.txt` | back squats, 2 reps | barbell | 2 reps; the bar rolled slowly on the rack (motivated the robust gyro offset) |
| `legpress_ankle.txt` | leg press push and release | ankle | sensor turns up to 340 °/s; force unreliable (warning) |
| `legpress_thigh.txt` | leg press push and release | thigh | as above |
| `Lubrano2026_contact_time.pdf` | the reference paper (J. Biomech. 206:113539) | — | copyrighted; for reading only |

Golden values for these files are in `tests/expected.json`.

When a new recording arrives, add it here with what it contains, the sensor position, and what
is known about it (number of reps, distance, speed, video).
