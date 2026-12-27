"""Regenerates tests/fixtures/sim-forcecurve-20.txt, -60.txt, -100.txt, -160.txt, -jump-60.txt, -ripple-jump-40.txt and -ripple-100.txt (WitMotion .txt format with the
page's Beep and Sync columns). Run from the repo root:
    python3 tests/fixtures/generators/gen_forcecurve.py
160 kg is more than the 1500 N of this athlete, so it never lifts. Prints the true values the regression suite checks against.

A bar on pins, pushed at a beep, three times per weight. After a reaction (170-230 ms, different each
time) the push on the bar grows as F = 1500 N x (1 - exp(-t / 0.12 s)); the bar lifts when F passes
its weight, m g, so the true time from the start of the push to lift-off is
-0.12 ln(1 - m g / 1500 N): 16.8, 59.7 and 127.6 ms at 20, 60 and 100 kg. After lift-off a = F/m - g
(at most 8 m/s2) for 0.25 s, then the bar slows, stops, and is lowered onto the pins.
Link: samples in bursts of 10, 25-55 ms late; questions reach the sensor in 8-15 ms, so the bracket of
the beep is not centred on the truth: one constant error of about 5-10 ms is part of the simulation."""
import os, sys, math, datetime as dt
import numpy as np
HERE = os.path.dirname(os.path.abspath(__file__)); G = 9.80665; F = 2000; fs = 200; FM = 1500.0; TAU = 0.12; SEED = 26; OUT = os.path.join(HERE, '..')
if len(sys.argv) > 1:     # another athlete: maximum N, time constant s, seed, folder
    FM, TAU, SEED, OUT = float(sys.argv[1]), float(sys.argv[2]), int(sys.argv[3]), sys.argv[4]
rng = np.random.default_rng(SEED)

def quint(T, p0, v0, a0, p1):
    """acceleration of the quintic from (p0, v0, a0) to (p1, 0, 0) in T seconds"""
    A = np.array([[T**3, T**4, T**5], [3*T*T, 4*T**3, 5*T**4], [6*T, 12*T*T, 20*T**3]])
    c = np.linalg.solve(A, [p1 - p0 - v0*T - a0*T*T/2, -v0 - a0*T, -a0]); t = np.arange(int(round(T*F)))/F
    return a0 + 6*c[0]*t + 12*c[1]*t*t + 20*c[2]*t**3

def ring(u, f, z):
    """the bar on a spring (its own bending, or the body under it): its acceleration when the push asks for u"""
    w = 2*math.pi*f; s = sd = 0.0; out = np.zeros(len(u))
    for k in range(len(u)):
        out[k] = -w*w*s - 2*z*w*sd; sd += (out[k] - u[k])/F; s += sd/F
    return out

def make(mass, jump=False, spring=None):
    acc = [0.0]*int(2*F); beeps = []; truth = []; clean = {}
    if mass*G >= FM:      # too heavy: the bar only trembles on the pins (0.01 g) while it is pushed
        for rep in range(3): beeps.append(len(acc)/F + 0.0013); t = np.arange(3*F)/F; acc += list(0.01*G*np.sin(2*math.pi*8*t)*(t > 0.2)*(t < 1.5))
    for rep in range(3 if mass*G < FM else 0):
        beeps.append(len(acc)/F + 0.0013); rt = rng.uniform(0.17, 0.23); tl = -TAU*math.log(1 - mass*G/FM)
        n0 = int(round((beeps[-1] + rt + tl)*F)); acc += [0.0]*(n0 - len(acc)); truth.append(rt + tl)
        t = np.arange(int(0.25*F))/F; up = np.minimum(FM*(1 - np.exp(-(t + tl)/TAU))/mass - G, 8.0)
        if spring: clean[n0] = up; up = ring(up, *spring)
        v = up.sum()/F; p = (np.cumsum(up)/F).sum()/F
        if jump:         # push to take-off, free flight, landing with straight legs, back onto the pins
            x = np.concatenate([up, np.linspace(up[-1], -G, int(0.04*F))]); v = x.sum()/F
            x = np.concatenate([x, np.full(int(round(2*v/G*F)), -G)]); land = np.sin(np.pi*(np.arange(int(0.12*F)) + 0.5)/int(0.12*F))
            x = np.concatenate([x, -x.sum()*land/land.sum()]); p = (np.cumsum(x)/F).sum()/F
            acc += list(x) + [0.0]*int(0.6*F) + list(quint(1.6, p, 0, 0, 0)) + [0.0]*int(1.2*F); continue
        T = 2.2*v/G + 0.12; top = p + v*T*0.45
        acc += list(up) + list(quint(T, p, v, up[-1], top)) + [0.0]*int(0.4*F) + list(quint(1.6, top, 0, 0, 0)) + [0.0]*int(1.2*F)
    a = np.array(acc)[::F//fs]; N = len(a)
    c, s = math.cos(0.4), math.sin(0.4); f = a/G + 1
    A = np.c_[s*f, np.zeros(N), c*f] + rng.normal(0, 0.004, (N, 3)); A = np.round(A*2048)/2048
    W = rng.normal(0, 0.15, (N, 3)) + [0.2, -0.15, 0.1]
    t0 = dt.datetime(2026, 12, 26, 18, mass % 60, 0); st = lambda x: (t0 + dt.timedelta(seconds=x)).isoformat(timespec='milliseconds')
    arr = [((k//10)*10 + 9)/fs + rng.uniform(0.025, 0.055) for k in range(0, N, 10)]
    sync = {}
    for b in beeps:
        for q in range(7):
            ask = b + 0.02 + 0.2*q; sync[math.ceil((ask + rng.uniform(0.008, 0.015))*fs)] = ask
    bi = 0
    with open(os.path.join(OUT, 'sim-forcecurve-%s%s%d.txt' % ('ripple-' if spring else '', 'jump-' if jump else '', mass)), 'w', encoding='utf-8', newline='') as fo:
        fo.write('time\tDeviceName\tAccX(g)\tAccY(g)\tAccZ(g)\tAsX(°/s)\tAsY(°/s)\tAsZ(°/s)\tAngleX(°)\tAngleY(°)\tAngleZ(°)\tBeep\tSync\r\n')
        for k in range(N):
            at = arr[k//10]; bp = ''
            if bi < 3 and at >= beeps[bi]: bp = st(beeps[bi]); bi += 1
            fo.write(st(at) + '\tWT901BLE67\t' + '\t'.join('%.4f' % x for x in A[k]) + '\t' + '\t'.join('%.3f' % x for x in W[k]) + '\t0.000\t0.000\t0.000\t' + bp + '\t' + (st(sync[k]) if k in sync else '') + '\r\n')
    v = np.cumsum(acc)/F
    if not truth: print(mass, 'kg: never lifts'); return
    at = lambda s: [round(mass*(acc[int(round((b + s)*F))] + G)) if s >= x else '<%d' % round(mass*G) for b, x in zip(beeps, truth)]
    print(mass, 'kg: force at 300 ms', at(0.3), 'at 500 ms', at(0.5), 'at 700 ms', at(0.7), 'N')
    if spring:        # what the legs did, without the vibration: the truth for "Smooth"
        n0s = sorted(clean); rd = lambda d: [round(mass*(clean[n][int(d*F)] + G)) for n in n0s]
        print(mass, 'kg, bar on a spring of %.1f Hz (period %.0f ms): push without the vibration, 50 / 100 / 150 / 200 ms after the lift' % (spring[0], 1000/spring[0]/math.sqrt(1 - spring[1]**2)), rd(0.05), rd(0.1), rd(0.15), rd(0.2), 'N; highest', round(mass*(max(clean[n].max() for n in n0s) + G)), 'N')
    # the push ends where the force falls back to the weight; its peak is the highest force before that
    end = [x + next(k for k in range(int(0.1*F), F) if acc[int(round((b + x)*F)) + k] < 0)/F for b, x in zip(beeps, truth)]
    pk = [x + int(np.argmax(acc[int(round((b + x)*F)):int(round((b + e)*F))]))/F for b, x, e in zip(beeps, truth, end)]
    print(mass, 'kg: end of the push (ms)', [round(x*1000) for x in end], 'peak at (ms)', [round(x*1000) for x in pk])
    print(mass, 'kg: lift-off after the beep (ms)', [round(x*1000, 1) for x in truth], 'push to lift-off %.1f ms' % (tl*1000), 'peak force %.0f N' % (mass*(max(max(acc[int(round((b + x)*F)):int(round((b + e)*F))]) for b, x, e in zip(beeps, truth, end)) + G)), 'peak velocity %.3f m/s' % v.max())

for m in (20, 60, 100, 160): make(m)
print('jumps from pins'); make(60, True)
print('a bar that vibrates'); make(40, True, (11.5, 0.04)); make(100, False, (7.0, 0.05))
