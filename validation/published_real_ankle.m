% Anecdotal: the shank algorithms on the few real ankle recordings (axes guessed, both signs of the medio-lateral axis).
function published_real_ankle(infile, outfile)
here = fileparts(mfilename('fullpath'));
addpath(fullfile(here, 'Running_IMU', 'Algorithms')); addpath(fullfile(here, 'work', 'published', 'patched'));
D = load(infile); R = struct();
for i = 1:numel(D.ids)
    for s = [1 -1]
        acc = D.acc{i} .* [1 s s]; gyr = D.gyr{i} .* [1 s s]; fs = D.fs(i);      % [VT, AP, ML]; s = -1 turns the frame about the vertical
        for a = {'Schmidt_2016_fixed', 'Yang_2022'}
            r = struct('IC', [], 'TO', [], 'err', '');
            try
                MS = midswing(gyr(:,3), fs);
                if strcmp(a{1}, 'Yang_2022'), [ic, to] = Yang_2022(acc, gyr, fs, MS); else, [ic, to] = Schmidt_2016_fixed(acc, gyr*180/pi, fs, MS); end
                r.IC = ic(:)'; r.TO = to(:)';
            catch e, r.err = e.message; end
            R.(sprintf('%s__%s__%s', D.ids{i}, a{1}, char('p' + (s < 0) * ('m' - 'p')))) = r;
        end
    end
end
fid = fopen(outfile, 'w'); fprintf(fid, '%s', jsonencode(R)); fclose(fid);
end
function MS = midswing(gyr_ml, fs)
[r, ~] = xcorr(gyr_ml, 'normalized'); [~, locs] = findpeaks(r, 'MinPeakHeight', 0);
strFr = 1 / mean(diff(locs / fs)); [b, a] = butter(2, 0.6 * strFr / (fs / 2), 'low');
[~, MS] = findpeaks(filtfilt(b, a, gyr_ml), 'MinPeakHeight', 0, 'MinPeakDistance', round(30 * fs / 800));
end
