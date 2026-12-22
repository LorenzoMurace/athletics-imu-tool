"""Why does the page's Benson port not reproduce the −9 ms (IQR 26) that Lubrano et al. 2026 report?

Runs a Python copy of the port's core (src/ui/steps.js: bensonCore, itself a port of the REID
adaptation of Benson's code) on the dataset's lower-back signals, changing one factor at a time:
sampling (800 Hz as recorded, or reduced to 200 Hz and ±16 g), fore-aft axis (each horizontal
sensor axis and sign, i.e. a known mounting), minimum spacing of the vertical peaks (0.25 s as
published, 0.20 s as shipped), and a minimum peak height (none as published, 1.5 g as shipped).
Scored with the same pairing as the page (pairing.pair_lb). This is a diagnosis, not a score of the
page: the page's own figures come from page_eval.py.

    python3 validation/benson_factors.py
"""
import json, os, sys, tempfile
import numpy as np
from scipy.signal import butter, filtfilt
from dataset import trials, degrade, G, HERE
from pairing import pair_lb, META

meta = json.load(open(META))


def peaks_apart(x, dist, min_h=None):
    c = [i for i in range(1, len(x) - 1) if x[i] > x[i - 1] and x[i] >= x[i + 1] and (min_h is None or x[i] >= min_h)]
    c.sort(key=lambda i: -x[i]); keep = []
    for p in c:
        if all(abs(q - p) >= dist for q in keep): keep.append(p)
    return sorted(keep)


def core(ap, vt, P, fs):
    IC, TC = {}, {}

    def tc_jerk(lo, ic, sig):
        mx = lo + int(np.argmax(ap[lo:ic + 1])); J = np.diff(sig[mx:ic + 1]) * fs
        if len(J) < 3: return mx
        best = -1
        for i in range(1, len(J) - 1):
            if J[i] > J[i - 1] and J[i] >= J[i + 1] and (best < 0 or J[i] > J[best]): best = i
        if best < 0:
            ig = int(np.ceil(len(J) / 10)); a0, b0 = (ig, len(J) - ig) if len(J) > 2 * ig else (0, len(J))
            best = a0 + int(np.argmax(J[a0:b0]))
        return mx + best

    for k in range(1, len(P)):
        a, b = P[k - 1], P[k]
        locs = [i for i in range(a + 1, b) if ap[i] < ap[i - 1] and ap[i] <= ap[i + 1]]
        if not locs:
            ic = a + int(np.argmin(ap[a:b + 1])); IC[k] = ic; TC[k - 1] = tc_jerk(a, ic, ap)
        elif len(locs) == 1:
            ic = locs[0]; IC[k] = ic; TC[k - 1] = tc_jerk(a, ic, ap)
        else:
            locs = locs[::-1]
            order = sorted(range(len(locs)), key=lambda r: (ap[locs[r]], r)); rank = [0] * len(locs)
            for pos, r in enumerate(order): rank[r] = pos + 1
            low = min(range(len(locs)), key=lambda i: ((rank[i] + i + 1) / 2, i))
            ic = locs[low]; IC[k] = ic
            prev = IC.get(k - 1, 0); rest = [q for q in locs[low + 1:] if abs(q - prev) / fs >= 0.1]
            TC[k - 1] = max(rest) if rest else tc_jerk(a, ic, vt)
    ics = [IC[q] for q in sorted(IC)]; tcs = [TC[q] for q in sorted(TC)]
    while tcs and ics and tcs[0] < ics[0]: tcs.pop(0)
    while ics and tcs and ics[-1] > tcs[-1]: ics.pop()
    return list(zip(ics, tcs))


def run(fs_out, axis, sign, gap, min_h):
    res = {}
    for v, k, A, W, st, sd in trials('lower_back'):
        nm = 'lb_%s_%d.txt' % (v, k)
        if nm not in meta: continue
        if fs_out == 200: A, W = degrade(A, W)
        a = A / G; fs = fs_out
        u = a.mean(0); u /= np.linalg.norm(u)                      # vertical: mean acceleration (no still period in a trial)
        hz = [i for i in np.argsort(np.abs(u))[:2]]                 # the two sensor axes closest to horizontal
        e = np.zeros(3); e[hz[axis]] = 1; e -= (e @ u) * u; e /= np.linalg.norm(e)
        b, c = butter(4, 10 / (fs / 2))
        vt = filtfilt(b, c, a @ u); ap = sign * filtfilt(b, c, a @ e)
        P = peaks_apart(vt, max(1, round(gap * fs)), min_h)
        if len(P) < 3: res[nm] = []; continue
        out = []
        for ic, tc in core(ap, vt, P, fs):
            ct = (tc - ic) / fs
            out.append([ic / fs, tc / fs if 0.05 <= ct <= 0.6 else None])
        res[nm] = out
    f = os.path.join(tempfile.gettempdir(), 'benson_factor.json'); json.dump(res, open(f, 'w'))
    RR, RL, cov, info = pair_lb(f); R = RR + RL
    e = np.array([r['est'] - r['ref'] for r in R]); sp = np.array([r['v'] for r in R]); tot = cov['R'][1] + cov['L'][1]
    if len(e) < 20: return 'too few paired (%d)' % len(e), None
    by = ' / '.join('%+.0f (%.0f)' % (np.median(e[sp == s]), np.subtract(*np.percentile(e[sp == s], [75, 25]))) if (sp == s).sum() > 3 else 'n/a' for s in ('v15', 'v20', 'v25'))
    return 'n %3d (%2.0f%%)  median %+6.1f  IQR %5.1f  within 20 ms %2.0f%%  | by speed %s | trials paired %d' % (
        len(e), 100 * len(e) / tot, np.median(e), np.subtract(*np.percentile(e, [75, 25])), 100 * (abs(e) <= 20).mean(), by, info['aligned']), np.median(e)


if __name__ == '__main__':
    print('Lubrano et al. 2026, Benson at the lower back, 800 Hz: median -9, IQR 26, 2% missed; by speed -15 (81) / -7 (24) / -8 (18)')
    print('fore-aft axis: each of the two near-horizontal sensor axes (0, 1), each sign')
    for fs in (800, 200):
        for axis in (0, 1):
            for sign in (1, -1):
                for gap, mh in ((0.25, None), (0.20, 1.5)):
                    s, _ = run(fs, axis, sign, gap, mh)
                    print('%3d Hz  axis %d %s  spacing %.2f s  height %-4s  %s' % (fs, axis, '+' if sign > 0 else '-', gap, mh, s))
