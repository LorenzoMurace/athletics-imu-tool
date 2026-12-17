# Decision log

Choices made with the maintainer. Do not reverse them without asking.

| Date | Decision | Why |
|---|---|---|
| 2026-11 | Single self-contained HTML file, no libraries, plain JS | Works offline, from a phone's file manager, hostable anywhere; the maintainer wants a DIY interface under their control |
| 2026-11 | Rebuild an even time axis at the sensor rate; shade dropouts | Phone app stamps bursts, not samples |
| 2026-11 | Typed recording name used exactly (no “WitMotion_” prefix) | Maintainer's request |
| 2026-11 | Files go directly into the chosen folder (no WitMotion subfolder) | Maintainer's request |
| 2026-11 | “Up” from still stretches anywhere in the recording, not the first seconds | Maintainer: “I will be moving for sure”; fixed a window-start bug |
| 2026-11 | Advice: stand still 1–2 s in every recording | Needed for “up” and velocity anchors |
| 2026-11 | Ankle rule is the page's own design, not Schmidt 2016 | Better on the dataset; Schmidt not reproducible |
| 2026-11 | Lower-back contact: Original free-fall rule default; Benson 2019 kept as an option | Benson unstable on waistband data |
| 2026-11-17 | Lower-back “Linear formula” as a separate button, Original stays default | Maintainer asked for two distinct buttons; formula reads 190 ms on the maintainer's run, judged too high |
| 2026-11 | Thigh Range = top minus the immediately previous low | Maintainer's definition |
| 2026-11 | Squat: “bar off the shoulders”, not jump squat | Maintainer: the bar lifts from the shoulders through its speed at the end |
| 2026-11 | Squat depth threshold adjustable like the step threshold | Maintainer's request |
| 2026-11 | Snatch: controlled lowering, bar not dropped | Maintainer's description of how they lift |
| 2026-11-18 | Jump squat as its own setting; Squat (with “bar off the shoulders”) unchanged | Maintainer's request; the recorded squat files are squats with the bar lifting off, not jump squats |
| 2026-11-18 | Jump squat load: the existing Load field, notes explain bar + plates (bar power) vs bar + body mass (system power); no body-mass field | Maintainer's request: add one only on request |
| 2026-11-18 | Analysis mode button “Bar” renamed “Lifting” (internal name still `bar`) | Maintainer's request |
| 2026-11-18 | Leg press button renamed “LPSS”: the rule is push and release only, not valid for a full-range press | Maintainer asked; checked that release detection needs the force to drop to zero |
| 2026-11-18 | LPSS peak RFD over 10 ms instead of 20 ms | Maintainer's request |
| 2026-12-06 | “Linear formula” contact button stays out of the page (removed by commit 28a5eaf; the formula's code and help text remain) | Maintainer confirmed when asked after the Jump squat restore; do not re-add it unless he asks |
| 2026-11 | Leg press force only with the sensor on the pad; warn otherwise | Leg sensors turn with the limb and move far less than the pad |
| 2026-11 | Velocity/Displacement in Up, Forward, Side with switchable horizontal axes; 3D view with velocity arrow | Maintainer's request |
| 2026-11 | Every panel can be hidden; choice remembered | Maintainer's request |
| 2026-11 | GPL-3.0 licence suggested | Benson port derives from GPL-3.0 REID code |
| 2026-11 | Athlete accounts: not started | Maintainer wants to think about what is needed first |
| 2026-12-15 | Training day block ("Today"): a name (and load), then Start and Stop only; sets listed with best and mean against the same person's previous set and best of the day; people alternate through chips; each set saved as it ends when a folder is chosen; "Save all" at the end; opened files can be added; the day survives a reload. No athlete accounts yet | Maintainer's request, in these words: press start and stop, the name of the person going, eventually their load, and see the time series of the day in the same interface |
| 2026-12-17 | Ten real recordings are tracked in `data/examples/` under neutral names, one per function of the page, with opening instructions in the README, so that the page's functions can be seen without the sensor; the reference paper's PDF stays out of every repository | Maintainer: “some representative data of ours should be renamed professionally and uploaded in the repo” |
| 2026-12-17 | Benson 2019 port: minimum spacing of the vertical peaks 0.20 s instead of the published 0.25 s, so that it segments sprint steps (222–241 ms) one by one; Benson's sprint result stays out of the paper | Maintainer, after the check in algorithms §4c: “Leave Benson out, but change implementation to minimum spacing 0.2” |
| 2026-12-16 | Lifting: velocity is summed over the whole recording and the window only chooses the lifts (those whose rise starts inside it); a quiet second with the bar is a sure anchor; the gyroscope offset is kept only if it makes the still stretches’ gravity agree | Maintainer, on a 105 kg set found only with some window starts: “It must not happen” |
| 2026-12-16 | Athletes' names live in a roster on the device (IndexedDB), never in the code: a name joins the list with its first set or on Enter, and can be removed from its chip; the repository stays general | Maintainer: "everything in the repo must be general, with a local ledger of added names" |
| 2026-12-15 | One file per athlete and day (`<Who>_<date>.sets.json`, analysis plus recordings) written as each set ends, instead of one `.txt` per set; opening it later brings the sets back into Today | Maintainer's description of the intended use: sets "automatically saved in a composite file per each athlete, which also allows subsequent consultation" |
| 2026-12-15 | Sensor on a plate is supported: the lever arm is measured automatically from a hand spin of the plate at rest, no distance field | Maintainer mounts the sensor on plates “for simplicity” and asked for the plate's rotation to be accounted for |
