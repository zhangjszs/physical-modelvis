# WP08 vs WP01 基线对比

- WP01 基线: `fa8d4877bb74bef47929b270c1d86cb1497c93f2`，问题 **80** 项（自动 51 / 人工视觉 29），矩阵 2460 行，截图 3690 张
- WP08 复测: `fa8d4877bb74bef47929b270c1d86cb1497c93f2` + WP07 累积补丁，问题 **10** 项（自动 10），矩阵 2460 行，截图 3559 张

## 问题项对比

| 结果 | 数量 |
| --- | --- |
| 已修复（基线有 / 本轮无） | 80 |
| 仍存在（两轮都有） | 0 |
| 新引入（本轮有 / 基线无） | 10 |

### 已修复（80）

| 场景 | 类别 | 基线严重度 | 来源 |
| --- | --- | --- | --- |
| `cavendish` | 参数与配置不一致 | major | automated |
| `cavendish` | 参数滑块与数值不一致/无法调节 | major | visual-review |
| `circular-motion` | 模型过小/画面空白过大 | major | visual-review |
| `collision` | 浅色主题下器材标注不可读 | major | visual-review |
| `orbital` | 标注过小/主体过细 | major | visual-review |
| `bulb-vi` | 图表纵轴量程错误/曲线被压扁 | major | visual-review |
| `air-track` | 文字重叠 | major | visual-review |
| `force-composition` | 参数与画面不一致/公式数值错误 | major | visual-review |
| `spring` | 文字被器材遮挡 | major | visual-review |
| `uniform-accelerated` | 文字重叠/被器材遮挡 | major | visual-review |
| `*` | 移动端 2D 板书整体缩放导致文字不可读 | major | visual-review |
| `*` | 3D 器材取景过小（系统性） | major | visual-review |
| `light-control-switch` | 图表阈值线与曲线不一致 | major | visual-review |
| `photoresistor` | 图表坐标轴错误（对数轴失效） | major | visual-review |
| `thermistor` | 图表坐标轴错误（对数轴失效） | major | visual-review |
| `sound-waveform` | 板书核心内容缺失/波形退化为直线 | major | visual-review |
| `ampere-force` | 单步无效 | minor | automated |
| `bulb-vi` | 单步无效 | minor | automated |
| `capacitor-charge` | 单步无效 | minor | automated |
| `circuit` | 单步无效 | minor | automated |
| `current-magnetic` | 单步无效 | minor | automated |
| `efield-lines` | 单步无效 | minor | automated |
| `electrostatic-shielding` | 单步无效 | minor | automated |
| `em-combined` | 单步无效 | minor | automated |
| `em-wave-hertz` | 单步无效 | minor | automated |
| `faraday-cup` | 单步无效 | minor | automated |
| `magnetic-field` | 单步无效 | minor | automated |
| `parallel-plate-capacitor` | 单步无效 | minor | automated |
| `resistance-law` | 单步无效 | minor | automated |
| `center-of-gravity` | 单步无效 | minor | automated |
| `force-composition` | 板书横向溢出/内容被裁 | minor | visual-review |
| `micro-deformation` | 单步无效 | minor | automated |
| `micrometer-tool` | 单步无效 | minor | automated |
| `micrometer-tool` | 模型过小/画面空白过大 | minor | visual-review |
| `multimeter-tool` | 单步无效 | minor | automated |
| `vernier-caliper-tool` | 单步无效 | minor | automated |
| `ac-current` | 单步无效 | minor | automated |
| `em-damping` | 模型过小/画面空白过大 | minor | visual-review |
| `em-induction` | 单步无效 | minor | automated |
| `em-induction` | 模型过小/画面空白过大 | minor | visual-review |
| `em-wave-communication` | 单步无效 | minor | automated |
| `hall-effect` | 单步无效 | minor | automated |
| `lc-oscillator` | 单步无效 | minor | automated |
| `light-control-switch` | 单步无效 | minor | automated |
| `magnetic-force` | 单步无效 | minor | automated |
| `mutual-inductance` | 单步无效 | minor | automated |
| `mutual-inductance` | 模型过小/画面空白过大 | minor | visual-review |
| `photoresistor` | 模型过小/画面空白过大 | minor | visual-review |
| `reed-switch` | 模型过小/画面空白过大 | minor | visual-review |
| `security-alarm` | 单步无效 | minor | automated |
| `self-inductance` | 模型过小/画面空白过大 | minor | visual-review |
| `strain-gauge` | 单步无效 | minor | automated |
| `thermistor` | 单步无效 | minor | automated |
| `thermistor` | 模型过小/画面空白过大 | minor | visual-review |
| `adiabatic-compression` | 单步无效 | minor | automated |
| `bohr` | 单步无效 | minor | automated |
| `capillary` | 单步无效 | minor | automated |
| `diffusion` | 单步无效 | minor | automated |
| `energy-transformation` | 单步无效 | minor | automated |
| `gas-law` | 单步无效 | minor | automated |
| `geiger-counter` | 单步无效 | minor | automated |
| `geiger-counter` | 模型过小/画面空白过大 | minor | visual-review |
| `joule-electrical` | 单步无效 | minor | automated |
| `joule-mechanical` | 单步无效 | minor | automated |
| `liquid-crystal` | 单步无效 | minor | automated |
| `liquid-mixing` | 单步无效 | minor | automated |
| `liquid-mixing` | 模型过小/画面空白过大 | minor | visual-review |
| `molecular-force` | 单步无效 | minor | automated |
| `perpetuum-mobile` | 单步无效 | minor | automated |
| `radiation-deflection` | 板书内容过少/缺少必要标注 | minor | visual-review |
| `radioactive` | 单步无效 | minor | automated |
| `surface-tension` | 单步无效 | minor | automated |
| `wetting` | 单步无效 | minor | automated |
| `interference` | 单步无效 | minor | automated |
| `refraction` | 单步无效 | minor | automated |
| `resonance-curve` | 单步无效 | minor | automated |
| `single-slit` | 单步无效 | minor | automated |
| `total-internal-reflection` | 单步无效 | minor | automated |
| `*` | 「前进一步」在图表型模型场景无效 | info | visual-review |
| `*` | 2D 板书画布未填满舞台（已知取舍） | info | visual-review |

### 新引入（10）

| 场景 | 类别 | 严重度 | 实际 |
| --- | --- | --- | --- |
| `magnetic-field` | 图表缺失/为空 | major | svg=0 path=0 polyline=0 empty=[] |
| `newton-tube` | 采集失败/页面异常 | critical | TimeoutError: locator.click: Timeout 25000ms exceeded.
Call log:
  - waiting for locator('.playback-buttons button[title="播放"], .playback-buttons button[title=" |
| `hall-effect` | 采集失败/页面异常 | critical | TimeoutError: locator.click: Timeout 25000ms exceeded.
Call log:
  - waiting for locator('.playback-buttons button[title="播放"], .playback-buttons button[title=" |
| `bohr` | 采集失败/页面异常 | critical | TimeoutError: locator.click: Timeout 25000ms exceeded.
Call log:
  - waiting for locator('.playback-buttons button[title="重置"]')
    - locator resolved to <butt |
| `diffusion` | 采集失败/页面异常 | critical | TimeoutError: locator.click: Timeout 25000ms exceeded.
Call log:
  - waiting for locator('.playback-buttons button[title="播放"], .playback-buttons button[title=" |
| `electron-diffraction` | 采集失败/页面异常 | critical | TimeoutError: locator.click: Timeout 25000ms exceeded.
Call log:
  - waiting for locator('.playback-buttons button[title="重置"]')
    - locator resolved to <butt |
| `melting-curve` | 采集失败/页面异常 | critical | TimeoutError: locator.click: Timeout 25000ms exceeded.
Call log:
  - waiting for locator('.playback-buttons button[title="播放"], .playback-buttons button[title=" |
| `oil-film` | 采集失败/页面异常 | critical | TimeoutError: locator.click: Timeout 25000ms exceeded.
Call log:
  - waiting for locator('.playback-buttons button[title="重置"]')
    - locator resolved to <butt |
| `perpetuum-mobile` | 图表缺失/为空 | major | svg=0 path=0 polyline=0 empty=["本实验的模型数据不是统一的质点运动状态。请查看原始物理量图表与诊断报告。"] |
| `photoelectric` | 采集失败/页面异常 | critical | TimeoutError: locator.click: Timeout 25000ms exceeded.
Call log:
  - waiting for locator('.segmented-switch button').filter({ hasText: '📐 2D 板书' }).first()
    |

## 矩阵行对比

| 结果 | 数量 |
| --- | --- |
| 两轮共有行 | 2460 |
| 状态变化行 | 161 |
| 仅基线有 | 0 |
| 仅本轮有 | 0 |

### 状态变化行

| 行键 | 基线 | 本轮 |
| --- | --- | --- |
| uniform-accelerated|3d|1440x900|static | fail | pass |
| uniform-accelerated|3d|1920x1080|static | fail | pass |
| collision|3d|1440x900|static | fail | pass |
| collision|3d|1440x900|深/浅主题 | fail | pass |
| spring|3d|1440x900|static | fail | pass |
| spring|3d|1920x1080|static | fail | pass |
| circular-motion|3d|1440x900|static | fail | pass |
| circular-motion|3d|1920x1080|static | fail | pass |
| orbital|3d|1440x900|static | fail | pass |
| air-track|2d|1440x900|static | fail | pass |
| air-track|2d|1920x1080|static | fail | pass |
| force-composition|2d|1366x768|static | fail | pass |
| force-composition|2d|1440x900|static | fail | pass |
| force-composition|2d|1920x1080|static | fail | pass |
| force-composition|3d|1440x900|参数修改 | fail | pass |
| center-of-gravity|3d|1440x900|static | fail | pass |
| center-of-gravity|3d|1440x900|单步 | fail | pass |
| cavendish|3d|1440x900|static | fail | pass |
| cavendish|3d|1440x900|参数修改 | fail | pass |
| resonance-curve|3d|1440x900|static | fail | pass |
| resonance-curve|3d|1440x900|单步 | fail | pass |
| sound-waveform|2d|1366x768|static | fail | pass |
| sound-waveform|2d|1440x900|static | fail | pass |
| sound-waveform|2d|1920x1080|static | fail | pass |
| magnetic-field|3d|1440x900|单步 | fail | pass |
| magnetic-field|3d|1440x900|数据抽屉/图表 | pass | fail |
| em-combined|3d|1440x900|static | fail | pass |
| em-combined|3d|1440x900|单步 | fail | pass |
| circuit|3d|1440x900|static | fail | pass |
| circuit|3d|1440x900|单步 | fail | pass |
| magnetic-force|3d|1440x900|static | fail | pass |
| magnetic-force|3d|1440x900|单步 | fail | pass |
| em-induction|3d|1440x900|static | fail | pass |
| em-induction|3d|1920x1080|static | fail | pass |
| em-induction|3d|1440x900|单步 | fail | pass |
| ac-current|3d|1440x900|static | fail | pass |
| ac-current|3d|1440x900|单步 | fail | pass |
| lc-oscillator|3d|1440x900|static | fail | pass |
| lc-oscillator|3d|1440x900|单步 | fail | pass |
| em-damping|3d|1440x900|static | fail | pass |
| em-damping|3d|1920x1080|static | fail | pass |
| mutual-inductance|3d|1440x900|static | fail | pass |
| mutual-inductance|3d|1920x1080|static | fail | pass |
| mutual-inductance|3d|1440x900|单步 | fail | pass |
| self-inductance|3d|1440x900|static | fail | pass |
| self-inductance|3d|1920x1080|static | fail | pass |
| em-wave-communication|3d|1440x900|static | fail | pass |
| em-wave-communication|3d|1440x900|单步 | fail | pass |
| hall-effect|3d|1440x900|static | fail | pass |
| hall-effect|3d|1440x900|单步 | fail | pass |
| reed-switch|3d|1440x900|static | fail | pass |
| reed-switch|3d|1920x1080|static | fail | pass |
| photoresistor|3d|1440x900|static | fail | pass |
| photoresistor|3d|1920x1080|static | fail | pass |
| photoresistor|2d|1366x768|static | fail | pass |
| photoresistor|2d|1440x900|static | fail | pass |
| photoresistor|3d|1440x900|数据抽屉/图表 | fail | pass |
| thermistor|3d|1440x900|static | fail | pass |
| thermistor|3d|1920x1080|static | fail | pass |
| thermistor|2d|1366x768|static | fail | pass |
| thermistor|2d|1440x900|static | fail | pass |
| thermistor|3d|1440x900|单步 | fail | pass |
| thermistor|3d|1440x900|数据抽屉/图表 | fail | pass |
| strain-gauge|3d|1440x900|static | fail | pass |
| strain-gauge|3d|1440x900|单步 | fail | pass |
| security-alarm|3d|1440x900|static | fail | pass |
| security-alarm|3d|1440x900|单步 | fail | pass |
| light-control-switch|3d|1440x900|static | fail | pass |
| light-control-switch|2d|1440x900|static | fail | pass |
| light-control-switch|3d|1440x900|单步 | fail | pass |
| light-control-switch|3d|1440x900|数据抽屉/图表 | fail | pass |
| capacitor-charge|3d|1440x900|static | fail | pass |
| capacitor-charge|3d|1440x900|单步 | fail | pass |
| parallel-plate-capacitor|3d|1440x900|static | fail | pass |
| parallel-plate-capacitor|3d|1440x900|单步 | fail | pass |
| resistance-law|3d|1440x900|static | fail | pass |
| resistance-law|3d|1440x900|单步 | fail | pass |
| electrostatic-shielding|3d|1440x900|static | fail | pass |
| electrostatic-shielding|3d|1440x900|单步 | fail | pass |
| faraday-cup|3d|1366x768|static | warn | pass |