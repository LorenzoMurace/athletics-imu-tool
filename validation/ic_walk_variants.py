"""Does the place where the lower-back rule reads initial contact matter?

    python validation/ic_walk_variants.py

The page (findContacts, src/ui/steps.js) takes the first sample of the unfiltered vertical acceleration
above 2 g before the stance peak and goes back while the signal keeps decreasing, no further than its
crossing of the level T. A single sample that fails to decrease stops the walk above T. This script
repeats the rule in Python (the copy of threshold_sensitivity.py, checked against the page) with other
ways of going back, and scores each on the 135 lower-back trials with the pairing of the paper.

Variants of the initial contact (toe-off and everything else unchanged):
  page      the page's walk
  tol m     the walk passes over up to m samples that fail to decrease, if the signal is lower beyond them
  cross     always the last upward crossing of T before the 2 g sample (window start if none)
  extrap    the page's walk; where it stops above T, the rise of the next sample is extended down to T
  extrap2   the line through the samples on either side of 2 g, extended down to T
  slope     the page's walk; where it stops above T, the mean slope from there to the 2 g sample is extended
            down to T, no earlier than the last upward crossing of T
  mid       the page's walk; where it stops above T, the middle between that sample and the crossing of T

All variants are compared on the data on which the rule was developed: a sensitivity analysis. The
leave-one-runner-out line picks the variant on nine runners and scores it on the tenth.
"""
import json, os, sys
import numpy as np
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
import threshold_sensitivity as ts, published_benchmark as pb, change_extended as ce
W = os.path.join(HERE, 'work')


def contacts(tr, mode='page', m=0, pk2=2.0, fixed=None):
    fs, t0 = tr['fs'], tr['t0']
    av = np.array([np.nan if v is None else v for v in tr['av']], float)
    af = np.array([np.nan if v is None else v for v in tr['af']], float)
    n = len(av)
    t = lambda k: t0 + k / fs
    peaks = []
    for i in range(1, n - 1):
        if af[i] > 1.5 and af[i] >= af[i - 1] and af[i] > af[i + 1]:
            if peaks and t(i) - t(peaks[-1]) < 0.15:
                if af[i] > af[peaks[-1]]:
                    peaks[-1] = i
            else:
                peaks.append(i)
    T = 0.3
    if len(peaks) >= 2:
        seg = np.sort(af[peaks[0]:peaks[-1] + 1])
        T = min(0.8, max(0.2, seg[int(np.floor(len(seg) * 0.2))] + 0.5))
    if fixed is not None:
        T = fixed

    def cross(x, k):
        d = x[k] - x[k - 1]
        return t(k - 1) + ((T - x[k - 1]) / d if d else 0) / fs

    out = []; info = []
    span = int(round(0.04 * fs))
    for p in peaks:
        j = k = p
        td = to = None
        while j < n - 1 and af[j] >= T:
            j += 1
        if af[j] < T and t(j) - t(p) < 1:
            to = cross(af, j)
            best = None
            for q in range(max(1, j - span), min(n - 1, j + span) + 1):
                if av[q - 1] >= T and av[q] < T:
                    tc = cross(av, q)
                    if best is None or abs(tc - to) < abs(best - to):
                        best = tc
            if best is not None:
                to = best
        while k > 0 and af[k] >= T:
            k -= 1
        stop = None
        if af[k] < T and t(p) - t(k) < 1:
            td = t(k)
            a = max(1, k - 10)
            for q in range(a, p + 1):
                if av[q] >= pk2:
                    q0 = q
                    if mode in ('page', 'extrap'):
                        while q - 1 >= a and av[q - 1] < av[q] and av[q - 1] >= T:
                            q -= 1
                        if av[q - 1] < T and av[q] > av[q - 1]:
                            td = cross(av, q)
                        else:
                            td = t(q); stop = av[q] - T
                            if mode == 'extrap' and q < q0 and av[q + 1] > av[q]:
                                td = t(q) - (av[q] - T) / (av[q + 1] - av[q]) / fs
                    elif mode == 'tol':
                        lo = q; miss = 0; done = False
                        while q - 1 >= a:
                            q -= 1
                            if av[q] < T:
                                td = cross(av, q + 1) if av[q + 1] > av[q] else t(q + 1); done = True
                                break
                            if av[q] < av[lo]:
                                lo = q; miss = 0
                            else:
                                miss += 1
                                if miss > m:
                                    break
                        if not done:
                            td = t(lo); stop = av[lo] - T
                    elif mode == 'cross':
                        while q - 1 >= a and av[q - 1] >= T:
                            q -= 1
                        if av[q - 1] < T and av[q] > av[q - 1]:
                            td = cross(av, q)
                        else:
                            td = t(q); stop = av[q] - T
                    elif mode in ('slope', 'mid'):
                        # the page's walk; where it stops above T: 'slope' extends the mean slope from the stop to the
                        # 2 g sample down to T, 'mid' takes the middle between the stop and the crossing of T; neither
                        # goes earlier than the last upward crossing of T
                        while q - 1 >= a and av[q - 1] < av[q] and av[q - 1] >= T:
                            q -= 1
                        if av[q - 1] < T and av[q] > av[q - 1]:
                            td = cross(av, q)
                        else:
                            stop = av[q] - T; c = q
                            while c - 1 >= a and av[c - 1] >= T:
                                c -= 1
                            tc = cross(av, c) if (av[c - 1] < T and av[c] > av[c - 1]) else t(c)
                            if mode == 'mid':
                                td = 0.5 * (t(q) + tc)
                            else:
                                hi = q0 if q0 > q else min(p, q + 1)
                                while hi < p and av[hi + 1] > av[hi] and hi - q < 2: hi += 1
                                sl = (av[hi] - av[q]) / max(1, hi - q)
                                td = max(tc, t(q) - (av[q] - T) / sl / fs) if sl > 0 else t(q)
                    elif mode == 'extrap2':
                        d = av[q0] - av[q0 - 1]
                        td = t(q0) - (av[q0] - T) / d / fs if d > 0 else t(q0)
                    break
        if out and to is not None and out[-1][1] == to:
            continue
        out.append([td, to]); info.append(stop)
    return out, info


def score(traces, mode, m=0, pk2=2.0, fixed=None):
    path = os.path.join(W, '_ic_variant.json')
    res = {}; above = []
    for nm, tr in traces.items():
        res[nm], inf = contacts(tr, mode, m, pk2, fixed)
        above += [x is not None for x in inf]
    json.dump(res, open(path, 'w'))
    s, rows = pb.score_file('lb', path)
    os.remove(path)
    ce.rng = np.random.default_rng(11)
    T = ce.by_trial(rows); M = ce.means(T); P = ce.same_pairs(M); e = np.array(ce.err(M, P))
    ac = ce.across_speed(T)
    return dict(s=s, rows=rows, pairs=len(e), p95=float(np.percentile(np.abs(e), 95)), ac=ac, above=100 * np.mean(above))


def stats(e):
    e = np.asarray(e)
    return np.median(e), np.percentile(e, 75) - np.percentile(e, 25), 100 * np.mean(np.abs(e) <= 20)


def main():
    traces = json.load(open(ts.CACHE))
    page = json.load(open(os.path.join(W, 'results_lb_fall.json')))
    bad = 0; worst = 0.0
    for nm, tr in traces.items():
        c, _ = contacts(tr)
        if len(c) != len(page[nm]): bad += 1; continue
        for a, b in zip(c, page[nm]):
            for x, y in zip(a, b):
                if (x is None) != (y is None): bad += 1
                elif x is not None: worst = max(worst, abs(x - y) * 1000)
    print('copy against the page: %d disagreements, largest difference %.4f ms' % (bad, worst))
    V = [('page', 'page', 0), ('tol 1', 'tol', 1), ('tol 2', 'tol', 2), ('tol 3', 'tol', 3), ('tol 5', 'tol', 5),
         ('cross', 'cross', 0), ('extrap', 'extrap', 0), ('extrap2', 'extrap2', 0), ('slope', 'slope', 0), ('mid', 'mid', 0)]
    R = {}
    for name, mode, m in V:
        r = R[name] = score(traces, mode, m); s = r['s']
        print('%-8s n %3d (%2.0f%%)  median %+6.1f  IQR %5.1f  within20 %4.1f%%  by speed %s | change p95 %5.1f (%d pairs) | 15->20: %+.1f vs %+.1f | stops above T %2.0f%%' % (
            name, s['n'], s['coverage'], s['median'], s['iqr'], s['within20'],
            ' / '.join('%+.0f (%.0f)' % (s['by_speed'][v]['median'], s['by_speed'][v]['iqr']) for v in pb.SPEEDS),
            r['p95'], r['pairs'], r['ac']['est_change_median'], r['ac']['ref_change_median'], r['above']))
    # the same stances in every variant
    keys = None
    for r in R.values():
        k = {x['key'] for x in r['rows']}; keys = k if keys is None else keys & k
    print('\nstances paired in every variant: %d' % len(keys))
    for name, r in R.items():
        e = [x['est'] - x['ref'] for x in r['rows'] if x['key'] in keys]
        print('%-8s median %+6.1f  IQR %5.1f  within20 %4.1f%%  mean abs %.1f' % ((name,) + stats(e) + (np.mean(np.abs(e)),)))
    # leave one runner out: pick by IQR on nine runners, score on the tenth
    names = list(R); held = []
    run = lambda x: ce.block(x['v'], x['k'])
    for b in range(10):
        best = min(names, key=lambda nm: stats([x['est'] - x['ref'] for x in R[nm]['rows'] if run(x) != b])[1])
        held += [(best, x['est'] - x['ref']) for x in R[best]['rows'] if run(x) == b]
    e = [h[1] for h in held]
    print('\nleave one runner out (variant picked by IQR on the other nine): picks %s' % ', '.join(sorted({h[0] for h in held})))
    print('held-out   n %d  median %+.1f  IQR %.1f  within20 %.1f%%' % ((len(e),) + stats(e)))
    json.dump({nm: dict(n=r['s']['n'], coverage=r['s']['coverage'], median=r['s']['median'], iqr=r['s']['iqr'], within20=r['s']['within20'],
                        by_speed={v: r['s']['by_speed'][v]['median'] for v in pb.SPEEDS}, change_p95=r['p95'], pairs=r['pairs'],
                        stops_above_T_pct=r['above']) for nm, r in R.items()}, open(os.path.join(W, 'ic_walk_variants.json'), 'w'), indent=1)


if __name__ == '__main__':
    main()
