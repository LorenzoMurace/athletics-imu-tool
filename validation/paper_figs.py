"""Figures for the write-up of the validation (the paper itself is kept outside the repository).

    python3 build.py --debug --out build/viewer-test.html
    python3 validation/paper_stats.py
    python3 validation/paper_figs.py [trial]        # default trial: lb_v20_3.txt

Fig. 1: the free-fall rule on one degraded lower-back trial. The traces, the threshold and the
events are read from the page itself (window.__viewer.trace(), debug build only).
Fig. 2: contact-time error by rule and speed, from work/paper_stats.json.
Writes paper/fig1.png and paper/fig2.png.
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
TRIAL = sys.argv[1] if len(sys.argv) > 1 else 'lb_v20_3.txt'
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
    sel = C[max(0, mid - 1):mid + 2]                      # three consecutive contacts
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
              ('4', 'Threshold $T$: 20th\npercentile of $a_f$ + 0.5 g'),
              ('5', 'Toe-off: $a_f$ falls below\n$T$, timed on $a_v$'),
              ('6', 'Initial contact: rise of $a_v$\nthrough $T$')]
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
    ax.axhline(1.5, color=GREY, lw=0.6, ls=(0, (1, 2)))
    ymax = float(np.nanmax(av[m])) * 1.06
    for c in sel:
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
    ax.text(z(x1) + 8, 1.5, '1.5 g', color='#555555', ha='left', va='center', fontsize=FS, clip_on=False)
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
    print('fig1: %s, T %.3f g, contacts shown (ms): %s' % (TRIAL, T, [round((c['to'] - c['td']) * 1000) for c in sel]))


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


if __name__ == '__main__':
    os.makedirs(OUT, exist_ok=True)
    fig1()
    fig2()
