# Data

`data/examples/` is **tracked and public**: ten recordings chosen as examples
of every function of the page, renamed to say what they contain and free of personal data (the
files carry only the sensor's name and time stamps). `README.md` says how to open each one.

| File | What | Sensor position | Known results |
|---|---|---|---|
| `sled_sprint_lower_back_unloaded.txt` | sled sprint, four-point start, no load (A1 in `docs/validation.md`) | sacrum, taped | 33 contacts; step time 222–241 ms from step 10 |
| `sled_sprint_lower_back_10kg.txt` | the same with 10 kg on the sled (A3) | sacrum, taped | 37 contacts |
| `run_lower_back.txt` | easy run, 28 s, 9 dropouts | sacrum, taped | 23 contacts (Original), 83–218 ms |
| `bounds_lower_back.txt` | alternate single-leg bounds | lower back | 9 flights 337–573 ms, contact 134–222 ms, 2 dropouts |
| `strides_ankle.txt` | running strides | ankle | 5 contacts 210–290 ms |
| `skipping_drill_thigh.txt` | skipping drill, 17 s | thigh | cycles with range of motion 26–88° |
| `snatch_60kg.txt` | deadlift + two snatches at 60 kg | bar | 3 lifts; snatch peak 2.3–2.7 m/s |
| `squat_105kg_plate.txt` | back squat at 105 kg, two repetitions, hand spin of the plate before the set | plate | 2 reps, depth 53 cm |
| `legpress_ankle.txt`, `legpress_thigh.txt` | leg press, push and release | ankle, thigh | the sensor turns up to 340 °/s at the ankle, so force is flagged as unreliable there |

Recordings of your own belong in `data/private/`, which is git-ignored: it stays on the computer
where the recordings were made and is never pushed. The regression suite uses the files it finds
there and skips the corresponding cases otherwise. Keep a catalogue of them in
`data/private/README.md` (what each recording contains, the sensor position, and what is known
about it: repetitions, distance, speed, video), and keep file names free of people's names.
