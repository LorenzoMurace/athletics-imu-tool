% Published lower-back algorithms on the real recordings exported by published_real.py
% (acc = [VT up, ML left, AP backwards] m/s2, gyr in the same frame rad/s, running part only).
% bensondir: folder of the code published with Benson et al. 2019 ('' to skip).
function published_real_run(infile, outfile, bensondir)
here = fileparts(mfilename('fullpath'));
addpath(fullfile(here, 'Running_IMU', 'Algorithms'));
addpath(fullfile(here, 'work', 'published', 'patched'));
addpath(fullfile(here, 'published_helpers'));
D = load(infile); n = numel(D.ids); A = struct();
function add(name, f)
    T = cell(1, n);
    for ii = 1:n
        r = struct('IC', [], 'TO', [], 'err', '');
        try
            [ic, to] = f(ii); r.IC = ic(:)'; r.TO = to(:)';
        catch e
            r.err = e.message;
        end
        T{ii} = r;
    end
    A.(name) = struct('trials', {T}); fprintf('%s done\n', name);
end
acc = @(i) D.acc{i}; gyr = @(i) D.gyr{i}; fs = @(i) D.fs(i);
add('Lee_2010_scaled', @(i) Lee_2010_scaled(acc(i), fs(i)));
add('Patoz_2022_70kg', @(i) Patoz_2022(acc(i), fs(i), 70));
addpath(fullfile(here, 'published_helpers', 'ahrs_identity'));
add('Donahue_sacrum_2022_noRotation', @(i) Donahue_sacrum_2022(acc(i), gyr(i), zeros(size(acc(i))), fs(i)));
rmpath(fullfile(here, 'published_helpers', 'ahrs_identity'));
addpath(fullfile(here, 'published_helpers', 'ahrs_subst'));
add('Donahue_sacrum_2022_substAHRS', @(i) Donahue_sacrum_2022(acc(i), gyr(i), zeros(size(acc(i))), fs(i)));
rmpath(fullfile(here, 'published_helpers', 'ahrs_subst'));
if nargin > 2 && ~isempty(bensondir)
    addpath(bensondir);
    add('Benson_2019_original', @(i) benson(D.ben{i}));
end
fid = fopen(outfile, 'w'); fprintf(fid, '%s', jsonencode(struct('ids', {D.ids(:)'}, 'alg', A))); fclose(fid);
end

function [IC, TO2] = benson(d)
% events at 200 Hz (the code resamples); each IC gets the first TO before the next IC, as benson_original.py reads them
[~, ~, ~, IC, TO, ~] = getevents('back', d, 200, 2, 0.02, false, false);
IC = IC(:)'; TO = TO(:)'; TO2 = nan(size(IC));
for k = 1:numel(IC)
    if k < numel(IC), c = TO(TO > IC(k) & TO < IC(k+1)); else, c = TO(TO > IC(k)); end
    if ~isempty(c) && (c(1) - IC(k)) / 200 >= 0.05 && (c(1) - IC(k)) / 200 <= 0.6, TO2(k) = c(1); end
end
end
