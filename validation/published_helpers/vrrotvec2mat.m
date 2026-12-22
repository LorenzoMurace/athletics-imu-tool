function R = vrrotvec2mat(r)
% Stand-in for vrrotvec2mat (Simulink 3D Animation, not installed): rotation matrix of an axis-angle vector.
u = r(1:3) / norm(r(1:3)); c = cos(r(4)); s = sin(r(4));
K = [0 -u(3) u(2); u(3) 0 -u(1); -u(2) u(1) 0];
R = c * eye(3) + s * K + (1 - c) * (u' * u);
end
