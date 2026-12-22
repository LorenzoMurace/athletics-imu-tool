function r = vrrotvec(a, b)
% Stand-in for vrrotvec (Simulink 3D Animation, not installed): axis and angle of the rotation that takes a to b.
a = a(:)' / norm(a); b = b(:)' / norm(b);
ax = cross(a, b);
if norm(ax) < 1e-12, ax = [1 0 0]; else, ax = ax / norm(ax); end
r = [ax, acos(max(-1, min(1, dot(a, b))))];
end
