"""Regenerates tests/fixtures/sim-sprint.txt (a simulated recording in the WitMotion .txt format).
Run from the repo root:  python3 tests/fixtures/generators/gen_sprint.py
Prints the true values the regression suite checks against.

A sprint from a standing start with the sensor on the lower back: 1.5 s still, about 4.5 s of
acceleration to 8.7 m/s, about 4.5 s of slowing down, a stop, 1.5 s still.

Body: every step is a short fall, a contact and a rise (apex to apex). During contact the vertical
force is a sin^3 pulse that gives back the step's momentum, the mean horizontal acceleration of
the run is applied (only the ground can push), and a braking-then-propulsion wave with zero mean
rides on it. Step rate 3.0 + 0.165 v per second and contact time 0.20 - 0.011 v seconds follow the
speed v. The trunk leans forward with the acceleration (0.9 x atan(a / g)), rolls 6 degrees and
yaws 8 degrees once per stride, a quarter of a stride apart, and pitches 3 degrees once per step.

Sensor: mounted turned on the body, reads the specific force and the rotation rate averaged over
each 5 ms sample, with the usual noise and gyroscope offset.

Gyroscope error (invented): on the maintainer's sprints the orientation summed from the gyroscope
ended 6 to 19 degrees off after a run, and the cause is not known. To have a recording with
known speed and distance in which the same thing happens, the simulated gyroscope reads its x
axis 14% high and its z axis 12% low. That is far more than a real scale error; it is only a way
to get a tilt drift of the measured size (here about 9 degrees at the end of the run), and it
does not build up in exactly the way the page's correction assumes."""
import os, json
import numpy as np, datetime as dt
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "sim-sprint.txt")
G = 9.80665; F = 2000; fs = 200; h = 1.0 / F
VMAX = 9.0; TAU = 1.3; TA = 4.5; TD = 4.5; STILL = 1.5; TRIAL = 20.0


def Rx(a): c, s = np.cos(a), np.sin(a); return np.array([[1, 0, 0], [0, c, -s], [0, s, c]])
def Ry(a): c, s = np.cos(a), np.sin(a); return np.array([[c, 0, s], [0, 1, 0], [-s, 0, c]])
def Rz(a): c, s = np.cos(a), np.sin(a); return np.array([[c, -s, 0], [s, c, 0], [0, 0, 1]])


def mean_acc(t):
    """Mean forward acceleration of the run (m/s^2) at time t from its start."""
    if t < TA:
        return VMAX / TAU * np.exp(-t / TAU) * (1 - np.exp(-t / 0.15))
    s = (t - TA) / TD
    return -VA * 6 * s * (1 - s) / TD if s < 1 else 0.0


# speed reached at the end of the acceleration (needed by the slowing-down profile)
VA = 0.0
for i in range(int(TA * F)):
    VA += mean_acc(i * h) * h

ax, az, phase, amp = [], [], [], []      # world acceleration (m/s^2), stride phase (steps), oscillation size 0..1
steps = []                                # one dict per step: touchdown, toe-off (s from the start of the file)


def hold(sec):
    n = int(round(sec * F)); ax.extend([0.0] * n); az.extend([0.0] * n)
    phase.extend([phase[-1] if phase else 0.0] * n); amp.extend([0.0] * n)


hold(STILL)
t_run0 = len(ax) * h
v = 0.0; k = 0
while True:
    t = len(ax) * h - t_run0
    if t > TA + TD - 0.25:
        break
    T = 1.0 / (3.0 + 0.165 * v); tc = 0.20 - 0.011 * v; tf = T - tc
    n1 = int(round(tf / 2 * F)); nc = int(round(tc * F)); n3 = int(round(tf / 2 * F)); n = n1 + nc + n3
    Tn = n * h; tcn = nc * h
    A = G * Tn / (tcn * 4 / (3 * np.pi))                      # sin^3 pulse that returns g x T of momentum
    x = (np.arange(nc) + 0.5) / nc
    am = np.mean([mean_acc(t + j * h) for j in range(0, n, 20)])
    B = 0.6 * G * min(1.0, v / VMAX + 0.2)
    a_z = np.r_[np.full(n1, -G), -G + A * np.sin(np.pi * x) ** 3, np.full(n3, -G)]
    a_x = np.r_[np.zeros(n1), am * Tn / tcn - B * np.sin(2 * np.pi * x), np.zeros(n3)]
    td = len(ax) * h + n1 * h
    steps.append(dict(td=td, to=td + tcn, contact=tcn))
    ax.extend(a_x); az.extend(a_z)
    phase.extend(k + np.arange(n) / n); amp.extend([min(1.0, v / 4.0)] * n)
    v += am * Tn; k += 1
# the stop: a smooth pulse that takes away what is left of the forward speed, on both feet
ax_a = np.array(ax); v_left = np.sum(ax_a) * h
n = int(0.4 * F); x = (np.arange(n) + 0.5) / n
ax.extend(-v_left / 0.4 * (np.pi / 2) * np.sin(np.pi * x)); az.extend([0.0] * n)
phase.extend([float(k)] * n); amp.extend(list(amp[-1] * (1 - x) ** 2))
hold(STILL)

ax = np.array(ax); az = np.array(az); phase = np.array(phase); amp = np.array(amp); N = len(ax)
tt = np.arange(N) * h
vx = np.cumsum(ax) * h; px = np.cumsum(vx) * h; vz = np.cumsum(az + 0) * h
# oscillation size changes smoothly (no jumps in rotation rate)
ker = np.hanning(int(0.3 * F)); ker /= ker.sum(); amp = np.convolve(amp, ker, mode='same')
# lean follows the mean acceleration, smoothed over a stride
am_t = np.array([mean_acc(t - t_run0) if t_run0 <= t else 0.0 for t in tt[::20]]); am_t = np.repeat(am_t, 20)[:N]
ker2 = np.hanning(int(0.5 * F)); ker2 /= ker2.sum()
lean = 0.9 * np.arctan(np.convolve(am_t, ker2, mode='same') / G)
roll = np.radians(6) * amp * np.sin(np.pi * phase)
yaw = np.radians(8) * amp * np.cos(np.pi * phase)
pitch = lean + np.radians(3) * amp * np.sin(2 * np.pi * phase)

RM = Rx(np.radians(95)) @ Rz(np.radians(8)) @ Ry(np.radians(-6))     # sensor on the body
acc_s = np.zeros((N, 3)); gyr_s = np.zeros((N, 3)); Rp = None
for i in range(N):
    R = Rz(yaw[i]) @ Ry(pitch[i]) @ Rx(roll[i]) @ RM
    acc_s[i] = R.T @ np.array([ax[i], 0.0, az[i] + G]) / G
    if Rp is not None:
        dR = Rp.T @ R
        gyr_s[i] = np.array([dR[2, 1] - dR[1, 2], dR[0, 2] - dR[2, 0], dR[1, 0] - dR[0, 1]]) / 2 / h
    Rp = R
gyr_s = np.degrees(gyr_s)
# the sensor averages each 5 ms sample
M = N // (F // fs); q = F // fs
acc_o = acc_s[:M * q].reshape(M, q, 3).mean(1); gyr_o = gyr_s[:M * q].reshape(M, q, 3).mean(1)
gyr_true = gyr_o.copy()
gyr_o = gyr_o * np.array([1.14, 1.0, 0.88])                           # the invented gyroscope error
rng = np.random.default_rng(23)
acc_o = acc_o + rng.normal(0, 0.004, (M, 3))
gyr_o = gyr_o + rng.normal(0, 0.15, (M, 3)) + np.array([0.2, -0.15, 0.1])
acc_o = np.clip(np.round(acc_o * 2048) / 2048, -16, 16)

t0 = dt.datetime(2026, 12, 17, 18, 0, 0)
with open(OUT, 'w', encoding='utf-8', newline='') as fo:
    fo.write('time\tDeviceName\tAccX(g)\tAccY(g)\tAccZ(g)\tAsX(°/s)\tAsY(°/s)\tAsZ(°/s)\tAngleX(°)\tAngleY(°)\tAngleZ(°)\r\n')
    for i in range(M):
        ts = (t0 + dt.timedelta(seconds=(i // 10) * 0.05)).isoformat(timespec='milliseconds')
        fo.write(ts + '\tWT901BLE67\t' + '\t'.join('%.4f' % x for x in acc_o[i]) + '\t' + '\t'.join('%.3f' % x for x in gyr_o[i]) + '\t0.000\t0.000\t0.000\r\n')


# ---- truths
def tilt_end(gyr):
    """Angle (degrees) by which 'up', carried from the first still moment with this gyroscope, is off at the end."""
    qv = np.array([1.0, 0, 0, 0]); up0 = acc_o[:200].mean(0); up0 /= np.linalg.norm(up0)
    for i in range(1, M):
        o = np.radians((gyr[i] + gyr[i - 1]) / 2) / fs; a = np.linalg.norm(o)
        if a > 0:
            d = np.r_[np.cos(a / 2), o / a * np.sin(a / 2)]
            w, x, y, z = qv; e, f, g2, hh = d
            qv = np.array([w * e - x * f - y * g2 - z * hh, w * f + x * e + y * hh - z * g2, w * g2 - x * hh + y * e + z * f, w * hh + x * g2 - y * f + z * e])
    w, x, y, z = qv
    Rm = np.array([[1 - 2 * (y * y + z * z), 2 * (x * y - w * z), 2 * (x * z + w * y)], [2 * (x * y + w * z), 1 - 2 * (x * x + z * z), 2 * (y * z - w * x)], [2 * (x * z - w * y), 2 * (y * z + w * x), 1 - 2 * (x * x + y * y)]])
    ge = Rm @ acc_o[-200:].mean(0)
    return float(np.degrees(np.arccos(np.clip(ge @ up0 / np.linalg.norm(ge), -1, 1))))


i_trial = int(np.argmax(px >= TRIAL)); t_trial = i_trial * h
i_move = int(np.argmax(vx > 0.5))
inside = [s for s in steps if s['td'] <= t_trial]
truth = dict(duration=round(M / fs, 2), peak_speed=round(float(vx.max()), 3), distance=round(float(px[-1]), 2), end_speed=round(float(vx[-1]), 4),
             steps=len(steps), run_start=round(t_run0, 3), trial_m=TRIAL, trial_reached_s=round(t_trial, 3), trial_time_from_first_movement=round(t_trial - i_move * h, 3),
             steps_in_trial=len(inside), mean_contact_in_trial_ms=round(1000 * float(np.mean([s['contact'] for s in inside])), 1),
             mean_contact_all_ms=round(1000 * float(np.mean([s['contact'] for s in steps])), 1),
             peak_total_acc_g=round(float(np.linalg.norm(acc_o, axis=1).max()), 2), peak_gyro=round(float(np.abs(gyr_o).max()), 0),
             tilt_error_at_end_true_gyro_deg=round(tilt_end(gyr_true), 2), tilt_error_at_end_this_gyro_deg=round(tilt_end(gyr_o - np.array([0.2, -0.15, 0.1])), 2))
print(json.dumps(truth, indent=1))
print('speed at each landing (m/s):', ' '.join('%.2f' % vx[int(s['td'] * F)] for s in steps))
