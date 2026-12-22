% Runs the published algorithms of Running_IMU/Algorithms on the arrays written by
% published_benchmark.py export. Sensor axes are passed as recorded: [x y z] is [VT AP ML] for the
% lateral and medial tibia and [VT ML AP] for the lower back, the order each function documents;
% [AP ML VT] for the foot dorsum. Mid-swing as in Main_IMU_running.m, its 30 samples scaled by fs/800.
function published_run(infile, outfile)
here = fileparts(mfilename('fullpath'));
addpath(fullfile(here, 'Running_IMU', 'Algorithms'));
addpath(fullfile(here, 'work', 'published', 'patched'));
addpath(fullfile(here, 'published_helpers'));
D = load(infile); fs = D.fs; n = numel(D.names);
A = struct();
function add(name, pos, note, f)
    T = cell(1, n);
    for ii = 1:n
        r = struct('IC', [], 'TO', [], 'err', '');
        try
            [ic, to] = f(ii);
            r.IC = ic(:)'; r.TO = to(:)';
        catch e
            r.err = e.message;
        end
        T{ii} = r;
    end
    A.(name) = struct('pos', pos, 'note', note, 'trials', {T});
    fprintf('%s done\n', name);
end
lb  = @(i) D.lower_back_acc{i};      lbg = @(i) D.lower_back_gyr{i};   lbm = @(i) D.lower_back_mag{i};
sh  = @(i) D.lateral_tibia_acc{i};   shg = @(i) D.lateral_tibia_gyr{i};
mt  = @(i) D.medial_tibia_acc{i};    ft  = @(i) D.right_dorsum_acc{i}; ftg = @(i) D.right_dorsum_gyr{i};
flip3 = @(x) [x(:,1), x(:,2), -x(:,3)];
swap23 = @(x) [x(:,1), x(:,3), x(:,2)];
msS = @(i) midswing(pick(shg(i), 3), fs);      % shank: medio-lateral = z
msF = @(i) midswing(pick(ftg(i), 2), fs);      % foot dorsum: medio-lateral = y (as in Main_IMU_running.m)

% ---- lower back
add('Lee_2010', 'lb', 'unchanged', @(i) Lee_2010(lb(i), fs));
add('Lee_2010_scaled', 'lb', 'MinPeakDistance 150 samples scaled by fs/800', @(i) Lee_2010_scaled(lb(i), fs));
add('Lee_2010_APreversed', 'lb', 'diagnostic: fore-aft axis reversed', @(i) Lee_2010_scaled(flip3(lb(i)), fs));
for m = [55 70 85]
    add(sprintf('Patoz_2022_%dkg', m), 'lb', 'unchanged; vrrotvec stand-in', @(i) Patoz_2022(lb(i), fs, m));
end
add('Patoz_2022_70kg_APreversed', 'lb', 'diagnostic: fore-aft axis reversed', @(i) Patoz_2022(flip3(lb(i)), fs, 70));
add('Patoz_2022_70kg_MLAPswapped', 'lb', 'diagnostic: medio-lateral and fore-aft axes exchanged', @(i) Patoz_2022(swap23(lb(i)), fs, 70));
add('Donahue_sacrum_2022', 'lb', 'unchanged (needs ahrsfilter)', @(i) Donahue_sacrum_2022(lb(i), lbg(i), lbm(i), fs));
addpath(fullfile(here, 'published_helpers', 'ahrs_subst'));
add('Donahue_sacrum_2022_substAHRS', 'lb', 'orientation filter replaced by a stand-in', @(i) Donahue_sacrum_2022(lb(i), lbg(i), lbm(i), fs));
rmpath(fullfile(here, 'published_helpers', 'ahrs_subst'));
addpath(fullfile(here, 'published_helpers', 'ahrs_identity'));
add('Donahue_sacrum_2022_noRotation', 'lb', 'diagnostic: orientation step replaced by the identity (third sensor axis = fore-aft, positive backwards)', @(i) Donahue_sacrum_2022(lb(i), lbg(i), lbm(i), fs));
rmpath(fullfile(here, 'published_helpers', 'ahrs_identity'));

% ---- shank (lateral tibia unless said)
add('Schmidt_2016', 'sh', 'unchanged, with gyroscope', @(i) Schmidt_2016(sh(i), shg(i), fs, msS(i)));
add('Schmidt_2016_nogyr', 'sh', 'unchanged, gyroscope empty', @(i) Schmidt_2016(sh(i), [], fs, msS(i)));
add('Schmidt_2016_fixed', 'sh', 'patched copy, with gyroscope', @(i) Schmidt_2016_fixed(sh(i), shg(i), fs, msS(i)));
add('Schmidt_2016_fixed_nogyr', 'sh', 'patched copy, gyroscope empty', @(i) Schmidt_2016_fixed(sh(i), [], fs, msS(i)));
add('Schmidt_2016_fixed_tolscaled', 'sh', 'patched copy, slope tolerance scaled', @(i) Schmidt_2016_fixed_tolscaled(sh(i), shg(i), fs, msS(i)));
add('Schmidt_2016_fixed_nogyr_footMS', 'sh', 'diagnostic: mid-swing from the foot sensor', @(i) Schmidt_2016_fixed(sh(i), [], fs, msF(i)));
mtc = @(i) D.medial_tibia_acc{i} .* [1 -1 -1];  mtgc = @(i) D.medial_tibia_gyr{i} .* [1 -1 -1];   % medial tibia in the lateral-tibia convention
msM = @(i) midswing(pick(mtgc(i), 3), fs);
flip1 = @(x) [-x(:,1), x(:,2), x(:,3)];
add('Schmidt_2016_fixed_VTreversed', 'sh', 'diagnostic: vertical axis reversed', @(i) Schmidt_2016_fixed(flip1(sh(i)), shg(i), fs, msS(i)));
add('Schmidt_2016_fixed_medial', 'sh', 'diagnostic: medial tibia sensor', @(i) Schmidt_2016_fixed(mtc(i), mtgc(i), fs, msM(i)));
add('Schmidt_2016_fixed_nogyr_medial', 'sh', 'diagnostic: medial tibia sensor, gyroscope empty', @(i) Schmidt_2016_fixed(mtc(i), [], fs, msM(i)));
add('Yang_2022_medial', 'sh', 'diagnostic: medial tibia sensor', @(i) Yang_2022(mtc(i), mtgc(i), fs, msM(i)));
add('Yang_2022_MLreversed', 'sh', 'diagnostic: medio-lateral angular velocity reversed for the toe-off', @(i) Yang_2022(sh(i), -shg(i), fs, msS(i)));
add('Mo_2018_VTreversed', 'sh', 'diagnostic: tibia vertical axis reversed', @(i) Mo_2018(ft(i), -mt(i), msF(i)));
add('Schmidt_2016_fixed_degs', 'sh', 'patched copy, angular velocity in deg/s (the setting that reproduces the paper)', @(i) Schmidt_2016_fixed(sh(i), shg(i)*180/pi, fs, msS(i)));
add('Schmidt_2016_fixed_tolscaled_degs', 'sh', 'patched copy, deg/s, slope tolerance scaled', @(i) Schmidt_2016_fixed_tolscaled(sh(i), shg(i)*180/pi, fs, msS(i)));
add('Yang_2022', 'sh', 'unchanged', @(i) Yang_2022(sh(i), shg(i), fs, msS(i)));
add('Yang_2022_footMS', 'sh', 'diagnostic: mid-swing from the foot sensor', @(i) Yang_2022(sh(i), shg(i), fs, msF(i)));
add('Mo_2018', 'sh', 'unchanged; foot dorsum + medial tibia, mid-swing from the foot', @(i) Mo_2018(ft(i), mt(i), msF(i)));
add('Mo_2018_lateral', 'sh', 'foot dorsum + lateral tibia', @(i) Mo_2018(ft(i), sh(i), msF(i)));
add('Aubol_2020', 'sh', 'unchanged, medial tibia; IC only', @(i) iconly(@() Aubol_2020(mt(i), fs)));
add('Aubol_2020_fixed', 'sh', 'patched copy, medial tibia; IC only', @(i) iconly(@() Aubol_2020_fixed(mt(i), fs)));
add('Aubol_2020_fixed_lateral', 'sh', 'patched copy, lateral tibia; IC only', @(i) iconly(@() Aubol_2020_fixed(sh(i), fs)));

% mid-swing instants themselves, for checking
MSs = cell(1, n); for i = 1:n, try, MSs{i} = msS(i)'; catch, MSs{i} = []; end, end
fid = fopen(outfile, 'w');
fprintf(fid, '%s', jsonencode(struct('names', {D.names(:)'}, 'fs', fs, 'alg', A, 'midswing_shank', {MSs})));
fclose(fid);
end

function c = pick(x, j), c = x(:, j); end
function [ic, to] = iconly(f), ic = f(); to = nan(size(ic)); end

function MS = midswing(gyr_ml, fs)
% Main_IMU_running.m, with MinPeakDistance 30 (samples at 800 Hz) scaled to the sampling rate
[r, ~] = xcorr(gyr_ml, 'normalized');
[~, locs] = findpeaks(r, 'MinPeakHeight', 0);
t = mean(diff(locs / fs));
strFr = 1 / t;
cutoff = 0.6 * strFr;
Wn = cutoff / (fs / 2);
[b, a] = butter(2, Wn, 'low');
gyr_filt = filtfilt(b, a, gyr_ml);
[~, MS] = findpeaks(gyr_filt, 'MinPeakHeight', 0, 'MinPeakDistance', round(30 * fs / 800));
end
