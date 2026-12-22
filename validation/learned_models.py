"""Lower back and ankle: can more cues, a learned model or a personal offset beat the current rules?
Everything is scored with leave-one-runner-out cross-validation (runners from the mounting
signature, BOUNDS as in change_between_trials.py; the runner order is the same at the three speeds).

    python3 validation/learned_models.py        # needs scikit-learn (pip install scikit-learn); ~1 min

Right foot only (the published left-foot references are not per trial, see docs/validation.md).
Results and discussion: docs/validation.md, "Learned models and unexplored cues (2026-12-18)".
"""
# ---------------- step table
import sys, os, json, collections, numpy as np
V = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, V); os.chdir(V)
import pairing, dataset
from pairing import _sequence, _lay, broken, duration
BOUNDS = {'v15': [5, 10, 16, 22, 28, 33, 39, 45, 51], 'v20': [6, 11, 17, 27, 33, 37, 44, 50, 56], 'v25': [4, 6, 14, 20, 24, 32, 38, 46, 50]}
meta = json.load(open('work/trials/meta.json')); res = json.load(open('work/results_lb_fall.json')); tr = json.load(open('work/traces_lb.json'))
raw = {(v, k): (A, W) for v, k, A, W, st, sd in dataset.trials('lower_back')}
G = 9.81
rows = []
for nm, c in res.items():
    m = meta[nm]; v, k = m['v'], m['k']
    stR, sdR = list(m.get('st', [])), list(m.get('sd', []))
    c = [x for x in c if x[0] is not None]; C = np.array([x[0] for x in c]); TO = [x[1] for x in c]
    if len(stR) < 1 or len(C) < 1 or broken(C): continue
    stL, sdL = list(m.get('stL', [])), list(m.get('sdL', []))
    left_ok = len(stL) >= 2 and len(sdL) == len(stL) - 1 and abs(len(stR) - len(stL)) <= 1
    seqs = _sequence(len(stR), len(stL) if left_ok else -1)
    n = len(seqs[0]); offs = range(-2, len(C) - n + 3)
    cands = [(q, _lay(C, duration(nm), q, {'R': sdR, 'L': sdL if left_ok else []}, offs)) for q in seqs]
    cands = sorted([(q, b) for q, b in cands if b is not None], key=lambda z: z[1][1])
    if not cands: continue
    seq, (o, e) = cands[0]
    T = tr[nm]; av = np.array(T['av']); af = np.array(T['af']); fs = T['fs']; th = T['TH']
    A, W = dataset.degrade(*raw[(v, k)]); A = A / G
    if len(A) != len(av): print('length mismatch', nm, len(A), len(av))
    gdir = A.mean(0); gdir /= np.linalg.norm(gdir)
    H = A - np.outer(A @ gdir, gdir)
    U, S, Vt = np.linalg.svd(H - H.mean(0), full_matrices=False)
    ap = H @ Vt[0]; ml = H @ Vt[1]
    Wv = W @ gdir; Wap = W @ Vt[0]; Wml = W @ Vt[1]
    ICi = np.round(C * fs).astype(int)
    if np.median(ap[np.clip(ICi + 2, 0, len(ap) - 1)]) > 0: ap = -ap; Wap = -Wap
    apf = dataset.lp(ap, 15, fs); jerk = np.gradient(av) * fs
    b = sum(k >= x for x in BOUNDS[v])
    kR = 0
    for i, f in enumerate(seq):
        if f == '-': continue
        j = o + i
        if f == 'L': continue
        r = kR; kR += 1
        if not (0 <= j < len(C)) or TO[j] is None: continue
        i0, i1 = int(round(C[j] * fs)), int(round(TO[j] * fs))
        nx = int(round(C[j + 1] * fs)) if j + 1 < len(C) else None
        pv = int(round(C[j - 1] * fs)) if j >= 1 else None
        step_next = (C[j + 1] - C[j]) * 1000 if nx else np.nan
        step_prev = (C[j] - C[j - 1]) * 1000 if pv is not None else np.nan
        w0, w1 = i0, (nx if nx else min(len(av), i0 + 80))
        seg = af[w0:w1]; ipk = w0 + int(np.argmax(seg)); pk = af[ipk]
        floor = np.percentile(af, 20)
        def width(fr):
            lev = floor + fr * (pk - floor); a = ipk; z = ipk
            while a > 0 and af[a] > lev: a -= 1
            while z < len(af) - 1 and af[z] > lev: z += 1
            return (z - a) * 1000 / fs
        stepT = np.nanmean([step_next, step_prev])
        area = af[w0:w1].clip(0).sum() / fs if nx else np.nan
        sl = slice(max(0, i0 - 4), min(len(ap), i1 + 6))
        rows.append(dict(nm=nm, v=v, k=k, runner=b, ref=stR[r] * 1000, est=(TO[j] - C[j]) * 1000, j=j, nC=len(C),
            step_next=step_next, step_prev=step_prev, stepT=stepT, pk=pk, pkav=av[i0:w1].max(), t_pk=(ipk - i0) * 1000 / fs,
            w30=width(0.3), w50=width(0.5), w70=width(0.7), floor=floor, th=th,
            sine=np.pi / 2 * stepT / max(pk, 0.5), area=area,
            ap_min_t=(sl.start + int(np.argmin(apf[sl])) - i0) * 1000 / fs, ap_max_t=(sl.start + int(np.argmax(apf[sl])) - i0) * 1000 / fs,
            ap_min=apf[sl].min(), ap_max=apf[sl].max(), ml_rng=np.ptp(ml[sl]),
            jerk_min_t=(i0 + int(np.argmin(jerk[i0:i1 + 6])) - i0) * 1000 / fs if i1 + 6 > i0 else np.nan,
            wv_rng=np.ptp(Wv[sl]), wap_rng=np.ptp(Wap[sl]), wml_rng=np.ptp(Wml[sl]),
            vosc=np.nan))

R = rows; print('steps', len(R), 'trials', len({r['nm'] for r in R}), 'runners', sorted(collections.Counter(r['runner'] for r in R).items()))
e = np.array([r['est'] - r['ref'] for r in R]); print('Original: median %+.1f IQR %.1f' % (np.median(e), np.subtract(*np.percentile(e, [75, 25]))))

# ---------------- cues and learned models
import numpy as np, collections, warnings
warnings.filterwarnings('ignore')
from sklearn.linear_model import RidgeCV, LinearRegression
from sklearn.ensemble import GradientBoostingRegressor
R = rows
for r in R:
    r['stride'] = np.nan
by = collections.defaultdict(list)
for r in R: by[r['nm']].append(r)
for nm, g in by.items():
    s = np.nanmedian([x['stepT'] for x in g]) * 2
    for x in g: x['stride'] = s; x['trial_pk'] = np.median([y['pk'] for y in g]); x['trial_w50'] = np.median([y['w50'] for y in g])
Y = np.array([r['ref'] for r in R]); grp = np.array([r['runner'] for r in R])
def summ(p, label):
    e = p - Y; tm = collections.defaultdict(list)
    for r, x in zip(R, e): tm[r['nm']].append(x)
    bt = np.subtract(*np.percentile([np.median(v) for v in tm.values()], [75, 25]))
    print('%-38s median %+5.1f  IQR %5.1f  within20 %3.0f%%  MAE %5.1f | between-trial IQR %4.1f' % (label, np.median(e), np.subtract(*np.percentile(e, [75, 25])), 100 * (abs(e) <= 20).mean(), np.mean(abs(e)), bt))
def loro(cols, model=None, label=None):
    X = np.array([[r[c] for c in cols] for r in R], float); ok = ~np.isnan(X).any(1)
    p = np.full(len(Y), np.nan)
    for g in np.unique(grp):
        te = (grp == g); trn = ~te & ok
        mdl = model() if model else LinearRegression()
        mdl.fit(X[trn], Y[trn]); p[te & ok] = mdl.predict(X[te & ok])
    m = ~np.isnan(p)
    # fill missing with the stride-only model so n stays equal
    if (~m).any():
        q = loro_simple(); p[~m] = q[~m]
    summ(p, label or ('LORO ' + '+'.join(cols)))
    return p
def loro_simple():
    X = np.array([[r['stride']] for r in R]); p = np.zeros(len(Y))
    for g in np.unique(grp):
        te = grp == g; p[te] = LinearRegression().fit(X[~te], Y[~te]).predict(X[te])
    return p
print('n steps', len(Y), '| reference contact mean %.0f ms, SD %.0f' % (Y.mean(), Y.std()))
summ(np.array([r['est'] for r in R]), 'Original rule (no fit)')
summ(np.full(len(Y), np.nan_to_num(0) + 0) + np.array([np.mean(Y[grp != r['runner']]) for r in R]), 'constant (mean of other runners)')
print('--- single cues + stride, linear, leave one runner out')
loro(['stride']); loro(['est', 'stride'], label='LORO est+stride (= Linear formula form)')
for c in ('pk', 'w30', 'w50', 'w70', 'sine', 't_pk', 'ap_min_t', 'ap_max_t', 'jerk_min_t', 'area', 'floor', 'ap_max', 'ap_min', 'wv_rng', 'wap_rng', 'wml_rng', 'ml_rng', 'trial_pk', 'trial_w50'):
    loro([c, 'stride'])
print('--- correlations with the reference (pooled), and within trials (deviations from trial means)')
for c in ('est', 'stride', 'stepT', 'pk', 'w30', 'w50', 'w70', 'sine', 't_pk', 'ap_max_t', 'ap_min_t', 'jerk_min_t', 'area'):
    x = np.array([r[c] for r in R], float); ok = ~np.isnan(x)
    dx = np.array([r[c] - np.nanmean([q[c] for q in by[r['nm']]]) for r in R]); dy = np.array([r['ref'] - np.mean([q['ref'] for q in by[r['nm']]]) for r in R])
    ok2 = ok & (np.array([len(by[r['nm']]) for r in R]) > 1)
    print('  %-10s r pooled %+.2f | r within trials %+.2f' % (c, np.corrcoef(x[ok], Y[ok])[0, 1], np.corrcoef(dx[ok2], dy[ok2])[0, 1]))
print('--- combined models, leave one runner out')
ALL = ['est', 'stride', 'pk', 'w30', 'w50', 'w70', 'sine', 't_pk', 'ap_max_t', 'ap_min_t', 'ap_max', 'ap_min', 'wv_rng', 'wap_rng', 'wml_rng', 'ml_rng', 'floor', 'th', 'trial_pk', 'trial_w50']
loro(ALL, lambda: RidgeCV(alphas=np.logspace(-2, 4, 25)), 'ridge, all cues')
loro(['est', 'stride', 'sine', 'w50'], lambda: RidgeCV(alphas=np.logspace(-2, 4, 25)), 'ridge, est+stride+sine+w50')
loro(ALL, lambda: GradientBoostingRegressor(n_estimators=200, max_depth=2, learning_rate=0.05, subsample=0.8, random_state=0), 'gradient boosting, all cues')
print('--- what the same models reach if runners leak (random 10-fold, for contrast)')
rng = np.random.default_rng(0); fake = rng.integers(0, 10, len(Y)); keep = grp.copy(); grp[:] = fake
loro(ALL, lambda: GradientBoostingRegressor(n_estimators=200, max_depth=2, learning_rate=0.05, subsample=0.8, random_state=0), 'gradient boosting, random folds (leaky)')
grp[:] = keep


# ---------------- personal offset and speed
print()
import numpy as np, collections, warnings, sys
warnings.filterwarnings('ignore')
from sklearn.linear_model import LinearRegression
Y = np.array([r['ref'] for r in R]); grp = np.array([r['runner'] for r in R])
X = np.array([[r['est'], r['stride']] for r in R]); P = np.zeros(len(Y))
for g in np.unique(grp):
    te = grp == g; P[te] = LinearRegression().fit(X[~te], Y[~te]).predict(X[te])
def q(e): return 'median %+5.1f IQR %5.1f within20 %3.0f%%' % (np.median(e), np.subtract(*np.percentile(e, [75, 25])), 100 * (abs(np.array(e)) <= 20).mean())
print('Linear formula form, LORO:', q(P - Y))
trials = collections.defaultdict(list)
for i, r in enumerate(R): trials[(r['runner'], r['v'], r['nm'])].append(i)
SP = {'v15': 15 / 3.6, 'v20': 20 / 3.6, 'v25': 25 / 3.6}
for base, name in ((np.array([r['est'] for r in R]), 'Original rule'), (P, 'Linear formula (LORO)')):
    for mode in ('same speed', 'other speed'):
        E = []
        for (b, v, nm), idx in trials.items():
            cands = [(k, ii) for k, ii in trials.items() if k[0] == b and k[2] != nm and ((k[1] == v) if mode == 'same speed' else (k[1] != v))]
            if not cands: continue
            off = np.mean([np.median(Y[ii] - base[ii]) for k, ii in cands])  # average over the possible calibration trials = expected error of one
            for k, ii in cands:
                o = np.median(Y[ii] - base[ii]); E += list(base[idx] + o - Y[idx])
        print('%-22s + offset from ONE reference trial of the runner at %-11s: %s (n %d)' % (name, mode, q(np.array(E)), len(E)))
print()
print('--- speed: regularities in the photocell references (truth), per trial')
T = []
for (b, v, nm), idx in trials.items():
    r0 = R[idx[0]]; T.append(dict(b=b, v=SP[v], tc=np.mean(Y[idx]) / 1000, Ts=r0['stride'] / 1000, est=np.mean(P[idx]) / 1000, pk=np.median([R[i]['pk'] for i in idx])))
for t in T: t['Lc'] = t['v'] * t['tc']; t['SL'] = t['v'] * t['Ts']; t['df'] = t['tc'] / (t['Ts'] / 2)
for key, lab in (('Lc', 'contact length v×tc (m)'), ('SL', 'stride length v×T (m)'), ('df', 'duty factor tc/step')):
    per = collections.defaultdict(lambda: collections.defaultdict(list))
    for t in T: per[t['b']][t['v']].append(t[key])
    ms = {b: {v: np.mean(x) for v, x in d.items()} for b, d in per.items()}
    print('%-26s' % lab, ' | '.join('runner %d: %s' % (b, '/'.join('%.2f' % ms[b][v] for v in sorted(ms[b]))) for b in sorted(ms)))
def loro_speed(cols, label):
    Xs = np.array([[t[c] for c in cols] for t in T]); Ys = np.array([t['v'] for t in T]); g = np.array([t['b'] for t in T]); p = np.zeros(len(Ys))
    for b in np.unique(g):
        te = g == b; p[te] = LinearRegression().fit(Xs[~te], Ys[~te]).predict(Xs[te])
    e = p - Ys; print('  %-48s RMSE %.2f m/s, bias %+.2f, |error| 95%% %.2f m/s (%.0f%% of speed)' % (label, np.sqrt(np.mean(e ** 2)), e.mean(), np.percentile(abs(e), 95), 100 * np.sqrt(np.mean((e / Ys) ** 2))))
    return p
print('--- speed from step timing, leave one runner out (reference timings = best case; then sensor-only)')
for t in T: t['f'] = 2 / t['Ts']; t['inv_tc'] = 1 / t['tc']; t['inv_est'] = 1 / t['est']; t['f_tc'] = t['f'] * t['tc']
loro_speed(['f'], 'step frequency (photocell)')
loro_speed(['inv_tc'], '1/contact (photocell)')
loro_speed(['f', 'inv_tc'], 'step frequency + 1/contact (photocell)')
loro_speed(['f'], 'step frequency (sensor: same, stride from IMU)')
loro_speed(['f', 'inv_est'], 'step frequency + 1/contact (sensor, Linear formula)')
loro_speed(['f', 'inv_est', 'pk'], '+ peak vertical acceleration (sensor)')
print('--- with ONE reference trial per runner (known speed): contact length v×tc kept constant')
for src, lab in (('tc', 'photocell contact'), ('est', 'sensor contact (Linear formula)')):
    E = []
    for t in T:
        others = [u for u in T if u['b'] == t['b'] and u is not t and u['v'] != t['v']]
        for u in others:
            E.append(u['v'] * u[src] / t[src] - t['v'])
    E = np.array(E); print('  %-34s RMSE %.2f m/s, 95%% |error| %.2f m/s' % (lab, np.sqrt(np.mean(E ** 2)), np.percentile(abs(E), 95)))
    E = []
    for t in T:
        for u in [u for u in T if u['b'] == t['b'] and u is not t and u['v'] != t['v']]:
            E.append(u['v'] * u['Ts'] / t['Ts'] - t['v'])
print('  stride length kept constant instead (cadence only)  RMSE %.2f m/s' % np.sqrt(np.mean(np.array(E) ** 2)))

# ---------------- offset from an ankle run
print()
import itertools, score
Y = np.array([r['ref'] for r in R]); grp = np.array([r['runner'] for r in R])
X = np.array([[r['est'], r['stride']] for r in R]); P = np.zeros(len(Y))
for g in np.unique(grp):
    te = grp == g; P[te] = LinearRegression().fit(X[~te], Y[~te]).predict(X[te])
LB = collections.defaultdict(list)
for i, r in enumerate(R): LB[(r['v'], r['k'])].append(i)
key = {(r['v'], r['k']): r['runner'] for r in R}
SH, _, _ = score.rows('work/results_sh_leg.json', both=False)
ank = collections.defaultdict(list)
for r in SH: ank[(r['v'], r['k'])].append(r['est'])
def q(e): e = np.array(e); return 'median %+5.1f IQR %5.1f within20 %3.0f%% (n %d)' % (np.median(e), np.subtract(*np.percentile(e, [75, 25])), 100 * (abs(e) <= 20).mean(), len(e))
groups = collections.defaultdict(list)
for t in LB: groups[(key[t], t[0])].append(t)
E_strict, E_photo, E_none = [], [], []
for (b, v), ts in groups.items():
    for t in ts:
        others = [u for u in ts if u != t]
        for u, u2 in itertools.permutations(others, 2):
            if not ank.get(u): continue
            off = np.mean(ank[u]) - np.mean(P[LB[u2]])          # ankle run u, back run u2, same runner and speed
            E_strict += list(P[LB[t]] + off - Y[LB[t]])
        for u in others:
            off = np.median(Y[LB[u]] - P[LB[u]]); E_photo += list(P[LB[t]] + off - Y[LB[t]])
        if others: E_none += list(P[LB[t]] - Y[LB[t]])
print('lower back, Linear formula (LORO), same trials            ', q(E_none))
print('  + offset from a photocell reference run at the same speed ', q(E_photo))
print('  + offset from an ankle run and a back run at that speed    ', q(E_strict))

# ---------------- ankle
print()
_B = {'v15': [5, 10, 16, 22, 28, 33, 39, 45, 51], 'v20': [6, 11, 17, 27, 33, 37, 44, 50, 56], 'v25': [4, 6, 14, 20, 24, 32, 38, 46, 50]}
RS, a, n = score.rows('work/results_sh_leg.json', both=False)
RS = [r for r in RS if not np.isnan(r.get('stride', np.nan))]
Y = np.array([r['ref'] for r in RS]); g = np.array([sum(r['k'] >= x for x in BOUNDS[r['v']]) for r in RS])
def q(e): return 'median %+5.1f IQR %5.1f within20 %3.0f%% (n %d)' % (np.median(e), np.subtract(*np.percentile(e, [75, 25])), 100 * (abs(e) <= 20).mean(), len(e))
est = np.array([r['est'] for r in RS]); print('ankle rule              ', q(est - Y))
X = np.c_[est, [r['stride'] for r in RS]]; P = np.zeros(len(Y))
for b in np.unique(g):
    te = g == b; P[te] = LinearRegression().fit(X[~te], Y[~te]).predict(X[te])
print('ankle rule + stride, LORO', q(P - Y))
by = collections.defaultdict(list)
for r, e in zip(RS, est - Y): by[r['nm']].append(e)
tm = [np.median(v) for v in by.values()]; w = np.concatenate([np.array(v) - np.median(v) for v in by.values()])
print('ankle error: between-trial IQR %.1f, within-trial IQR %.1f' % (np.subtract(*np.percentile(tm, [75, 25])), np.subtract(*np.percentile(w, [75, 25]))))
