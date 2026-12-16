"""How well can the lower-back rule follow ONE athlete? (the dataset has no runner labels)

    python3 validation/within_athlete.py

Three estimates, for the Original (free-fall) rule and, for comparison, the ankle rule:
1. Within a trial: spread of the step errors about their trial median, and how much of a
   step-to-step change of the photocell contact time shows up in the estimate (slope).
2. Between trials of the same speed with consecutive trial numbers. The files carry no runner
   label; if trials are stored runner by runner, neighbours mostly share the runner. This is
   tested: neighbours are compared with pairs of trials of the same speed drawn at random.
3. From 1 and 2, the smallest change of a session mean that can be told from measurement error.
4. The same for runs of more steps than the dataset has (longer()). The random error of one step
   is taken from inside the trials, where the runner is certainly the same: errors about the trial
   mean, scaled by sqrt(n/(n-1)). n of them are drawn at random and their median taken. The part
   of the neighbour scatter that this step error does not explain is added as a run-to-run term.
   This is a projection: it assumes independent step errors, which 2-4 step trials cannot check.
"""
import collections, json, os
import numpy as np
from paper_stats import rows_joint, W, iqr
from score import rows

RNG = np.random.default_rng(2027)


def analyse(name, R):
    by = collections.defaultdict(list)
    for r in R:
        by[(r['v'], r['k'])].append(r)
    e_w, de, dr = [], [], []
    med = {}
    for key, g in by.items():
        e = np.array([x['est'] - x['ref'] for x in g])
        med[key] = float(np.median(e))
        if len(g) >= 2:
            e_w += list(e - np.median(e))
            est = np.array([x['est'] for x in g]); ref = np.array([x['ref'] for x in g])
            de += list(est - est.mean()); dr += list(ref - ref.mean())
    e_w, de, dr = map(np.array, (e_w, de, dr))
    slope = float((de * dr).sum() / (dr * dr).sum())
    out = dict(steps=len(R), trials=len(by), within_trial_iqr=float(iqr(e_w)), within_trial_sd=float(e_w.std(ddof=1)),
               within_trial_p95_abs=float(np.percentile(np.abs(e_w), 95)), slope=slope, r=float(np.corrcoef(de, dr)[0, 1]),
               ref_within_sd=float(dr.std(ddof=1)))
    # neighbours in trial number, same speed
    nb, rnd = [], []
    keys = sorted(med)
    for v, k in keys:
        if (v, k + 1) in med:
            nb.append(med[(v, k + 1)] - med[(v, k)])
    for v in sorted(set(v for v, _ in keys)):
        ks = [k for vv, k in keys if vv == v]
        for _ in range(4000):
            a, b = RNG.choice(ks, 2, replace=False)
            if abs(a - b) > 6:
                rnd.append(med[(v, a)] - med[(v, b)])
    nb, rnd = np.abs(nb), np.abs(rnd)
    out.update(neigh_pairs=len(nb), neigh_median_abs=float(np.median(nb)), neigh_p75_abs=float(np.percentile(nb, 75)),
               neigh_sd_one_trial=float(1.4826 * np.median(nb) / 0.6745 / np.sqrt(2) * 0.6745 / 1.0),
               far_median_abs=float(np.median(rnd)), neigh_within10=float(100 * (nb <= 10).mean()), far_within10=float(100 * (rnd <= 10).mean()))
    # robust SD of one trial's median error about the athlete's own offset: median|d| / (0.6745*sqrt(2))
    out['neigh_sd_one_trial'] = float(np.median(nb) / (0.6745 * np.sqrt(2)))
    out['mdc95_trial'] = float(1.96 * np.sqrt(2) * out['neigh_sd_one_trial'])
    print('%s: %d steps, %d trials' % (name, out['steps'], out['trials']))
    print('   within a trial: IQR %.1f ms, SD %.1f ms, 95%% of steps within ±%.1f ms of the trial median'
          % (out['within_trial_iqr'], out['within_trial_sd'], out['within_trial_p95_abs']))
    print('   step-to-step: slope estimate/photocell %.2f, r %.2f (photocell step-to-step SD %.1f ms)' % (slope, out['r'], out['ref_within_sd']))
    print('   trial medians, neighbours in trial number (%d pairs): median |difference| %.1f ms, 75th pct %.1f, within 10 ms %.0f%%'
          % (len(nb), out['neigh_median_abs'], out['neigh_p75_abs'], out['neigh_within10']))
    print('   trial medians, same speed, more than 6 trial numbers apart: median |difference| %.1f ms, within 10 ms %.0f%%' % (out['far_median_abs'], out['far_within10']))
    print('   SD of one trial median about the athlete offset %.1f ms; smallest detectable change between two trials (95%%) %.1f ms'
          % (out['neigh_sd_one_trial'], out['mdc95_trial']))
    return out


def longer(name, R, speeds=('v15', 'v20', 'v25'), ns=(3, 10, 20, 40)):
    R = [r for r in R if r['v'] in speeds]
    by = collections.defaultdict(list)
    for r in R:
        by[(r['v'], r['k'])].append(r['est'] - r['ref'])
    res, ss, dof, sizes = [], 0.0, 0, []
    for g in by.values():
        g = np.array(g); sizes.append(len(g))
        if len(g) >= 2:
            d = g - g.mean(); ss += (d ** 2).sum(); dof += len(g) - 1
            res += list(d * np.sqrt(len(g) / (len(g) - 1.0)))
    res = np.array(res)
    med = {k: float(np.median(g)) for k, g in by.items()}
    nb = np.abs([med[(v, k + 1)] - med[(v, k)] for v, k in med if (v, k + 1) in med])
    sd_trial = float(np.median(nb) / (0.6745 * np.sqrt(2)))

    def sdmed(n, B=20000):
        m = np.median(RNG.choice(res, (B, n)), axis=1)
        return float(1.4826 * np.median(np.abs(m - np.median(m))))
    pred = float(np.sqrt(np.mean([sdmed(n, 4000) ** 2 for n in sizes])))
    run = float(np.sqrt(max(0.0, sd_trial ** 2 - pred ** 2)))
    # is the neighbour agreement real? shuffle the trial numbers within each speed
    obs = float(np.median(nb)); null = []
    for _ in range(10000):
        d = []
        for v in speeds:
            ks = [k for vv, k in med if vv == v]
            sh = dict(zip(ks, RNG.permutation([med[(v, k)] for k in ks])))
            d += [abs(sh[k + 1] - sh[k]) for k in ks if k + 1 in sh]
        null.append(np.median(d))
    null = np.array(null)
    p_order = float(((null <= obs).sum() + 1) / (len(null) + 1))
    bs = [np.median(RNG.choice(nb, len(nb))) / (0.6745 * np.sqrt(2)) for _ in range(4000)]
    ci = [float(np.percentile(bs, 2.5)), float(np.percentile(bs, 97.5))]
    print('   neighbours: median |difference| %.1f ms; with shuffled trial numbers %.1f ms (2.5th pct %.1f), p %.4f; SD of a trial median %.1f ms, 95%% CI %.1f to %.1f'
          % (obs, np.median(null), np.percentile(null, 2.5), p_order, sd_trial, ci[0], ci[1]))
    run_hi = float(np.sqrt(max(0.0, ci[1] ** 2 - pred ** 2)))   # run-to-run term at the upper limit of the neighbour scatter
    out = dict(run_to_run_sd_upper=run_hi, p_order=p_order, shuffled_median_abs=float(np.median(null)), sd_trial_median_ci=ci, steps=len(R), trials=len(by), steps_per_trial=float(np.mean(sizes)), step_sd=float(np.sqrt(ss / dof)),
               neigh_pairs=len(nb), sd_trial_median=sd_trial, sd_trial_median_from_step_error=pred, run_to_run_sd=run, mdc95={})
    for n in ns:
        s = sdmed(n)
        out['mdc95'][n] = dict(step_error_only=2.77 * s, with_run_to_run=float(2.77 * np.sqrt(s * s + run * run)),
                               upper=float(2.77 * np.sqrt(s * s + run_hi * run_hi)))
    print('%s: %d steps, %.1f per trial; SD of one step error %.1f ms; SD of a trial median %.1f ms (neighbours, %d pairs), %.1f ms expected from step error, run-to-run %.1f ms'
          % (name, out['steps'], out['steps_per_trial'], out['step_sd'], sd_trial, len(nb), pred, run))
    print('   smallest detectable change between two runs (95%): ' + ', '.join('%d steps %.0f ms (step error only %.0f, upper %.0f)' % (n, m['with_run_to_run'], m['step_error_only'], m['upper']) for n, m in out['mdc95'].items()))
    return out


if __name__ == '__main__':
    res = {}
    RR, RL, used, n, amb = rows_joint(os.path.join(W, 'results_lb_fall.json'))
    res['lb_R'] = analyse('lower back, Original, right foot', RR)
    res['lb_both'] = analyse('lower back, Original, both feet', RR + RL)
    R, u, n = rows(os.path.join(W, 'results_sh_leg.json'), False)
    res['ankle'] = analyse('ankle', R)
    print()
    res['longer_lb_R'] = longer('lower back, right foot', RR)
    res['longer_lb_both'] = longer('lower back, both feet', RR + RL)
    for v in ('v15', 'v20', 'v25'):
        res['longer_lb_both_' + v] = longer('lower back, both feet, ' + v, RR + RL, (v,))
    res['longer_ankle'] = longer('ankle', R)
    json.dump(res, open(os.path.join(W, 'within_athlete.json'), 'w'), indent=1)
