"""Segmentation of the maintainer's real lower-back recordings (no reference) by the page's own
rule, the page's Benson port and the published lower-back algorithms of Running_IMU/Algorithms.

    python build.py --debug --out build/viewer-bench.html
    python validation/published_real.py page      # the page on every recording -> work/published/real/page_<id>.json
    python validation/published_real.py export    # body-frame signals of the running part -> real_in.mat
    matlab -batch "cd validation; published_real_run('work/published/real/real_in.mat','work/published/real/real_raw.json','<Benson code folder or empty>')"
    python validation/published_real.py score     # -> real_scores.json, real_tables.md

What each algorithm is fed. The recordings have no known mounting, so the published algorithms get
the body-fixed axes that the page's Benson port finds: up (the port's vertical), fore-aft (the
horizontal direction whose pattern repeats on every step, signed forwards by the port) and their
cross product. The two vectors are recovered from the port's own 10 Hz traces (debug page,
window.__viewer.benson()) by least squares on the raw accelerometer axes, low-passed the same way;
the fit residual is printed. Published functions receive acc = [VT up, ML left, AP backwards] in
m/s2 (their documented order for the lower back) and the gyroscope in the same frame in rad/s, cut
to the running part: from 0.4 s before the first landing of the page's step detector (the peaks of
the vertical acceleration that make the rows of its step table) to 0.4 s after the last. The page's
own rule and its Benson port are read from the page (state().contacts), cut to the same span.
Recordings are private: only anonymous ids appear in the outputs.
"""
import asyncio, json, os, sys
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.dirname(HERE)
OUT = os.path.join(HERE, 'work', 'published', 'real'); PAGE = os.path.join(ROOT, 'build', 'viewer-bench.html')
W1 = os.path.join(ROOT, 'Wit', 'Wit')
# file names of the private recordings (they can name people) are kept in validation/private_files.json (git-ignored)
_PF = os.path.join(HERE, 'private_files.json')
if not os.path.exists(_PF):
    sys.exit('needs validation/private_files.json (private, not in the repository): {label: file under Wit/Wit}')
_F = json.load(open(_PF, encoding='utf-8'))
REC = [(k, os.path.join(W1, *_F[k].split('/'))) for k in ('sledA1', 'sledA2', 'sledA3', 'sledA4', 'sledA6', 'sledB1', 'sledB2', 'sledB3')] + \
      [('field%d' % k, os.path.join(ROOT, 'data', 'private', 'sprint_20261217_set%d.txt' % k)) for k in range(1, 6)] + \
      [('jog', os.path.join(ROOT, 'data', 'examples', 'run_lower_back.txt')), ('bounds', os.path.join(ROOT, 'data', 'examples', 'bounds_lower_back.txt'))]
ANK = [('ankle1', os.path.join(ROOT, 'data', 'examples', 'strides_ankle.txt')), ('ankle2', os.path.join(ROOT, 'data', 'private', 'rec_20261114_152904.txt')),
       ('ankle3', os.path.join(W1, *_F['ankle3'].split('/')))]
PAD = 0.4


async def page():
    from playwright.async_api import async_playwright
    os.makedirs(OUT, exist_ok=True)
    async with async_playwright() as p:
        b = await p.chromium.launch()
        pg = await (await b.new_context(viewport={'width': 390, 'height': 844})).new_page()
        await pg.goto('file:///' + PAGE.replace('\\', '/')); await pg.wait_for_timeout(400)
        await pg.click('[data-mode="steps"]')

        async def load(f):
            async with pg.expect_file_chooser() as fc:
                await pg.click('#open')
            await (await fc.value).set_files(os.path.abspath(f))
            await pg.wait_for_function('window.__viewer.state().file==%s' % json.dumps(os.path.basename(f)), timeout=30000)
            await pg.wait_for_timeout(500)

        async def state():
            return json.loads(await pg.evaluate('JSON.stringify((function(){var s=window.__viewer.state(); delete s.barDbg; delete s.day; return s;})())'))
        for rid, f in REC:
            await pg.click('[data-place="trunk"]'); await pg.click('[data-method="fall"]'); await pg.wait_for_timeout(150)
            await load(f)
            st = await state(); tr = json.loads(await pg.evaluate('JSON.stringify(window.__viewer.trace())'))
            await pg.click('[data-method="benson"]'); await pg.wait_for_timeout(500)
            sb = await state(); bz = json.loads(await pg.evaluate('JSON.stringify(window.__viewer.benson(null))'))
            await pg.click('[data-method="fall"]'); await pg.wait_for_timeout(200)
            d = dict(id=rid, fs=st['fs'], N=st['N'], own=st['contacts'], rows=[dict(t=r['t'], contact=r['contact'], flight=r['flight'], interval=r['interval']) for r in st['an']['rows']],
                     thr=st['an']['thr'], trace=dict(t0=tr['t0'], fs=tr['fs'], n=len(tr['av']), TH=tr['TH']), av=tr['av'],
                     benson_port=sb['contacts'], benson_method=(sb.get('vel') or {}).get('method'),
                     benson=None if bz is None else dict(t0=bz['t0'], deg=bz['deg'], how=bz['how'], sgn=bz['sgn'], ap=bz['ap'], vt=bz['vt'], info=bz['info'], contacts=bz['contacts']))
            json.dump(d, open(os.path.join(OUT, 'page_%s.json' % rid), 'w'))
            print('%-7s fs %.1f N %d | rows %d | own contacts %d | benson port %s (%s)' % (rid, st['fs'], st['N'], len(d['rows']), len(st['contacts'] or []), len(sb['contacts'] or []), bz and bz['how']))
        await pg.click('[data-place="leg"]'); await pg.wait_for_timeout(200)
        for rid, f in ANK:
            await load(f); st = await state()
            a = st['an'].get('ankle') or []
            json.dump(dict(id=rid, fs=st['fs'], N=st['N'], gaps=st.get('gaps'), ankle=a), open(os.path.join(OUT, 'page_%s.json' % rid), 'w'))
            print('%-7s fs %.1f N %d gaps %s | ankle contacts %d' % (rid, st['fs'], st['N'], st.get('gaps'), len(a)))
        await b.close()


def read_txt(f):
    A = []
    for l in open(f, encoding='utf-8', errors='replace'):
        p = l.split('\t')
        if len(p) > 7 and not l.startswith('time'):
            try: A.append([float(x) for x in p[2:8]])
            except ValueError: pass
    return np.array(A)


def export():
    import scipy.io as sio
    from scipy.signal import butter, filtfilt
    D = {'ids': [], 'acc': [], 'gyr': [], 'fs': [], 'ben': []}; info = {}
    for rid, f in REC:
        P = json.load(open(os.path.join(OUT, 'page_%s.json' % rid))); R = read_txt(f); fs = P['fs']
        if P['benson'] is None or len(R) != P['N'] or P['trace']['n'] != P['N']:
            print(rid, 'cannot export: benson', P['benson'] is not None, 'rows', len(R), 'N', P['N'], 'trace n', P['trace']['n']); continue
        b, a = butter(4, 10 / (fs / 2)); X = filtfilt(b, a, R[:, :3], axis=0)
        vt = np.array(P['benson']['vt']); ap = np.array(P['benson']['ap']); m = slice(int(fs), len(vt) - int(fs))   # the filters' ends differ
        u, *_ = np.linalg.lstsq(X[m], vt[m], rcond=None); fw, *_ = np.linalg.lstsq(X[m], ap[m], rcond=None)
        r2 = lambda y, w: 1 - np.var(y[m] - X[m] @ w) / np.var(y[m])
        info[rid] = dict(fs=fs, N=P['N'], r2_up=r2(vt, u), r2_fore=r2(ap, fw), norm_up=float(np.linalg.norm(u)), norm_fore=float(np.linalg.norm(fw)), dot=float(u @ fw / np.linalg.norm(u) / np.linalg.norm(fw)),
                         how=P['benson']['how'], deg=P['benson']['deg'])
        u /= np.linalg.norm(u); fw -= (fw @ u) * u; fw /= np.linalg.norm(fw); left = np.cross(u, fw)
        F = np.vstack([u, left, -fw]).T                           # columns: VT up, ML left, AP backwards
        t0 = P['trace']['t0']; rows = [r['t'] for r in P['rows']]
        if len(rows) < 4:
            print(rid, 'too few landings'); continue
        i0 = max(0, int(round((rows[0] - PAD - t0) * fs))); i1 = min(len(R), int(round((rows[-1] + PAD - t0) * fs)))
        info[rid].update(i0=i0, i1=i1, t_start=t0 + i0 / fs, dur=(i1 - i0) / fs, landings=len(rows))
        D['ids'].append(rid); D['fs'].append(fs); D['acc'].append(R[i0:i1, :3] @ F * 9.81); D['gyr'].append(np.radians(R[i0:i1, 3:6]) @ F)
        bb, ba = butter(4, 10 / (fs / 2)); g = R[i0:i1, :3] @ F   # for the code published with Benson: t ms, ML, AP (+front), VT in g, 10 Hz
        D['ben'].append(np.column_stack([np.arange(i1 - i0) * 1000.0 / fs, filtfilt(bb, ba, g[:, 1]), -filtfilt(bb, ba, g[:, 2]), filtfilt(bb, ba, g[:, 0])]))
        print('%-7s fs %.1f | up fit R2 %.4f, fore-aft fit R2 %.4f (|u| %.3f, |f| %.3f, u.f %.3f) | forwards by %s | running part %.1f s, %d landings | mean acc in frame (g) %s'
              % (rid, fs, info[rid]['r2_up'], info[rid]['r2_fore'], info[rid]['norm_up'], info[rid]['norm_fore'], info[rid]['dot'], info[rid]['how'], (i1 - i0) / fs, len(rows), np.round((R[i0:i1, :3] @ F).mean(0), 2)))
    o = lambda L: np.array(L + [None], dtype=object)[:-1]
    sio.savemat(os.path.join(OUT, 'real_in.mat'), dict(ids=o(D['ids']), fs=np.array(D['fs'], dtype=float), acc=o(D['acc']), gyr=o(D['gyr']), ben=o(D['ben'])), do_compression=True)
    json.dump(info, open(os.path.join(OUT, 'real_info.json'), 'w'), indent=1)


# ------------------------------------------------------------------------------------------ scoring

def measures(ev, land, dur):
    """ev: [[td, to or None], ...] (s, sorted); land: landings of the page's step detector (s)."""
    ev = sorted([e for e in ev if e[0] is not None], key=lambda e: e[0])
    td = np.array([e[0] for e in ev]); full = [e for e in ev if e[1] is not None]
    m = dict(contacts=len(ev), complete=len(full), landings=len(land))
    iv = np.diff(td); bad = 0
    for k in range(len(iv)):
        nb = [iv[j] for j in range(max(0, k - 3), min(len(iv), k + 4)) if j != k]
        if len(nb) >= 2 and abs(iv[k] - np.median(nb)) > 0.4 * np.median(nb): bad += 1
    m.update(intervals=len(iv), irregular=bad)
    ct = np.array([(e[1] - e[0]) * 1000 for e in full])
    fl = np.array([(ev[k + 1][0] - ev[k][1]) * 1000 for k in range(len(ev) - 1) if ev[k][1] is not None])
    m.update(ct_80_300=int(((ct >= 80) & (ct <= 300)).sum()), ct_100_300=int(((ct >= 100) & (ct <= 300)).sum()), flights=len(fl),
             fl_0_250=int(((fl >= 0) & (fl <= 250)).sum()), overlaps=int((fl < 0).sum()),
             ct_median=float(np.median(ct)) if len(ct) else None)
    # consistency over steady steps: contacts 7-18 when there are 18, else the middle third
    c = [(e[1] - e[0]) * 1000 if e[1] is not None else np.nan for e in ev]
    seg = c[6:18] if len(c) >= 18 else c[len(c) // 3: len(c) - len(c) // 3]
    seg = [x for x in seg if not np.isnan(x)]
    m['steady_iqr'] = float(np.percentile(seg, 75) - np.percentile(seg, 25)) if len(seg) >= 4 else None
    m['steady_n'] = len(seg)
    first = full[0][0] if full else np.inf
    m['landings_before_first'] = int(sum(1 for t in land if t < first - 0.05))
    # neutral yardstick: landings of the step detector that fall in a complete contact (50 ms slack), and contacts with no landing
    hit = sum(1 for t in land if any(e[0] - 0.05 <= t <= e[1] + 0.05 for e in full))
    m['landings_with_contact'] = int(hit)
    m['contacts_without_landing'] = int(sum(1 for e in full if not any(e[0] - 0.05 <= t <= e[1] + 0.05 for t in land)))
    m['count_diff'] = len(ev) - len(land)
    return m


def to_events(ic, to, fs):
    ic = [] if ic is None else list(np.atleast_1d(ic)); to = [] if to is None else list(np.atleast_1d(to)); ev = []
    for i, c in enumerate(ic):
        if c is None or (isinstance(c, float) and np.isnan(c)): continue
        t = to[i] if i < len(to) else None
        ok = t is not None and not (isinstance(t, float) and np.isnan(t)) and t > c
        ev.append([(c - 1) / fs, (t - 1) / fs if ok else None])
    return sorted(ev, key=lambda e: e[0])


def score():
    info = json.load(open(os.path.join(OUT, 'real_info.json'))); raw = json.load(open(os.path.join(OUT, 'real_raw.json')))
    ids = raw['ids'] if isinstance(raw['ids'], list) else [raw['ids']]
    S = {}; EV = {}
    for i, rid in enumerate(ids):
        P = json.load(open(os.path.join(OUT, 'page_%s.json' % rid))); I = info[rid]; t0, dur, fs = I['t_start'], I['dur'], I['fs']
        land = [r['t'] - t0 for r in P['rows']]
        cut = lambda C: [[c['td'] - t0, None if c.get('to') is None else c['to'] - t0] for c in (C or []) if c.get('td') is not None and 0 <= c['td'] - t0 <= dur]
        algs = {'own rule (page)': cut(P['own']), 'Benson 2019, page port': cut((P['benson'] or {}).get('contacts'))}
        for a, d in raw['alg'].items():
            t = d['trials'][i] if isinstance(d['trials'], list) else d['trials']
            algs[a] = to_events(t.get('IC'), t.get('TO'), 200.0 if a.startswith('Benson_2019_original') else fs)
            if t.get('err'): algs[a] = []; S.setdefault(a, {}).setdefault('_errors', {})[rid] = t['err'][:100]
        for a, ev in algs.items():
            S.setdefault(a, {})[rid] = measures(ev, land, dur); EV.setdefault(a, {})[rid] = ev
    json.dump(dict(scores=S, events=EV), open(os.path.join(OUT, 'real_scores.json'), 'w'), indent=1)
    L = ['| Algorithm | Contacts (complete) / landings | Landings with a contact | Contacts without a landing | Landings before the first contact | Irregular step intervals | Contacts 80–300 ms (100–300) | Flights 0–250 ms | Overlaps (negative flight) | Steady-step contact IQR, ms: median over recordings (range) | Median contact, ms: range over recordings |', '|---|---|---|---|---|---|---|---|---|---|---|']
    P2 = []
    for a, R in S.items():
        rr = {k: v for k, v in R.items() if not k.startswith('_')}
        tot = lambda k: sum(v[k] for v in rr.values())
        iq = [v['steady_iqr'] for v in rr.values() if v['steady_iqr'] is not None]; cm = [v['ct_median'] for v in rr.values() if v['ct_median'] is not None]
        pc = lambda x, y: '%d/%d (%.0f%%)' % (x, y, 100.0 * x / y) if y else '0/0'
        L.append('| %s | %d (%d) / %d | %s | %d | %d | %s | %s (%s) | %s | %d | %s | %s |' % (
            a, tot('contacts'), tot('complete'), tot('landings'), pc(tot('landings_with_contact'), tot('landings')), tot('contacts_without_landing'), tot('landings_before_first'),
            pc(tot('irregular'), tot('intervals')), pc(tot('ct_80_300'), tot('complete')), pc(tot('ct_100_300'), tot('complete')), pc(tot('fl_0_250'), tot('flights')), tot('overlaps'),
            ('%.0f (%.0f–%.0f; %d rec.)' % (np.median(iq), min(iq), max(iq), len(iq))) if iq else 'n/a', ('%.0f–%.0f' % (min(cm), max(cm))) if cm else 'n/a'))
        P2.append('\n**%s**%s\n\n| Rec. | Contacts (complete) | Landings | With contact | Irregular | 80–300 | Flights 0–250 | Overlaps | Steady IQR (n) | Median contact |\n|---|---|---|---|---|---|---|---|---|---|' % (a, (' — errors: %s' % R['_errors']) if '_errors' in R else ''))
        for rid, v in rr.items():
            P2.append('| %s | %d (%d) | %d | %d | %d/%d | %d/%d | %d/%d | %d | %s | %s |' % (rid, v['contacts'], v['complete'], v['landings'], v['landings_with_contact'], v['irregular'], v['intervals'], v['ct_80_300'], v['complete'], v['fl_0_250'], v['flights'], v['overlaps'],
                      ('%.0f (%d)' % (v['steady_iqr'], v['steady_n'])) if v['steady_iqr'] is not None else 'n/a', ('%.0f' % v['ct_median']) if v['ct_median'] is not None else 'n/a'))
    txt = '\n'.join(L) + '\n' + '\n'.join(P2)
    open(os.path.join(OUT, 'real_tables.md'), 'w', encoding='utf-8').write(txt); print('\n'.join(L))


def ankle_export():
    """Anecdotal. Axes guessed from the recording: vertical = mean accelerometer direction over the strides
    (the shank's long axis carries the mean), medio-lateral = the direction of largest angular velocity,
    made perpendicular to it; its sign is unknown, so both are run. Span: 1 s around the page's ankle contacts."""
    import scipy.io as sio
    ids, acc, gyr, fs_, info = [], [], [], [], {}
    for rid, f in ANK:
        P = json.load(open(os.path.join(OUT, 'page_%s.json' % rid))); R = read_txt(f); fs = float(P['fs']); C = P['ankle']
        if len(C) < 2 or len(R) != P['N']: print(rid, 'skipped', len(C), len(R), P['N']); continue
        # the page's time axis is not exported: take the span by sample count from the start, uniform at fs (the 182.6 Hz file has gaps: rough)
        i0 = max(0, int((C[0]['td'] - 1.0) * fs)); i1 = min(len(R), int((C[-1]['td'] + 1.3) * fs)); X = R[i0:i1]
        u = X[:, :3].mean(0); u /= np.linalg.norm(u); w = np.radians(X[:, 3:6]); _, _, V = np.linalg.svd(w - w.mean(0), full_matrices=False)
        ml = V[0] - (V[0] @ u) * u; ml /= np.linalg.norm(ml); ap = np.cross(ml, u); F = np.vstack([u, ap, ml]).T
        ids.append(rid); acc.append(X[:, :3] @ F * 9.81); gyr.append(w @ F); fs_.append(fs); info[rid] = dict(t_start=i0 / fs, dur=(i1 - i0) / fs)
    o = lambda L: np.array(L + [None], dtype=object)[:-1]
    sio.savemat(os.path.join(OUT, 'ankle_in.mat'), dict(ids=o(ids), acc=o(acc), gyr=o(gyr), fs=np.array(fs_, dtype=float)))
    json.dump(info, open(os.path.join(OUT, 'ankle_info.json'), 'w'))


def ankle_score():
    raw = json.load(open(os.path.join(OUT, 'ankle_raw.json'))); L = ['| Rec. | Algorithm (ML sign) | Contacts (complete) | Irregular stride intervals | Contacts 80–300 ms | Median contact, ms | Steady IQR, ms |', '|---|---|---|---|---|---|---|']
    for rid, f in ANK:
        P = json.load(open(os.path.join(OUT, 'page_%s.json' % rid))); fs = float(P['fs'])
        rows = [('own ankle rule (page)', [[c['td'], c.get('to')] for c in P['ankle'] if c.get('td') is not None])]
        for k, r in raw.items():
            if k.startswith(rid + '__'): rows.append((k.split('__', 1)[1].replace('__p', ' (+)').replace('__m', ' (−)') + (' ERROR ' + r['err'][:50] if r['err'] else ''), to_events(r['IC'], r['TO'], fs)))
        for a, ev in rows:
            m = measures(ev, [], 0)
            L.append('| %s | %s | %d (%d) | %d/%d | %d/%d | %s | %s |' % (rid, a, m['contacts'], m['complete'], m['irregular'], m['intervals'], m['ct_80_300'], m['complete'], '%.0f' % m['ct_median'] if m['ct_median'] else 'n/a', '%.0f' % m['steady_iqr'] if m['steady_iqr'] is not None else 'n/a'))
    open(os.path.join(OUT, 'ankle_tables.md'), 'w', encoding='utf-8').write('\n'.join(L)); print('\n'.join(L))


if __name__ == '__main__':
    c = sys.argv[1]
    if c == 'page': asyncio.run(page())
    else: {'export': export, 'score': score, 'ankle_export': ankle_export, 'ankle_score': ankle_score}[c]()
