function fuse = ahrsfilter(varargin)
% DIAGNOSTIC stand-in for ahrsfilter: identity orientation, so that Donahue_sacrum_2022 reads the
% third sensor axis itself (lower back: fore-aft, positive backwards).
fuse = @(acc, gyr, mag) run(acc);
end
function [R, av] = run(acc)
R = repmat(eye(3), 1, 1, size(acc, 1)); av = zeros(size(acc));
end
