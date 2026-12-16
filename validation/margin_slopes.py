"""What the 0.5 g margin of the lower-back rule means on the signal: the slope of the traces at the
two crossings, the duration of the flanks, and the excursions of af inside the flight phase.
Reads the cached traces of threshold_sensitivity.py and the page's contacts.

    python3 validation/threshold_sensitivity.py     # once, to fill the cache
    python3 validation/margin_slopes.py
"""
import json, os
import numpy as np
HERE = os.path.dirname(os.path.abspath(__file__))
W = os.path.join(HERE, 'work')


def main():
    tr = json.load(open(os.path.join(W, 'traces_lb.json'))); R = json.load(open(os.path.join(W, 'results_lb_fall.json')))
    s_td, s_to, exc, rise, fall, Ts = [], [], [], [], [], []
    for nm, t in tr.items():
        fs, t0 = t['fs'], t['t0']
        av = np.array([np.nan if v is None else v for v in t['av']], float); af = np.array([np.nan if v is None else v for v in t['af']], float)
        pk = [i for i in range(1, len(af) - 1) if af[i] > 1.5 and af[i] >= af[i - 1] and af[i] > af[i + 1]]
        if len(pk) < 2:
            continue
        seg = np.sort(af[pk[0]:pk[-1] + 1]); floor = seg[int(len(seg) * 0.2)]; T = min(0.8, max(0.2, floor + 0.5)); Ts.append(T - floor)
        c = R[nm]
        for i, (td, to) in enumerate(c):
            if td is None or to is None:
                continue
            k = int(round((td - t0) * fs)); best = None
            for q in range(max(1, k - 4), min(len(av) - 1, k + 5)):          # the rising pair of av straddling T nearest to td
                if av[q - 1] < T <= av[q] and (best is None or abs(q - k) < abs(best - k)):
                    best = q
            if best is not None:
                q = best; s_td.append(av[q] - av[q - 1]); j = q - 1
                while j > 0 and (q - 1 - j) / fs < 0.06 and av[j - 1] < av[j]:
                    j -= 1
                rise.append(((T - av[q - 1]) / (av[q] - av[q - 1]) + (q - 1 - j)) / fs * 1000)
            k2 = int(round((to - t0) * fs)); best = None
            for q in range(max(1, k2 - 4), min(len(af) - 1, k2 + 5)):        # the falling pair of af straddling T nearest to to
                if af[q - 1] >= T > af[q] and (best is None or abs(q - k2) < abs(best - k2)):
                    best = q
            if best is not None:
                q = best; s_to.append(af[q - 1] - af[q]); j = q
                while j < len(af) - 1 and (j - q) / fs < 0.1 and af[j + 1] < af[j] and af[j] > floor:
                    j += 1
                fall.append((j - q) / fs * 1000)
            if i + 1 < len(c) and c[i + 1][0] is not None:                   # inside the flight, clear of both flanks
                a = int(round((to - t0) * fs)) + int(0.015 * fs); b = int(round((c[i + 1][0] - t0) * fs)) - int(0.03 * fs)
                if b > a:
                    exc.append(np.nanmax(af[a:b]) - floor)
    q = lambda x: '%.2f [%.2f, %.2f]' % (np.median(x), np.percentile(x, 10), np.percentile(x, 90))
    print('margin T - floor used, g (135 trials):', q(Ts))
    print('touchdown: rise of av across the crossing pair, g per sample (5 ms):', q(s_td), 'n', len(s_td))
    print('touchdown: ms from the start of the rise to the crossing of T:', q(rise))
    print('toe-off: fall of af across the crossing pair, g per sample:', q(s_to), 'n', len(s_to))
    print('toe-off: ms from the crossing of T down to the floor:', q(fall))
    e = np.array(exc)
    print('flight (15 ms after toe-off to 30 ms before touchdown): max of af above the floor, g:', q(e),
          '| above 0.5 g: %.0f%%, 0.3 g: %.0f%%, 0.2 g: %.0f%%' % tuple(100 * np.mean(e > v) for v in (0.5, 0.3, 0.2)))


if __name__ == '__main__':
    main()
