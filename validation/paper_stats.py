"""Statistics for the GNB 2027 paper, from the page results in validation/work/.

    python3 validation/paper_stats.py            # prints the tables, writes work/paper_stats.json

Run first (see README): export_trials.py, then page_eval.py for "lb trunk fall", "lb trunk benson"
and "sh leg".

For every rule: steps matched, trials aligned, detection rate (matched steps / photocell stances
of that foot in the exported trials), median error, IQR, share within 20 ms, mean absolute error
and the 2.5th-97.5th percentiles (non-parametric limits of agreement). 95% confidence intervals
come from a bootstrap that resamples whole trials (2000 resamples, fixed seed), because steps of
one trial are not independent. Trials carry no runner id, so runners cannot be resampled; the
intervals are therefore likely too narrow and this is said in the paper.

The linear formula is scored out of sample only: folds are blocks of 12 consecutive trial numbers
(the same split as score.cv), each speed held out in turn, and the left foot.
"""
import collections, json, os
import numpy as np
from score import cv, HERE, META
from pairing import pair_lb, pair_sh

W = os.path.join(HERE, 'work')
RNG = np.random.default_rng(2027)
B = 2000


def iqr(x):
    return np.percentile(x, 75) - np.percentile(x, 25)


STATS = collections.OrderedDict([
    ('median', np.median),
    ('iqr', iqr),
    ('within20', lambda e: 100 * (np.abs(e) <= 20).mean()),
    ('mae', lambda e: np.abs(e).mean()),
    ('p2.5', lambda e: np.percentile(e, 2.5)),
    ('p97.5', lambda e: np.percentile(e, 97.5)),
])


def boot(R):
    """Point estimates and trial-level bootstrap 95% CIs of every statistic."""
    by = collections.defaultdict(list)
    for r in R:
        by[r['nm']].append(r['est'] - r['ref'])
    groups = [np.array(v) for v in by.values()]
    e = np.concatenate(groups)
    out = {k: [float(f(e))] for k, f in STATS.items()}
    sims = {k: [] for k in STATS}
    for _ in range(B):
        pick = RNG.integers(0, len(groups), len(groups))
        x = np.concatenate([groups[i] for i in pick])
        for k, f in STATS.items():
            sims[k].append(f(x))
    for k in STATS:
        out[k] += [float(np.percentile(sims[k], 2.5)), float(np.percentile(sims[k], 97.5))]
    tm = np.array([np.median(g) for g in groups])
    w = np.concatenate([g - np.median(g) for g in groups])
    out['between_trial_iqr'] = float(iqr(tm))
    out['within_trial_iqr'] = float(iqr(w))
    out['n'] = int(len(e))
    out['trials'] = len(groups)
    return out


def ref_count(tag, side):
    meta = json.load(open(META))
    key = 'st' if side == 'R' else 'stL'
    return sum(len(m.get(key, [])) for nm, m in meta.items() if nm.startswith(tag + '_'))


def by_speed(R):
    o = {}
    for v in ('v15', 'v20', 'v25'):
        e = np.array([r['est'] - r['ref'] for r in R if r['v'] == v])
        ref = np.array([r['ref'] for r in R if r['v'] == v])
        if len(e):
            o[v] = dict(n=int(len(e)), median=float(np.median(e)), iqr=float(iqr(e)),
                        within20=float(100 * (np.abs(e) <= 20).mean()),
                        ref_mean=float(ref.mean()), ref_sd=float(ref.std(ddof=1)))
    return o


def line(name, s, extra=''):
    f = lambda k: '%+.1f [%+.1f, %+.1f]' % tuple(s[k]) if k in ('median', 'p2.5', 'p97.5') else '%.1f [%.1f, %.1f]' % tuple(s[k])
    print('%-28s n %3d  trials %3d  median %s  IQR %s  within20 %s  MAE %s  2.5-97.5%% %+.0f..%+.0f  between %.1f within %.1f %s'
          % (name, s['n'], s['trials'], f('median'), f('iqr'), f('within20'), f('mae'), s['p2.5'][0], s['p97.5'][0],
             s['between_trial_iqr'], s['within_trial_iqr'], extra))


def rows_joint(path):
    """Lower back: right- and left-foot references aligned together. The sensor sees both feet,
    so right-foot stances must fall on every second detected contact and left-foot stances on the
    others. Both assignments are tried; the one that matches more strides wins (ties: the smaller
    worst stride-time difference). score.rows aligns each foot on its own and can put both feet
    on the same contacts."""
    meta = json.load(open(META))
    res = json.load(open(path))
    out = {'R': [], 'L': []}
    used = {'R': 0, 'L': 0}
    amb = 0
    for nm, c in res.items():
        m = meta[nm]
        c = [x for x in c if x[0] is not None]
        IC = np.array([x[0] for x in c])
        TO = np.array([np.nan if x[1] is None else x[1] for x in c])
        ref = {}
        for side, ks, kd in (('R', 'st', 'sd'), ('L', 'stL', 'sdL')):
            st, sd = m.get(ks, []), m.get(kd, [])
            if len(sd) and len(st) == len(sd) + 1:
                ref[side] = (st, sd)
        best = None
        for par in (0, 1):
            fit = {}
            for side, (st, sd) in ref.items():
                pp = par if side == 'R' else 1 - par
                b = align(IC[pp::2], st, sd, parities=(0,))
                if b is not None:
                    fit[side] = (b, pp)
            if not fit:
                continue
            key = (sum(b[1] for b, _ in fit.values()), -max(b[2] for b, _ in fit.values()))
            if best is None or key > best[0]:
                if best is not None and key[0] == best[0][0]:
                    amb += 1
                best = (key, fit)
        if best is None:
            continue
        for side, (b, pp) in best[1].items():
            st = ref[side][0]
            ic, to = IC[pp::2], TO[pp::2]
            used[side] += 1
            for i in range(len(ic)):
                r = i + b[0]
                if 0 <= r < len(st) and not np.isnan(to[i]):
                    per = (ic[i + 1] - ic[i]) if i + 1 < len(ic) else (ic[i] - ic[i - 1])
                    out[side].append(dict(nm=nm, v=m['v'], k=m['k'], est=(to[i] - ic[i]) * 1000, ref=st[r] * 1000,
                                          per=per * 1000, par=pp))
    for side in out:
        med = collections.defaultdict(list)
        for r in out[side]: med[r['nm']].append(r['per'])
        for r in out[side]: r['stride'] = float(np.median(med[r['nm']]))
    return out['R'], out['L'], used, len(res), amb


out = {}
errors = {}   # per-step errors for the figure


def rows_joint(path):
    """Lower back, both feet paired by order (pairing.pair_lb). Returns rows R, rows L, trials
    paired per foot, trials, trials whose foot order was ambiguous; kept for the level scripts."""
    RR, RL, cov, info = pair_lb(path)
    return RR, RL, {'R': info['aligned'], 'L': info['aligned'], 'cov': cov}, info['trials'], info['ambiguous_order']


def add(name, R, tag, side, note='', denom=None):
    s = boot(R)
    s['ref_stances'] = denom or ref_count(tag, side)
    s['detected_pct'] = 100.0 * s['n'] / s['ref_stances']
    s['speed'] = by_speed(R)
    out[name] = s
    errors[name] = [dict(v=r['v'], e=r['est'] - r['ref'], ref=r['ref'], nm=r['nm']) for r in R]
    line(name, s, '| detected %.0f%% of %d %s' % (s['detected_pct'], s['ref_stances'], note))
    for v, d in s['speed'].items():
        print('      %s  n %3d  median %+6.1f  IQR %5.1f  within20 %3.0f%%  reference contact %.0f (SD %.0f) ms'
              % (v, d['n'], d['median'], d['iqr'], d['within20'], d['ref_mean'], d['ref_sd']))


if __name__ == '__main__':
    # ankle (right shank sensor, right foot)
    R, covS, infoS = pair_sh(os.path.join(W, 'results_sh_leg.json'))
    print('ankle: %d of %d trials paired (%d with fewer than two contacts or stances)' % (infoS['aligned'], infoS['trials'], len(infoS['no_reference'])))
    out['ankle_pairing'] = dict(paired=infoS['aligned'], trials=infoS['trials'], too_few=len(infoS['no_reference']))
    add('ankle', R, 'sh', 'R', denom=covS[1])

    # lower back, free fall
    P = os.path.join(W, 'results_lb_fall.json')
    RR, RL, cov, info = pair_lb(P)
    print('free fall: %d of %d trials paired (%d broken), left reference unusable in %d, foot order ambiguous in %d, stride misfit median %.0f ms'
          % (info['aligned'], info['trials'], len(info['broken']), info['left_unusable'], info['ambiguous_order'], 1000 * np.median(info['misfit'])))
    out['lb_pairing'] = dict(paired=info['aligned'], trials=info['trials'], broken=len(info['broken']), left_unusable=info['left_unusable'], ambiguous_order=info['ambiguous_order'], misfit_median_ms=float(1000 * np.median(info['misfit'])))
    add('lb_freefall_R', RR, 'lb', 'R', denom=cov['R'][1])
    add('lb_freefall_L', RL, 'lb', 'L', denom=cov['L'][1])
    add('lb_freefall_both', RR + RL, 'lb', 'R', denom=cov['R'][1] + cov['L'][1])

    # lower back, linear formula: cross-validated on right-foot steps
    Rcv, wmean = cv(RR, ['est', 'stride'])
    folds = sorted(set(r['k'] * 5 // 60 for r in RR))
    add('lb_linear_cv_R', Rcv, 'lb', 'R', '| %d folds, mean coefficients %s' % (len(folds), np.round(wmean, 4)))
    Y = np.array([r['ref'] for r in RR])
    X = np.c_[np.ones(len(RR)), [r['est'] for r in RR], [r['stride'] for r in RR]]
    w = np.linalg.lstsq(X, Y, rcond=None)[0]
    out['linear_fit_all'] = [float(x) for x in w]
    print('linear formula fitted on all right-foot steps: %.4f + %.4f est + %.4f stride' % tuple(w))
    RLf = [dict(r, est=float(w[0] + w[1] * r['est'] + w[2] * r['stride'])) for r in RL]
    add('lb_linear_L', RLf, 'lb', 'L', '| fitted on right foot')
    held = {}
    for hold in ('v15', 'v20', 'v25'):
        tr = np.array([r['v'] != hold for r in RR])
        w2 = np.linalg.lstsq(X[tr], Y[tr], rcond=None)[0]
        e = X[~tr] @ w2 - Y[~tr]
        held[hold] = dict(median=float(np.median(e)), iqr=float(iqr(e)), within20=float(100 * (abs(e) <= 20).mean()), n=int(len(e)))
        print('  linear, %s held out: median %+.1f  IQR %.1f  within20 %.0f%%  n %d' % (hold, held[hold]['median'], held[hold]['iqr'], held[hold]['within20'], len(e)))
    out['linear_held_out_speed'] = held
    errors['lb_linear_heldout_R'] = []
    for hold in ('v15', 'v20', 'v25'):
        tr = np.array([r['v'] != hold for r in RR])
        w2 = np.linalg.lstsq(X[tr], Y[tr], rcond=None)[0]
        for r, x in zip(RR, X):
            if r['v'] == hold:
                errors['lb_linear_heldout_R'].append(dict(v=hold, e=float(x @ w2 - r['ref']), ref=r['ref'], nm=r['nm']))

    # lower back, Benson 2019 port
    PB = os.path.join(W, 'results_lb_benson.json')
    if os.path.exists(PB):
        RB, RBL, covB, infoB = pair_lb(PB)
        print('Benson: %d of %d trials paired (%d broken)' % (infoB['aligned'], infoB['trials'], len(infoB['broken'])))
        out['lb_benson_pairing'] = dict(paired=infoB['aligned'], trials=infoB['trials'], broken=len(infoB['broken']))
        add('lb_benson_R', RB, 'lb', 'R', denom=covB['R'][1])
        add('lb_benson_L', RBL, 'lb', 'L', denom=covB['L'][1])
        add('lb_benson_both', RB + RBL, 'lb', 'R', denom=covB['R'][1] + covB['L'][1])

    # split-half repeatability of the free-fall error within a trial (first vs second half of its steps)
    by = collections.defaultdict(list)
    for r in RR + RL:
        by[r['nm']].append(r['est'] - r['ref'])
    a, b = [], []
    for v in by.values():
        if len(v) >= 4:
            h = len(v) // 2
            a.append(np.mean(v[:h])); b.append(np.mean(v[h:]))
    if len(a) > 3:
        out['split_half'] = dict(r=float(np.corrcoef(a, b)[0, 1]), n_trials=len(a), median_abs_diff=float(np.median(np.abs(np.array(a) - np.array(b)))))
        print('free fall, both feet, halves of a trial: r %.2f over %d trials, median |difference| %.1f ms' % (out['split_half']['r'], len(a), out['split_half']['median_abs_diff']))

    # right minus left error within a trial (free fall)
    mr = collections.defaultdict(list); ml = collections.defaultdict(list)
    for r in RR: mr[r['nm']].append(r['est'] - r['ref'])
    for r in RL: ml[r['nm']].append(r['est'] - r['ref'])
    d = np.array([np.mean(mr[k]) - np.mean(ml[k]) for k in mr if k in ml])
    out['right_minus_left'] = dict(n_trials=int(len(d)), median=float(np.median(d)), iqr=float(iqr(d)), over15_pct=float(100 * (np.abs(d) > 15).mean()))
    print('free fall, right minus left error per trial: n %d, median %+.1f, IQR %.1f, |d|>15 ms in %.0f%%' % (len(d), np.median(d), iqr(d), out['right_minus_left']['over15_pct']))

    meta = json.load(open(META))
    out['trials_exported'] = {t: sum(1 for k in meta if k.startswith(t + '_')) for t in ('lb', 'sh')}
    json.dump(dict(stats=out, errors=errors), open(os.path.join(W, 'paper_stats.json'), 'w'))
    print('written', os.path.join(W, 'paper_stats.json'))
