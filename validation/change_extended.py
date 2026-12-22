"""Extensions of change_between_trials.py for the GNB 2027 paper (2026-12-21).

    python validation/change_extended.py            # after page_eval.py (lb trunk fall, sh leg)

Everything here is a direct measurement on paired steps (page contact against photocell contact,
pairing by order); nothing is fitted and then tested, except the two-term curve of section B,
which is a description of the measured points and is labelled as such.

A. Error of a change between two trials of one runner at one speed (trial mean, as the page
   reports): 95th percentile of |change by the page - change by the photocells|, with a bootstrap
   that resamples whole runner blocks (a runner at a speed), not pairs: the pairs of a block share
   trials, so resampling pairs gives intervals that are too narrow. Also the figure a classic
   minimal detectable change would give (1.96 x SD of the error of the change).
B. The same when only n consecutive steps of each trial are averaged (n = 1..6): how many steps
   must be averaged. Random runs of n consecutive paired steps, 300 draws. A two-term description
   p95(n)^2 = a + b / n separates what more steps remove (b) from what they do not (a: the error
   that a whole trial shares).
C. By speed.
D. Does a real change come through? Two trials of one runner at DIFFERENT speeds (15 and 20 km/h,
   where the runner blocks keep their order and their sensor signature): the photocell contact
   shortens by about 30 ms; the error of the measured change, its slope and how often the sign is
   right. Runner identity across speeds rests on trial order and the mounting signature.
E. Between runners at one speed (random pairs), for the ratio.

Writes work/change_extended.json.
"""
import collections, json, os, sys
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__)); W = os.path.join(HERE, 'work')
sys.path.insert(0, HERE)
from pairing import pair_lb, pair_sh

RES = os.environ.get('WTV_RESULTS', W)          # folder holding results_lb_fall.json, results_sh_leg.json
BOUNDS = {'v15': [5, 10, 16, 22, 28, 33, 39, 45, 51], 'v20': [6, 11, 17, 27, 33, 37, 44, 50, 56], 'v25': [4, 6, 14, 20, 24, 32, 38, 46, 50]}
SPEEDS = ('v15', 'v20', 'v25')
rng = np.random.default_rng(11)


def block(v, k):
    return sum(k >= c for c in BOUNDS[v])


def by_trial(rows):
    """{(v, k): [(step index, est, ref), ...] in step order}"""
    T = collections.defaultdict(list)
    for r in rows:
        T[(r['v'], r['k'])].append((r['step'], r['est'], r['ref']))
    return {q: sorted(g) for q, g in T.items()}


def means(T, n=None, draw=None):
    """trial -> (mean est, mean ref, steps used). n: only a run of n consecutive paired steps."""
    out = {}
    for q, g in T.items():
        if n is None:
            use = g
        else:
            runs = [g[i:i + n] for i in range(len(g) - n + 1) if g[i + n - 1][0] - g[i][0] == n - 1]
            if not runs:
                continue
            use = runs[draw.integers(len(runs))]
        out[q] = (float(np.mean([u[1] for u in use])), float(np.mean([u[2] for u in use])), len(use))
    return out


def same_pairs(M, speeds=SPEEDS):
    ks = sorted(M); P = []
    for v in speeds:
        g = [q for q in ks if q[0] == v]
        P += [(a, b) for i, a in enumerate(g) for b in g[i + 1:] if block(*a) == block(*b)]
    return P


def err(M, P):
    return np.array([(M[b][0] - M[a][0]) - (M[b][1] - M[a][1]) for a, b in P])


def p95(e):
    return float(np.percentile(np.abs(e), 95)) if len(e) else float('nan')


def cluster_boot(M, P, key, B=2000):
    """95% CI of the 95th percentile, resampling clusters (key(pair) -> cluster id) with replacement."""
    e = err(M, P); cl = collections.defaultdict(list)
    for i, p in enumerate(P):
        cl[key(p)].append(i)
    ids = list(cl); sims = []
    for _ in range(B):
        pick = rng.integers(0, len(ids), len(ids))
        sims.append(p95(np.concatenate([e[cl[ids[i]]] for i in pick])))
    return [float(np.percentile(sims, 2.5)), float(np.percentile(sims, 97.5))], len(ids)


def describe(M, P):
    e = err(M, P)
    ci_block, nb = cluster_boot(M, P, lambda p: (p[0][0], block(*p[0])))
    ci_runner, nr = cluster_boot(M, P, lambda p: block(*p[0]))     # same order of runners at the three speeds assumed
    return dict(pairs=len(P), p95=p95(e), p95_ci_blocks=ci_block, blocks=nb, p95_ci_runners=ci_runner, runners=nr,
                signed_median=float(np.median(e)), signed_iqr=float(np.percentile(e, 75) - np.percentile(e, 25)),
                median_abs=float(np.median(np.abs(e))), sd=float(e.std(ddof=1)), mdc95_sd=float(1.96 * e.std(ddof=1)),
                share_within_10=float(100 * (np.abs(e) <= 10).mean()), share_within_20=float(100 * (np.abs(e) <= 20).mean()))


def between(M, draws=4000):
    ks = sorted(M); e = []
    for v in SPEEDS:
        g = [q for q in ks if q[0] == v]
        for _ in range(draws):
            a, b = rng.choice(len(g), 2, replace=False)
            if block(*g[a]) != block(*g[b]):
                e.append((M[g[b]][0] - M[g[a]][0]) - (M[g[b]][1] - M[g[a]][1]))
    return np.array(e)


def fixed_n_by_speed(T, n, draws=300):
    """95th percentile of the error of a change with exactly n consecutive steps per trial, by speed
    (separates the speed from the number of steps a trial holds)."""
    out = {}
    for v in SPEEDS:
        vals = []; npairs = 0
        for _ in range(draws):
            M = means(T, n, rng); P = same_pairs(M, (v,)); npairs = len(P)
            if npairs < 20:
                break
            vals.append(p95(err(M, P)))
        if vals:
            out[v] = dict(p95=float(np.mean(vals)), pairs=npairs)
    return out


def same_trials(T, nmax, draws=300):
    """n = 1..nmax consecutive steps on the SAME trials (those with a run of nmax paired steps)."""
    keep = {q: g for q, g in T.items() if any(g[i + nmax - 1][0] - g[i][0] == nmax - 1 for i in range(len(g) - nmax + 1))}
    out = {}
    for n in range(1, nmax + 1):
        vals = []
        for _ in range(draws):
            M = means(keep, n, rng); P = same_pairs(M); vals.append(p95(err(M, P)))
        out[n] = dict(p95=float(np.mean(vals)), pairs=len(P), trials=len(M))
    return out


def within_block_slope(T):
    """Do small real differences between trials of one runner at one speed come through? Trial means
    centred on their runner block: slope and correlation of page on photocell."""
    M = means(T); g = collections.defaultdict(list)
    for q in M:
        g[(q[0], block(*q))].append(M[q])
    x, y = [], []
    for v in g.values():
        if len(v) >= 3:
            a = np.array(v); x += list(a[:, 1] - a[:, 1].mean()); y += list(a[:, 0] - a[:, 0].mean())
    x, y = np.array(x), np.array(y)
    return dict(n=len(x), ref_sd=float(x.std(ddof=1)), est_sd=float(y.std(ddof=1)), slope=float(np.polyfit(x, y, 1)[0]), r=float(np.corrcoef(x, y)[0, 1]))


def steps_averaged(T, ns, draws=300):
    out = {}
    for n in ns:
        vals, npairs, ntr = [], [], []
        for _ in range(draws):
            M = means(T, n, rng); P = same_pairs(M)
            if len(P) < 30:
                break
            vals.append(p95(err(M, P))); npairs.append(len(P)); ntr.append(len(M))
        if vals:
            out[n] = dict(p95=float(np.mean(vals)), p95_sd_over_draws=float(np.std(vals)), pairs=int(np.median(npairs)), trials=int(np.median(ntr)))
    ns_ = np.array(sorted(out)); y = np.array([out[n]['p95'] ** 2 for n in ns_])
    if len(ns_) >= 3:
        A = np.c_[np.ones(len(ns_)), 1.0 / ns_]
        a, b = np.linalg.lstsq(A, y, rcond=None)[0]
        out['fit'] = dict(a=float(a), b=float(b), floor=float(np.sqrt(max(a, 0))), one_step=float(np.sqrt(max(a + b, 0))),
                          predicted={int(n): float(np.sqrt(max(a + b / n, 0))) for n in (1, 2, 4, 6, 8, 12, 20)})
    return out


def across_speed(T, va='v15', vb='v20'):
    M = means(T)
    P = [(a, b) for a in sorted(M) if a[0] == va for b in sorted(M) if b[0] == vb and block(*a) == block(*b)]
    d_est = np.array([M[b][0] - M[a][0] for a, b in P]); d_ref = np.array([M[b][1] - M[a][1] for a, b in P]); e = d_est - d_ref
    slope, icpt = np.polyfit(d_ref, d_est, 1)
    # runner-level: mean change per runner, so that each runner counts once
    per = collections.defaultdict(list)
    for (a, b), x, y in zip(P, d_est, d_ref):
        per[block(*a)].append((x, y))
    rm = np.array([[np.mean([p[0] for p in g]), np.mean([p[1] for p in g])] for g in per.values()])
    return dict(pairs=len(P), runners=len(per), ref_change_median=float(np.median(d_ref)), est_change_median=float(np.median(d_est)),
                signed_median=float(np.median(e)), signed_iqr=float(np.percentile(e, 75) - np.percentile(e, 25)), p95=p95(e),
                slope=float(slope), intercept=float(icpt), r=float(np.corrcoef(d_ref, d_est)[0, 1]),
                sign_right_pct=float(100 * (np.sign(d_est) == np.sign(d_ref)).mean()),
                runner_ref_change=[float(x) for x in rm[:, 1]], runner_est_change=[float(x) for x in rm[:, 0]],
                runner_error_median=float(np.median(rm[:, 0] - rm[:, 1])), runner_error_range=[float((rm[:, 0] - rm[:, 1]).min()), float((rm[:, 0] - rm[:, 1]).max())])


if __name__ == '__main__':
    RR, RL, cov, info = pair_lb(os.path.join(RES, 'results_lb_fall.json'))
    RS, covS, infoS = pair_sh(os.path.join(RES, 'results_sh_leg.json'))
    sets = collections.OrderedDict([('lb_both', by_trial(RR + RL)), ('lb_right', by_trial(RR)), ('ankle', by_trial(RS))])
    out = {}
    for name, T in sets.items():
        M = means(T); P = same_pairs(M); o = out[name] = {}
        o['same_runner'] = d = describe(M, P)
        nst = [M[q][2] for q in M]
        print('\n%s: %d trials, steps per trial median %d (range %d-%d)' % (name, len(M), np.median(nst), min(nst), max(nst)))
        print(' A same runner, same speed: %d pairs in %d blocks | 95th %.1f ms, CI pairs-in-blocks %.0f-%.0f, CI runners %.0f-%.0f | signed median %+.1f, IQR %.1f | median |e| %.1f | SD %.1f -> 1.96 SD = %.1f ms | within 10 ms %.0f%%, within 20 ms %.0f%%'
              % (d['pairs'], d['blocks'], d['p95'], d['p95_ci_blocks'][0], d['p95_ci_blocks'][1], d['p95_ci_runners'][0], d['p95_ci_runners'][1], d['signed_median'], d['signed_iqr'], d['median_abs'], d['sd'], d['mdc95_sd'], d['share_within_10'], d['share_within_20']))
        o['by_speed'] = {}
        for v in SPEEDS:
            Pv = same_pairs(M, (v,)); ev = err(M, Pv)
            o['by_speed'][v] = dict(pairs=len(Pv), p95=p95(ev), median_abs=float(np.median(np.abs(ev))))
            print(' C %s: %d pairs, 95th %.1f, median |e| %.1f' % (v, len(Pv), p95(ev), np.median(np.abs(ev))))
        eb = between(M)
        o['other_runners'] = dict(pairs=int(len(eb)), p95=p95(eb), median_abs=float(np.median(np.abs(eb))), ratio=p95(eb) / d['p95'])
        print(' E other runners, same speed: %d pairs, 95th %.1f ms, median |e| %.1f; ratio to same runner %.2f' % (len(eb), p95(eb), np.median(np.abs(eb)), p95(eb) / d['p95']))
        sa = o['steps_averaged'] = steps_averaged(T, range(1, 7) if name == 'lb_both' else range(1, 4))
        for n in sorted(k for k in sa if k != 'fit'):
            print(' B %d consecutive step%s: 95th %.1f ms (SD over draws %.1f; %d pairs, %d trials)' % (n, 's' if n > 1 else ' ', sa[n]['p95'], sa[n]['p95_sd_over_draws'], sa[n]['pairs'], sa[n]['trials']))
        if 'fit' in sa:
            f = sa['fit']; print('   description p95^2 = a + b/n: floor %.1f ms, one step %.1f ms; predicted %s' % (f['floor'], f['one_step'], {k: round(v, 1) for k, v in f['predicted'].items()}))
        if name != 'lb_right':
            for n in ((2, 4) if name == 'lb_both' else (1, 2)):
                fb = o['fixed_%d_by_speed' % n] = fixed_n_by_speed(T, n)
                print(' C with exactly %d step%s per trial: %s' % (n, 's' if n > 1 else '', ', '.join('%s %.1f ms (%d pairs)' % (v, d2['p95'], d2['pairs']) for v, d2 in fb.items())))
            st = o['same_trials'] = same_trials(T, 6 if name == 'lb_both' else 2)
            print(' B on the same trials: ' + ', '.join('n=%d %.1f' % (n, d2['p95']) for n, d2 in st.items()) + ' ms (%d pairs, %d trials)' % (st[1]['pairs'], st[1]['trials']))
        wb = o['within_block'] = within_block_slope(T)
        print(' within runner and speed, trial means centred: n %d, SD photocell %.1f ms, SD page %.1f ms, slope %.2f, r %.2f' % (wb['n'], wb['ref_sd'], wb['est_sd'], wb['slope'], wb['r']))
        x = o['across_speed_15_20'] = across_speed(T)
        print(' D 15 -> 20 km/h, same runner: %d pairs, %d runners | photocell change median %+.1f ms, page %+.1f | error signed median %+.1f, IQR %.1f, 95th %.1f | slope %.2f, r %.2f, sign right %.0f%% | per runner: error median %+.1f, range %+.1f..%+.1f'
              % (x['pairs'], x['runners'], x['ref_change_median'], x['est_change_median'], x['signed_median'], x['signed_iqr'], x['p95'], x['slope'], x['r'], x['sign_right_pct'], x['runner_error_median'], x['runner_error_range'][0], x['runner_error_range'][1]))
    json.dump(out, open(os.path.join(W, 'change_extended.json'), 'w'), indent=1)
    print('\nwritten', os.path.join(W, 'change_extended.json'))
