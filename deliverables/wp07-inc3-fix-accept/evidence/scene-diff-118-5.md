# 123 场景数值快照对比（干净 fa8d487 vs 当前提交）

- 基线：`fa8d487`（Node v22.23.4）
- 当前：`HEAD`（Node v22.23.4）
- 场景数：123（基线 dump 123 / 当前 dump 123）
- 逐点一致：**118**
- 有数值差异：**5**

判据：轨迹、关键帧、图表、诊断、maxValues、warnings/errors 条数的数值投影，
对 `JSON.stringify` 文本取 sha256（无舍入、无 `Math.pow`）。文案/标签变化不计入。

## 有差异的场景

| 场景 | 模型 | 最大相对偏差 | 主要差异路径 |
| --- | --- | --- | --- |
| `force-composition` | `force-composition` | 9.10e+1 | `trajectories[0][2].velocity.x` (9.10e+1)<br>`trajectories[0][1].velocity.x` (9.05e+1)<br>`trajectories[0][0].velocity.x` (9.00e+1) |
| `sound-waveform` | `sound-waveform` | 结构差异 | `diagnostics.maxValues.sampleCount` (结构差异)<br>`diagnostics.maxValues.sampleIntervalMs` (结构差异)<br>`diagnostics.maxValues.sampleRateHz` (结构差异) |
| `circuit` | `circuit` | 结构差异 | `charts.vx_t.points[50]` (结构差异)<br>`diagnostics.maxValues.bulbColdResistance` (结构差异)<br>`diagnostics.maxValues.bulbWorkingI` (结构差异) |
| `photoresistor` | `photoresistor` | 3.00e+0 | `trajectories[0][0].velocity.x` (3.00e+0)<br>`trajectories[0][1].velocity.x` (3.00e+0)<br>`trajectories[0][2].velocity.x` (3.00e+0) |
| `bulb-vi` | `circuit` | 结构差异 | `charts.vx_t.points[50]` (结构差异)<br>`diagnostics.maxValues.bulbColdResistance` (结构差异)<br>`diagnostics.maxValues.bulbWorkingI` (结构差异) |

<details><summary>逐点一致的场景（118 个）</summary>

`ac-current`、`adiabatic-compression`、`air-track`、`alpha-scattering`、`ampere-force`、`ball-xt`、`black-body`、`bohr`、`bohr-orbit`、`brownian-motion`、`capacitor-charge`、`capillary`、`cavendish`、`center-of-gravity`、`centrifugal`、`circular-motion`、`collision`、`cosmic-ray`、`coulomb-force-explore`、`current-balance`、`current-magnetic`、`curve-condition`、`curve-velocity-direction`、`decay-statistics`、`diffraction-grating`、`diffusion`、`doppler-effect`、`double-pendulum-sync`、`eddy-current`、`efield-lines`、`electric-field`、`electron-diffraction`、`electroscope`、`electrostatic-induction`、`electrostatic-shielding`、`em-combined`、`em-damping`、`em-induction`、`em-spectrum`、`em-wave-communication`、`em-wave-hertz`、`energy-conservation`、`energy-transformation`、`faraday-cup`、`fission-chain`、`forced-vibration-freq`、`free-fall`、`galileo-incline`、`gas-law`、`geiger-counter`、`hall-effect`、`heat-direction`、`heat-transfer`、`hologram`、`hooke-law`、`inclined-plane`、`inertia`、`interference`、`joule-electrical`、`joule-mechanical`、`lc-oscillator`、`light-control-switch`、`liquid-crystal`、`liquid-mixing`、`load-voltage`、`magnetic-field`、`magnetic-force`、`mechanical-wave`、`melting-curve`、`micro-deformation`、`micrometer-tool`、`molecular-force`、`momentum`、`moon-earth-test`、`motion-composition`、`multimeter-tool`、`mutual-inductance`、`neutron-discovery`、`newton-first-law`、`newton-second-law`、`newton-third-law`、`newton-tube`、`oil-film`、`orbital`、`overweight`、`parallel-plate-capacitor`、`perpetuum-mobile`、`photoelectric`、`polarization-malus`、`projectile`、`projectile-collision`、`radiation-deflection`、`radioactive`、`reaction-time`、`reed-switch`、`refraction`、`resistance-law`、`resonance-curve`、`security-alarm`、`self-inductance`、`simple-pendulum`、`single-slit`、`sliding-friction`、`sound-interference`、`spring`、`strain-gauge`、`surface-tension`、`thermistor`、`thin-film`、`ticker-timer`、`total-internal-reflection`、`transmission-belt`、`uniform-accelerated`、`vernier-caliper-tool`、`vertical-circle`、`water-diffraction`、`wetting`、`work-energy`

</details>

