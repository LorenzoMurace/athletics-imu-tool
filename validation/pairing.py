"""Pairs the page's contacts with the photocell stances of a trial, by order.

The dataset has no hardware synchronisation: the authors matched strides to the photocells by
hand from video, and the IMU trials are trimmed to the walkway, so a trial holds the photocell
steps plus at most a step or two at either end (the lower-back page finds n+1 contacts in 113 of
135 trials, n in 11). Pairing is therefore by order: the photocell steps, which alternate feet,
are laid onto the detected contacts with an offset; the offset (and, for the lower back, which
foot comes first when the two feet have the same count) is chosen so that a missing step would
still fall inside the recording and the stride times agree best with the photocell strides.
Contact times are never used for the pairing. Every photocell stance that lands on a detected
contact with a toe-off is a paired step; coverage is paired steps over photocell stances.

The stride mismatch is the page's own touchdown jitter (median 36 ms at the lower back) and is not
a reason to leave a trial out: that would drop the trials where the page is worst. Only a detected
sequence with a gap (a missed step) or a double detection is left out, as its order is broken. When
the two feet have the same count the foot order comes from the stride fit alone and can be wrong
within the jitter; the pooled-feet figures do not depend on it. A left-foot reference whose stride
list does not match its stance list (13 trials) is incomplete and is not counted as reference.
"""
import collections, json, os
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
TR = os.path.join(HERE, 'work', 'trials')
META = os.path.join(TR, 'meta.json')
SLACK = 0.08   # a missing step may fall this far outside the recording (s)

_dur = {}


def duration(nm, fs=200.0):
    """Length of the exported trial (s): its samples at 200 Hz (the exported time stamps are not real)."""
    if nm not in _dur:
        with open(os.path.join(TR, nm), encoding='utf-8', errors='replace') as f:
            _dur[nm] = sum(1 for line in f if line.count('\t') > 3 and not line.startswith('time')) / fs
    return _dur[nm]


def _sequence(nR, nL):
    """Possible foot orders of the photocell steps, e.g. 'RLRLRLR'; with no usable left reference,
    right stances alone at every second contact ('R-R-R-R' or '-R-R-R-R', '-' = unpaired)."""
    if nL < 0:
        return ['R-' * (nR - 1) + 'R', '-R' * nR]
    if nR == nL + 1:
        return ['RL' * nL + 'R']
    if nL == nR + 1:
        return ['LR' * nR + 'L']
    if nR == nL:
        return ['RL' * nR, 'LR' * nR]
    return ['R-' * (nR - 1) + 'R', '-R' * nR]


def broken(C):
    """True when the detected sequence has a gap (missed step) or a double detection."""
    d = np.diff(C)
    if len(d) < 2:
        return False
    step = np.median(d)
    return bool(d.max() > 1.6 * step or d.min() < 0.55 * step)


def _lay(C, dur, seq, strides, offsets):
    """Best offset for laying the photocell steps seq onto contacts C. strides: {foot: [stride s]}.
    Returns (offset, mismatch) or None."""
    best = None
    m, n = len(C), len(seq)
    for o in offsets:
        # feasibility: every photocell step must fall inside the recording (with slack)
        ok = True
        for i in range(n):
            j = o + i
            if 0 <= j < m or seq[i] == '-':
                continue
            # estimate where this missing step would be from the nearest mapped contact and the strides
            near = min(max(0, o), m - 1) if j < 0 else max(min(o + n - 1, m - 1), 0)
            f = seq[i]
            step_s = np.mean(strides[f]) if strides.get(f) else (np.mean([s for v in strides.values() for s in v]) if any(strides.values()) else 0.6)
            t = C[near] + (j - near) * step_s / 2.0
            if t < -SLACK or t > dur + SLACK:
                ok = False; break
        if not ok:
            continue
        # stride agreement
        err = []
        for f, sd in strides.items():
            idx = [i for i in range(n) if seq[i] == f]
            for s, (a, b) in zip(sd, zip(idx, idx[1:])):
                ja, jb = o + a, o + b
                if 0 <= ja < m and 0 <= jb < m:
                    err.append(abs((C[jb] - C[ja]) - s))
        # margin: how far inside the recording the laid-out steps sit (ties and single-contact trials)
        pos = [C[o + i] if 0 <= o + i < m else np.nan for i in range(n)]
        inside = [p for p in pos if not np.isnan(p)]
        margin = min(min(inside), dur - max(inside)) if inside else -1.0
        e = max(err) if err else 0.0
        key = (-len(inside), e, -margin)   # most steps on contacts, then stride agreement, then margin
        if best is None or key < best[2]:
            best = (o, e, key)
    return best and best[:2]


def _why(C, TO, dur, j, st, step):
    """Why a photocell stance has no paired contact: where it would be in the recording, from the nearest
    detected contact and the photocell stride (step = time between successive contacts of the sensor).
    'signal': the stance is not wholly inside the recording (the published trials are cut to the walkway);
    'inside': it is, and the algorithm returned no contact or no toe-off for it. t0, t1: its estimated span;
    margin: how far inside the recording the span is (negative = outside), for the sensitivity to that limit."""
    m = len(C)
    if 0 <= j < m:
        t0 = float(C[j])
    else:
        near = 0 if j < 0 else m - 1
        t0 = float(C[near] + (j - near) * step)
    t1 = t0 + st
    margin = min(t0, dur - t1)
    return dict(why='signal' if margin < 0 else 'inside', t0=t0, t1=t1, margin=margin, before=t0, after=dur - t1, detected=bool(0 <= j < m))


def pair_lb(path):
    """Lower back: both feet on one sensor. Returns rows R, rows L, coverage {foot: [paired, reference]}, info."""
    meta = json.load(open(META)); res = json.load(open(path))
    rows = {'R': [], 'L': []}; cov = {'R': [0, 0], 'L': [0, 0]}
    info = dict(trials=len(res), aligned=0, broken=[], no_reference=[], ambiguous_order=0, left_unusable=0, misfit=[], unpaired=[])
    for nm, c in res.items():
        m = meta[nm]
        stR, stL, sdR, sdL = list(m.get('st', [])), list(m.get('stL', [])), list(m.get('sd', [])), list(m.get('sdL', []))
        left_ok = len(stL) >= 2 and len(sdL) == len(stL) - 1 and abs(len(stR) - len(stL)) <= 1
        if not left_ok:
            info['left_unusable'] += 1; stL, sdL = [], []
        cov['R'][1] += len(stR); cov['L'][1] += len(stL)
        c = [x for x in c if x[0] is not None]
        C = np.array([x[0] for x in c]); TO = [x[1] for x in c]
        lost = lambda: info['unpaired'].extend(dict(nm=nm, v=m['v'], foot=f, why='trial') for f, x in (('R', stR), ('L', stL)) for _ in x)
        if len(stR) < 1 or len(C) < 1:
            info['no_reference'].append(nm); lost(); continue
        if broken(C):
            info['broken'].append(nm); lost(); continue
        seqs = _sequence(len(stR), len(stL) if left_ok else -1)
        strides = {'R': sdR, 'L': sdL}
        n = len(seqs[0]); offsets = range(-2, len(C) - n + 3)
        cands = [(seq, _lay(C, duration(nm), seq, strides, offsets)) for seq in seqs]
        cands = [(q, b) for q, b in cands if b is not None]
        if not cands:
            info['broken'].append(nm); lost(); continue
        cands.sort(key=lambda x: x[1][1])
        if len(cands) > 1 and abs(cands[0][1][1] - cands[1][1][1]) < 0.01:
            info['ambiguous_order'] += 1
        seq, (o, e) = cands[0]
        info['misfit'].append(e); info['aligned'] += 1
        k = {'R': 0, 'L': 0}
        used = [i for i, f in enumerate(seq) if f != '-']; ends = (used[0], used[-1])   # first and last photocell stance of the trial
        for i, f in enumerate(seq):
            if f == '-':
                continue
            j = o + i; r = k[f]; k[f] += 1
            st = stR if f == 'R' else stL
            if 0 <= j < len(C) and TO[j] is not None:
                per = (C[j + 2] - C[j]) if j + 2 < len(C) else (C[j] - C[j - 2] if j >= 2 else np.nan)
                rows[f].append(dict(nm=nm, v=m['v'], k=m['k'], est=(TO[j] - C[j]) * 1000, ref=st[r] * 1000, per=per * 1000, step=i, par=j % 2, edge=i in ends))
                cov[f][0] += 1
            else:
                sd_ = sdR if f == 'R' else sdL
                step = (np.mean(sd_) if len(sd_) else np.mean(sdR + sdL) if len(sdR + sdL) else 0.6) / 2.0
                info['unpaired'].append(dict(nm=nm, v=m['v'], foot=f, i=i, n=len(seq), **_why(C, TO, duration(nm), j, st[r], step)))
    for f in rows:
        med = collections.defaultdict(list)
        for r in rows[f]:
            if not np.isnan(r['per']): med[r['nm']].append(r['per'])
        for r in rows[f]: r['stride'] = float(np.median(med[r['nm']])) if med[r['nm']] else np.nan
    return rows['R'], rows['L'], cov, info


def pair_sh(path):
    """Right shank (above the lateral malleolus): right-foot stances only. Returns rows, coverage, info."""
    meta = json.load(open(META)); res = json.load(open(path))
    rows = []; cov = [0, 0]; info = dict(trials=len(res), aligned=0, broken=[], no_reference=[], misfit=[], unpaired=[])
    for nm, c in res.items():
        m = meta[nm]; st = list(m.get('st', [])); cov[1] += len(st)
        c = [x for x in c if x[0] is not None]
        C = np.array([x[0] for x in c]); TO = [x[1] for x in c]
        lost = lambda: info['unpaired'].extend(dict(nm=nm, v=m['v'], foot='R', why='trial') for _ in st)
        if len(C) < 1 or len(st) < 1:
            info['no_reference'].append(nm); lost(); continue
        if broken(C):
            info['broken'].append(nm); lost(); continue
        seq = 'R' * len(st)
        b = _lay(C, duration(nm), seq, {'R': list(m.get('sd', []))}, range(-2, len(C) - len(st) + 3))
        if b is None:
            info['broken'].append(nm); lost(); continue
        o, e = b; info['misfit'].append(e); info['aligned'] += 1
        for i in range(len(st)):
            j = o + i
            if 0 <= j < len(C) and TO[j] is not None:
                per = (C[j + 1] - C[j]) if j + 1 < len(C) else (C[j] - C[j - 1])
                rows.append(dict(nm=nm, v=m['v'], k=m['k'], est=(TO[j] - C[j]) * 1000, ref=st[i] * 1000, per=per * 1000, step=i, par=0, edge=i in (0, len(st) - 1)))
                cov[0] += 1
            else:
                sd_ = list(m.get('sd', []))
                info['unpaired'].append(dict(nm=nm, v=m['v'], foot='R', i=i, n=len(st), **_why(C, TO, duration(nm), j, st[i], np.mean(sd_) if len(sd_) else 0.6)))
    med = collections.defaultdict(list)
    for r in rows: med[r['nm']].append(r['per'])
    for r in rows: r['stride'] = float(np.median(med[r['nm']]))
    return rows, cov, info


if __name__ == '__main__':
    W = os.path.join(HERE, 'work')
    def show(R, label):
        e = np.array([r['est'] - r['ref'] for r in R])
        print('   %-8s n %3d  median %+5.1f  IQR %5.1f  within20 %3.0f%%' % (label, len(e), np.median(e), np.percentile(e, 75) - np.percentile(e, 25), 100 * np.mean(np.abs(e) <= 20)))
    RR, RL, cov, info = pair_lb(os.path.join(W, 'results_lb_fall.json'))
    print('lower back, free fall: %d of %d trials paired (%d broken sequences %s, %d without reference), left reference unusable in %d, foot order ambiguous in %d, stride misfit median %.0f ms, 90th %.0f'
          % (info['aligned'], info['trials'], len(info['broken']), info['broken'], len(info['no_reference']), info['left_unusable'], info['ambiguous_order'], 1000 * np.median(info['misfit']), 1000 * np.percentile(info['misfit'], 90)))
    print('   coverage R %d/%d = %.0f%%, L %d/%d = %.0f%%' % (cov['R'][0], cov['R'][1], 100 * cov['R'][0] / cov['R'][1], cov['L'][0], cov['L'][1], 100 * cov['L'][0] / cov['L'][1]))
    show(RR, 'R'); show(RL, 'L'); show(RR + RL, 'both')
    R, cov, info = pair_sh(os.path.join(W, 'results_sh_leg.json'))
    print('ankle: %d of %d trials paired (%d broken, %d without reference), misfit median %.0f ms, 90th %.0f; coverage %d/%d = %.0f%%'
          % (info['aligned'], info['trials'], len(info['broken']), len(info['no_reference']), 1000 * np.median(info['misfit']), 1000 * np.percentile(info['misfit'], 90), cov[0], cov[1], 100 * cov[0] / cov[1]))
    show(R, 'ankle R')
