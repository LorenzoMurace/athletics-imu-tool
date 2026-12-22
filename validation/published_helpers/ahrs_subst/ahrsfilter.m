function fuse = ahrsfilter(varargin)
% SUBSTITUTE for ahrsfilter (Navigation / Sensor Fusion toolbox, not installed). Not the toolbox filter.
% Returns fuse(acc,gyr,mag) -> R (3x3xN) with R(:,:,i)' * acc_body in a frame whose third axis is the
% direction the accelerometer reads at rest (MATLAB's NED convention: +9.81 on "down" when still).
% Orientation: gyroscope integration, pulled toward the accelerometer direction with a 2 s time
% constant, started from the mean accelerometer direction of the recording. Heading is arbitrary and
% the magnetometer is not used (Donahue_sacrum_2022 uses the third component only).
fs = 100;
for i = 1:2:numel(varargin), if strcmpi(varargin{i}, 'SampleRate'), fs = varargin{i+1}; end, end
fuse = @(acc, gyr, mag) run(acc, gyr, fs);
end
function [R, av] = run(acc, gyr, fs)
av = zeros(size(gyr));
n = size(acc, 1); dt = 1 / fs; tau = 2.0;
d = mean(acc, 1)'; d = d / norm(d);
x = cross([0; 1; 0], d); if norm(x) < 1e-6, x = cross([1; 0; 0], d); end
x = x / norm(x); y = cross(d, x);
Rbn = [x'; y'; d'];                     % body -> nav
R = zeros(3, 3, n);
for i = 1:n
    w = gyr(i, :)' * dt; th = norm(w);
    if th > 0
        k = w / th; K = [0 -k(3) k(2); k(3) 0 -k(1); -k(2) k(1) 0];
        Rbn = Rbn * (eye(3) + sin(th) * K + (1 - cos(th)) * (K * K));
    end
    a = acc(i, :)'; na = norm(a);
    if na > 0
        dn = Rbn * (a / na);            % measured "down" in nav; should be [0 0 1]
        e = cross(dn, [0; 0; 1]) * (dt / tau);
        th = norm(e);
        if th > 0
            k = e / th; K = [0 -k(3) k(2); k(3) 0 -k(1); -k(2) k(1) 0];
            Rbn = (eye(3) + sin(th) * K + (1 - cos(th)) * (K * K)) * Rbn;
        end
    end
    R(:, :, i) = Rbn';
end
end
