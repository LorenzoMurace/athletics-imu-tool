# Decision log

Design decisions taken for the way the software is used in training, in chronological order.
They are requirements, not accidents of the implementation: do not reverse one without
discussing it first.

## Page and files

| Date | Decision | Reason |
|---|---|---|
| 2026-11 | Single self-contained HTML file, no libraries, plain JavaScript | Works offline, from a phone's file manager, and can be hosted anywhere |
| 2026-11 | The time axis is rebuilt evenly at the sensor rate; dropouts are shaded | The phone app stamps bursts, not samples |
| 2026-11 | A typed recording name is used exactly (no “WitMotion_” prefix) | The name is the user's own label |
| 2026-11 | Files go directly into the chosen folder (no WitMotion subfolder) | The folder is chosen for the session |
| 2026-11 | Every panel can be hidden; the choice is remembered | Screen space on a phone |
| 2026-11 | Velocity and displacement in Up, Forward and Side with switchable horizontal axes; 3D view with a velocity arrow | Reading a run or a lift in the athlete's own directions |
| 2026-11 | GPL-3.0 licence | The Benson port derives from the GPL-3.0 REID code |
| 2026-12-17 | Ten real recordings are tracked in `data/examples/` under neutral names, one per function of the page, with opening instructions in the README; the reference paper's PDF stays out of every repository | The functions of the page can be seen without the sensor; the paper is copyrighted |

## Orientation

| Date | Decision | Reason |
|---|---|---|
| 2026-11 | “Up” is computed from still stretches anywhere in the recording, not from its first seconds | An athlete cannot be assumed to stand still at the start; this also fixed a window-start bug |
| 2026-11 | Advice in the page: stand still for 1–2 s in every recording | Needed for “up” and as velocity anchors |

## Running steps

| Date | Decision | Reason |
|---|---|---|
| 2026-11 | The ankle rule is the page's own design, not Schmidt 2016 | Better on the dataset; the published Schmidt code could not be run as released |
| 2026-11 | Lower-back contact: the Original free-fall rule is the default; Benson 2019 is kept as an option | Benson was unstable on a waistband recording |
| 2026-11-17 | Lower-back “Linear formula” added as a separate button, Original remaining the default | The formula read 190 ms on a field run, judged too high |
| 2026-12-06 | The “Linear formula” button stays out of the page (removed by commit 28a5eaf; the formula's code and help text remain) | Fewer choices on the screen; do not re-add it without a request |
| 2026-12-17 | Benson 2019 port: minimum spacing of the vertical peaks 0.20 s instead of the published 0.25 s | The published spacing merged sprint steps of 222–241 ms (algorithms §4c) |
| 2026-12-17 | Sprints: a “Trial length” in metres, typed like the load, limits the steps, the mean contact and the other numbers of the analysis, the summary and the set of the day to the trial; the slowdown stays visible in grey | Steps and mean contact must refer to the trial, not to the slowdown after it |
| 2026-12-18 | “End at rest” is on by default for sprints (Steps, lower back or ankle). It is kept off when the window has no still moment to start from or plainly ends mid-run (the page then says the end is not anchored); the switch overrides either way | Sprint results in the summary should be anchored to rest wherever that is possible |
| 2026-12-18 | Lower-back running speed is summed along the body's forward direction; step length is a two-stride mean; soft first steps of a start are counted | The earlier sum gave implausible step lengths (2.4–2.8 m in the slowdown) and missed steps at the start |
| 2026-12-19 | Sprint speed can be tied to a measured “Distance to the stop” (start to where the runner stands still); the correction is a scale factor since 2026-12-20 | An outside measurement is needed (validation); the first form, a parabola, left 0.2 m/s on the simulation |
| 2026-12-20 | A “Time at a mark” (metres and seconds from the first movement) can be typed for a lower-back sprint and constrains the speeds, alone or with the distance to the stop | A second outside measurement that is easy to take at the track |
| 2026-12-21 | “Lee 2010” was tried as a third selectable lower-back rule and taken out of the interface the same day: no button, no help text, no Today kind. The code of the port stays in `steps.js`, reachable only from a debug build, so that the comparison can be repeated (algorithms §12, validation.md) | On eight field recordings it timed 118 of 244 steps (Original 232, Benson 224), although on the dataset it paired 84% of the stances (−19 ms, IQR 24.3) |
| 2026-12-22 | Lower back, Original rule: where the rise to 2 g starts above the level, touchdown is the rise's slope extended down to the level, instead of the sample where the rise starts. Preferred to the midpoint variant, which cannot be told apart from it on the dataset, because the extension has no fitted constant | A contact read 22 ms short on a dataset trial (validation.md, “where initial contact is read”) |

## Drills, jumps and lifts

| Date | Decision | Reason |
|---|---|---|
| 2026-11 | Thigh Range = top minus the immediately previous low | The definition used in coaching these drills |
| 2026-11 | Squat: “bar off the shoulders” is reported; it is not a jump squat | In these squats the bar leaves the shoulders at the top through its own speed |
| 2026-11 | The squat depth threshold is adjustable, like the step threshold | Depth differs between athletes and exercises |
| 2026-11 | Snatch: controlled lowering, the bar is not dropped | How the lift is performed in the sessions the software serves |
| 2026-11 | Leg-press force only with the sensor on the pad; a warning otherwise | A sensor on the leg turns with the limb and moves far less than the pad |
| 2026-11-18 | Jump squat is its own setting; Squat (with “bar off the shoulders”) is unchanged | The recorded squat files are squats with the bar lifting off, not jump squats |
| 2026-11-18 | Jump squat load: the existing Load field; the notes explain bar + plates (bar power) against bar + body mass (system power); no body-mass field | One field is enough until a body-mass field is asked for |
| 2026-11-18 | The analysis mode “Bar” is named “Lifting” (internal name still `bar`) | The mode covers more than barbell lifts |
| 2026-11-18 | The leg-press button is named “LPSS”: the rule is push and release only, not valid for a full-range press | Release detection needs the force to drop to zero |
| 2026-11-18 | LPSS peak rate of force development over 10 ms instead of 20 ms | Short pushes |
| 2026-12-15 | A sensor on a plate is supported: the lever arm is measured automatically from a hand spin of the plate at rest; no distance field | Mounting on a plate is the simplest in practice, and the plate's rotation has to be accounted for |
| 2026-12-16 | Lifting: velocity is summed over the whole recording and the window only chooses the lifts (those whose rise starts inside it); a quiet second with the bar is a sure anchor; the gyroscope offset is kept only if it makes the still stretches' gravity agree | A 105 kg set was found only with some window starts, which must not happen |
| 2026-12-26 | A start beep from the page marks the recording (black vertical line, `Beep` column in the file); the time points of the push are chosen afterwards, in the analysis | A cleaner start signal than tapping the sensor |
| 2026-12-26 | The beep sounds at once on the operator's touch, with no random wait | The operator watching the set decides when it comes |
| 2026-12-27 | Force curve test in Today: a weight with several sets opens on a tap into one line per set, and a tap on a set picks out its curves | Asked by the maintainer, to compare a set done before a potentiating exercise with those after it |
| 2026-12-27 | Force curve test: a switch “From beep / From lift” sets where the times start; from the beep stays the first choice; each has its own three times | Asked by the maintainer: from the beep, ten real pushes of one weight lay up to 160 ms apart and the table read “< weight” under visible curves |
| 2026-12-27 | Force curve test: a “Smooth” switch on the graph, off at first, takes the band around each push's own ripple out of the force (band-stop about 7 Hz wide, on the push only), then the jitter above 30 Hz; a push without a clear ripple gets the 30 Hz cut only; readings, peak, the set of the day and summaries follow it | Chosen by the maintainer over a mean across one ripple period, which flattened the steep rise he wants to see, and over a version that kept the measured rise and joined it to that mean |
| 2026-12-27 | The three times of the force curve test are set by dragging their lines on the graph; always three, no adding or removing by tap | Asked by the maintainer after the first real session |
| 2026-12-27 | Every save is confirmed by a brief banner at the bottom (2.6 s, nothing to press, a swipe sends it away); the longer note next to the buttons stays | Asked by the maintainer |
| 2026-12-27 | The kilograms in Today and in the analysis are one number: showing a set fills both, a live recording takes those in Today, and kilograms typed without a trial length stay when going from Steps to a lift. Still cleared from a lift to Steps, and for a sled load (kilograms with a trial length) into a lift. This narrows the rule of 2026-12-18 | In the first real session a weight typed in Today was lost when the lift was chosen, and a file was named with another weight than its analysis |
| 2026-12-26 | The force curve test is a switch inside Squat and Jump squat, not a lift of its own, with squats and jumps kept apart in Today; the curves of all weights, from the beep to the end of the lift, are laid over each other below the table of Today, one colour per weight | It is a squat from pins; superimposing the loads shows the force–time ability |
| 2026-12-26 | The force curve test reports the time from the beep to the lift, force at three times chosen on the graph (300, 500 and 700 ms at first), the peak and the time to it; the curve ends where the push ends; a bar that has not lifted gives “less than its weight” | The question is force at a time; the reaction takes about 200 ms, so 300 ms is the first time worth reading |

## Training day

| Date | Decision | Reason |
|---|---|---|
| 2026-11 | Athlete accounts: not started | What is needed across days is still to be defined |
| 2026-12-15 | Training day block (“Today”): a name (and load), then Start and Stop only; sets listed with best and mean against the same person's previous set and best of the day; people alternate through chips; each set saved as it ends when a folder is chosen; “Save all” at the end; opened files can be added; the day survives a reload | Measuring must not interrupt the session |
| 2026-12-15 | One file per athlete and day (`<Who>_<date>.sets.json`, analysis plus recordings) written as each set ends, instead of one `.txt` per set; opening it later brings the sets back into Today | Sets are saved without action and can be consulted afterwards |
| 2026-12-16 | Athletes' names live in a roster on the device (IndexedDB), never in the code: a name joins the list with its first set or on Enter, and can be removed from its chip | The repository stays general; personal data stay on the device |
| 2026-12-18 | Sets of running count “steps”, not “reps”. The time of a trial is labelled “time” only (the distance is in the set's heading). Mean step length and top speed are in the set's table | Selected distances vary between trials; step length is informative |
| 2026-12-18 | A run with both a load (kg) and a trial length (m) is recorded as a sled trial: own kind (“…, sled”), compared with sled trials only; load in summary, day text, table file and file name. The load field shows in Steps as “Sled load”, and the load is cleared when switching between Lifting and Steps | Sled trials are not comparable with free sprints, and a bar load must never be taken for a sled load |
| 2026-12-20 | A set of the day follows every setting of the same analysis while it is on screen (contact rule, load, trial length, stop distance, mark, threshold, window, velocity options); this replaces the narrower rule of 2026-12-17, which followed the contact rule only. A different mode, placement or lift still waits for “Update this set” | The summary must agree with the settings shown below it; switching to Jumps to look must not turn a sprint set into a jump set |
