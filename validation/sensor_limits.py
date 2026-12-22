"""What the consumer sensor's limits and the mounting cost, measured through the page.

Three descriptive checks on the Lubrano et al. 2026 trials (nothing here is tuned; every variant is
the same 135 trials per position, so the comparisons are paired, not independent tests):

  1. sensor limits: the 800 Hz research signal as recorded, then reduced to 200 Hz, clipped at
     ±16 g / ±8 g, at 100 and 50 Hz, and with the 98 Hz bandwidth setting;
  2. mounting: one random 3-D rotation per trial (uniform over SO(3), applied to the 800 Hz
     accelerometer and gyroscope before the reduction, so clipping acts on the rotated axes),
     three seeds; the medial-tibia sensor with the ankle rule; and, exploratory, the foot sensors;
  3. the Benson 2019 port at 800 Hz unclipped against the baseline.

The page is run from a FROZEN debug build (default build/viewer-frozen.html; --page to change), in
headless Chromium, exactly as page_eval.py does; contacts are paired with pairing.pair_lb/pair_sh.

    python validation/sensor_limits.py            # export, run the page, score; reuses what exists
    python validation/sensor_limits.py --force    # export and run everything again
    python validation/sensor_limits.py --only c_200_16g,a_800_raw   # some variants only (no summary files)

Writes validation/work/limits/<variant>/ (trial files, meta.json, results_<tag>_<rule>.json,
loaded_<tag>.json = what the page said about each file: fs, N), validation/work/limits/summary.json and
SUMMARY.md (the tables, preceded by the hand-written READING.md if present). Nothing outside validation/work/limits/ is written. ~15 min for everything.
"""
import asyncio, collections, datetime as dt, hashlib, json, os, sys
import numpy as np
from scipy.spatial.transform import Rotation

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
sys.path.insert(0, HERE)
import dataset
from dataset import G, lp
import pairing

OUT = os.path.join(HERE, 'work', 'limits')
PAGE = sys.argv[sys.argv.index('--page') + 1] if '--page' in sys.argv else os.path.join(ROOT, 'build', 'viewer-frozen.html')
FORCE = '--force' in sys.argv
ONLY = sys.argv[sys.argv.index('--only') + 1].split(',') if '--only' in sys.argv else None
B = 2000
SEED = 2027
TAGS = {'lower_back': 'lb', 'lateral_tibia': 'sh', 'medial_tibia': 'mt', 'right_dorsum': 'rd', 'heel': 'hl', 'forefoot': 'ff'}
BOUNDS = {'v15': [5, 10, 16, 22, 28, 33, 39, 45, 51], 'v20': [6, 11, 17, 27, 33, 37, 44, 50, 56], 'v25': [4, 6, 14, 20, 24, 32, 38, 46, 50]}  # change_between_trials.py

# variant: fs out, bandwidth (None = no filter), accelerometer clip in g (None = none; the gyroscope
# is then not clipped either), rotation seed, positions
V = collections.OrderedDict()
def _v(name, fs, bw, clip, rot=None, pos=('lower_back', 'lateral_tibia'), note=''):
    V[name] = dict(fs=fs, bw=bw, clip=clip, rot=rot, pos=pos, note=note)
_v('a_800_raw', 800, None, None, note='800 Hz as recorded, no filter, no clipping')
_v('b_200_noclip', 200, 256, None, note='256 Hz low-pass, every 4th sample, no clipping')
_v('b2_200_decim_noclip', 200, None, None, note='every 4th sample, no filter, no clipping')
_v('c_200_16g', 200, 256, 16, note='baseline: 256 Hz low-pass, every 4th sample, ±16 g, ±2000 °/s')
_v('d_200_8g', 200, 256, 8, note='as baseline, ±8 g')
_v('g_200_16g_bw98', 200, 98, 16, note='98 Hz low-pass, every 4th sample, ±16 g')
_v('e_100_16g_bw98', 100, 98, 16, note='98 Hz low-pass, every 8th sample (50–98 Hz folds), ±16 g')
_v('e2_100_16g_bw42', 100, 42, 16, note='42 Hz low-pass, every 8th sample, ±16 g')
_v('f_50_16g_bw42', 50, 42, 16, note='42 Hz low-pass, every 16th sample (25–42 Hz folds), ±16 g')
_v('f2_50_16g_bw20', 50, 20, 16, note='20 Hz low-pass, every 16th sample, ±16 g')
for s in (1, 2, 3):
    _v('rot%d_200_16g' % s, 200, 256, 16, rot=s, note='random rotation per trial (seed %d) at 800 Hz, then baseline reduction' % s)
_v('pos_200_16g', 200, 256, 16, pos=('medial_tibia', 'right_dorsum', 'heel', 'forefoot'), note='other right-leg sensors, baseline reduction')

# page runs: (variant, tag, place, method)
RUNS = []
for name, v in V.items():
    for p in v['pos']:
        if p == 'lower_back':
            RUNS.append((name, 'lb', 'trunk', 'fall'))
            if name in ('a_800_raw', 'c_200_16g'):
                RUNS.append((name, 'lb', 'trunk', 'benson'))
        else:
            RUNS.append((name, TAGS[p], 'leg', None))


def reduce(A, W, v):
    """800 Hz -> the variant's rate, bandwidth and range (dataset.degrade, generalised)."""
    step = 800 // v['fs']
    if v['bw'] is not None:
        A, W = lp(A, v['bw'], 800, 4), lp(W, v['bw'], 800, 4)
    A, W = A[::step], W[::step]
    if v['clip'] is not None:
        A = np.clip(A, -v['clip'] * G, v['clip'] * G)
        W = np.clip(W, -np.radians(2000), np.radians(2000))
    return A, W


def rotation(seed, pos, speed, k):
    rng = np.random.default_rng([seed, list(TAGS).index(pos), int(speed[1:]), k])
    return Rotation.random(random_state=rng).as_matrix()


def export(name):
    v = V[name]; d = os.path.join(OUT, name)
    if os.path.exists(os.path.join(d, 'meta.json')) and not FORCE:
        return
    os.makedirs(d, exist_ok=True)
    meta = {}; t0 = dt.datetime(2026, 11, 1, 10, 0, 0)
    # bursts with whole-millisecond stamps: 50 ms (40, 10 or 5 samples); at 50 Hz one stamp per sample
    # (20 ms). With 5 samples per 100 ms the page read 46-47.5 Hz in trials shorter than ~1.4 s: its
    # fallback rate estimate (samples after the first burst / span) is biased low by a part-filled
    # last burst and then misses the 5% snap to the nominal rate.
    burst_s = 0.02 if v['fs'] == 50 else 0.05
    per = int(round(v['fs'] * burst_s))
    for pos in v['pos']:
        tag = TAGS[pos]
        for sp, k, A, W, st, sd in dataset.trials(pos):
            if len(sd) == 0 or len(st) != len(sd) + 1:
                continue
            if v['rot'] is not None:
                R = rotation(v['rot'], pos, sp, k)
                A, W = A @ R.T, W @ R.T
            Ad, Wd = reduce(A, W, v)
            a, w = Ad / G, np.degrees(Wd)
            nm = '%s_%s_%d.txt' % (tag, sp, k)
            with open(os.path.join(d, nm), 'w', encoding='utf-8', newline='') as fo:
                fo.write('time\tDeviceName\tAccX(g)\tAccY(g)\tAccZ(g)\tAsX(°/s)\tAsY(°/s)\tAsZ(°/s)\tAngleX(°)\tAngleY(°)\tAngleZ(°)\r\n')
                for i in range(len(a)):
                    ts = (t0 + dt.timedelta(seconds=(i // per) * burst_s)).isoformat(timespec='milliseconds')
                    fo.write(ts + '\tWT901BLE67\t%.4f\t%.4f\t%.4f\t%.3f\t%.3f\t%.3f\t0\t0\t0\r\n' % (a[i, 0], a[i, 1], a[i, 2], w[i, 0], w[i, 1], w[i, 2]))
            stL, sdL = dataset.reference(sp, k, 'L')
            meta[nm] = dict(st=list(map(float, st)), sd=list(map(float, sd)), stL=list(map(float, stL)), sdL=list(map(float, sdL)), v=sp, k=int(k), n=int(len(a)), fs=v['fs'])
    json.dump(meta, open(os.path.join(d, 'meta.json'), 'w'))
    print('exported %s: %d files' % (name, len(meta)), flush=True)


def res_path(name, tag, place, method):
    return os.path.join(OUT, name, 'results_%s_%s.json' % (tag, method or place))


async def run_pages(runs):
    from playwright.async_api import async_playwright
    todo = [r for r in runs if FORCE or not os.path.exists(res_path(*r))]
    if not todo:
        return
    async with async_playwright() as p:
        b = await p.chromium.launch()
        for name, tag, place, method in todo:
            d = os.path.join(OUT, name)
            meta = json.load(open(os.path.join(d, 'meta.json')))
            pg = await (await b.new_context(viewport={'width': 390, 'height': 900})).new_page()
            errs = []
            pg.on('pageerror', lambda e: errs.append(str(e)))
            await pg.goto('file://' + PAGE)
            await pg.wait_for_timeout(400)
            await pg.click('[data-place="%s"]' % place)
            if method:
                await pg.click('[data-method="%s"]' % method)
            res = {}; loaded = {}
            get = 'JSON.stringify(window.__viewer.state().an.ankle)' if place == 'leg' else 'JSON.stringify(window.__viewer.state().contacts)'
            for nm in sorted(m for m in meta if m.startswith(tag + '_')):
                async with pg.expect_file_chooser() as fc:
                    await pg.click('#open')
                ch = await fc.value
                await ch.set_files(os.path.join(d, nm))
                await pg.wait_for_function('window.__viewer.state().file==%s && window.__viewer.state().N==%d' % (json.dumps(nm), meta[nm]['n']))
                await pg.wait_for_timeout(50)
                s = await pg.evaluate(get)
                for _ in range(20):   # read until two readings agree (the analysis of a long file may lag)
                    await pg.wait_for_timeout(30)
                    s2 = await pg.evaluate(get)
                    if s2 == s:
                        break
                    s = s2
                a = json.loads(s) if s else []
                res[nm] = [[c.get('td'), c.get('to')] for c in (a or [])]
                st = json.loads(await pg.evaluate('JSON.stringify((function(){var s=window.__viewer.state();return {fs:s.fs,N:s.N,dur:s.dur,gaps:s.gaps};})())'))
                loaded[nm] = st
            json.dump(res, open(res_path(name, tag, place, method), 'w'))
            L = os.path.join(d, 'loaded_%s.json' % tag)
            json.dump(loaded, open(L, 'w'))
            print('%s %s %s %s: %d trials, fs read by the page %s, gaps %d, page errors %s'
                  % (name, tag, place, method or '', len(res), sorted(set(round(x['fs'], 3) for x in loaded.values())), sum(x['gaps'] for x in loaded.values()), errs[:2]), flush=True)
            await pg.context.close()
        await b.close()


# ---------- scoring ----------

def iqr(x):
    return float(np.percentile(x, 75) - np.percentile(x, 25))


def use(name):
    """Point the pairing module at a variant (it reads module globals and caches durations)."""
    d = os.path.join(OUT, name)
    pairing.TR = d; pairing.META = os.path.join(d, 'meta.json')
    pairing._dur.clear()
    meta = json.load(open(pairing.META))
    for nm, m in meta.items():
        pairing._dur[nm] = m['n'] / float(m['fs'])   # pairing.duration assumes 200 Hz: give it the true length
    return meta


def blocks(meta_keys):
    """Runner block per (speed, k): BOUNDS of change_between_trials.py; trials without right-foot stances excluded."""
    Bk = {}
    for sp in ('v15', 'v20', 'v25'):
        k = 0
        while True:
            try:
                st, _ = dataset.reference(sp, k, 'R')
            except IndexError:
                break
            Bk[(sp, k)] = -1 if len(st) == 0 else sum(k >= c for c in BOUNDS[sp])
            k += 1
    return Bk


_BLOCKS = None
def change(rows):
    """95th percentile of |change measured by the page − change measured by the photocells| between two
    trials of one runner at one speed, each trial summarised by its mean contact (as change_between_trials.py)."""
    global _BLOCKS
    if _BLOCKS is None:
        _BLOCKS = blocks(None)
    by = collections.defaultdict(list)
    for r in rows:
        by[(r['v'], r['k'])].append(r)
    T = {q: (np.mean([r['est'] for r in g]), np.mean([r['ref'] for r in g])) for q, g in by.items()}
    keys = sorted(q for q in T if _BLOCKS.get(q, -1) >= 0); P = []
    for sp in ('v15', 'v20', 'v25'):
        ks = [q for q in keys if q[0] == sp]
        P += [(a, b) for i, a in enumerate(ks) for b in ks[i + 1:] if _BLOCKS[a] == _BLOCKS[b]]
    err = np.array([(T[b][0] - T[a][0]) - (T[b][1] - T[a][1]) for a, b in P])
    if len(err) < 5:
        return dict(pairs=len(P), p95=None, median_abs=None)
    return dict(pairs=len(P), p95=float(np.percentile(np.abs(err), 95)), median_abs=float(np.median(np.abs(err))))


def stats(rows, ref_n):
    if not rows:
        return dict(n=0, ref=ref_n, coverage=0.0)
    by = collections.defaultdict(list)
    for r in rows:
        by[r['nm']].append(r['est'] - r['ref'])
    groups = [np.array(x) for x in by.values()]
    e = np.concatenate(groups)
    f = dict(median=np.median, iqr=iqr, within20=lambda x: 100 * (np.abs(x) <= 20).mean())
    rng = np.random.default_rng(SEED); sims = {k: [] for k in f}
    for _ in range(B):   # whole trials resampled
        x = np.concatenate([groups[i] for i in rng.integers(0, len(groups), len(groups))])
        for k in f:
            sims[k].append(f[k](x))
    o = dict(n=int(len(e)), ref=int(ref_n), coverage=100.0 * len(e) / ref_n, trials=len(groups))
    for k in f:
        o[k] = float(f[k](e)); o[k + '_ci'] = [float(np.percentile(sims[k], 2.5)), float(np.percentile(sims[k], 97.5))]
    o['speed'] = {}
    for sp in ('v15', 'v20', 'v25'):
        x = np.array([r['est'] - r['ref'] for r in rows if r['v'] == sp])
        if len(x):
            o['speed'][sp] = dict(n=int(len(x)), median=float(np.median(x)), iqr=iqr(x), within20=float(100 * (np.abs(x) <= 20).mean()))
    o['change'] = change(rows)
    return o


def score(name, tag, place, method):
    use(name)
    p = res_path(name, tag, place, method)
    if place == 'leg':
        R, cov, info = pairing.pair_sh(p)
        s = stats(R, cov[1]); rows = R
    else:
        RR, RL, cov, info = pairing.pair_lb(p)
        s = stats(RR + RL, cov['R'][1] + cov['L'][1]); rows = RR + RL
        s['right'] = {k: v for k, v in stats(RR, cov['R'][1]).items() if k in ('n', 'ref', 'coverage', 'median', 'iqr', 'within20')}
    s['trials_paired'] = info['aligned']; s['broken'] = len(info['broken']); s['no_reference'] = len(info['no_reference'])
    res = json.load(open(p))
    s['contacts_detected'] = sum(len(c) for c in res.values())
    s['contacts_without_toeoff'] = sum(1 for c in res.values() for x in c if x[0] is not None and x[1] is None)
    L = json.load(open(os.path.join(OUT, name, 'loaded_%s.json' % tag)))
    s['fs_page'] = sorted(set(round(x['fs'], 3) for x in L.values())); s['gaps_page'] = sum(x['gaps'] for x in L.values())
    return s, rows


def per_contact(pa, pb, tol=0.06, rename=None):
    """Contacts of two runs of the same trials, matched by nearest touchdown (within tol s, one to one).
    Differences b − a in ms."""
    A, Bq = json.load(open(pa)), json.load(open(pb))
    dtd, dto, dct = [], [], []; na = nb = nm_ = 0
    for nm in A:
        a = [x for x in A[nm] if x[0] is not None]; b = [x for x in Bq.get(nm.replace(*rename) if rename else nm, []) if x[0] is not None]
        na += len(a); nb += len(b); used = set()
        for x in a:
            if not b:
                break
            j = int(np.argmin([abs(y[0] - x[0]) for y in b]))
            if j in used or abs(b[j][0] - x[0]) > tol:
                continue
            used.add(j); nm_ += 1
            dtd.append((b[j][0] - x[0]) * 1000)
            if x[1] is not None and b[j][1] is not None:
                dto.append((b[j][1] - x[1]) * 1000); dct.append(((b[j][1] - b[j][0]) - (x[1] - x[0])) * 1000)
    dtd, dto, dct = map(np.array, (dtd, dto, dct))
    o = dict(contacts_a=na, contacts_b=nb, matched=nm_, matched_with_toeoff=int(len(dct)))
    if len(dct):
        o.update(td_median=float(np.median(dtd)), td_over5=float(100 * (np.abs(dtd) > 5).mean()),
                 to_median=float(np.median(dto)), to_over5=float(100 * (np.abs(dto) > 5).mean()),
                 ct_median=float(np.median(dct)), ct_abs_p95=float(np.percentile(np.abs(dct), 95)), ct_abs_median=float(np.median(np.abs(dct))),
                 ct_over5=float(100 * (np.abs(dct) > 5).mean()), ct_within5=float(100 * (np.abs(dct) <= 5).mean()), ct_over20=float(100 * (np.abs(dct) > 20).mean()))
    return o


def clipping():
    """How often the signal exceeds ±16 g, ±8 g and ±2000 °/s, at 800 Hz as recorded and after the
    256 Hz low-pass at 200 Hz (what the consumer sensor would have had to output)."""
    out = {}
    for pos in ('lower_back', 'lateral_tibia', 'medial_tibia', 'right_dorsum', 'heel', 'forefoot'):
        o = {}
        for label, v in (('800', V['a_800_raw']), ('200', V['b_200_noclip'])):
            n = 0; tr = 0; c = {16: np.zeros(3), 8: np.zeros(3)}; t = {16: 0, 8: 0}; anyax = {16: 0, 8: 0}; gy = 0; gyt = 0; gmax = 0; amax = 0
            for sp, k, A, W, st, sd in dataset.trials(pos):
                if len(sd) == 0 or len(st) != len(sd) + 1:
                    continue
                Ad, Wd = reduce(A, W, v); a = np.abs(Ad) / G; w = np.abs(np.degrees(Wd))
                n += len(a); tr += 1; amax = max(amax, a.max()); gmax = max(gmax, w.max())
                for lim in (16, 8):
                    c[lim] += (a > lim).sum(0); t[lim] += bool((a > lim).any()); anyax[lim] += int((a > lim).any(1).sum())
                gy += int((w >= 1999).any(1).sum()); gyt += bool((w >= 1999).any())
            o[label] = dict(trials=tr, samples=n, acc_max_g=float(amax), gyro_max=float(gmax),
                            **{'over%d' % lim: dict(trials_pct=100.0 * t[lim] / tr, samples_pct=100.0 * anyax[lim] / n,
                                                     axis_pct=[float(100 * x / n) for x in c[lim]]) for lim in (16, 8)},
                            gyro2000=dict(trials_pct=100.0 * gyt / tr, samples_pct=100.0 * gy / n))
        out[pos] = o
    return out


# ---------- report ----------

def row(label, s, extra=''):
    if not s.get('n'):
        return '| %s | 0 / %d (0%%) | – | – | – | – | – | %s |' % (label, s['ref'], extra)
    sp = ' / '.join('%+.1f (%.1f)' % (s['speed'][v]['median'], s['speed'][v]['iqr']) if v in s['speed'] else '–' for v in ('v15', 'v20', 'v25'))
    ch = s['change']
    return '| %s | %d / %d (%.0f%%) | %+.1f [%+.1f, %+.1f] | %.1f [%.1f, %.1f] | %.0f%% [%.0f, %.0f] | %s | %s | %s |' % (
        label, s['n'], s['ref'], s['coverage'], s['median'], s['median_ci'][0], s['median_ci'][1], s['iqr'], s['iqr_ci'][0], s['iqr_ci'][1],
        s['within20'], s['within20_ci'][0], s['within20_ci'][1], sp, ('%.1f (%d)' % (ch['p95'], ch['pairs'])) if ch['p95'] is not None else '– (%d)' % ch['pairs'], extra)


HEAD = '| Variant | Paired / reference (coverage) | Median ms [95% CI] | IQR ms [95% CI] | Within 20 ms [95% CI] | Median (IQR) at 15 / 20 / 25 km/h | Change between trials, 95th pct ms (pairs) | Page fs |\n|---|---|---|---|---|---|---|---|'


def main():
    os.makedirs(OUT, exist_ok=True)
    names = [n for n in V if not ONLY or n in ONLY]
    for n in names:
        export(n)
    runs = [r for r in RUNS if r[0] in names]
    asyncio.run(run_pages(runs))
    S = {}; ROWS = {}
    for r in runs:
        S['%s/%s/%s' % (r[0], r[1], r[3] or r[2])], ROWS['%s/%s/%s' % (r[0], r[1], r[3] or r[2])] = score(*r)
        s = S['%s/%s/%s' % (r[0], r[1], r[3] or r[2])]
        if s.get('n'):
            print('%-34s n %3d/%3d (%2.0f%%) median %+5.1f IQR %5.1f within20 %3.0f%% change95 %s fs %s' % ('%s/%s/%s' % (r[0], r[1], r[3] or r[2]), s['n'], s['ref'], s['coverage'], s['median'], s['iqr'], s['within20'],
                  '%.1f (%d)' % (s['change']['p95'], s['change']['pairs']) if s['change']['p95'] is not None else '-', s['fs_page']), flush=True)
        else:
            print('%-34s nothing paired' % ('%s/%s/%s' % (r[0], r[1], r[3] or r[2])))
    if ONLY:
        return
    # harness check against the stored standard results
    W = os.path.join(HERE, 'work'); same = {}
    for tag, rule, place in (('lb', 'fall', 'trunk'), ('sh', 'leg', 'leg'), ('lb', 'benson', 'trunk')):
        old = os.path.join(W, 'results_%s_%s.json' % (tag, rule))
        if os.path.exists(old):
            a = json.load(open(old)); b = json.load(open(res_path('c_200_16g', tag, place, rule if place == 'trunk' else None)))
            same['%s_%s' % (tag, rule)] = dict(trials=len(a), identical=sum(1 for k in a if a[k] == b.get(k)))
    base = 'c_200_16g'
    # the change between trials on the trials paired in both the variant and the baseline
    for key, rows in ROWS.items():
        n, tag, rule = key.split('/')
        bk = '%s/%s/%s' % (base, tag, rule)
        if bk in ROWS and n != base:
            common = set(r['nm'] for r in rows) & set(r['nm'] for r in ROWS[bk])
            S[key]['change_common'] = dict(variant=change([r for r in rows if r['nm'] in common]), baseline=change([r for r in ROWS[bk] if r['nm'] in common]))
    PC = {}
    for tag, rule, place in (('lb', 'fall', 'trunk'), ('sh', None, 'leg')):
        for n in names:
            if n == base or TAGS[V[n]['pos'][0]] not in ('lb', 'sh'):
                continue
            PC['%s/%s vs %s' % (n, tag, base)] = per_contact(res_path(base, tag, place, rule), res_path(n, tag, place, rule))
    PC['a_800_raw/lb/benson vs c_200_16g'] = per_contact(res_path(base, 'lb', 'trunk', 'benson'), res_path('a_800_raw', 'lb', 'trunk', 'benson'))
    PC['medial vs lateral tibia (ankle rule)'] = per_contact(res_path(base, 'sh', 'leg', None), res_path('pos_200_16g', 'mt', 'leg', None), rename=('sh_', 'mt_'))
    CL = clipping()
    summary = dict(page=os.path.relpath(PAGE, ROOT), page_sha256=hashlib.sha256(open(PAGE, 'rb').read()).hexdigest(), bootstrap=dict(resamples=B, seed=SEED, unit='trial'),
                   variants=V, stats=S, per_contact=PC, clipping=CL, identical_to_stored_results=same)
    json.dump(summary, open(os.path.join(OUT, 'summary.json'), 'w'), indent=1)

    md = ['# Sensor limits, mounting and the Benson port: tables', '',
          'Written by `validation/sensor_limits.py` (page: `%s`, sha256 %s…). Error = page contact − photocell contact; 95%% CIs from %d bootstrap resamples of whole trials (seed %d). Descriptive comparisons on the same trials; nothing tuned.' % (summary['page'], summary['page_sha256'][:12], B, SEED), '',
          'Harness check: contacts identical to the stored standard results in ' + ', '.join('%s %d of %d trials' % (k, v['identical'], v['trials']) for k, v in same.items()) + '.', '']
    def table(title, keys):
        md.extend(['## ' + title, '', HEAD])
        for label, k in keys:
            if k in S:
                md.append(row(label, S[k], '/'.join('%g' % x for x in S[k]['fs_page'])))
        md.append('')
    lim = ['a_800_raw', 'b2_200_decim_noclip', 'b_200_noclip', 'c_200_16g', 'd_200_8g', 'g_200_16g_bw98', 'e_100_16g_bw98', 'e2_100_16g_bw42', 'f_50_16g_bw42', 'f2_50_16g_bw20']
    table('Check 1: lower back, Original rule, both feet', [(V[n]['note'], n + '/lb/fall') for n in lim])
    table('Check 1: ankle rule, lateral tibia, right foot', [(V[n]['note'], n + '/sh/leg') for n in lim])
    rot = ['c_200_16g', 'rot1_200_16g', 'rot2_200_16g', 'rot3_200_16g']
    table('Check 2 (i): random rotation, lower back', [(V[n]['note'], n + '/lb/fall') for n in rot])
    table('Check 2 (i): random rotation, ankle rule', [(V[n]['note'], n + '/sh/leg') for n in rot])
    table('Check 2 (ii, iii): ankle rule on other right-leg sensors', [('lateral tibia, above the malleolus (baseline)', 'c_200_16g/sh/leg'), ('medial tibia', 'pos_200_16g/mt/leg'), ('foot dorsum (exploratory)', 'pos_200_16g/rd/leg'),
                                                                       ('heel (exploratory)', 'pos_200_16g/hl/leg'), ('5th metatarsal head (exploratory)', 'pos_200_16g/ff/leg')])
    table('Check 3: Benson 2019 port, lower back, both feet', [(V[n]['note'], n + '/lb/benson') for n in ('a_800_raw', 'c_200_16g')])
    md.extend(['## Change between trials on the trials paired in both the variant and the baseline', '', '| Run | Pairs | Variant 95th pct ms | Baseline 95th pct ms |', '|---|---|---|---|'])
    for key, s in S.items():
        c = s.get('change_common')
        if c and c['variant']['p95'] is not None:
            md.append('| %s | %d | %.1f | %.1f |' % (key, c['variant']['pairs'], c['variant']['p95'], c['baseline']['p95']))
    md.append('')
    md.extend(['## Contact by contact against the baseline (matched by nearest touchdown, ≤ 60 ms)', '',
               '| Comparison | Contacts (baseline / other / matched with toe-off) | Touchdown: median shift, share > 5 ms | Toe-off: median shift, share > 5 ms | Contact time: median difference, 95th pct of abs., within 5 ms, > 20 ms |', '|---|---|---|---|---|'])
    for k, o in PC.items():
        if 'ct_median' in o:
            md.append('| %s | %d / %d / %d | %+.1f ms, %.0f%% | %+.1f ms, %.0f%% | %+.1f ms, %.1f ms, %.0f%%, %.0f%% |' % (k, o['contacts_a'], o['contacts_b'], o['matched_with_toeoff'], o['td_median'], o['td_over5'], o['to_median'], o['to_over5'], o['ct_median'], o['ct_abs_p95'], o['ct_within5'], o['ct_over20']))
        else:
            md.append('| %s | %d / %d / 0 | – | – | – |' % (k, o['contacts_a'], o['contacts_b']))
    md.extend(['', '## How often the signal leaves the consumer range', '',
               '| Position | Signal | Peak acc. g | > 16 g: trials, samples (x / y / z) | > 8 g: trials, samples (x / y / z) | Gyro at ±2000 °/s: trials, samples (peak) |', '|---|---|---|---|---|---|'])
    for pos, o in CL.items():
        for lab in ('800', '200'):
            q = o[lab]
            md.append('| %s | %s | %.0f | %.0f%%, %.2f%% (%s) | %.0f%%, %.2f%% (%s) | %.0f%%, %.2f%% (%.0f) |' % (pos, '800 Hz as recorded' if lab == '800' else '256 Hz low-pass, 200 Hz', q['acc_max_g'],
                      q['over16']['trials_pct'], q['over16']['samples_pct'], ' / '.join('%.2f' % x for x in q['over16']['axis_pct']),
                      q['over8']['trials_pct'], q['over8']['samples_pct'], ' / '.join('%.2f' % x for x in q['over8']['axis_pct']), q['gyro2000']['trials_pct'], q['gyro2000']['samples_pct'], q['gyro_max']))
    md.append('')
    # SUMMARY.md = the hand-written reading (READING.md, dated; check it after a re-run) + the tables
    rd = os.path.join(OUT, 'READING.md')
    if os.path.exists(rd):
        md[1:1] = ['', open(rd, encoding='utf-8').read().strip()]
    tp = os.path.join(OUT, 'SUMMARY.md')
    open(tp, 'w', encoding='utf-8').write('\n'.join(md))
    print('written', os.path.join(OUT, 'summary.json'), tp)


if __name__ == '__main__':
    main()
