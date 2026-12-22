"""Benson et al. 2019, original code, on the dataset's lower-back trials.

The code published with the paper (Sensors 19:1483, Supplementary Files, "GED Functions") is not
in this repository (no licence stated): download it from the paper's page and unzip it somewhere.

    python3 validation/benson_original.py export <workdir>     # one CSV per trial: t (ms), ML, AP (+front), VT (g), 800 Hz, 10 Hz low-pass
    matlab -batch "cd validation; benson_original_run('<workdir>/in','<workdir>/out','<GED Functions>',2)"   # 2 = published window; 0 = window shrunk to the trial
    python3 validation/benson_original.py score <workdir> w20  # or w0

Vertical: mean acceleration of the trial. Fore-aft: the sensor axis found in benson_factors.py
(second most horizontal axis, reversed). Scored with the page's pairing (pairing.pair_lb).
"""
import json, os, sys, tempfile
import numpy as np
from scipy.signal import butter, filtfilt
from dataset import trials, G
from pairing import pair_lb, META

meta = json.load(open(META))
cmd, work = sys.argv[1], sys.argv[2]
if cmd == 'export':
    os.makedirs(os.path.join(work, 'in'), exist_ok=True); os.makedirs(os.path.join(work, 'out'), exist_ok=True)
    for v, k, A, W, st, sd in trials('lower_back'):
        nm = 'lb_%s_%d' % (v, k)
        if nm + '.txt' not in meta: continue
        a = A / G; u = a.mean(0); u /= np.linalg.norm(u); hz = list(np.argsort(np.abs(u))[:2])
        def ax(i):
            e = np.zeros(3); e[hz[i]] = 1; e -= (e @ u) * u; return e / np.linalg.norm(e)
        b, c = butter(4, 10 / 400)
        M = np.column_stack([np.arange(len(a)) * 1.25, filtfilt(b, c, a @ ax(0)), -filtfilt(b, c, a @ ax(1)), filtfilt(b, c, a @ u)])
        np.savetxt(os.path.join(work, 'in', nm + '.csv'), M, delimiter=',', fmt='%.6f')
else:
    w = sys.argv[3]; res = {}; empty = 0
    for nm in meta:
        if not nm.startswith('lb_'): continue
        L = open(os.path.join(work, 'out', nm[:-4] + '_' + w + '.txt')).read().split('\n')
        IC = [int(x) for x in L[0].split()[1:]]; TO = [int(x) for x in L[1].split()[1:]]; out = []
        for i, ic in enumerate(IC):
            to = [t for t in TO if t > ic and (i + 1 >= len(IC) or t < IC[i + 1])]
            out.append([(ic - 1) / 200, (to[0] - 1) / 200 if to and 0.05 <= (to[0] - ic) / 200 <= 0.6 else None])
        res[nm] = out; empty += not IC
    f = os.path.join(tempfile.gettempdir(), 'benson_orig.json'); json.dump(res, open(f, 'w'))
    RR, RL, cov, info = pair_lb(f); R = RR + RL
    e = np.array([r['est'] - r['ref'] for r in R]); sp = np.array([r['v'] for r in R]); tot = cov['R'][1] + cov['L'][1]
    print('trials with no events %d of 135; trials paired %d; n %d (%.0f%% of %d); median %+.1f, IQR %.1f, within 20 ms %.0f%%' % (
        empty, info['aligned'], len(e), 100 * len(e) / tot, tot, np.median(e), np.subtract(*np.percentile(e, [75, 25])), 100 * (abs(e) <= 20).mean()))
    for s in ('v15', 'v20', 'v25'):
        if (sp == s).sum() > 3: print('   %s: %+.0f (IQR %.0f), n %d' % (s, np.median(e[sp == s]), np.subtract(*np.percentile(e[sp == s], [75, 25])), (sp == s).sum()))
