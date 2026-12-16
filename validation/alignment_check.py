"""How much the stride-time alignment matters (the shared dataset has durations only, no time base).

    python3 validation/alignment_check.py

Three checks on the page results already in validation/work/: (1) the step-level error with the
matching tolerance at 20/30/40/60 ms; (2) how often the best offset is unique for the ankle;
(3) an alignment-free comparison, the median (and mean) contact of a trial against the median
(mean) photocell stance of the same trial and feet, which needs no pairing of steps at all.
"""
import json, os, sys
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import score

W = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'work')
meta = json.load(open(os.path.join(W, 'trials', 'meta.json')))
orig = score.align


def q(e):
    e = np.asarray(e)
    return 'n %d  median %+.1f  IQR %.1f  within 20 ms %.0f%%  within 10 ms %.0f%%  2.5-97.5%% %+.0f..%+.0f' % (
        len(e), np.median(e), np.percentile(e, 75) - np.percentile(e, 25), 100 * np.mean(abs(e) <= 20), 100 * np.mean(abs(e) <= 10), np.percentile(e, 2.5), np.percentile(e, 97.5))


def candidates(IC, sd, tol=0.03):
    d = np.diff(IC)
    out = []
    for shift in range(-(len(d) - 1), len(sd)):
        pairs = [(i, i + shift) for i in range(len(d)) if 0 <= i + shift < len(sd)]
        if pairs:
            out.append((len(pairs), max(abs(d[i] - sd[r]) for i, r in pairs), shift))
    ok = [x for x in out if x[1] < tol]
    if not ok:
        return []
    best = max(x[0] for x in ok)
    return [x for x in ok if x[0] == best]


print('1. tolerance of the stride matching')
for name, path, both in (('ankle', 'results_sh_leg.json', False), ('lower back, right', 'results_lb_fall.json', True)):
    for tol in (0.02, 0.03, 0.04, 0.06):
        score.align = lambda IC, st, sd, tol=tol, parities=(0, 1), _t=tol: orig(IC, st, sd, _t, parities)
        R, used, n = score.rows(os.path.join(W, path), both=both)
        print('   %-18s tol %d ms: trials %d/%d  %s' % (name, tol * 1000, used, n, q([r['est'] - r['ref'] for r in R])))
    score.align = orig

print('2. uniqueness of the ankle alignment (30 ms)')
res = json.load(open(os.path.join(W, 'results_sh_leg.json')))
uniq = tied = none = 0
e_all, e_uniq = [], []
for nm, c in res.items():
    m = meta[nm]
    st, sd = m['st'], m['sd']
    if len(sd) == 0 or len(st) != len(sd) + 1:
        continue
    cc = [x for x in c if x[0] is not None]
    IC = np.array([x[0] for x in cc])
    if len(IC) < 2:
        none += 1
        continue
    tops = candidates(IC, sd)
    if not tops:
        none += 1
        continue
    b = score.align(IC, st, sd, parities=(0,))
    errs = [(cc[i][1] - cc[i][0] - st[i + b[0]]) * 1000 for i in range(len(IC)) if 0 <= i + b[0] < len(st) and cc[i][1] is not None]
    e_all += errs
    if len(tops) == 1:
        uniq += 1
        e_uniq += errs
    else:
        tied += 1
print('   best offset unique in %d trials, tied in %d, no alignment in %d' % (uniq, tied, none))
print('   steps of all aligned trials:      ', q(e_all))
print('   steps of uniquely aligned trials: ', q(e_uniq))

print('3. alignment-free: trial median (mean) of the page contacts minus trial median (mean) of the photocell stances')
for name, path, feet in (('ankle, right foot', 'results_sh_leg.json', ('R',)), ('lower back, Original, both feet', 'results_lb_fall.json', ('R', 'L')), ('lower back, Benson port, both feet', 'results_lb_benson.json', ('R', 'L'))):
    res = json.load(open(os.path.join(W, path)))
    em, ea = [], []
    for nm, c in res.items():
        m = meta[nm]
        ref = []
        for f in feet:
            ref += list(m['st'] if f == 'R' else m.get('stL', []))
        est = [(x[1] - x[0]) * 1000 for x in c if x[0] is not None and x[1] is not None]
        if len(est) < 2 or len(ref) < 2:
            continue
        em.append(np.median(est) - np.median(ref) * 1000)
        ea.append(np.mean(est) - np.mean(ref) * 1000)
    print('   %-36s medians: %s' % (name, q(em)))
    print('   %-36s means:   %s' % ('', q(ea)))
