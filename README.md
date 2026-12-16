# Athletics IMU tool

An open-source tool for athletics training with a low-cost inertial sensor. One HTML file,
no server and no libraries, that runs offline in a phone browser, records from a WitMotion
WT9011DCL sensor (accelerometer and gyroscope, 200 Hz, ±16 g, ±2000 °/s) over Bluetooth or
USB, and turns the recordings into training numbers: running contact and flight times, jumps,
rapidity drills, barbell velocity and power, leg-press force. Nothing leaves the device.

The whole application is [`interface.html`](interface.html). Open it in Chrome, or host it on
GitHub Pages and add it to the phone's home screen.

## What it measures

| Mode | Sensor position | Reported |
|---|---|---|
| Running steps | lower back | contact and flight time per step, step rate, speed and length |
| Running steps | ankle (above the lateral malleolus) | contact and swing time per stride, stride rate |
| Rapidity drills | thigh | cycle rate, range of motion, knee-lift angle, rotation speeds |
| Jumps | lower back | contact, flight, height from flight time, reactive strength index |
| Squat, jump squat, snatch, any lift | barbell or plate | mean, propulsive and peak velocity, velocity loss, depth, flight and take-off velocity, pull and catch heights, force and power from the load, power-against-time plots |
| Leg press, push and release | sled | push time, release speed, force profile, peak and mean force, impulse, rate of force development, power |

In a training session the sensor is paired once; the only inputs are the athlete's name (from a
list kept on the device), the load, and the Start and Stop buttons. Each set is analysed as it
ends, listed with its best and mean rep against that athlete's previous set and best of the day,
charted, laid out in a comparison panel, and written to one file per athlete and day that holds
both the results and the raw recordings, so that any set can be reopened later or shared.

The page also opens the `.txt` and `.wplay` files of the WitMotion app, plots acceleration,
angular velocity, velocity and displacement on a true time axis with pinch zoom and two markers,
and shows the sensor's path in 3D.

## Accuracy

Only running contact time has a reference measurement. It was validated on the open dataset of
Lubrano et al. (J. Biomech. 206, 2026, 113539; [Running_IMU](https://github.com/MyriamLubrano/Running_IMU)):
ten runners at 15, 20 and 25 km/h over an OptoJump photocell walkway, 800 Hz sensors at the shank
and lower back. Each trial was reduced to this sensor's bandwidth (256 Hz, aliased), rate (200 Hz)
and range (±16 g) and run through the unmodified page in headless Chromium. Error is page minus
photocell contact time.

| Rule | Steps | Median | IQR | Within 20 ms |
|---|---|---|---|---|
| Ankle | 276 | −4 ms | 13 ms | 87% |
| Lower back, free-fall rule | 350 | −12 ms | 40 ms | 45% |
| Lower back, Benson 2019 port | 285 | +14 ms | 28 ms | 61% |

Compared trial by trial, without any pairing of steps, the ankle rule is within 20 ms of the
photocells in 95% of trials (median −3 ms). The lower-back rule is repeatable within a runner
(about 7 ms step to step) but carries an offset that changes with runner and speed, so it serves
to follow one athlete at one speed, not to compare athletes. The toe-off window of the ankle
rule was adjusted on this dataset, so its figures are slightly optimistic; sprinting, bounds and
hops are not covered. Every other measure is verified on synthetic recordings with known answers
(`tests/fixtures/`), not against a reference instrument. Full method, numbers and sensitivity
analyses: [`docs/validation.md`](docs/validation.md).

## Browser support

| Feature | Needs |
|---|---|
| Opening files, plots, analysis | any modern browser |
| Connect sensor (Bluetooth) | Chrome on Android, or Chrome/Edge on a computer |
| Connect USB (serial dongle) | Chrome/Edge on a computer |
| Saving into a chosen folder | a browser with folder access; otherwise files go to Downloads |

The connection features need the page opened as a normal page (hosted, or as a local file),
not inside another app's embedded viewer.

## Hosting on GitHub Pages

1. In the repository, open **Settings**, then **Pages**.
2. Under "Build and deployment", choose **Deploy from a branch**, branch `main`, folder `/ (root)`.
3. The page is then at `https://<user>.github.io/<repository>/interface.html`. On a phone, open
   it in Chrome and use "Add to Home screen".

## Repository layout

```
interface.html            the built page: what you open or host
build.py                  joins the sources into interface.html
src/template.html         page markup and styles
src/core.js               file readers and the time-axis rebuild (also runs in Node)
src/ui/                   the page, one module per concern (see docs/architecture.md)
sample/                   the recording shown when the page first opens
tests/                    Node tests for the readers; browser regression suite; simulated recordings
validation/               accuracy against the Lubrano et al. photocell dataset
docs/                     architecture, algorithms, validation, file formats, hardware, decisions, roadmap
data/                     your own recordings go in data/private/ (git-ignored)
```

## Development

```
pip install -r requirements.txt && python3 -m playwright install chromium   # once
python3 build.py                 # src/ -> interface.html
node tests/test_core.js          # readers and time axis
python3 tests/regression.py      # the whole page in headless Chromium, ~1 min
```

Edit the files in `src/`, never `interface.html`; commit the rebuilt page with the sources,
since it is the file that gets served. The regression suite checks simulated recordings with
known answers and golden values on real recordings when they are present. `CLAUDE.md` and
`.claude/skills/` brief an AI coding agent on the rules and workflows of the repository.

## Methods and credits

- The lower-back "Benson 2019" option is a JavaScript port of the algorithm of Benson, Clermont,
  Watari, Exley and Ferber, Sensors 19 (2019) 1483, https://doi.org/10.3390/s19071483, following
  the MATLAB adaptation in the REID package of Kiernan, Dunn Siino and Hawkins
  (https://github.com/DovinKiernan/REID_IMU_Running_Event_ID, GPL-3.0).
- The other rules (free fall, ankle, thigh, lifts, leg press) are this project's own; they are
  documented in [`docs/algorithms.md`](docs/algorithms.md).
- Validation data: Lubrano et al., J. Biomech. 206 (2026) 113539,
  https://github.com/MyriamLubrano/Running_IMU (MIT licence).

## Data format

The sensor sends 20-byte packets: `0x55 0x61`, then nine little-endian 16-bit values
(acceleration x, y, z in units of 16 g / 32768; angular velocity x, y, z in units of
2000 °/s / 32768; angle x, y, z in units of 180° / 32768). Samples arrive in bursts, so the page
spaces them evenly at the sensor's rate and marks real dropouts as gaps. File formats are in
[`docs/file-formats.md`](docs/file-formats.md).

## Licence

GPL-3.0. See [`LICENSE`](LICENSE).
