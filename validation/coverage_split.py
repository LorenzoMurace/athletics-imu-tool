"""Coverage split: stances at the cut ends of a trial against stances inside it.

    python validation/coverage_split.py

The published trials are cut to the walkway. The first and the last photocell stance of a trial (both feet
taken together at the lower back) therefore sit at the ends of the IMU signal: the recording starts a median
164 ms before the first initial contact of the shank trials and ends within 100 ms of the last toe-off at the
lower back. An algorithm that needs the swing before a stance, or the fall after it, cannot time them, whatever
its quality. This script counts, for every method of Table I:
  end stances       the first and the last photocell stance of each trial (2 per trial, per sensor sequence);
  inside stances    all the others, for which the signal before and after is complete.
and, among the unpaired ones, those lost because the whole trial was left out (a missed or doubled contact
breaks the order). "Coverage inside" = paired inside stances / inside stances: the figure that describes the
algorithm on steps for which full data are available. The split is by position and does not depend on the
algorithm. Where an unpaired end stance would be in the recording is printed for the page's two rules.
"""
import collections, json, os, sys
import numpy as np
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
import published_benchmark as pb
W = os.path.join(HERE, 'work'); F = os.path.join(W, 'frozen'); P = os.path.join(W, 'published', '200')
META = json.load(open(os.path.join(W, 'trials', 'meta.json')))
S = [('Shank, ours', 'sh', os.path.join(F, 'results_sh_leg.json')),
     ('Shank, Schmidt 2016 (patched, deg/s)', 'sh', os.path.join(P, 'sh_Schmidt_2016_fixed_degs.json')),
     ('Shank, Yang 2022', 'sh', os.path.join(P, 'sh_Yang_2022.json')),
     ('LB, ours', 'lb', os.path.join(F, 'results_lb_fall.json')),
     ('LB, Lee 2010, axis known', 'lb', os.path.join(P, 'lb_Lee_2010_scaled.json')),
     ('LB, Lee 2010, axis found', 'lb', os.path.join(W, 'results_lb_lee.json')),
     ('LB, Patoz 2022', 'lb', os.path.join(P, 'lb_Patoz_2022_70kg.json')),
     ('LB, Benson 2019 port', 'lb', os.path.join(F, 'results_lb_benson.json'))]


def n_ref(nm, pos):
    """Photocell stances of a trial as pairing.py counts them."""
    m = META[nm]; nR = len(m.get('st', []))
    if pos == 'sh':
        return nR
    stL, sdL = m.get('stL', []), m.get('sdL', [])
    ok = len(stL) >= 2 and len(sdL) == len(stL) - 1 and abs(nR - len(stL)) <= 1
    return nR + (len(stL) if ok else 0)


def split(pos, path):
    rows, tot, info = pb.pair(pos, path); res = json.load(open(path))
    n = {nm: n_ref(nm, pos) for nm in res}; assert sum(n.values()) == tot
    ends = sum(min(2, v) for v in n.values()); pe = sum(1 for r in rows if r['edge'])
    lost = sum(1 for u in info['unpaired'] if u['why'] == 'trial')
    by = {}
    for v in pb.SPEEDS:
        nv = {k: x for k, x in n.items() if META[k]['v'] == v}; ev = sum(min(2, x) for x in nv.values())
        by[v] = dict(inside=[sum(1 for r in rows if r['v'] == v and not r['edge']), sum(nv.values()) - ev], ends=[sum(1 for r in rows if r['v'] == v and r['edge']), ev])
    return dict(ref=tot, paired=len(rows), ends=[pe, ends], inside=[len(rows) - pe, tot - ends], in_trials_left_out=lost,
                trials_left_out=len(info['broken']) + len(info['no_reference']), by_speed=by), info


out = {}
pc = lambda a: 100.0 * a[0] / a[1]
print('%-38s %-14s %-16s %-16s %s' % ('', 'all', 'end stances', 'inside stances', 'unpaired in trials left out (trials)'))
for lab, pos, path in S:
    a, info = split(pos, path); out[lab] = a
    print('%-38s %3d/%3d %3.0f%%   %3d/%3d %3.0f%%     %3d/%3d %3.0f%%     %3d (%d)   inside by speed: %s' % (
        lab, a['paired'], a['ref'], 100.0 * a['paired'] / a['ref'], a['ends'][0], a['ends'][1], pc(a['ends']), a['inside'][0], a['inside'][1], pc(a['inside']),
        a['in_trials_left_out'], a['trials_left_out'], ' / '.join('%.0f%%' % pc(a['by_speed'][v]['inside']) for v in pb.SPEEDS)))
    if 'ours' in lab:
        U = [u for u in info['unpaired'] if u['why'] != 'trial']
        for name, g in (('first', [u for u in U if u['i'] == 0]), ('last', [u for u in U if u['i'] == u['n'] - 1]), ('inside', [u for u in U if 0 < u['i'] < u['n'] - 1])):
            if g:
                print('      unpaired %s stances: %d; signal before initial contact %.0f ms (%.0f to %.0f), after toe-off %.0f ms (%.0f to %.0f); initial contact detected in %d' % (
                    name, len(g), 1000 * np.median([u['before'] for u in g]), 1000 * min(u['before'] for u in g), 1000 * max(u['before'] for u in g),
                    1000 * np.median([u['after'] for u in g]), 1000 * min(u['after'] for u in g), 1000 * max(u['after'] for u in g), sum(u['detected'] for u in g)))
json.dump(out, open(os.path.join(W, 'coverage_split.json'), 'w'), indent=1)
