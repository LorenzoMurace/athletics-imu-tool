"""Published contact-time algorithms (the MATLAB re-implementations of Lubrano et al. 2026,
validation/Running_IMU/Algorithms) against the page's own two rules, on the same trials, the same
signals and the same scoring.

    python validation/published_benchmark.py export     # -> work/published/in_800.mat, in_200.mat (+ patched copies of the .m files)
    matlab -batch "cd validation; published_run('work/published/in_800.mat','work/published/raw_800.json'); published_run('work/published/in_200.mat','work/published/raw_200.json')"
    python validation/published_benchmark.py score      # -> work/published/<signal>/<position>_<algorithm>.json, scores.json, tables.md

Signals: '800' as recorded (800 Hz); '200' reduced by dataset.degrade (256 Hz 4th-order zero-phase
low-pass, every 4th sample, clip at 16 g and 2000 deg/s), done here in Python and handed to MATLAB.
Nothing is tuned. The original .m files are run unchanged; where one cannot run (a typo, a missing
toolbox, a sample count written for 800 Hz) a patched COPY is written to work/published/patched/
by exact string replacement (PATCHES below), and its results carry a different label.
"""
import collections, json, os, sys
import numpy as np
import scipy.io as sio

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
W = os.path.join(HERE, 'work'); PUB = os.path.join(W, 'published'); FRO = os.path.join(W, 'frozen')
ALG = os.path.join(HERE, 'Running_IMU', 'Algorithms')
SPEEDS = ('v15', 'v20', 'v25')

# (source file, new function name, [(old, new), ...], what it is)
PATCHES = [
    ('Lee_2010', 'Lee_2010_scaled', [("'MinPeakDistance',150", "'MinPeakDistance',round(150*fs/800)")],
     'minimum peak distance of 150 samples (written for 800 Hz) scaled to the sampling rate'),
    ('Schmidt_2016', 'Schmidt_2016_fixed', [
        ('[~,lmin] = min(seg_acc(range));', '[~,lmin] = min(segm_acc(range));'),
        ('    IC = [IC; IC_k+(win_start(w)-1)];\n\n    % TO detection\n    start_TO = IC(end)+dead_time;\n    end_TO = start_TO+search_win;\n\n    [~,to_local] = min(segm_acc(start_TO:end_TO));\n\n    TO_k = to_local+start_TO-1;\n    TO = [TO; TO_k+(win_start(w)-1)];',
         '    IC = [IC; IC_k+(win_start(w)-1)];\n\n    % TO detection (patched: indices inside the cycle, window cut at the end of the cycle)\n    start_TO = IC_k+dead_time;\n    end_TO = min(start_TO+search_win,length(segm_acc));\n    if isnan(IC_k) || start_TO >= end_TO\n        TO = [TO; NaN];\n        continue\n    end\n\n    [~,to_local] = min(segm_acc(start_TO:end_TO));\n\n    TO_k = to_local+start_TO-1;\n    TO = [TO; TO_k+(win_start(w)-1)];')],
     'typo seg_acc -> segm_acc; toe-off search indexed inside the cycle (the published lines index the cycle with whole-trial indices) and cut at the end of the cycle'),
    ('Schmidt_2016', 'Schmidt_2016_fixed_tolscaled', [
        ('[~,lmin] = min(seg_acc(range));', '[~,lmin] = min(segm_acc(range));'),
        ('tol = 0.1; ', 'tol = 0.1*800/fs; '),
        ('    IC = [IC; IC_k+(win_start(w)-1)];\n\n    % TO detection\n    start_TO = IC(end)+dead_time;\n    end_TO = start_TO+search_win;\n\n    [~,to_local] = min(segm_acc(start_TO:end_TO));\n\n    TO_k = to_local+start_TO-1;\n    TO = [TO; TO_k+(win_start(w)-1)];',
         '    IC = [IC; IC_k+(win_start(w)-1)];\n\n    start_TO = IC_k+dead_time;\n    end_TO = min(start_TO+search_win,length(segm_acc));\n    if isnan(IC_k) || start_TO >= end_TO\n        TO = [TO; NaN];\n        continue\n    end\n\n    [~,to_local] = min(segm_acc(start_TO:end_TO));\n\n    TO_k = to_local+start_TO-1;\n    TO = [TO; TO_k+(win_start(w)-1)];')],
     'as Schmidt_2016_fixed, and the per-sample slope tolerance (0.1 per sample at 800 Hz) scaled to the sampling rate'),
    ('Aubol_2020', 'Aubol_2020_fixed', [('acc_R = vecnorm(acc_filt\');  ', 'acc_R = vecnorm(acc_filt\');  acc_res = acc_R;')],
     'undefined variable acc_res set to the resultant acceleration (IC only: no contact time)'),
]


def write_patches():
    out = os.path.join(PUB, 'patched'); os.makedirs(out, exist_ok=True)
    for src, new, reps, _ in PATCHES:
        if not new:
            continue
        s = open(os.path.join(ALG, src + '.m'), encoding='utf-8', errors='replace').read().replace('\r\n', '\n')
        for a, b in reps:
            assert s.count(a) == 1, (src, new, a[:40], s.count(a))
            s = s.replace(a, b)
        assert s.count(src + '(') >= 1
        s = s.replace('= ' + src + '(', '= ' + new + '(', 1)
        open(os.path.join(out, new + '.m'), 'w', encoding='utf-8', newline='\n').write(s)


def export():
    from dataset import _load, degrade
    from scipy.signal import butter, filtfilt
    oj, im = _load()
    meta = json.load(open(os.path.join(W, 'trials', 'meta.json')))
    names = sorted(k[3:-4] for k in meta if k.startswith('lb_'))
    assert names == sorted(k[3:-4] for k in meta if k.startswith('sh_'))
    POS = ('lower_back', 'lateral_tibia', 'medial_tibia', 'right_dorsum')
    os.makedirs(PUB, exist_ok=True)
    for tag in ('800', '200'):
        D = {'names': np.array(names, dtype=object), 'fs': float(tag)}
        for pos in POS:
            P = im[pos][0, 0]
            for kind, short in (('acceleration', 'acc'), ('angular_velocity', 'gyr')):
                D['%s_%s' % (pos, short)] = np.empty(len(names), dtype=object)
            if pos == 'lower_back':
                D['lower_back_mag'] = np.empty(len(names), dtype=object)
            for i, nm in enumerate(names):
                v, k = nm.split('_'); k = int(k)
                A = P['acceleration'][0, 0][v][0, k].astype(float); G_ = P['angular_velocity'][0, 0][v][0, k].astype(float)
                M = P['magnetometer'][0, 0][v][0, k].astype(float) if pos == 'lower_back' else None
                if tag == '200':
                    A, G_ = degrade(A, G_)
                    if M is not None:      # same band limit and subsampling, no clipping
                        b, a = butter(4, 256 / 400.0); M = filtfilt(b, a, M, axis=0)[::4]
                D[pos + '_acc'][i] = A; D[pos + '_gyr'][i] = G_
                if M is not None:
                    D['lower_back_mag'][i] = M
        sio.savemat(os.path.join(PUB, 'in_%s.mat' % tag), D, do_compression=True)
    # the reduced lower-back and shank signals are the ones the page was run on: compare with the exported trial files
    d = sio.loadmat(os.path.join(PUB, 'in_200.mat'), squeeze_me=True)
    worst = 0.0
    for pos, pre in (('lower_back', 'lb_'), ('lateral_tibia', 'sh_')):
        for i in (0, 57, 120):
            nm = pre + names[i] + '.txt'
            T = np.array([[float(x) for x in l.split('\t')[2:8]] for l in open(os.path.join(W, 'trials', nm), encoding='utf-8') if l.count('\t') > 3 and not l.startswith('time')])
            A = d[pos + '_acc'][i] / 9.81; G_ = np.degrees(d[pos + '_gyr'][i])
            assert T.shape[0] == A.shape[0], (nm, T.shape, A.shape)
            worst = max(worst, np.abs(T[:, :3] - A).max() / 1e-4, np.abs(T[:, 3:] - G_).max() / 1e-3)
    print('200 Hz arrays against the trial files the page read: largest difference %.2f units of the last printed digit (0.5 = rounding)' % worst)
    write_patches()
    print('written', PUB)


def benson_export():
    """The code published with Benson et al. 2019 (not in the repository; see benson_original.py), as
    benson_original.py feeds it: t (ms), ML, AP (+front), VT in g, 10 Hz low-pass; here for both signals."""
    from dataset import trials, degrade, G
    from scipy.signal import butter, filtfilt
    meta = json.load(open(os.path.join(W, 'trials', 'meta.json')))
    for tag in ('800', '200'):
        fs = float(tag); d = os.path.join(PUB, 'benson_original', 'in_' + tag); os.makedirs(d, exist_ok=True)
        os.makedirs(os.path.join(PUB, 'benson_original', 'out_' + tag), exist_ok=True)
        for v, k, A, Wg, st, sd in trials('lower_back'):
            nm = 'lb_%s_%d' % (v, k)
            if nm + '.txt' not in meta: continue
            if tag == '200': A, Wg = degrade(A, Wg)
            a = A / G; u = a.mean(0); u /= np.linalg.norm(u); hz = list(np.argsort(np.abs(u))[:2])
            def ax(i):
                e = np.zeros(3); e[hz[i]] = 1; e -= (e @ u) * u; return e / np.linalg.norm(e)
            b, c = butter(4, 10 / (fs / 2))
            M = np.column_stack([np.arange(len(a)) * 1000.0 / fs, filtfilt(b, c, a @ ax(0)), -filtfilt(b, c, a @ ax(1)), filtfilt(b, c, a @ u)])
            np.savetxt(os.path.join(d, nm + '.csv'), M, delimiter=',', fmt='%.6f')


def benson_events(tag, w):
    out = os.path.join(PUB, 'benson_original', 'out_' + tag); res = {}
    meta = json.load(open(os.path.join(W, 'trials', 'meta.json')))
    for nm in meta:
        if not nm.startswith('lb_'): continue
        f = os.path.join(out, nm[:-4] + '_' + w + '.txt')
        if not os.path.exists(f): return None
        L = open(f).read().split('\n')
        IC = [int(x) for x in L[0].split()[1:]]; TO = [int(x) for x in L[1].split()[1:]]; ev = []
        for i, ic in enumerate(IC):      # same reading as benson_original.py (events at 200 Hz)
            to = [t for t in TO if t > ic and (i + 1 >= len(IC) or t < IC[i + 1])]
            ev.append([(ic - 1) / 200, (to[0] - 1) / 200 if to and 0.05 <= (to[0] - ic) / 200 <= 0.6 else None])
        res[nm] = ev
    return res


# ---------------------------------------------------------------------------------------------- scoring

def to_events(ic, to, fs):
    """IC and TO sample indices (MATLAB, 1-based, NaN = none) -> [[touchdown s, toe-off s or None], ...]."""
    ic = [] if ic is None else list(np.atleast_1d(ic)); to = [] if to is None else list(np.atleast_1d(to))
    ev = []
    for i, c in enumerate(ic):
        if c is None or (isinstance(c, float) and np.isnan(c)):
            continue
        t = to[i] if i < len(to) else None
        ok = t is not None and not (isinstance(t, float) and np.isnan(t)) and t > c
        ev.append([(c - 1) / fs, (t - 1) / fs if ok else None])
    ev.sort(key=lambda e: e[0])
    return ev


def q(e, p):
    return float(np.percentile(e, p))


def iqr(e):
    return q(e, 75) - q(e, 25)


def basic(rows, ref_total, B=2000, seed=20261221):
    e = np.array([r['est'] - r['ref'] for r in rows]); out = dict(n=len(e), ref=ref_total, coverage=100.0 * len(e) / ref_total)
    if len(e) < 8:
        return out
    sp = np.array([r['v'] for r in rows]); nm = np.array([r['nm'] for r in rows])
    out.update(median=float(np.median(e)), iqr=iqr(e), within20=float(100 * np.mean(np.abs(e) <= 20)), mean_abs=float(np.mean(np.abs(e))),
               median_abs=float(np.median(np.abs(e))), p2_5=q(e, 2.5), p97_5=q(e, 97.5))
    out['by_speed'] = {s: (dict(n=int((sp == s).sum()), median=float(np.median(e[sp == s])), iqr=iqr(e[sp == s])) if (sp == s).sum() >= 4 else dict(n=int((sp == s).sum()))) for s in SPEEDS}
    # the authors' way of trimming, for the harness check only: errors inside their own 5th-95th percentile
    k = (e >= q(e, 5)) & (e <= q(e, 95)); out['trim_5_95'] = dict(median=float(np.median(e[k])), iqr=iqr(e[k]))
    tr = sorted(set(nm)); idx = {t: np.where(nm == t)[0] for t in tr}; rng = np.random.default_rng(seed); sm, si = [], []
    for _ in range(B):
        pick = rng.integers(0, len(tr), len(tr)); x = np.concatenate([e[idx[tr[i]]] for i in pick])
        sm.append(np.median(x)); si.append(iqr(x))
    out['median_ci'] = [q(sm, 2.5), q(sm, 97.5)]; out['iqr_ci'] = [q(si, 2.5), q(si, 97.5)]
    return out


def change(rows):
    import change_extended as ce
    ce.rng = np.random.default_rng(11)
    T = ce.by_trial(rows); M = ce.means(T); out = dict(trials=len(M))
    P = ce.same_pairs(M)
    if len(P) >= 10:
        e = ce.err(M, P); out['same_runner'] = dict(pairs=len(P), p95=ce.p95(e), median_abs=float(np.median(np.abs(e))))
        try:
            eb = ce.between(M)
            if len(eb): out['other_runners'] = dict(pairs=int(len(eb)), p95=ce.p95(eb), median_abs=float(np.median(np.abs(eb))))
        except ValueError:      # fewer than two trials at one of the speeds
            pass
    try:
        x = ce.across_speed(T)
        out['v15_to_v20'] = {k: x[k] for k in ('pairs', 'runners', 'ref_change_median', 'est_change_median', 'signed_median', 'signed_iqr', 'sign_right_pct', 'slope', 'r')}
    except Exception as ex:
        out['v15_to_v20'] = dict(error=str(ex)[:80])
    return out


def pair(position, path):
    """-> rows with a stance key, reference total, info"""
    from pairing import pair_lb, pair_sh
    if position == 'lb':
        RR, RL, cov, info = pair_lb(path)
        for f, R in (('R', RR), ('L', RL)):
            for r in R: r['key'] = (r['nm'], f, r['step'] // 2)
        return RR + RL, cov['R'][1] + cov['L'][1], info
    R, cov, info = pair_sh(path)
    for r in R: r['key'] = (r['nm'], 'R', r['step'])
    return R, cov[1], info


def score_file(position, path):
    rows, tot, info = pair(position, path)
    res = json.load(open(path))
    s = basic(rows, tot)
    s.update(trials=info['trials'], trials_paired=info['aligned'], trials_broken=len(info['broken']), trials_no_events=len(info['no_reference']),
             events=sum(len(v) for v in res.values()), events_with_toe_off=sum(1 for v in res.values() for x in v if x[1] is not None))
    if s['n'] >= 8:
        s['change'] = change(rows)
    return s, rows


def same_stances(ours, theirs, B=2000, seed=20261221):
    a = {r['key']: r for r in ours}; b = {r['key']: r for r in theirs}; keys = sorted(set(a) & set(b))
    if len(keys) < 20:
        return dict(n=len(keys))
    for k in keys: assert abs(a[k]['ref'] - b[k]['ref']) < 1e-6
    eo = np.array([a[k]['est'] - a[k]['ref'] for k in keys]); et = np.array([b[k]['est'] - b[k]['ref'] for k in keys]); nm = np.array([k[0] for k in keys])
    f = lambda e: dict(median=float(np.median(e)), iqr=iqr(e), within20=float(100 * np.mean(np.abs(e) <= 20)), median_abs=float(np.median(np.abs(e))), mean_abs=float(np.mean(np.abs(e))))
    out = dict(n=len(keys), ours=f(eo), theirs=f(et))
    tr = sorted(set(nm)); idx = {t: np.where(nm == t)[0] for t in tr}; rng = np.random.default_rng(seed); d = collections.defaultdict(list)
    for _ in range(B):
        pick = rng.integers(0, len(tr), len(tr)); j = np.concatenate([idx[tr[i]] for i in pick]); x, y = eo[j], et[j]
        d['iqr'].append(iqr(x) - iqr(y)); d['median_abs'].append(np.median(np.abs(x)) - np.median(np.abs(y))); d['mean_abs'].append(np.mean(np.abs(x)) - np.mean(np.abs(y)))
        d['within20'].append(100 * (np.mean(np.abs(x) <= 20) - np.mean(np.abs(y) <= 20)))
    out['ours_minus_theirs'] = {k: dict(diff=out['ours'][k] - out['theirs'][k], ci=[q(v, 2.5), q(v, 97.5)]) for k, v in d.items()}
    return out


# label -> (position, MATLAB field); the events of field F are in raw[F]
def score():
    S = {}; ROWS = {}
    for tag in ('800', '200'):
        raw = json.load(open(os.path.join(PUB, 'raw_%s.json' % tag))); fs = float(tag)
        os.makedirs(os.path.join(PUB, tag), exist_ok=True)
        names = raw['names']
        for alg, d in raw['alg'].items():
            pos = d['pos']; res = {}; errs = collections.Counter()
            for i, nm in enumerate(names):
                t = d['trials'][i]
                if t.get('err'): errs[t['err'][:110]] += 1
                res['%s_%s.txt' % (pos, nm)] = to_events(t.get('IC'), t.get('TO'), fs)
            path = os.path.join(PUB, tag, '%s_%s.json' % (pos, alg)); json.dump(res, open(path, 'w'))
            s, rows = score_file(pos, path); s['errors'] = dict(errs); s['note'] = d.get('note', '')
            S['%s/%s_%s' % (tag, pos, alg)] = s; ROWS['%s/%s_%s' % (tag, pos, alg)] = rows
    for tag in ('800', '200'):
        for w, lab in (('w20', 'Benson_2019_original'), ('w0', 'Benson_2019_original_window_shrunk')):
            res = benson_events(tag, w)
            if res is None: continue
            path = os.path.join(PUB, tag, 'lb_%s.json' % lab); json.dump(res, open(path, 'w'))
            s, rows = score_file('lb', path); s['errors'] = {}; s['note'] = 'code published with Benson et al. 2019, sensor fore-aft axis'
            S['%s/lb_%s' % (tag, lab)] = s; ROWS['%s/lb_%s' % (tag, lab)] = rows
    for lab, pos, f in (('own lower-back rule (page)', 'lb', 'results_lb_fall.json'), ('own ankle rule (page)', 'sh', 'results_sh_leg.json'), ('Benson 2019, page port', 'lb', 'results_lb_benson.json')):
        s, rows = score_file(pos, os.path.join(FRO, f)); s['errors'] = {}; s['note'] = 'frozen page result'
        S['200/%s_%s' % (pos, lab)] = s; ROWS['200/%s_%s' % (pos, lab)] = rows
    C = {}
    for key, rows in ROWS.items():
        tag, rest = key.split('/', 1); pos = rest[:2]
        ours = ROWS['200/lb_own lower-back rule (page)' if pos == 'lb' else '200/sh_own ankle rule (page)']
        if rows is ours or S[key]['n'] < 20:
            continue
        C[key] = same_stances(ours, rows)
    json.dump(dict(scores=S, same_stances=C), open(os.path.join(PUB, 'scores.json'), 'w'), indent=1)
    open(os.path.join(PUB, 'tables.md'), 'w', encoding='utf-8').write(tables(S, C))
    print(tables(S, C))


def fmt(x, d=1, sign=False):
    return 'n/a' if x is None else (('%+.' + str(d) + 'f') if sign else ('%.' + str(d) + 'f')) % x


def tables(S, C):
    L = []
    for tag in ('800', '200'):
        for pos, pname in (('lb', 'lower back, both feet'), ('sh', 'shank / ankle, right foot')):
            L.append('\n### %s Hz, %s\n' % (tag, pname))
            L.append('| Algorithm | Events (with toe-off) | Trials paired / broken / none | Paired stances (coverage) | Median [95% CI] | IQR [95% CI] | Within 20 ms | Median (IQR) at 15 / 20 / 25 | Same runner, same speed: p95 / median abs | Other runners: p95 / median abs | 15→20: photocell / algorithm / signed error / right sign |')
            L.append('|---|---|---|---|---|---|---|---|---|---|---|')
            for key in S:
                if not key.startswith('%s/%s_' % (tag, pos)): continue
                s = S[key]; a = key.split('/', 1)[1][3:]
                head = '| %s | %d (%d) | %d / %d / %d | %d of %d (%.0f%%) ' % (a, s['events'], s['events_with_toe_off'], s['trials_paired'], s['trials_broken'], s['trials_no_events'], s['n'], s['ref'], s['coverage'])
                if 'median' not in s:
                    L.append(head + '| – | – | – | – | – | – | – |' + (' errors: %s' % s['errors'] if s['errors'] else '')); continue
                bs = ' / '.join(('%+.0f (%.0f)' % (b['median'], b['iqr'])) if 'median' in b else 'n/a' for b in (s['by_speed'][v] for v in SPEEDS))
                c = s.get('change', {}); sr = c.get('same_runner'); orr = c.get('other_runners'); x = c.get('v15_to_v20', {})
                L.append(head + '| %+.1f [%+.1f, %+.1f] | %.1f [%.1f, %.1f] | %.0f%% | %s | %s | %s | %s |' % (
                    s['median'], s['median_ci'][0], s['median_ci'][1], s['iqr'], s['iqr_ci'][0], s['iqr_ci'][1], s['within20'], bs,
                    ('%.1f / %.1f (%d pairs)' % (sr['p95'], sr['median_abs'], sr['pairs'])) if sr else 'n/a',
                    ('%.1f / %.1f' % (orr['p95'], orr['median_abs'])) if orr else 'n/a',
                    ('%+.0f / %+.0f / %+.0f / %.0f%% (%d pairs)' % (x['ref_change_median'], x['est_change_median'], x['signed_median'], x['sign_right_pct'], x['pairs'])) if 'pairs' in x else 'n/a'))
    L.append('\n### Same stances: page rule minus published algorithm (stances both paired; trial bootstrap, 2000)\n')
    L.append('| Signal / algorithm | Stances | Ours: median / IQR / within 20 / median abs | Theirs: median / IQR / within 20 / median abs | IQR, ours − theirs [95% CI] | Median abs error, ours − theirs [95% CI] | Mean abs error, ours − theirs [95% CI] |')
    L.append('|---|---|---|---|---|---|---|')
    for key, c in C.items():
        if 'ours' not in c:
            L.append('| %s | %d | – | – | – | – | – |' % (key, c['n'])); continue
        o, t, d = c['ours'], c['theirs'], c['ours_minus_theirs']
        g = lambda k: '%+.1f [%+.1f, %+.1f]' % (d[k]['diff'], d[k]['ci'][0], d[k]['ci'][1])
        L.append('| %s | %d | %+.1f / %.1f / %.0f%% / %.1f | %+.1f / %.1f / %.0f%% / %.1f | %s | %s | %s |' % (
            key, c['n'], o['median'], o['iqr'], o['within20'], o['median_abs'], t['median'], t['iqr'], t['within20'], t['median_abs'], g('iqr'), g('median_abs'), g('mean_abs')))
    return '\n'.join(L)


def steptime():
    """Does an estimate carry contact information beyond the step time? Lower back, 200 Hz: estimate over
    step time (half the stride between the detected touchdowns), and the correlation of estimate and
    photocell contact once the linear effect of step time is taken out of both."""
    L = ['| Algorithm | Stances | Estimate / step time: median (IQR) | r(estimate, step time) | r(photocell, step time) | r(estimate, photocell) | r(estimate, photocell) with step time removed |', '|---|---|---|---|---|---|---|']
    F = [('own lower-back rule (page)', os.path.join(FRO, 'results_lb_fall.json')), ('Benson 2019, page port', os.path.join(FRO, 'results_lb_benson.json'))] + \
        [(a, os.path.join(PUB, '200', 'lb_%s.json' % a)) for a in ('Lee_2010_scaled', 'Donahue_sacrum_2022_noRotation', 'Patoz_2022_70kg', 'Patoz_2022_70kg_APreversed', 'Benson_2019_original_window_shrunk')]
    for lab, f in F:
        rows, tot, info = pair('lb', f); r = [x for x in rows if not np.isnan(x['per'])]
        est = np.array([x['est'] for x in r]); ref = np.array([x['ref'] for x in r]); st = np.array([x['per'] for x in r]) / 2
        res = lambda y: y - np.polyval(np.polyfit(st, y, 1), st); c = lambda x, y: np.corrcoef(x, y)[0, 1]
        L.append('| %s | %d | %.2f (%.2f) | %.2f | %.2f | %.2f | %.2f |' % (lab, len(r), np.median(est / st), iqr(est / st), c(est, st), c(ref, st), c(est, ref), c(res(est), res(ref))))
    open(os.path.join(PUB, 'steptime.md'), 'w', encoding='utf-8').write('\n'.join(L)); print('\n'.join(L))


if __name__ == '__main__':
    {'export': export, 'score': score, 'benson_export': benson_export, 'steptime': steptime}[sys.argv[1]]()
