"""Is contact time a fixed share of step time? For a method's paired stances: the share estimate/step and
photocell/step (all, by speed, by runner), and for changes between two trials of one runner the correlation of
the method's change with the photocell change, with and without step time, next to two baselines: 0.46 x the
change in step time, and no change at all. Run from the repository root: python validation/step_share.py
(needs validation/work/published/200 and validation/work/frozen)."""
import sys, json, collections, itertools
import numpy as np
sys.path.insert(0, 'validation')
import pairing
def load(p):
    R, L, cov, info = pairing.pair_lb(p)
    rows = [r for r in R + L if not np.isnan(r['stride'])]
    for r in rows: r['k'] = BLOCK(r['v'], r['k'])
    return rows
import importlib.util
def _bounds():
    src = open('validation/change_extended.py', encoding='utf-8').read()
    i = src.index('BOUNDS'); j = src.index('\n', src.index('}', i)) if '{' in src[i:i+40] else src.index('\n', i)
    ns = {}; exec(src[i:j], ns); return ns['BOUNDS']
B = _bounds()
def BLOCK(v, k): return sum(k >= c for c in B[v])
def iqr(x): return np.percentile(x, 75) - np.percentile(x, 25)
def desc(name, rows):
    est = np.array([r['est'] for r in rows]); ref = np.array([r['ref'] for r in rows]); st = np.array([r['stride'] / 2 for r in rows])
    v = np.array([r['v'] for r in rows]); k = np.array([r['k'] for r in rows])
    print('\n==', name, len(rows), 'stances')
    for lab, x in (('estimate/step', est / st), ('photocell/step', ref / st)):
        print('  %-15s all %.3f (IQR %.3f) | by speed %s | runner medians %.2f-%.2f' % (lab, np.median(x), iqr(x),
              ' '.join('%s: %.3f (%.3f)' % (s, np.median(x[v == s]), iqr(x[v == s])) for s in sorted(set(v))),
              min(np.median(x[k == q]) for q in set(k)), max(np.median(x[k == q]) for q in set(k))))
    print('  by speed medians ms: ' + ' | '.join('%s: est %.0f ref %.0f step %.0f' % (s, np.median(est[v == s]), np.median(ref[v == s]), np.median(st[v == s])) for s in sorted(set(v))))
    # trial means
    T = collections.defaultdict(list)
    for r in rows: T[r['nm']].append(r)
    tm = [dict(k=x[0]['k'], v=x[0]['v'], est=np.mean([r['est'] for r in x]), ref=np.mean([r['ref'] for r in x]), st=x[0]['stride'] / 2, n=len(x)) for x in T.values()]
    def changes(same_speed):
        de, dr, ds = [], [], []
        for a, b in itertools.combinations(tm, 2):
            if a['k'] != b['k']: continue
            if same_speed != (a['v'] == b['v']): continue
            if not same_speed and a['v'] > b['v']: a, b = b, a
            de.append(b['est'] - a['est']); dr.append(b['ref'] - a['ref']); ds.append(b['st'] - a['st'])
        return np.array(de), np.array(dr), np.array(ds)
    for lab, ss in (('same speed', True), ('different speeds', False)):
        de, dr, ds = changes(ss)
        r_er = np.corrcoef(de, dr)[0, 1]; r_sr = np.corrcoef(ds, dr)[0, 1]; r_es = np.corrcoef(de, ds)[0, 1]
        part = (r_er - r_es * r_sr) / np.sqrt((1 - r_es ** 2) * (1 - r_sr ** 2))
        sl = np.polyfit(dr, de, 1)[0]
        # error of change using 0.46*step as "method"
        print('  changes, %s: %d pairs | SD photocell change %.1f ms | r(est,ref) %.2f  r(step,ref) %.2f  r(est,step) %.2f  partial r(est,ref | step) %.2f | slope est on ref %.2f | p95 |est-ref| %.1f | p95 |0.46*dstep - ref| %.1f | p95 |ref| (predict no change) %.1f'
              % (lab, len(de), np.std(dr), r_er, r_sr, r_es, part, sl, np.percentile(abs(de - dr), 95), np.percentile(abs(0.46 * ds - dr), 95), np.percentile(abs(dr), 95)))
    # between runners at each speed: runner mean duty factor
    for s in sorted(set(v)):
        ks = sorted(set(k[v == s]))
        a = [np.mean((est / st)[(v == s) & (k == q)]) for q in ks]; b = [np.mean((ref / st)[(v == s) & (k == q)]) for q in ks]
        print('  speed %s: runner-mean share of step, est %.2f-%.2f (SD %.3f), photocell %.2f-%.2f (SD %.3f), r %.2f, n %d' % (s, min(a), max(a), np.std(a), min(b), max(b), np.std(b), np.corrcoef(a, b)[0, 1], len(ks)))
desc('Patoz 2022 (released function, 70 kg)', load('validation/work/published/200/lb_Patoz_2022_70kg.json'))
desc('ours (page)', load('validation/work/frozen/results_lb_fall.json'))
desc('Lee 2010 scaled', load('validation/work/published/200/lb_Lee_2010_scaled.json'))
