# Test fixtures (simulated recordings with known answers)

All in the WitMotion `.txt` format with bursty timestamps like the real app (10 samples per stamp).

| File | Simulates | True values (checked by `tests/regression.py`) |
|---|---|---|
| `sim-velocity.txt` | a still start, then a jump with known motion | peak up velocity 1.96 m/s; peak horizontal 1.47 m/s; up displacement 0.785 m; horizontal 0.735 m |
| `sim-bar.txt` | 4 barbell reps with decreasing speed | peak within 1% and mean ~5% high at acceptance; now golden values |
| `sim-thigh.txt` | rapid skipping, thigh sensor | 3.00 cycles/s; range (top − previous low) 80°; 755 °/s peak |
| `sim-snatch.txt` | two snatches from the floor, controlled lowering, bar rotating 120° in the turnover | peak 2.05 m/s; peak height 1.091 m; drop 0.255 m; catch 0.836 m; finish 1.304 m |
| `sim-snatch-plate.txt` | the same two snatches with the sensor on a plate's face, 12.21 cm from the bar axis; a hand spin of the plate (1.9 turns) with the bar on the floor before the set; the plate turns 120° in each turnover and spins on the sleeve (0.8 turns/s, slowing) after each catch | lever arm 0.1221 m; the same lift truths as `sim-snatch.txt`; uncorrected, the sensor point's velocity is off by up to 2.1 / 2.4 m/s |
| `sim-jumpsquat.txt` | three jump squats, bar tight on the shoulders, tilted and rocking sensor: countermovement from standing (unweighting down to 0.52–0.61 g), push, flight, 30 ms landing impact, absorb, slow stand, 1.5 s pause | take-off velocity 1.2 / 1.5 / 1.8 m/s; flight 0.2447 / 0.3059 / 0.3671 s; height (both ways) 7.34 / 11.47 / 16.52 cm; depth from standing 0.35 / 0.40 / 0.45 m |
| `sim-forcecurve-20.txt`, `-60`, `-100`, `-160` | a bar on pins pushed at a beep, three pushes per weight, with Beep and Sync columns and a late, jittery link | lift-off after the beep 216.3 / 200.9 / 190.9, 229.9 / 269.1 / 251.9, 333.4 / 297.8 / 317.5 ms; peak force 356 / 1068 / 1435 N; peak velocity 2.135 / 1.864 / 0.806 m/s; force at 300, 500 and 700 ms, end of the push and time to peak printed by the generator; 160 kg never lifts |
| `sim-forcecurve-jump-60.txt` | three jumps from pins at 60 kg after a beep, with flight and landing | lift-off 253.1 / 249.5 / 280.5 ms, end of the push 521 / 517 / 548 ms after the beep; peak force of the push 1068 N; peak velocity 1.756 m/s |
| `sim-forcecurve-ripple-jump-40.txt`, `-ripple-100.txt` | pushes from pins with the bar on a spring (11.5 Hz at 40 kg, jumps; 7 Hz at 100 kg), so that the measured force carries a ripple | push without the vibration: 712 N flat at 40 kg (as measured, peak 903 N); peak 1435 N at 100 kg; ripple period 87 ms at 40 kg |
| `sim-sprint.txt` | a sprint from a standing start, lower-back sensor: 1.5 s still, 4.5 s of acceleration, 4.5 s of slowing, a stop, 1.5 s still; trunk leaning with the acceleration and rolling, yawing and pitching with the stride; a gyroscope read 14% high on x and 12% low on z (invented, to make “up” drift 8.75° over the run as measured on real sprints) | peak speed 7.77 m/s; distance 42.17 m; 34 steps; 20 m reached 3.70 s after the first movement, with 15 landings. Not a contact-time fixture: the smooth force pulse makes the free-fall rule read about 43 ms short |
| `sim-legpress-pad.txt` | sensor on a leg-press pad, 150 kg on a 45° rail, three pushes | peak force 3200 / 3600 / 4000 N; release speed 1.669 / 1.749 / 1.856 m/s; push time 0.248 / 0.209 / 0.187 s |
| `sim-run-foreaft.txt` | steady running, lower-back sensor pitched 15° and rolled 5°, no still moment: 16 steps 0.300 s apart, each with a braking pulse at touchdown, a push, and a small backward bump at toe-off | 16 touchdowns at 0.300 s + k × 0.300 s; toe-off 0.150 s later; contact 150 ms (port of Lee 2010, kept for validation and not offered in the page; either event may read one sample off on the pitched axis) |

Generators: `generators/gen_run_foreaft.py`, `generators/gen_snatch.py`, `generators/gen_snatch_plate.py`, `generators/gen_legpress.py`, `generators/gen_jumpsquat.py`, `generators/gen_forcecurve.py`, `generators/gen_sprint.py` (deterministic: they
reproduce the fixture files byte for byte and print the truths). The generators for velocity, bar
and thigh were not kept; those files are frozen.

For the leg press, “release” is where the foot's force returns to zero (end of the push), not
where the sled is fastest: between the two, the foot still pushes with less than the weight.

When adding a simulation: make it physical (integrate a force or acceleration profile), add noise
and a gyro offset like the real sensor (0.004 g, 0.15 °/s, offsets of a few tenths of °/s), use a
non-trivial sensor orientation, and write its truths here and as `truth(...)` checks.
