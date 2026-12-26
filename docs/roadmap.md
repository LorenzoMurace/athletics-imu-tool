# Roadmap and open questions

What is not yet done, tested or known. Accuracy figures referred to here are in `validation.md`,
rules in `algorithms.md`.

## Planned

- **Athlete accounts.** The training day covers one day with several people and comparisons
  inside the day; bests across days are open. Options considered: per-athlete storage of
  recordings and bests (IndexedDB in the page, or files in the chosen folder, which are portable
  and shareable), comparison with bests, and a personal contact-time offset per athlete and
  mounting (much of the lower-back error is a stable personal offset). The requirements are to
  be defined before any design.

## Not yet tested on hardware or real recordings

- Training day: the live flow (name, Start, Stop, saved into the folder as the set ends) is
  tested only in headless Chromium with opened files; on a phone, the Bluetooth stop and the
  folder write have not been tried together. A day spanning midnight keeps its first date; sets
  from a file with no date are stamped with the time of adding.
- Sensor on a plate: the lever-arm measurement and correction (algorithms §8a) are tested on
  simulation and on one field set. Needed: the same set with a second sensor on the collar.
- Jump squat: going straight from a landing into the next jump (depth is then measured from the
  last still moment), and a bar that bounces on the shoulders.
- Leg press with the sensor on the pad (simulation only; the available recordings are ankle and
  thigh).
- Start beep: tested in headless Chromium with a simulated packet stream only. To verify on hardware:
  that the sensor answers the questions without dropouts in the stream (over Bluetooth on a computer
  no ± was obtained on 2026-12-26; the live line now reports the reason), the same over the USB
  dongle, and the delay of the sound against the mark. For the last, hold the sensor against the
  loudspeaker, or film phone and sensor at 240 fps with sound; ten beeps give the constant and its
  spread.
- Force curve test: simulation only. Needed: two rounds of six pushes with the empty bar and six at 60%, to
  measure repeatability, and ideally some pushes on a force plate.
- “Connect USB” with the dongle, its Bluetooth range, and the “Share file” button.

## Recordings that would settle open questions

1. Running steps filmed side-on at 240 fps with the lower-back sensor (and the ankle sensor on
   another day): the personal offset, and a check of the Linear formula on a sprinter.
2. A sprint with the ankle sensor and video: ankle toe-off above 25 km/h.
3. Maximal bounds with the ankle sensor: the touchdown window after the swing peak.
4. A steady run with the sensor taped on the sacrum: the Benson port, where the sign of the
   fore-aft axis taken from braking and push is wrong in 11 of 135 dataset trials (9 at 25 km/h).
   The same video would be the evidence needed to reconsider Lee 2010 (algorithms §12).
5. Jump squats at a known load, with 1–2 s still before the set, the bar held tight on the
   shoulders and a phone video: take-off, flight and both heights.
6. A sprint over a measured distance (cones at 10, 20, 30 and 40 m; still for 1–2 s before the
   start and before Stop; timing gates or 240 fps video): horizontal speed, step length, distance
   and the trial-length cut, none of which has a reference. Sprint speed needs a constraint from
   outside the sensor (validation, 2026-12-19); the speed along the body (algorithms §3c) closes
   within 1–3 m/s at the final still moment.
7. A bounding run with the sensor taped and 120 fps video (see “Two peaks per step” below).

## Considered and not adopted

- A first-lift row in the thigh table.
- A “fastest three strides in a row” rate.
- A fixed bias correction for lower-back contact (superseded by the Linear formula).
- A Python receiver and dashboard on a laptop.
- Lee 2010 as a selectable rule (tried on 2026-12-21 and taken out of the interface the same
  day: algorithms §12).

## Known limitations

- **Lower-back contact time.** The error carries an offset that changes with runner and speed.
  Two directions are open: a learned per-step model trained on a large public sacrum dataset
  (Carter et al. 2024, 50 runners, force treadmill), reduced to 200 Hz and ±16 g and tested on the
  Lubrano dataset (a model trained on that dataset's ten runners does not beat the Linear
  formula: validation, “Learned models and unexplored cues”); or a personal offset from 240 fps
  video at the speed of use (IQR about 17 ms on the dataset).
- **Reference dataset.** The left-foot photocell lists were corrected by the authors on
  2026-12-19 and all “both feet” figures recomputed (validation, “Left-foot reference”). Event
  times (the systems were not synchronised) and untrimmed sensor files are not available.
- **Horizontal velocity and displacement drift** (no magnetometer; a tilt error leaks gravity).
  The tilt is closed between still moments (algorithms §3a); a run that does not end in a still
  moment is uncorrected, and Bluetooth dropouts break the sum.
- **Step count at a start.** The automatic step threshold (40% of the hardest landing) misses the
  softer first steps of a standing start, so the step count of a trial can be short (the page
  says so). A soft landing between two counted ones is filled in, but not those before the first
  counted one. The landings found by the contact rule would be a better count for the lower
  back; changing it moves golden values and the pairing used in the validation.
- **One landing counted as two steps** (two peaks of total acceleration over the threshold inside
  one contact): the step count is one too high, the step time is split in two, and neither step
  shows a contact time, so that contact is missing from the mean. Seen in 5 of the 135 photocell
  trials (10 contacts, 20 of 772 step rows; 4 of the 5 trials at 25 km/h) and once in the bounds
  example. The page cannot tell this case from two real landings with no flight between them (the
  first steps of a start). It needs a rule in `detectSteps` that merges the two peaks, with
  evidence on the dataset.
- **Two peaks per step in bounding drills.** In a bounding run recorded at the lower back, Steps
  finds the correct 10 steps 330–645 ms apart, but the 10 Hz vertical acceleration has a second
  peak of 1.8–2.7 g inside each step, so the Jumps mode cuts each step into two flights, and the
  contact and flight times of Steps (136 + 125 ms against a 450 ms step) leave part of the step
  unassigned. Whether the extra peak is a split stance or movement of a loosely worn sensor
  cannot be told from that recording.
- The contact rule reads the “Vertical” trace without the tilt closure; with 10° of tilt at the
  end of a sprint that trace is not quite vertical there. The effect on contact time has not
  been measured.
- The displacement trace can step after a landing in Lifting mode (per-repetition numbers are
  unaffected).
- Clipping at 16 g at the shank caps the hardest landings.
- The still-block test of Lifting mode can accept a slow, smooth stand-up as still, which biases
  the recording-wide gravity level (0.8% low on the jump-squat simulation). Squat is protected
  by the linear correction between still moments and Jump squat by its per-repetition sum; Any
  lift and Snatch across a landing are not.
- A full-range leg press (feet staying on the pad) has no setting; LPSS is push and release only.
