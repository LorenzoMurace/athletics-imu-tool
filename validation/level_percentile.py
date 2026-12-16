"""Would a single percentile of af do instead of floor + 0.5 g? Same cached traces and Python copy of
the rule as threshold_sensitivity.py; same data for every variant, so a sensitivity analysis, not a test.

    python3 validation/threshold_sensitivity.py     # once, to fill the cache
    python3 validation/level_percentile.py
"""
import sys, os, json
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np
from threshold_sensitivity import contacts, CACHE
from paper_stats import rows_joint, boot, by_speed, ref_count, W
traces = json.load(open(CACHE))
def peaks_of(tr):
    af = np.array([np.nan if v is None else v for v in tr['af']], float); fs, t0 = tr['fs'], tr['t0']; n = len(af); pk = []
    for i in range(1, n - 1):
        if af[i] > 1.5 and af[i] >= af[i - 1] and af[i] > af[i + 1]:
            if pk and (i - pk[-1]) / fs < 0.15:
                if af[i] > af[pk[-1]]: pk[-1] = i
            else: pk.append(i)
    return af, pk
def level(tr, kind, p):
    af, pk = peaks_of(tr)
    if len(pk) < 2: return 0.3
    seg = np.sort(af[pk[0]:pk[-1] + 1])
    q = seg[int(np.floor(len(seg) * p / 100))]
    if kind == 'pct': return float(q)
    if kind == 'pctclamp': return float(min(0.8, max(0.2, q)))
    return float(min(0.8, max(0.2, q + 0.5)))     # floor+0.5 with another floor percentile
variants = [('page rule (p20+0.5, clamp)', 'floor', 20)] + [('pct %d of af' % p, 'pct', p) for p in (30, 40, 50, 60, 70)] + [('pct %d clamped .2-.8' % p, 'pctclamp', p) for p in (40, 50, 60)] + [('p%d+0.5 clamp' % p, 'floor', p) for p in (10, 30)]
for name, kind, p in variants:
    Ts = {nm: level(tr, kind, p) for nm, tr in traces.items()}
    path = os.path.join(W, 'results_lb_pct.json')
    json.dump({nm: contacts(tr, Ts[nm])[0] for nm, tr in traces.items()}, open(path, 'w'))
    RR, RL, used, n, amb = rows_joint(path); os.remove(path)
    s = boot(RR); sp = by_speed(RR); tv = np.array(list(Ts.values()))
    print('%-28s T median %.2f [%.2f, %.2f]  n %3d (%2.0f%%)  median %+6.1f  IQR %5.1f  within20 %4.1f%%  within-trial IQR %4.1f  by speed %s' % (
        name, np.median(tv), np.percentile(tv, 5), np.percentile(tv, 95), s['n'], 100.0 * s['n'] / ref_count('lb', 'R'), s['median'][0], s['iqr'][0], s['within20'][0], s['within_trial_iqr'],
        ' / '.join('%+.0f' % d['median'] for d in sp.values())))
