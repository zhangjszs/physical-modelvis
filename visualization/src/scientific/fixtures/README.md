# Synthetic pendulum fixture

Original synthetic data for #267, distributed under the repository license. This is not sensor data, a numerical solver export, or a fit to measured motion.

For a 1 m pendulum use the small-angle model `θ(t)=0.15 cos(ωt)`, `ω=sqrt(9.80665/1.0)` and `θ̇(t)=-0.15 ω sin(ωt)`. Spatial samples are `x=sin(θ)`, `y=-cos(θ)`; derivatives are `vx=cos(θ)θ̇` and `vy=sin(θ)θ̇`. The origin is the pivot; positive x is right and positive y is up. Columns name their SI units. Compute one row for each time in the CSV and round to nine fractional digits.

The sample timing is deliberately nonuniform. The 0.90–1.50 s gap represents no recorded observations, not rest. UI queries may interpolate only between neighboring rows no more than 0.20 s apart. An exact sample at either edge is valid.
