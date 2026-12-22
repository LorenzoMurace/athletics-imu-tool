"""Regenerates tests/fixtures/sim-run-foreaft.txt (a simulated recording in the WitMotion .txt format).
Run from the repo root:  python tests/fixtures/generators/gen_run_foreaft.py
Prints the true values the regression suite checks against.

Steady running with the sensor on the lower back, made for the contact rules that read the
fore-aft acceleration (Lee 2010): 16 steps, one every 0.300 s, no still moment (like a trial cut
out of a run, so the page has to find the direction of running from the steps themselves).

Body, per step with touchdown at T: the vertical force is a half sine from T - 0.010 s to
T + 0.150 s whose mean over the step is body weight (peak 2.945 g), and nothing in flight. Fore-aft:
a braking pulse of 2.5 g at T (Gaussian, 6 ms), a push of 1.36 g at T + 0.100 s (15 ms) that gives
the braking back, and a small backward bump of 0.9 g at toe-off, T + 0.150 s (6 ms). Sideways:
0.4 g towards alternate sides at T + 0.050 s (20 ms).

Sensor: x up, y left, z backwards as in the dataset of Lubrano et al., then pitched 15 degrees
(the backward axis tips up, as on a pelvis) and rolled 5 degrees; noise 0.004 g and 0.15 deg/s,
gyroscope offsets of a few tenths of a degree per second.

Truth: 16 touchdowns at 0.300, 0.600, ... 4.800 s, each toe-off 0.150 s later, contact 150 ms.
On the pitched sensor axis the braking peak and the toe-off bump sit on the rising and falling
vertical force, so either event can read one sample (5 ms) off."""
import os
import numpy as np, datetime as dt
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "sim-run-foreaft.txt")
fs = 200; N = 1040; STEP = 0.300; T0 = 0.300; NSTEPS = 16; CT = 0.150
t = np.arange(N) / fs
gauss = lambda c, s: np.exp(-0.5 * ((t - c) / s) ** 2)
fwd = np.zeros(N); left = np.zeros(N); up = np.zeros(N)
A = np.pi / 2 * STEP / 0.160
for k in range(NSTEPS):
    T = T0 + k * STEP
    m = (t >= T - 0.010) & (t <= T + 0.150)
    up[m] += A * np.sin(np.pi * (t[m] - (T - 0.010)) / 0.160)
    fwd += -2.5 * gauss(T, 0.006) + 1.36 * gauss(T + 0.100, 0.015) - 0.9 * gauss(T + CT, 0.006)
    left += (0.4 if k % 2 else -0.4) * gauss(T + 0.050, 0.020)
body = np.column_stack([fwd, left, up])          # specific force in g: forwards, left, up


def Rx(a): c, s = np.cos(a), np.sin(a); return np.array([[1, 0, 0], [0, c, -s], [0, s, c]])
def Ry(a): c, s = np.cos(a), np.sin(a); return np.array([[c, 0, s], [0, 1, 0], [-s, 0, c]])


M = Rx(np.radians(5)) @ Ry(np.radians(15))
S = np.array([M @ [0, 0, 1], M @ [0, 1, 0], M @ [-1, 0, 0]])   # rows: the sensor's x, y, z axes in body axes
rng = np.random.default_rng(20261221)
acc = body @ S.T + rng.normal(0, 0.004, (N, 3))
gyr = rng.normal(0, 0.15, (N, 3)) + np.array([0.3, -0.2, 0.25])
t0 = dt.datetime(2026, 12, 21, 10, 0, 0)
with open(OUT, 'w', encoding='utf-8', newline='') as fo:
    fo.write('time\tDeviceName\tAccX(g)\tAccY(g)\tAccZ(g)\tAsX(°/s)\tAsY(°/s)\tAsZ(°/s)\tAngleX(°)\tAngleY(°)\tAngleZ(°)\r\n')
    for i in range(N):
        ts = (t0 + dt.timedelta(seconds=(i // 10) * 0.05)).isoformat(timespec='milliseconds')
        fo.write(ts + '\tWT901BLE67\t' + '\t'.join('%.4f' % x for x in acc[i]) + '\t' + '\t'.join('%.3f' % x for x in gyr[i]) + '\t0.000\t0.000\t0.000\r\n')
print('16 touchdowns at %.3f s + k x %.3f s; toe-off %.3f s later; contact %.0f ms; step time %.0f ms' % (T0, STEP, CT, CT * 1000, STEP * 1000))
print('sensor backward axis (z) in body axes: %s; mean reading (g): %s' % (np.round(S[2], 3), np.round(acc.mean(0), 3)))
