% check_left_foot.m  -  shows that the left-foot OptoJump lists in data_OJ.mat
% (Lubrano et al. 2026, github.com/MyriamLubrano/Running_IMU) are not per trial.
%
% Two checks per speed:
%   1. stance_L / stride_L are bit-identical over blocks of consecutive trials,
%      while stance_R / stride_R differ in every trial;
%   2. the right and left stance counts differ by more than one in some trials,
%      which one pass over the walkway with alternating feet cannot give.
% Then a figure: mean stance per trial, right vs left; the left foot is flat in steps.
%
% Usage: set DATA to the folder holding data_OJ.mat and run.

DATA = fullfile('Running_IMU', 'Data');
S = load(fullfile(DATA, 'data_OJ.mat'));
OJ = S.data_OJ;
speeds = {'v15', 'v20', 'v25'};

figure('Name', 'Left-foot reference per trial');
for s = 1:numel(speeds)
    v = speeds{s};
    T = OJ.(v);                 % one element per trial: a 1 x n cell of structs (or a struct array)
    if iscell(T), T = [T{:}]; end
    n = numel(T);
    nR = zeros(1, n); nL = zeros(1, n); mR = nan(1, n); mL = nan(1, n);
    sameL = false(1, n); sameR = false(1, n);
    for k = 1:n
        stR = T(k).stance_R(:); stL = T(k).stance_L(:);
        nR(k) = numel(stR); nL(k) = numel(stL);
        if ~isempty(stR), mR(k) = mean(stR); end
        if ~isempty(stL), mL(k) = mean(stL); end
        if k > 1
            sameL(k) = isequal(T(k).stance_L, T(k-1).stance_L) && isequal(T(k).stride_L, T(k-1).stride_L);
            sameR(k) = isequal(T(k).stance_R, T(k-1).stance_R) && isequal(T(k).stride_R, T(k-1).stride_R);
        end
    end
    % distinct lists (stance + stride together), as text keys
    keyL = cell(1, n); keyR = cell(1, n);
    for k = 1:n
        keyL{k} = mat2str([T(k).stance_L(:); -1; T(k).stride_L(:)], 6);
        keyR{k} = mat2str([T(k).stance_R(:); -1; T(k).stride_R(:)], 6);
    end
    % blocks of identical left lists
    blocks = '';
    k = 1;
    while k <= n
        j = k;
        while j < n && sameL(j+1), j = j + 1; end
        if j > k, blocks = [blocks sprintf(' %d-%d', k, j)]; end
        k = j + 1;
    end
    bad = find(abs(nR - nL) > 1);
    fprintf('%s: %d trials | distinct right lists %d, distinct left lists %d\n', v, n, numel(unique(keyR)), numel(unique(keyL)));
    fprintf('     left list identical to the previous trial in %d trials (right: %d); blocks:%s\n', nnz(sameL), nnz(sameR), blocks);
    fprintf('     |nR - nL| > 1 in %d trials:', numel(bad));
    for k = bad, fprintf(' [%d: R%d L%d]', k, nR(k), nL(k)); end
    fprintf('\n');

    subplot(3, 1, s);
    plot(1:n, 1000*mR, 'o-', 1:n, 1000*mL, 's-');
    hold on; plot(find(sameL), 1000*mL(sameL), 'rs', 'MarkerFaceColor', 'r'); hold off
    ylabel('mean stance (ms)'); title(sprintf('%s km/h', v(2:end)));
    legend('right', 'left', 'left = previous trial', 'Location', 'best');
    if s == 3, xlabel('trial'); end
end
