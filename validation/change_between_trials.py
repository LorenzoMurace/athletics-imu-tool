"""Smallest change between two runs that the page can be trusted to measure, taken directly.

For two trials a and b of one runner, the change in contact time measured by the page,
est(b) - est(a), is compared with the change measured by the photocells, ref(b) - ref(a). The
difference is the error of a measured change; any bias the runner's signal shape shares between
the two trials cancels. Its 95th percentile (absolute) is the smallest change that can be trusted.

The dataset carries no runner label and the paper gives no trials per runner. Runners are found from
the lower-back sensor itself: within a session the sensor keeps its mounting, so the mean
acceleration direction (tilt) and the mean magnetic vector in the sensor frame are constant over a
runner's trials and jump at the next runner (validation/work/trial_signatures.json, printed by this
script). Trials are stored runner by runner, so a block of consecutive trials with the same signature
is one runner (boundaries in BOUNDS below); pairs are taken within blocks only (all pairs, not just consecutive). Random pairs
across blocks at the same speed give the figure between runners. Each trial is summarised by its
median contact time (the page reports the mean; the mean is printed too).

Reads work/paper_stats.json (written by paper_stats.py) and the dataset; writes
work/change_between_trials.json.
"""
import json, os, re, collections, sys
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__)); W = os.path.join(HERE, 'work')
sys.path.insert(0, HERE); import dataset
E = json.load(open(os.path.join(W, 'paper_stats.json')))['errors']
rng = np.random.default_rng(5)


def signatures():
    oj, im = dataset._load(); P = im['lower_back'][0, 0]; out = {}
    for v in ('v15', 'v20', 'v25'):
        A = P['acceleration'][0, 0][v]; M = P['magnetometer'][0, 0][v]
        for k in range(A.shape[1]):
            g = A[0, k].astype(float).mean(0); g /= np.linalg.norm(g)
            m = M[0, k].astype(float).mean(0); m /= np.linalg.norm(m)
            st, sd = dataset.reference(v, k, 'R')
            out[(v, k)] = dict(tiltX=float(np.degrees(np.arctan2(g[0], g[2]))), tiltY=float(np.degrees(np.arctan2(g[1], g[2]))),
                               magA=float(np.degrees(np.arctan2(m[1], m[0]))), magB=float(np.degrees(np.arcsin(m[2]))), steps=int(len(st)))
    return out


# Runner boundaries (first trial of each runner), read from the signature table this script prints:
# the mean magnetic vector and tilt are constant within a runner and jump at the next one; two
# neighbouring runners with alike mountings (v20 trials 17-26 and 27-32) are told apart by their
# photocell stance times (the second has the longest of all runners). Ten runners at 15 and 20 km/h;
# at 25 km/h the trials of two alike runners (46-53) are split at 50 to stay on the safe side.
BOUNDS = {'v15': [5, 10, 16, 22, 28, 33, 39, 45, 51], 'v20': [6, 11, 17, 27, 33, 37, 44, 50, 56], 'v25': [4, 6, 14, 20, 24, 32, 38, 46, 50]}


def blocks(sig):
    """runner block id per (speed, k) from BOUNDS; -1 for trials without reference steps."""
    B = {}
    for v in ('v15', 'v20', 'v25'):
        for vv, k in sig:
            if vv == v:
                B[(v, k)] = -1 if sig[(v, k)]['steps'] == 0 else sum(k >= c for c in BOUNDS[v])
        for b in range(len(BOUNDS[v]) + 1):
            g = [sig[(v, k)] for (vv, k) in sig if vv == v and B[(v, k)] == b]
            print('%s block %d: %d trials | tiltX %5.1f (%4.1f) magA %6.1f (%4.1f) magB %5.1f (%4.1f)' % ((v, b, len(g)) + tuple(x for f in ('tiltX', 'magA', 'magB') for x in (np.mean([t[f] for t in g]), np.ptp([t[f] for t in g])))))
    return B


def trials(rows, summ):
    by = collections.defaultdict(list)
    for r in rows:
        by[r['nm']].append(r)
    out = {}
    for nm, g in by.items():
        k = int(re.search(r'_(\d+)\.txt', nm).group(1))
        est = np.array([r['e'] + r['ref'] for r in g]); ref = np.array([r['ref'] for r in g])
        out[(g[0]['v'], k)] = (summ(est), summ(ref), len(g))
    return out


def pairs(T, B, kind):
    keys = sorted(q for q in T if B.get(q, -1) >= 0); P = []
    for v in ('v15', 'v20', 'v25'):
        ks = [q for q in keys if q[0] == v]
        if kind == 'same runner':
            P += [(a, b) for i, a in enumerate(ks) for b in ks[i + 1:] if B[a] == B[b]]
        else:
            for _ in range(2000):
                a, b = rng.choice(len(ks), 2, replace=False)
                if B[ks[a]] != B[ks[b]]:
                    P.append((ks[a], ks[b]))
    return P


def stats(T, P):
    err = np.array([(T[b][0] - T[a][0]) - (T[b][1] - T[a][1]) for a, b in P]); ae = np.abs(err)
    n = np.array([min(T[a][2], T[b][2]) for a, b in P])
    boot = [np.percentile(np.abs(rng.choice(err, len(err))), 95) for _ in range(2000)]
    return dict(pairs=len(P), median_signed=float(np.median(err)), iqr_signed=float(np.percentile(err, 75) - np.percentile(err, 25)), median_abs=float(np.median(ae)), p90=float(np.percentile(ae, 90)), p95=float(np.percentile(ae, 95)),
                p95_ci=[float(np.percentile(boot, 2.5)), float(np.percentile(boot, 97.5))], p975=float(np.percentile(ae, 97.5)), sd=float(err.std()),
                pairs_3steps=int((n >= 3).sum()), p95_3steps=float(np.percentile(ae[n >= 3], 95)) if (n >= 3).sum() >= 10 else None)


sig = signatures(); B = blocks(sig)
json.dump({'%s_%d' % k: dict(v, block=B[k]) for k, v in sig.items()}, open(os.path.join(W, 'trial_signatures.json'), 'w'), indent=0)
for v in ('v15', 'v20', 'v25'):
    bl = collections.Counter(B[q] for q in B if q[0] == v and B[q] >= 0)
    print('%s: %d runner blocks, trials per block %s' % (v, len(bl), [bl[i] for i in sorted(bl)]))

out = {}
for name in ('lb_freefall_R', 'lb_freefall_both', 'ankle'):
    for label, summ in (('median', np.median), ('mean', np.mean)):
        T = trials(E[name], summ)
        for kind in ('same runner', 'other runners'):
            P = pairs(T, B, kind); s = stats(T, P); out['%s/%s/%s' % (name, label, kind)] = s
            if label == 'median' or kind == 'same runner':
                print('%-16s %-6s %-13s pairs %4d | error of change: signed median %+.1f, IQR %.1f | |error| median %4.1f, 90th %4.1f, 95th %4.1f (CI %.0f-%.0f), 97.5th %4.1f ms | both trials >= 3 steps: %d pairs, 95th %s'
                      % (name, label, kind, s['pairs'], s['median_signed'], s['iqr_signed'], s['median_abs'], s['p90'], s['p95'], s['p95_ci'][0], s['p95_ci'][1], s['p975'], s['pairs_3steps'], '%.0f' % s['p95_3steps'] if s['p95_3steps'] else '-'))
            if label == 'median' and kind == 'same runner':
                for v in ('v15', 'v20', 'v25'):
                    Q = [p for p in P if p[0][0] == v]; sv = stats(T, Q); out['%s/median/same runner/%s' % (name, v)] = sv
                    # the signed errors of the change, pair by pair, for the figure (paper_figs.py, Fig. 2b)
                    sv['diffs'] = [round(float((T[b][0] - T[a][0]) - (T[b][1] - T[a][1])), 2) for a, b in Q]
                    print('   %s: pairs %3d, median %4.1f, 95th %4.1f ms' % (v, sv['pairs'], sv['median_abs'], sv['p95']))
json.dump(out, open(os.path.join(W, 'change_between_trials.json'), 'w'), indent=1)
