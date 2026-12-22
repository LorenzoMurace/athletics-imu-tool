% Runs the code published with Benson et al. 2019 (read beforehand) on the exported lower-back trials.
% WIN: window size in s (2 as published); 0 = shrink the window to the trial when the trial is shorter.
function benson_original_run(indir, outdir, codedir, WIN)
addpath(codedir);
f = dir(fullfile(indir, '*.csv'));
for i = 1:numel(f)
    d = readmatrix(fullfile(indir, f(i).name));
    w = WIN; dur = (d(end,1) - d(1,1)) / 1000;
    if WIN == 0, w = min(2, dur - 0.05); end
    IC = []; TO = [];
    try
        [~, ~, ~, IC, TO, ~] = getevents('back', d, 200, w, 0.02, false, false);
    catch err
        fprintf('%s: %s\n', f(i).name, err.message);
    end
    fid = fopen(fullfile(outdir, sprintf('%s_w%d.txt', f(i).name(1:end-4), round(WIN*10))), 'w');
    fprintf(fid, 'IC %s\nTO %s\n', num2str(IC(:)'), num2str(TO(:)'));
    fclose(fid);
end
end
