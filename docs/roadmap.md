# Roadmap and open questions

## Stated next steps

- **Athlete accounts**: the training day (Dec 2026) covers one day with several people and
  comparisons inside the day; bests across days and per-athlete offsets are still open
  (deferred by the maintainer: “I need to think more about what could be actually
  needed”). Ideas discussed: per-athlete storage of recordings and bests, comparison to bests,
  and a **personal contact-time offset** per athlete and mounting (the lower-back error is a
  stable personal offset; see `validation.md`). Storage options: IndexedDB in the page, or files
  in the chosen folder (portable, shareable). Ask before designing.

## Untested on real hardware or data

- Snatch setting (simulation only).
- Training day: the live flow (name, Start, Stop, saved into the folder as the set ends) is
  tested only in headless Chromium with opened files; on the phone, the Bluetooth stop and the
  folder write have not been tried together. Also open: a day spanning midnight keeps its first
  date; sets from a file with no date are stamped with the time of adding.
- Sensor on a plate: the lever-arm measurement and correction (algorithms §8a) are simulation
  only. Needed: a lifting set with the sensor on a plate, a hand spin of two or three turns with
  the bar at rest before the set, and ideally the same set with a second sensor on the collar.
- Jump squat untested on a real recording (simulation only). Also untested: going straight from
  a landing into the next jump (depth then measured from the last still moment), and a bar that
  bounces on the shoulders.
- Leg press with the sensor on the pad (simulation only; the available recordings were ankle and thigh).
- Thigh mode on a real drill.
- “Connect USB” with the real dongle; “Share file” button.
- Bluetooth range with the dongle.

## Recordings that would settle open questions

- Sprint speed needs a constraint from outside the sensor (docs/validation.md, 2026-12-19). To
  decide with the maintainer: a time at a marked distance (gate, video or stopwatch), or the
  measured distance from the start to where the runner stands still; then fit the drift so that
  the distance agrees (as in Gurchiek 2018, de Ruiter 2019), and validate it.
- Sprint speed and step length (lower back): one sprint with timing gates or 240 fps video over
  marked 10, 20, 30, 40 m, standing still before and after. The speed along the body (algorithms
  3c) closes within 1–3 m/s at the final still moment and has no reference; set 5 of 2026-12-17
  reads its top at about 23 m where the maintainer reports a rise to about 40 m.

1. A few running steps filmed at 240 fps side-on, with the lower-back sensor (and ideally the ankle
   sensor on another day) → the personal offset; check of the Linear formula on a sprinter.
2. A fast run/sprint with the ankle sensor (+ video) → ankle toe-off at speed above 25 km/h.
3. Maximal bounds with the ankle sensor → widen the touchdown window after the swing peak.
4. A real thigh drill; a real snatch; a leg press with the sensor on the pad.
5. A steady section of running with the sensor taped on the sacrum → Benson again. Open in the
   Benson port: the sign of the fore-aft axis taken from braking and push is wrong in 11 of 135
   dataset trials (9 at 25 km/h). (Lee 2010 was tried on 2026-12-21 and taken out of the interface:
   algorithms §12. A 240 fps video of a sprint would be the evidence needed to look at it again.)
6. The true length of the run `rec_20261114_122557` (asked, never answered) → horizontal
   speed/length check.
7. A few jump squats at a known load: 1–2 s still before the set, bar held tight on the
   shoulders, ideally with a phone video → check take-off, flight and both heights.

8. A sprint over a measured distance (cones at 10, 20, 30 m; still for 1–2 s before the start and
   before Stop; stopwatch or 240 fps video) and the true trial lengths of the five sprints of
   2026-12-17 → horizontal speed, distance and the trial-length cut, none of which has a reference.

## Offers made, not taken up

- First lift row in the thigh table.
- “Fastest three strides in a row” rate.
- Fixed bias correction for lower-back contact (superseded by the Linear formula option).
- Python receiver/dashboard on the laptop.
- Lee 2010 option for a fixed, known mounting (tried with the axis found from the data on 2026-12-21 and taken out of the interface the same day: algorithms §12).

## Known limitations worth working on

- Lower-back contact: a learned per-step model trained on a large public sacrum dataset (Bath, Carter et al. 2024, 50 runners, force treadmill), degraded to 200 Hz/±16 g and tested on the Lubrano dataset; a model trained on Lubrano's 10 runners does not beat the Linear formula (docs/validation.md, “Learned models and unexplored cues”). Alternatively a personal offset from 240 fps video at the speed of use (IQR ~17 ms on the dataset).

- **Dataset left foot: resolved 2026-12-21.** The authors corrected the left-foot photocell lists on
  2026-12-19; all “both feet” figures were recomputed (see `docs/validation.md`, “Left-foot reference”).
  Still unavailable: event times (the systems were not synchronised) and untrimmed IMU files.
- Horizontal velocity/displacement drift (no magnetometer; tilt error leaks gravity). Since
  2026-12-17 the tilt is closed between still moments (algorithms §3a); a run that does not end
  in a still moment is still uncorrected, and Bluetooth dropouts break the sum.
- Automatic step threshold (40% of the hardest landing) misses the softer first steps of a
  standing start, so the step count of a trial can be short (the note says so); since 2026-12-18
  a soft landing between two counted ones is filled in, but not those before the first counted one. The
  landings found by the contact rule would be a better count for the lower back; changing it
  moves golden values and the pairing used in the validation, so it was left for a decision.
- One landing counted as two steps (two peaks of total acceleration over the threshold inside one
  contact): the step count is one too high and the step time is split in two. Since 2026-12-21
  neither of the two steps shows a contact time (before, both showed the same one), so that
  contact is missing from the mean. Seen in 5 of the 135 photocell trials (10 contacts, 20 of 772
  step rows; 4 of the 5 trials at 25 km/h) and once in the bounds example. The page cannot tell
  this case from two real landings with no flight between them (the first steps of a start,
  where no contact time exists). Needs a rule in `detectSteps` that merges the two peaks, with
  the evidence rule 3 asks for.
- The contact rule still reads the “Vertical” trace without the tilt closure; with 10° of tilt
  at the end of a sprint that trace is not quite vertical there. Effect on contact not measured.
- Displacement trace can step after a landing in bar mode (per-rep numbers unaffected).
- 16 g clipping at the shank (hardest landing capped).
- Bar mode's still-block test can accept a slow, smooth stand-up as still, which biases the
  recording-wide gravity level (0.8% low on the jump-squat simulation). Squat is protected by the
  linear correction between still moments, Jump squat by its per-rep sum; Any lift and Snatch
  across a landing are not. Real recordings have more tremor, so the size there is unknown.
- A full-range leg press (feet stay on the pad) has no setting; LPSS is push and release only.

- **Two peaks per step in bounding drills (2026-12-18).** Bounding run (corsa balzata) of 2026-11-16
  (`Wit/`, lower back, before its dropout at 12.3 s): Steps finds 10 steps 330–645 ms apart, which
  the maintainer confirms is the drill’s timing (close to bounds; 4 steps/s is impossible). But the
  10 Hz vertical acceleration has a second peak of 1.8–2.7 g inside each step, so its stance peaks
  come every 0.20–0.26 s and the Jumps mode cuts each step into two “flights” (17 found). Steps
  keeps the step count right, but its contact and flight times (136 + 125 ms against a 450 ms step)
  are not credible either: part of the step is assigned to neither. Whether the extra peak is
  a split stance or movement of a loosely worn sensor in flight cannot be told from this early,
  low-quality recording. Needs a new recording, sensor taped, with 120 fps video. The standing
  alternate-leg triple jump of the same day is ambiguous too (7 flights, one of 77 ms). Neither is
  used in the paper.
