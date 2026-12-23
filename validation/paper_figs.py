"""Figures for the write-up of the validation (the paper itself is kept outside the repository).

    python3 build.py --debug --out build/viewer-test.html
    python3 validation/paper_stats.py
    python3 validation/paper_figs.py [trial]        # default trial: lb_v20_3.txt

Fig. 1: the free-fall rule on one degraded lower-back trial. The traces, the threshold and the
events are read from the page itself (window.__viewer.trace(), debug build only).
Fig. 3: contact-time error by speed (work/paper_stats.json) and the error of a change between two
trials of one runner against the stances averaged (work/change_extended.json; run
change_extended.py first). fig2() is the earlier version of that figure, kept for reference.
Writes paper/fig1.png and paper/fig_errors.png (Fig. 2 of the paper is a screenshot of the page).
"""
import asyncio, json, os, sys
import numpy as np
import matplotlib
matplotlib.use('Agg')
import matplotlib.pyplot as plt
from matplotlib.patches import FancyBboxPatch
from playwright.async_api import async_playwright

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
OUT = os.path.join(ROOT, 'paper')
# lb_v15_51: 15 km/h, T at its most common value (the 0.2 g lower limit, 57 of 135 trials); contacts 2-4 show both
# outcomes of the initial-contact search: the rise followed back to its crossing of T, and (second contact) a rise
# that starts above T, whose slope is extended down to T (blue segment).
TRIAL = sys.argv[1] if len(sys.argv) > 1 and sys.argv[1] not in ('bench', 'speed') else 'lb_v15_4.txt'
FIRST = {'lb_v15_4.txt': 5, 'lb_v20_17.txt': 1, 'lb_v15_51.txt': 1}     # first of the three contacts shown, per trial
plt.rcParams.update({'font.family': 'serif', 'font.serif': ['Times New Roman', 'DejaVu Serif'], 'font.size': 8,
                     'axes.linewidth': 0.6, 'xtick.major.width': 0.6, 'ytick.major.width': 0.6,
                     'mathtext.fontset': 'stix'})
INK, GREY, BLUE, RED = '#1a1a1a', '#9a9a9a', '#1f5fa8', '#b5322b'
W = 3.43   # column width, inches


async def trace(nm):
    async with async_playwright() as p:
        b = await p.chromium.launch()
        pg = await (await b.new_context(viewport={'width': 390, 'height': 900})).new_page()
        await pg.goto('file://' + os.path.join(ROOT, 'build', 'viewer-test.html'))
        await pg.wait_for_timeout(400)
        await pg.click('[data-place="trunk"]')
        await pg.click('[data-method="fall"]')
        async with pg.expect_file_chooser() as fc:
            await pg.click('#open')
        await (await fc.value).set_files(os.path.join(HERE, 'work', 'trials', nm))
        await pg.wait_for_function('window.__viewer.state().file==%s' % json.dumps(nm))
        await pg.wait_for_timeout(150)
        tr = json.loads(await pg.evaluate('JSON.stringify(window.__viewer.trace())'))
        c = json.loads(await pg.evaluate('JSON.stringify(window.__viewer.state().contacts)'))
        await b.close()
        return tr, c


def fig1():
    tr, C = asyncio.run(trace(TRIAL))
    fs, T = tr['fs'], tr['TH']
    av = np.array([np.nan if v is None else v for v in tr['av']], float)
    af = np.array([np.nan if v is None else v for v in tr['af']], float)
    t = tr['t0'] + np.arange(len(av)) / fs
    C = [c for c in C if c.get('td') is not None and c.get('to') is not None]
    mid = len(C) // 2
    first = int(sys.argv[2]) if len(sys.argv) > 2 and sys.argv[2].isdigit() else FIRST.get(TRIAL, max(0, mid - 1))
    sel = C[first:first + 3]                               # three consecutive contacts
    x0, x1 = sel[0]['td'] - 0.09, sel[-1]['to'] + 0.10
    z = lambda x: (x - x0) * 1000                          # ms from the left edge
    m = (t >= x0) & (t <= x1)
    FS = 8                                                 # template: no text below 8 pt
    H = 4.45
    fig = plt.figure(figsize=(W, H))
    # ---- (a) the six stages, two per row
    ha = 1.62
    ax = fig.add_axes([0, 1 - ha / H, 1, ha / H]); ax.set_xlim(0, W); ax.set_ylim(0, ha); ax.axis('off')
    labels = [('1', 'Vertical acceleration\n$a_v$ (1 g at rest)'),
              ('2', 'Low-pass filter at 10 Hz:\n$a_f$'),
              ('3', 'Stance peaks:\n$a_f$ > 1.5 g'),
              ('4', 'Threshold $T$: 20th percentile\nof $a_f$ + 0.5 g, in 0.2–0.8 g'),
              ('5', 'Toe-off: $a_v$ falls below $T$,\nnearest to that of $a_f$'),
              ('6', 'Initial contact: rise of $a_v$\nabove 2 g, traced back to $T$')]
    bw, bh, gx, gy = 1.60, 0.36, 0.19, 0.13
    xs = [0.02, 0.02 + bw + gx]
    ys = [ha - 0.20 - bh - r * (bh + gy) for r in range(3)]
    arr = dict(arrowstyle='-|>', lw=0.6, color=INK, shrinkA=0, shrinkB=0, mutation_scale=6)
    for i, (num, lab) in enumerate(labels):
        x, y = xs[i % 2], ys[i // 2]
        ax.add_patch(FancyBboxPatch((x, y), bw, bh, boxstyle='round,pad=0,rounding_size=0.03', fc='#f1f3f5', ec=INK, lw=0.6))
        ax.text(x + 0.06, y + bh / 2, num, ha='left', va='center', fontsize=9, fontweight='bold', color=INK)
        ax.text(x + bw / 2 + 0.08, y + bh / 2, lab, ha='center', va='center', fontsize=FS, color=INK, linespacing=1.0)
    for r in range(3):
        ax.annotate('', xy=(xs[1], ys[r] + bh / 2), xytext=(xs[0] + bw, ys[r] + bh / 2), arrowprops=arr)
    for r in range(2):                                     # from the right box down and back to the next row
        yy = ys[r] - gy / 2
        ax.plot([xs[1] + bw / 2, xs[1] + bw / 2, xs[0] + bw / 2], [ys[r], yy, yy], color=INK, lw=0.6)
        ax.annotate('', xy=(xs[0] + bw / 2, ys[r + 1] + bh), xytext=(xs[0] + bw / 2, yy), arrowprops=arr)
    ax.text(0.0, ha, '(a)', fontsize=FS, fontweight='bold', va='top')

    # ---- (b) one trial
    hb = H - ha
    ax = fig.add_axes([0.125, 0.40 / H, 0.72, (hb - 0.40 - 0.62) / H])
    for c in sel:
        ax.axvspan(z(c['td']), z(c['to']), color='#e3ecf6', lw=0)
    l1, = ax.plot(z(t[m]), av[m], color=GREY, lw=0.8)
    l2, = ax.plot(z(t[m]), af[m], color=INK, lw=1.1)
    ax.axhline(T, color=RED, lw=0.8, ls=(0, (4, 2)))
    ax.axhline(2.0, color=GREY, lw=0.6, ls=(0, (1, 2)))
    ymax = float(np.nanmax(av[m])) * 1.06
    for c in sel:
        val = lambda x: float(np.interp(x, t, av))            # the events sit on the unfiltered signal
        if abs(val(c['td']) - T) > 0.1:                       # the rise starts above T: its slope extended down to T
            q0 = int(np.ceil((c['td'] - tr['t0']) * fs))
            while av[q0] < 2: q0 += 1
            q = q0
            while av[q - 1] < av[q] and av[q - 1] >= T: q -= 1
            sl = (T - av[q]) / (c['td'] - t[q]); te = t[q] + (2.0 - av[q]) / sl
            ax.plot([z(c['td']), z(te)], [T, 2.0], color=BLUE, lw=0.9, zorder=4)
        ax.plot(z(c['td']), T, 'o', ms=4.2, mfc=BLUE, mec=BLUE, zorder=5)
        ax.plot(z(c['to']), T, 'o', ms=4.2, mfc='white', mec=BLUE, mew=1.1, zorder=5)
        k = int(round((c['td'] - tr['t0']) * fs)); k2 = int(round((c['to'] - tr['t0']) * fs))
        pk = k + int(np.nanargmax(af[k:k2 + 1]))
        ax.plot(z(t[pk]), af[pk], marker='v', ms=4, mfc=INK, mec=INK, zorder=5)
    c0, c1 = sel[0], sel[1]
    da = dict(arrowstyle='<->', lw=0.6, color=INK, shrinkA=0, shrinkB=0, mutation_scale=6)
    yl = -3.0
    ax.annotate('', xy=(z(c0['to']), yl), xytext=(z(c0['td']), yl), arrowprops=da)
    ax.text(z((c0['td'] + c0['to']) / 2), yl - 0.15, 'contact', ha='center', va='top', fontsize=FS)
    ax.annotate('', xy=(z(c1['td']), yl), xytext=(z(c0['to']), yl), arrowprops=da)
    ax.text(z((c0['to'] + c1['td']) / 2), yl - 0.15, 'flight', ha='center', va='top', fontsize=FS)
    ax.text(z(x1) + 8, T, '$T$ = %.2f g' % T, color=RED, ha='left', va='center', fontsize=FS, clip_on=False)
    ax.text(z(x1) + 8, 2.0, '2 g', color='#555555', ha='left', va='center', fontsize=FS, clip_on=False)
    h3, = ax.plot([], [], 'v', ms=4, mfc=INK, mec=INK, ls='none')
    h4, = ax.plot([], [], 'o', ms=4.2, mfc='white', mec=BLUE, mew=1.1, ls='none')
    h5, = ax.plot([], [], 'o', ms=4.2, mfc=BLUE, mec=BLUE, ls='none')
    ax.set_xlim(0, z(x1)); ax.set_ylim(-4.3, ymax)
    ax.set_xlabel('Time (ms)', labelpad=1); ax.set_ylabel('Vertical acceleration (g)', labelpad=2)
    ax.tick_params(length=2.5, pad=2)
    for sp in ('top', 'right'): ax.spines[sp].set_visible(False)
    fig.legend([l1, l2, h3, h4, h5], ['$a_v$ (unfiltered)', '$a_f$ (10 Hz)', 'stance peak (stage 3)', 'toe-off, TO (stage 5)', 'initial contact, IC (stage 6)'],
               loc='upper center', bbox_to_anchor=(0.54, (hb - 0.10) / H), ncol=2, fontsize=FS, frameon=False, handlelength=1.5,
               columnspacing=1.2, handletextpad=0.5, borderaxespad=0, labelspacing=0.25)
    fig.text(0.0, (hb - 0.02) / H, '(b)', fontsize=FS, fontweight='bold', va='top')
    fig.savefig(os.path.join(OUT, 'fig1.png'), dpi=500)
    print('fig1: %s, T %.3f g, contacts shown (ms): %s, a_v at IC (g): %s' % (TRIAL, T, [round((c['to'] - c['td']) * 1000) for c in sel], [round(float(np.interp(c['td'], t, av)), 2) for c in sel]))


def fig2():
    """(a) contact-time error by speed; (b) error of the change between two trials of one runner."""
    D = json.load(open(os.path.join(HERE, 'work', 'paper_stats.json')))['errors']
    # the third series comes from validation/threshold_sensitivity.py (level fixed at 0 g)
    D['lb_fixed0_R'] = json.load(open(os.path.join(HERE, 'work', 'threshold_sensitivity.json')))['fixed 0.0 g']['R']['errors']
    C = json.load(open(os.path.join(HERE, 'work', 'change_between_trials.json')))
    rules = [('ankle', 'Ankle', '#ffffff'), ('lb_freefall_R', 'Lower back, adaptive $T$', '#c9c9c9'), ('lb_fixed0_R', 'Lower back, $T$ = 0 g', '#7fa6d1')]
    rules_b = [('ankle', 'Ankle', '#ffffff'), ('lb_freefall_both', 'Lower back, both feet', '#c9c9c9')]
    speeds = [('v15', '15'), ('v20', '20'), ('v25', '25')]
    H = 4.95
    fig = plt.figure(figsize=(W, H))
    box = dict(whis=(2.5, 97.5), showfliers=False, patch_artist=True, medianprops=dict(color=INK, lw=1.2),
               whiskerprops=dict(color=INK, lw=0.6), capprops=dict(color=INK, lw=0.6))

    def panel(ax, series, ylo, yhi, yticks, ylabel, letter):
        ax.axhspan(-20, 20, color='#f0f0f0', lw=0)
        ax.axhline(0, color=INK, lw=0.6)
        k = len(series); w = 0.24 if k == 3 else 0.30
        for si in range(3):
            for ri, (key, lab, col, data) in enumerate([(a, b, c, d) for a, b, c, d in series]):
                e = np.array(data[si])
                x = si + (ri - (k - 1) / 2) * (w + 0.05)
                ax.boxplot([e], positions=[x], widths=w, boxprops=dict(fc=col, ec=INK, lw=0.6), **box)
                ax.text(x, ylo + 2, '%d' % len(e), ha='center', va='bottom', fontsize=8, color='#333333')
        ax.text(-0.49, ylo + 2, 'n', ha='left', va='bottom', fontsize=8, color='#333333', style='italic')
        ax.set_xticks(range(3)); ax.set_xticklabels([s for _, s in speeds])
        ax.set_xlim(-0.5, 2.5); ax.set_ylim(ylo, yhi); ax.set_yticks(yticks)
        ax.set_xlabel('Running speed (km/h)', labelpad=1); ax.set_ylabel(ylabel, labelpad=2)
        ax.tick_params(length=2.5, pad=2)
        for sp in ('top', 'right'): ax.spines[sp].set_visible(False)
        ax.text(-0.02, 1.02, letter, transform=ax.transAxes, fontsize=8, fontweight='bold', ha='right', va='bottom')
        h = [plt.Rectangle((0, 0), 1, 1, fc=c, ec=INK, lw=0.6) for _, _, c, _ in series]
        ax.legend(h, [l for _, l, _, _ in series], loc='upper left', bbox_to_anchor=(0.0, 1.17), ncol=2, fontsize=8, frameon=False,
                  handlelength=1.1, columnspacing=1.0, handletextpad=0.4, labelspacing=0.2)

    sa = [(key, lab, col, [[r['e'] for r in D[key] if r['v'] == v] for v, _ in speeds]) for key, lab, col in rules]
    sb = [(key, lab, col, [C['%s/median/same runner/%s' % (key, v)]['diffs'] for v, _ in speeds]) for key, lab, col in rules_b]
    ha = 1.85 / H; hb = 1.62 / H
    panel(fig.add_axes([0.135, 1 - 0.34 / H - ha, 0.85, ha]), sa, -90, 62, [-80, -60, -40, -20, 0, 20, 40, 60], 'Contact-time error (ms)', '(a)')
    panel(fig.add_axes([0.135, 0.40 / H, 0.85, hb]), sb, -62, 62, [-60, -40, -20, 0, 20, 40, 60], 'Error of the change (ms)', '(b)')
    fig.savefig(os.path.join(OUT, 'fig2.png'), dpi=500)
    print('fig2 written')


def fig3():
    """(a) contact-time error by speed (ankle: right foot; lower back: both feet);
    (b) error of a change between two trials of one runner against the steps averaged per trial
    (work/change_extended.json, written by change_extended.py)."""
    D = json.load(open(os.path.join(HERE, 'work', 'paper_stats.json')))['errors']
    X = json.load(open(os.path.join(HERE, 'work', 'change_extended.json')))
    speeds = [('v15', '15'), ('v20', '20'), ('v25', '25')]
    series = [('ankle', 'Ankle', '#ffffff'), ('lb_freefall_both', 'Lower back', '#c9c9c9')]
    H = 4.55
    fig = plt.figure(figsize=(W, H))
    box = dict(whis=(2.5, 97.5), showfliers=False, patch_artist=True, medianprops=dict(color=INK, lw=1.2),
               whiskerprops=dict(color=INK, lw=0.6), capprops=dict(color=INK, lw=0.6))
    ha = 1.70 / H; hb = 1.62 / H
    ax = fig.add_axes([0.135, 1 - 0.30 / H - ha, 0.85, ha])
    ylo, yhi = -90, 62
    ax.axhspan(-20, 20, color='#f0f0f0', lw=0); ax.axhline(0, color=INK, lw=0.6)
    w = 0.30
    for si, (v, _) in enumerate(speeds):
        for ri, (key, lab, col) in enumerate(series):
            e = np.array([r['e'] for r in D[key] if r['v'] == v]); x = si + (ri - 0.5) * (w + 0.05)
            ax.boxplot([e], positions=[x], widths=w, boxprops=dict(fc=col, ec=INK, lw=0.6), **box)
            ax.text(x, ylo + 2, '%d' % len(e), ha='center', va='bottom', fontsize=8, color='#333333')
    ax.text(-0.49, ylo + 2, 'n', ha='left', va='bottom', fontsize=8, color='#333333', style='italic')
    ax.set_xticks(range(3)); ax.set_xticklabels([s for _, s in speeds]); ax.set_xlim(-0.5, 2.5); ax.set_ylim(ylo, yhi)
    ax.set_yticks([-80, -60, -40, -20, 0, 20, 40, 60])
    ax.set_xlabel('Running speed (km/h)', labelpad=1); ax.set_ylabel('Contact-time error (ms)', labelpad=2)
    ax.tick_params(length=2.5, pad=2)
    for sp in ('top', 'right'): ax.spines[sp].set_visible(False)
    ax.text(-0.02, 1.02, '(a)', transform=ax.transAxes, fontsize=8, fontweight='bold', ha='right', va='bottom')
    h = [plt.Rectangle((0, 0), 1, 1, fc=c, ec=INK, lw=0.6) for _, _, c in series]
    ax.legend(h, [l for _, l, _ in series], loc='upper left', bbox_to_anchor=(0.0, 1.17), ncol=2, fontsize=8, frameon=False,
              handlelength=1.1, columnspacing=1.0, handletextpad=0.4, labelspacing=0.2)

    ax = fig.add_axes([0.135, 0.40 / H, 0.85, hb])
    lb, an = X['lb_both'], X['ankle']
    ax.axhline(lb['other_runners']['p95'], color=INK, lw=0.7, ls=(0, (4, 2)))
    ax.axhline(an['other_runners']['p95'], color=BLUE, lw=0.7, ls=(0, (4, 2)))
    ax.text(6.35, lb['other_runners']['p95'] + 1.5, 'different runners', ha='right', va='bottom', fontsize=8, color=INK)
    ax.text(6.35, an['other_runners']['p95'] + 1.5, 'different runners', ha='right', va='bottom', fontsize=8, color=BLUE)
    n = sorted(int(k) for k in lb['same_trials']); y = [lb['same_trials'][str(k)]['p95'] for k in n]
    l1, = ax.plot(n, y, '-o', color=INK, ms=4.2, lw=1.1, mfc='#c9c9c9', mec=INK)
    n2 = sorted(int(k) for k in an['same_trials']); y2 = [an['same_trials'][str(k)]['p95'] for k in n2]
    l2, = ax.plot(n2, y2, '-o', color=BLUE, ms=4.2, lw=1.1, mfc='white', mec=BLUE)
    ax.set_xlim(0.65, 6.4); ax.set_ylim(0, 72); ax.set_xticks(range(1, 7)); ax.set_yticks([0, 20, 40, 60])
    ax.set_xlabel('Stances averaged per trial', labelpad=1); ax.set_ylabel('Error of a change, 95th pct. (ms)', labelpad=2)
    ax.tick_params(length=2.5, pad=2)
    for sp in ('top', 'right'): ax.spines[sp].set_visible(False)
    ax.text(-0.02, 1.02, '(b)', transform=ax.transAxes, fontsize=8, fontweight='bold', ha='right', va='bottom')
    ax.legend([l2, l1], ['Ankle (%d trials)' % an['same_trials']['1']['trials'], 'Lower back (%d trials)' % lb['same_trials']['1']['trials']], loc='upper left', bbox_to_anchor=(0.0, 1.17), ncol=2,
              fontsize=8, frameon=False, handlelength=1.6, columnspacing=1.0, handletextpad=0.4)
    fig.savefig(os.path.join(OUT, 'fig_errors.png'), dpi=500)
    print('fig3 written: lower back', [round(v, 1) for v in y], 'ankle', [round(v, 1) for v in y2])


def fig4():
    """Benchmark at 200 Hz and +-16 g (same 135 trials, same pairing): (a) contact-time error of each
    algorithm, all speeds, with the share of reference stances it returned; (b) the change in contact
    time from 15 to 20 km/h within runners as read by each algorithm, against the photocell change on
    the same pairs of trials. Inputs: work/frozen/ (page), work/published/200 (MATLAB functions released with the dataset; the
    page's own Lee 2010 is in Table I of the paper, not in this figure)."""
    sys.path.insert(0, HERE)
    import published_benchmark as pb
    W_ = os.path.join(HERE, 'work'); P2 = os.path.join(W_, 'published', '200'); F = os.path.join(W_, 'frozen')
    lee = os.path.join(P2, 'lb_Lee_2010_scaled.json')   # the released function with known axes, as in Table I
    algs = [('Ours', 'sh', os.path.join(F, 'results_sh_leg.json'), '#ffffff'),
            ('Schmidt', 'sh', os.path.join(P2, 'sh_Schmidt_2016_fixed_degs.json'), '#ffffff'),
            ('Yang', 'sh', os.path.join(P2, 'sh_Yang_2022.json'), '#ffffff'),
            ('Ours', 'lb', os.path.join(F, 'results_lb_fall.json'), '#c9c9c9'),
            ('Lee', 'lb', lee, '#c9c9c9'),
            ('Patoz', 'lb', os.path.join(P2, 'lb_Patoz_2022_70kg.json'), '#c9c9c9'),
            ('Benson', 'lb', os.path.join(F, 'results_lb_benson.json'), '#c9c9c9')]
    S = []
    for lab, pos, path, col in algs:
        s, rows = pb.score_file(pos, path); S.append((lab, pos, col, s, np.array([r['est'] - r['ref'] for r in rows])))
    H = 4.3
    fig = plt.figure(figsize=(W, H))
    box = dict(whis=(2.5, 97.5), showfliers=False, patch_artist=True, medianprops=dict(color=INK, lw=1.2),
               whiskerprops=dict(color=INK, lw=0.6), capprops=dict(color=INK, lw=0.6))
    xs = [0, 1, 2, 3.5, 4.5, 5.5, 6.5]
    ax = fig.add_axes([0.135, 1 - 0.12 / H - 2.0 / H, 0.85, 2.0 / H])
    ylo, yhi = -150, 150
    ax.axhspan(-20, 20, color='#f0f0f0', lw=0); ax.axhline(0, color=INK, lw=0.6)
    for x, (lab, pos, col, s, e) in zip(xs, S):
        ax.boxplot([e], positions=[x], widths=0.6, boxprops=dict(fc=col, ec=INK, lw=0.6), **box)
        ax.text(x, ylo + 4, '%d%%' % round(s['coverage']), ha='center', va='bottom', fontsize=8, color='#333333')
    ax.axvline(2.75, color=GREY, lw=0.5)
    ax.text(1, yhi - 4, 'Shank, right foot', ha='center', va='top', fontsize=8); ax.text(5, yhi - 4, 'Lower back, both feet', ha='center', va='top', fontsize=8)
    ax.set_xticks(xs); ax.set_xticklabels([a[0] for a in S]); ax.set_xlim(-0.6, 7.1); ax.set_ylim(ylo, yhi)
    ax.set_yticks([-120, -80, -40, 0, 40, 80, 120]); ax.set_ylabel('Contact-time error (ms)', labelpad=2); ax.tick_params(length=2.5, pad=2)
    for sp in ('top', 'right'): ax.spines[sp].set_visible(False)
    ax.text(-0.02, 1.01, '(a)', transform=ax.transAxes, fontsize=8, fontweight='bold', ha='right', va='bottom')

    ax = fig.add_axes([0.135, 0.22 / H, 0.85, 1.45 / H])
    for x, (lab, pos, col, s, e) in zip(xs, S):
        c = s['change']['v15_to_v20']
        ax.bar(x, c['est_change_median'], width=0.6, fc=col, ec=INK, lw=0.6)
        ax.plot([x - 0.38, x + 0.38], [c['ref_change_median']] * 2, color=RED, lw=1.3)
    ax.axhline(0, color=INK, lw=0.6); ax.axvline(2.75, color=GREY, lw=0.5)
    ax.plot([], [], color=RED, lw=1.3, label='photocells, same trials'); ax.legend(loc='lower left', bbox_to_anchor=(0.0, -0.04), fontsize=8, frameon=False, handlelength=1.4)
    ax.set_xticks(xs); ax.set_xticklabels([a[0] for a in S]); ax.set_xlim(-0.6, 7.1); ax.set_ylim(-52, 4); ax.set_yticks([-40, -20, 0])
    ax.set_ylabel('Change 15 to 20 km/h (ms)', labelpad=2); ax.tick_params(length=2.5, pad=2)
    for sp in ('top', 'right'): ax.spines[sp].set_visible(False)
    ax.text(-0.02, 1.01, '(b)', transform=ax.transAxes, fontsize=8, fontweight='bold', ha='right', va='bottom')
    fig.savefig(os.path.join(OUT, 'fig_benchmark.png'), dpi=500)
    for lab, pos, col, s, e in S:
        c = s['change']; v = c['v15_to_v20']
        print('%-8s %s n %d cov %.0f%% med %+.1f [%+.1f, %+.1f] iqr %.1f [%.1f, %.1f] w20 %.0f%% change p95 %.1f | 15-20 ref %.1f est %.1f sign %.0f%%' % (
            lab, pos, s['n'], s['coverage'], s['median'], s['median_ci'][0], s['median_ci'][1], s['iqr'], s['iqr_ci'][0], s['iqr_ci'][1], s['within20'],
            c['same_runner']['p95'], v['ref_change_median'], v['est_change_median'], v['sign_right_pct']))


def fig5():
    """Fig. 3 of the paper in its earlier form, with the comparisons added. (a) Contact-time error by
    running speed; (b) error of the change in contact time between two trials of one runner at the same
    speed (estimate minus photocells). Series: ankle rule (page, right foot); lower back, Original rule
    (page, both feet); the same rule with the level fixed at 0 g, the level of the published threshold
    methods (threshold_sensitivity.contacts, a Python copy checked against the page; written to
    work/results_lb_fall_T0.json); Lee 2010 as implemented in the page, fore-aft axis found from the recording (work/results_lb_lee.json, page_eval.py lb trunk lee).
    200 Hz, +-16 g, same 135 trials and pairing."""
    sys.path.insert(0, HERE)
    import published_benchmark as pb, change_extended as ce, threshold_sensitivity as ts
    W_ = os.path.join(HERE, 'work'); F = os.path.join(W_, 'frozen')
    traces = json.load(open(ts.CACHE)); t0 = os.path.join(W_, 'results_lb_fall_T0.json')
    json.dump({nm: ts.contacts(tr, 0.0)[0] for nm, tr in traces.items()}, open(t0, 'w'))
    series = [('Ankle', 'sh', os.path.join(F, 'results_sh_leg.json'), '#ffffff'),
              ('Lower back', 'lb', os.path.join(F, 'results_lb_fall.json'), '#c9c9c9'),
              ('Lower back, Lee', 'lb', os.path.join(W_, 'results_lb_lee.json'), '#dfe9f5'),
              ('Lower back, Patoz', 'lb', os.path.join(W_, 'published', '200', 'lb_Patoz_2022_70kg.json'), '#9db7d5'),
              ('Lower back, Benson', 'lb', os.path.join(F, 'results_lb_benson.json'), '#4f79a8')]
    D = []
    for lab, pos, path, col in series:
        s, rows = pb.score_file(pos, path)
        ce.rng = np.random.default_rng(11); M = ce.means(ce.by_trial(rows)); P = ce.same_pairs(M); e = np.array(ce.err(M, P))
        D.append((lab, col, s, rows, e))
        print('%-22s n %d cov %.0f%% med %+.1f iqr %.1f by speed %s | change: %d pairs, median %+.1f, IQR %.1f, p95 abs %.1f' % (
            lab, s['n'], s['coverage'], s['median'], s['iqr'], ' / '.join('%+.0f (%.0f)' % (s['by_speed'][v]['median'], s['by_speed'][v]['iqr']) for v in pb.SPEEDS),
            len(e), np.median(e), np.percentile(e, 75) - np.percentile(e, 25), np.percentile(np.abs(e), 95)))
    H = 4.75
    fig = plt.figure(figsize=(W, H))
    box = dict(whis=(2.5, 97.5), showfliers=False, patch_artist=True, medianprops=dict(color=INK, lw=1.2),
               whiskerprops=dict(color=INK, lw=0.6), capprops=dict(color=INK, lw=0.6))
    ax = fig.add_axes([0.135, 1 - 0.62 / H - 1.95 / H, 0.85, 1.95 / H])
    ylo, yhi = -100, 124; w = 0.15
    ax.axhspan(-20, 20, color='#f0f0f0', lw=0); ax.axhline(0, color=INK, lw=0.6)
    for si, v in enumerate(pb.SPEEDS):
        for ri, (lab, col, s, rows, e) in enumerate(D):
            x = si + (ri - 2) * (w + 0.03); ev = np.array([r['est'] - r['ref'] for r in rows if r['v'] == v])
            ax.boxplot([ev], positions=[x], widths=w, boxprops=dict(fc=col, ec=INK, lw=0.6), **box)
            ax.text(x, yhi - 1, '%d' % len(ev), ha='center', va='top', fontsize=6, color='#333333', rotation=90, zorder=5, bbox=dict(fc='white', ec='none', pad=0.4))
    ax.set_xticks(range(3)); ax.set_xticklabels(['15', '20', '25']); ax.set_xlim(-0.55, 2.55); ax.set_ylim(ylo, yhi)
    ax.set_yticks([-80, -40, -20, 0, 20, 40, 80]); ax.set_xlabel('Running speed (km/h)', labelpad=1); ax.set_ylabel('Contact-time error (ms)', labelpad=2)
    ax.tick_params(length=2.5, pad=2)
    for sp in ('top', 'right'): ax.spines[sp].set_visible(False)
    ax.text(-0.02, 1.02, '(a)', transform=ax.transAxes, fontsize=8, fontweight='bold', ha='right', va='bottom')
    h = [plt.Rectangle((0, 0), 1, 1, fc=c, ec=INK, lw=0.6) for _, c, _, _, _ in D]
    ax.legend(h, [d[0] for d in D], loc='lower left', bbox_to_anchor=(0.0, 1.0), ncol=2, fontsize=8, frameon=False,
              handlelength=1.1, columnspacing=1.0, handletextpad=0.4, labelspacing=0.2)

    ax = fig.add_axes([0.135, 0.46 / H, 0.85, 1.25 / H])
    ax.axhspan(-20, 20, color='#f0f0f0', lw=0); ax.axhline(0, color=INK, lw=0.6)
    for ri, (lab, col, s, rows, e) in enumerate(D):
        ax.boxplot([e], positions=[ri], widths=0.5, boxprops=dict(fc=col, ec=INK, lw=0.6), **box)
        ax.text(ri, 84, '%d' % len(e), ha='center', va='top', fontsize=8, color='#333333')
    ax.set_xticks(range(5)); ax.set_xticklabels(['Ankle', 'Lower\nback', 'Lee', 'Patoz', 'Benson']); ax.set_xlim(-0.6, 4.6); ax.set_ylim(-75, 85)
    ax.set_yticks([-60, -40, -20, 0, 20, 40, 60]); ax.set_ylabel('Error of a change (ms)', labelpad=2); ax.tick_params(length=2.5, pad=2)
    for sp in ('top', 'right'): ax.spines[sp].set_visible(False)
    ax.text(-0.02, 1.02, '(b)', transform=ax.transAxes, fontsize=8, fontweight='bold', ha='right', va='bottom')
    fig.savefig(os.path.join(OUT, 'fig_speed_change.png'), dpi=500)


if __name__ == '__main__':
    os.makedirs(OUT, exist_ok=True)
    if 'bench' in sys.argv:
        fig4(); sys.exit()
    if 'speed' in sys.argv:
        fig5(); sys.exit()
    fig1()
    fig3()
