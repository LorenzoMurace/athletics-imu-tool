#!/usr/bin/env python3
"""Re-implementation of Gurchiek et al. 2018 (Sports Eng 21:389-399) sprint velocity from one sacrum MIMU.
Step 1 orientation, step 2 heading detrend (zero-mean heading), step 3 model-based velocity correction.
Adaptations, all stated: no magnetometer (heading reference = mean heading over the sprint, which the
detrend imposes anyway; forward axis = direction of the horizontal velocity summed over the first second);
orientation filter = gyro strapdown with still-period bias and accelerometer update only near 1 g (their
Kalman filter's appendix is not available); foot contacts from the page's own lower-back rule."""
import numpy as np, json, sys
from scipy.optimize import least_squares
from scipy.signal import butter, filtfilt
G = 9.80665; D = np.pi / 180
VM_B, TAU_B = (4.97, 11.75), (0.49, 1.51)   # mean +- 3 SD of the photocell constants in the paper (8.36+-1.13 m/s, 1.00+-0.17 s)

def load(path):
    a, w = [], []
    for ln in open(path, encoding='utf-8').read().splitlines()[1:]:
        c = ln.split('\t')
        if len(c) >= 8: a.append([float(x) for x in c[2:5]]); w.append([float(x) for x in c[5:8]])
    return np.array(a), np.array(w)

def qmul(p, q):
    return np.array([p[0]*q[0]-p[1]*q[1]-p[2]*q[2]-p[3]*q[3], p[0]*q[1]+p[1]*q[0]+p[2]*q[3]-p[3]*q[2],
                     p[0]*q[2]-p[1]*q[3]+p[2]*q[0]+p[3]*q[1], p[0]*q[3]+p[1]*q[2]-p[2]*q[1]+p[3]*q[0]])
def rot(Q, v):   # world-from-sensor quaternions (N,4) applied to vectors (N,3)
    w, x, y, z = Q.T
    R = np.stack([np.stack([1-2*(y*y+z*z), 2*(x*y-w*z), 2*(x*z+w*y)], -1),
                  np.stack([2*(x*y+w*z), 1-2*(x*x+z*z), 2*(y*z-w*x)], -1),
                  np.stack([2*(x*z-w*y), 2*(y*z+w*x), 1-2*(x*x+y*y)], -1)], 1)
    return np.einsum('nij,nj->ni', R, v)
def q_attitude(u):   # rotation taking sensor-frame "up" u onto world z, axis horizontal (heading 0)
    u = u / np.linalg.norm(u); ax = np.cross(u, [0, 0, 1]); s = np.linalg.norm(ax); ang = np.arctan2(s, u[2])
    if s < 1e-9: return np.array([1., 0, 0, 0])
    ax /= s; return np.r_[np.cos(ang/2), ax*np.sin(ang/2)]

def still_interval(a, t, t_before):
    """1-s interval of minimal summed accelerometer variance, ending before t_before (paper 2.1.2)"""
    fs = 1 / np.median(np.diff(t)); m = int(round(fs)); best, k0 = 1e9, 0
    for k in range(0, int(np.searchsorted(t, t_before)) - m):
        v = a[k:k+m].var(0).sum()
        if v < best: best, k0 = v, k
    return k0, k0 + m

def orient(a, w, t, k0, k1, KP=0.0, gate=0.1):
    """gyroscope strapdown from the still interval (bias = mean gyro there), forwards and backwards;
    with KP > 0, an accelerometer update (Mahony-type) on samples whose total acceleration is within gate of 1 g,
    standing in for the measurement update of the paper's Kalman filter"""
    gb = w[k0:k1].mean(0); q0 = q_attitude(a[k0:k1].mean(0))
    N = len(a); Q = np.zeros((N, 4)); Q[k0] = q0
    def step(q, k, kn):
        dt = t[kn] - t[k]; o = ((w[k] + w[kn]) / 2 - gb) * D
        if KP and abs(np.linalg.norm(a[kn]) - 1) < gate:
            qw, x, y, z = q; up = np.array([2*(x*z - qw*y), 2*(y*z + qw*x), 1 - 2*(x*x + y*y)])   # world z in the sensor frame
            o = o + KP * np.cross(a[kn] / np.linalg.norm(a[kn]), up) * np.sign(dt)
        on = np.linalg.norm(o); h = on * dt
        if on > 1e-12:
            q = qmul(q, np.r_[np.cos(h/2), o/on*np.sin(h/2)]); q /= np.linalg.norm(q)
        return q
    for k in range(k0, N - 1): Q[k+1] = step(Q[k], k, k+1)
    for k in range(k0, 0, -1): Q[k-1] = step(Q[k], k, k-1)
    return Q, gb

def heading(Q): return 2 * np.arctan2(Q[:, 3], Q[:, 0])
def set_heading(Q, alpha):
    a0 = heading(Q); Qb = np.array([qmul(np.r_[np.cos(-x/2), 0, 0, np.sin(-x/2)], q) for x, q in zip(a0, Q)])   # attitude part
    return np.array([qmul(np.r_[np.cos(x/2), 0, 0, np.sin(x/2)], q) for x, q in zip(alpha, Qb)])

def lowpass(x, fs, fc=1.0):
    b, a_ = butter(2, fc / (fs / 2)); return filtfilt(b, a_, x, padlen=min(len(x) - 1, 3 * max(len(a_), len(b))))
def fit(tt, vv, fs):
    vf = lowpass(vv, fs) if len(vv) > 15 else vv
    r = least_squares(lambda p: p[0] * (1 - np.exp(-tt / p[1])) - vf, [8, 1.0], bounds=([VM_B[0], TAU_B[0]], [VM_B[1], TAU_B[1]]))
    return r.x, (r.fun ** 2).sum() / len(tt)

def gurchiek(a, w, t, contacts, t_start_guess, detrend=True, stop_at=40.0, end_t=None, KP=0.0, gate=0.1, close_tilt=False):
    fs = 1 / np.median(np.diff(t)); k0, k1 = still_interval(a, t, t_start_guess)
    Q, gb = orient(a, w, t, k0, k1, KP, gate)
    if close_tilt:   # NOT in the paper: the page's tilt closure against the still moment after the stop
        fsr = 1 / np.median(np.diff(t)); m = int(round(fsr)); kc = int(np.searchsorted(t, end_t)) if end_t else k1
        best, e0 = 1e9, None
        for k in range(kc, len(t) - m):
            vv = a[k:k+m].var(0).sum()
            if vv < best: best, e0 = vv, k
        if e0 is not None and best < 0.05:
            g = rot(Q[e0:e0+m], a[e0:e0+m]).mean(0); g /= np.linalg.norm(g)
            ax = np.cross(g, [0, 0, 1]); ang = np.arcsin(np.linalg.norm(ax)); ax /= np.linalg.norm(ax)
            E = np.concatenate([[0], np.cumsum(((w[1:] - gb) * D) ** 2 @ np.ones(3))]); c = e0 + m // 2
            f = np.clip((E - E[k1]) / (E[c] - E[k1]), 0, 1); info_tilt = np.degrees(ang)
            Q = np.array([qmul(np.r_[np.cos(x * ang / 2), ax * np.sin(x * ang / 2)], q) for x, q in zip(f, Q)])
    kend = len(t) - 1 if end_t is None else int(np.searchsorted(t, end_t))
    al = np.unwrap(heading(Q)); info = {'still': (t[k0], t[k1]), 'gb': gb, 'tilt_closed': locals().get('info_tilt')}
    if detrend:   # linear detrend of the heading over the sprint: zero mean, no trend
        sl = slice(k1, kend + 1); p = np.polyfit(t[sl], al[sl], 1)
        info['heading_drift_deg_per_s'] = np.degrees(p[0]); info['heading_range_deg'] = np.degrees(np.ptp(al[sl]))
        al = al - np.polyval(p, t)
    else: al = al - al[k1:kend + 1].mean()
    Q = set_heading(Q, al)
    aw = rot(Q, a) * G; aw[:, 2] -= G * np.linalg.norm(a[k0:k1].mean(0))
    # forward axis of the track: direction of the horizontal velocity summed over the first second after the still interval
    k2 = min(kend, k1 + int(fs)); vh = np.trapezoid(aw[k1:k2, :2], t[k1:k2], axis=0); f = vh / np.linalg.norm(vh)
    af = aw[:, :2] @ f
    v = np.zeros(len(t)); v[1:] = np.cumsum((af[1:] + af[:-1]) / 2 * np.diff(t)); v -= v[k1]
    # sprint start: first sample after the still interval where v exceeds mean + 1 SD of v between the still
    # interval and a first estimate of the start (here: first time v > 0.5 m/s)
    kg = k1 + int(np.argmax(v[k1:] > 0.5)); seg = v[k1:max(kg, k1 + 2)]
    ks = k1 + int(np.argmax(v[k1:] > seg.mean() + seg.std())); v -= v[ks]; v[:ks] = 0
    vraw = v.copy(); ts = t[ks]
    sk = [int(np.searchsorted(t, c)) for c in contacts if c > ts and t[min(len(t)-1, int(np.searchsorted(t, c)))] <= t[kend]]
    # pick the subset (start -> contact j, j >= 3) that best resembles the model
    E = {}
    for j in range(2, len(sk)):
        sl = slice(ks, sk[j] + 1); E[j] = fit(t[sl] - ts, v[sl], fs)
    if not E: return dict(info, t=t, v=v, vraw=vraw, ks=ks, note='too few contacts')
    jb = min(E, key=lambda j: E[j][1]); info['best_subset_contact'] = jb + 1; info['model_at_best'] = E[jb][0]
    (vm, tau), Eprev = E[jb]; corr_end = None; info['G'] = []
    p = np.zeros(len(t)); p[1:] = np.cumsum((v[1:] + v[:-1]) / 2 * np.diff(t)); p -= p[ks]
    for j in range(jb + 1, len(sk)):
        a_, b_ = sk[j - 1], sk[j]
        if p[a_] >= stop_at: corr_end = t[a_]; break
        _, Ek = fit(t[ks:b_ + 1] - ts, v[ks:b_ + 1], fs)
        vmod_b = vm * (1 - np.exp(-(t[b_] - ts) / tau)); s = np.arange(b_ - a_ + 1) / (b_ - a_)
        lraw = v[a_] + (v[b_] - v[a_]) * s; lmod = v[a_] + (vmod_b - v[a_]) * s; Gk = Ek / (Ek + Eprev)
        dv = Gk * (lmod - lraw); v[a_:b_ + 1] += dv; v[b_ + 1:] += dv[-1]; info['G'].append(round(Gk, 2))
        (vm, tau), Eprev = fit(t[ks:b_ + 1] - ts, v[ks:b_ + 1], fs)
        p[1:] = np.cumsum((v[1:] + v[:-1]) / 2 * np.diff(t)); p -= p[ks]
    info.update(vm=vm, tau=tau, corr_end=corr_end)
    return dict(info, t=t, v=v, vraw=vraw, ks=ks, p=p)


# ---------- run on the maintainer's sprints (data/private, git-ignored) ----------
# Contacts and the time axis come from the page itself: build the debug page first
# (python3 build.py --debug --out build/viewer-test.html), then
#   python3 validation/gurchiek2018.py data/private/sprint_20261217_set5.txt [...]
if __name__ == '__main__':
    import asyncio, os
    from playwright.async_api import async_playwright
    ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    async def page_steps(files):
        out = {}
        async with async_playwright() as pw:
            b = await pw.chromium.launch(); pg = await (await b.new_context(viewport={'width': 390, 'height': 844})).new_page()
            await pg.goto('file:///' + os.path.join(ROOT, 'build', 'viewer-test.html').replace('\\', '/')); await pg.wait_for_timeout(400)
            await pg.click('[data-mode="steps"]'); await pg.click('[data-place="trunk"]')
            for f in files:
                name = os.path.basename(f)
                async with pg.expect_file_chooser() as fc: await pg.click('#open')
                await (await fc.value).set_files(os.path.abspath(f))
                await pg.wait_for_function('window.__viewer.state().file==%s' % json.dumps(name)); await pg.wait_for_timeout(400)
                st = json.loads(await pg.evaluate('JSON.stringify(window.__viewer.state())'))
                out[f] = (np.array(await pg.evaluate('window.__viewer.time()')), [r['t'] for r in st['an']['rows']], st['vel'])
            await b.close()
        return out
    files = sys.argv[1:]
    for f, (t, contacts, vel) in asyncio.run(page_steps(files)).items():
        a, w = load(f)
        for KP, ct in ((0, False), (0.5, False), (2, False), (0, True)):
            r = gurchiek(a, w, t, contacts, contacts[0], end_t=contacts[-1], KP=KP, close_tilt=ct)
            if 'p' not in r: print(os.path.basename(f), r.get('note')); continue
            v, p, ts = r['v'], r['p'], t[r['ks']]; kl = int(np.searchsorted(t, contacts[-1]))
            at = lambda x: '%.2f' % (t[int(np.argmax(p >= x))] - ts) if p[:kl].max() >= x else '-'
            print('%-26s KP %-3s closure %-5s | raw peak %5.1f | model from contacts 1-%s: vm %.2f tau %.2f | peak %5.2f m/s | 10/20/30/40 m at %s s | page: peak %.2f, distance %.1f' % (
                os.path.basename(f), KP, ct, r['vraw'][:kl].max(), r['best_subset_contact'], r['vm'], r['tau'], v[:kl].max(), ' '.join(at(x) for x in (10, 20, 30, 40)), vel['peakH'], vel['dEndH']))
