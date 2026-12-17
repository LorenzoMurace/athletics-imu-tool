"""Scores page results against the photocell reference.

    python3 validation/score.py work/results_lb_fall.json          # lower back (sees both feet)
    python3 validation/score.py work/results_sh_leg.json --one-foot  # shank: one foot only

Pairing: by order (pairing.py); the trials are trimmed to the walkway, so the photocell steps are
laid onto the detected contacts with an offset chosen from the recording's span and the stride
times. Only sequences with a missed or doubled contact are left out.
Error = page contact − photocell contact, in ms. Reported: median (bias), IQR (spread), share of
steps within 20 ms, 5th–95th percentile, and the split of spread into between-trial (per-runner
offsets) and within-trial parts.
"""
import collections, json, os, sys
import numpy as np
import pairing

HERE = os.path.dirname(os.path.abspath(__file__))
META = os.path.join(HERE, 'work', 'trials', 'meta.json')


def rows(path, both=True, side='R'):
    """Paired steps (see pairing.py): dict(nm, v, k, est ms, ref ms, per = stride ms (lower back) /
    step ms (shank), stride = median per of the trial). Returns rows, trials paired, trials."""
    if both:
        RR, RL, cov, info = pairing.pair_lb(path)
        return (RR if side == 'R' else RL), info['aligned'], info['trials']
    R, cov, info = pairing.pair_sh(path)
    return R, info['aligned'], info['trials']


def summary(R):
    e = np.array([r['est'] - r['ref'] for r in R])
    q = lambda x: np.percentile(x, 75) - np.percentile(x, 25)
    by = collections.defaultdict(list)
    for r in R:
        by[r['nm']].append(r['est'] - r['ref'])
    tm = np.array([np.median(v) for v in by.values()])
    w = np.concatenate([np.array(v) - np.median(v) for v in by.values()])
    return ('median %+.1f ms, IQR %.1f, within 20 ms %.0f%%, 5–95%% %+.0f..%+.0f, n %d | between-trial IQR %.1f, within-trial IQR %.1f'
            % (np.median(e), q(e), 100 * (np.abs(e) <= 20).mean(), np.percentile(e, 5), np.percentile(e, 95), len(e), q(tm), q(w)))


def cv(R, cols, folds=5):
    """Linear model ref ~ 1 + cols, cross-validated over blocks of consecutive trial numbers."""
    Y = np.array([r['ref'] for r in R])
    X = np.array([[r[c] for c in cols] for r in R]).reshape(len(R), len(cols))
    g = np.array([r['k'] * folds // 60 for r in R])
    pred, W = np.zeros(len(Y)), []
    for f in np.unique(g):
        tr = g != f
        Z = np.c_[np.ones(tr.sum()), X[tr]]
        w = np.linalg.lstsq(Z, Y[tr], rcond=None)[0]
        W.append(w)
        pred[~tr] = np.c_[np.ones((~tr).sum()), X[~tr]] @ w
    return [dict(r, est=p) for r, p in zip(R, pred)], np.mean(W, 0)


if __name__ == '__main__':
    path = sys.argv[1]
    both = '--one-foot' not in sys.argv
    R, u, n = rows(path, both)
    print('trials paired %d/%d  %s' % (u, n, summary(R)))
    if both:
        RL, uL, _ = rows(path, both, side='L')
        if RL:
            print('left foot      %d/%d  %s' % (uL, n, summary(RL)))
