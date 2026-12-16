# Data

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
| `squat_a_1…4.txt` | back squats, 2 reps per set; bar leaves the shoulders at the top | barbell | 2 reps each; depth 39–55 cm |
| `squat_b_1…3.txt` | back squats, 2 reps per set | barbell | 2 reps each; bar off the shoulders 170–250 ms |
| `squat_c_1.txt` | back squats, 2 reps | barbell | 2 reps; the bar rolled slowly on the rack (motivated the robust gyro offset) |
| `legpress_ankle.txt` | leg press push and release | ankle | sensor turns up to 340 °/s; force unreliable (warning) |
| `legpress_thigh.txt` | leg press push and release | thigh | as above |
| `Lubrano2026_contact_time.pdf` | the reference paper (J. Biomech. 206:113539) | — | copyrighted; for reading only |

Golden values for these files are in `tests/expected.json`.

When a new recording arrives, add it here with what it contains, the sensor position, and what
is known about it (number of reps, distance, speed, video).
