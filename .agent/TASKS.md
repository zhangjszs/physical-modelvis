# TASKS

> 2026-12-01 晚 · D84 复验 D83 队列。GitHub Issues 镜像，开放单 19 项。本轮 8 项，按表中顺序。每项以前置和原 Issue 最新验收细则为准。

## 本轮执行队列（8 项均为 ready-for-agent）

每项运行专项与 `npm run precheck`。引擎改动先运行 `npm run build:core` 再运行前端测试。测试增减运行 `npm run count:sync`。前端 rig/单一真源专项为 `npm exec -w visualization -- vitest run tests/rendering/rigs-build.test.ts tests/rendering/scene-rig-physics.test.ts tests/accuracy/single-source-contract.test.ts`，按本表补对应场景断言。真实视口记录操作、状态、读数或几何与交付 SHA。#211、#224 分别接续原 PR；#192–#197 的前置已满足，六项可独立验收。

| 顺序与任务 | 问题与证据 | 范围、依赖与验收 | 必跑专项 |
| --- | --- | --- | --- |
| 1. [#211](https://github.com/zhangjszs/physical-modelvis/issues/211#issuecomment-7312459348) 短时曲线与类别轴 | PR #223（`2ccd7c5`）图表专项 15/15。1440 px 单组/对比和 1920 px 单组的键盘提示均可达 10/20 µs。f–N 的 1 kg 和 3 kg 对比却将 0.294 N 分成相邻两格，等值归并应为 335 格，现为 359 格。 | 接续 #223。修正单组与对比的 F–θ/f–N 横坐标格式及物理等值类别。保留 0.01/0.1 s 的 1001 个原始时刻、精确游标、不同采样率插值及 #210 缺测。 | `npm exec -w visualization -- vitest run tests/charts`。Chromium 实际抽屉里用方向键逐样本读数；另测 f–N 两个质量及 F–θ 的可读提示。 |
| 2. [#224](https://github.com/zhangjszs/physical-modelvis/issues/224#issuecomment-7312464834) 同场景预设的实时求解 | PR #228（`eed7bfb`）工作台与数值控件专项 40/40。390×844 双缝红光 3.1 ms 求解，重置为 151.1 ms。红光和蓝光相隔 41 ms 点击，分别发布两份结果。 | 接续 #228。面板预设、改参和重置共用 150 ms 防抖，最后输入只发布一次。覆盖收起/切教案、切场/退出、立即运行与手动模式 fixture。保留教案主动载入并播放。 | `npm exec -w visualization -- vitest run tests/workbench tests/rendering/number-field.test.tsx`。组件测真实预设按钮及 149/150 ms 边界；Chromium 390×844 检查双缝预设、电磁复合场改参和切教案。 |
| 3. [#193](https://github.com/zhangjszs/physical-modelvis/issues/193) 离心释放和能量 | 默认 1.125 J 在 200 个样本时增至 328.106 J，在 1000 个样本时增至 330.584 J。采样数为 1 时结论又不同。 | 先独立确定释放时刻。默认 (m r ω²=7.5 N) 超过静摩擦上限 4.9 N，采用滑动后忽略平面内作用力的教学近似，释放后沿切线、恒速、动能 1.125 J。临界等号走圆周分支。覆盖 1/200/1000 样本、时间零与释放前后。2D/3D 走引擎帧，前置为本轮 #208 合入。 | npm exec -w physics-core -- vitest run tests/unit/centrifugal.test.ts。引擎重建后前端 rig/单一真源专项。Chromium 对照两个视图的物体坐标。 |
| 4. [#194](https://github.com/zhangjszs/physical-modelvis/issues/194) 绝热压缩比与不变量量纲 | 压缩比 1/3/9/20/30 的 p–V 曲线全部结束在 0.246 L、63915.98 kPa。默认初态 24.622 L、101.3 kPa 时不变量约 8984 kPa·L^γ，现值约 0.57。 | 曲线从 V1 到 V1/r，P2=P1·r^γ，关键帧、温度序列和 CSV 同一终点。r=1 无压缩，r=30 边界有限。核对轴名、yUnit 及按所标单位独立计算的不变量。 | npm exec -w physics-core -- vitest run tests/unit/adiabatic-compression.test.ts。引擎重建后 npm exec -w visualization -- vitest run tests/exportCsv.test.ts。在工作台用「导出数据 → 图表数据 CSV」核对 r=3/9/20。 |
| 5. [#192](https://github.com/zhangjszs/physical-modelvis/issues/192) 熔化平台与秒/分钟 | 默认 t=0/10/20 min 的温度为 0/50/100°C，液相比例恒为 1，关键帧却报 960 s 熔化结束。 | 默认晶体先升温、平台温度等于 Tm 且液相比例由 0 到 1，再继续升温。事件只落在有效时段。覆盖初温等于 Tm、短时只含平台、默认和非晶对照，画布坐标有限，600 s 游标与读数为 10 min。 | npm exec -w physics-core -- vitest run tests/unit/melting-curve.test.ts。引擎重建后前端单一真源/Canvas 回归。实际 2D 播放、跳转与关键帧。 |
| 6. [#195](https://github.com/zhangjszs/physical-modelvis/issues/195) 巴尔末谱线关键帧与说明 | maxN=6 时 Hα 对应 n=6→2、410.2 nm，Hδ 对应 n=3→2、656.3 nm，说明仍有未插值模板。 | Hα–Hδ 按 n=3/4/5/6 → 2，波长从 656.3 nm 到 410.2 nm，短谱列保持对应。说明使用实际跃迁数据，保住其他谱系和能级。 | npm exec -w physics-core -- vitest run tests/unit/bohr.test.ts。引擎重建后实际浏览器核对玻尔模型的关键帧和说明文字。 |
| 7. [#196](https://github.com/zhangjszs/physical-modelvis/issues/196) 宇宙射线高度响应 | 空气模式 1499 m→1500 m，通量从 1.7495 降至 1.50。30000 m 达 267723451.44。 | 明确通量代表的粒子/量与单位，给出可追溯的大气模型或数据。按该范围核对 0、1499/1500/1501、15000、30000 m，连续、有限和合理量级，所选屏蔽语义保持一致，画面使用引擎读数。 | npm exec -w physics-core -- vitest run tests/unit/cosmic-ray.test.ts。引擎重建后实际场景滑动海拔和切换屏蔽。 |
| 8. [#197](https://github.com/zhangjszs/physical-modelvis/issues/197) 三个 3D 场景误绑 | 全息被绑到折射盘，磁控报警用通用电路，电流磁效应用与导线/线圈无关的场架。 | 沿现有场景契约落实三套正确设备与引擎输入。全息角度/波长改变条纹。磁控门窗随距离越过闭合和释放阈值。电流磁效应覆盖导线/线圈及电流方向翻转。逐景留证并保护原三个通用 rig 的真实调用方。 | npm exec -w physics-core -- vitest run tests/unit/hologram.test.ts tests/unit/security-alarm.test.ts tests/unit/current-magnetic-field.test.ts。前端 rig/单一真源专项及 Chromium 三景控制操作。 |

## 独立验收已关闭

- M11 剩余八项均已收口，里程碑 13/13。基线共 311 项定向复测。六个新合入 PR 的累计专项 24 个核心、185 个前端，集成树 [c4e33c3](https://github.com/zhangjszs/physical-modelvis/commit/c4e33c3fb5d62c79223a776eaaa80271aea02d33) 的全量测试为 3,296 项。[集成 CI](https://github.com/zhangjszs/physical-modelvis/actions/runs/46458901066)（通过）。同一运行的 Pages 部署成功。生产预览四项浏览器探针通过。独立复测线上抽屉与 320/390 px 3D 工具通过。
- #205 与 #204 沿用 D82 已关闭结果。

| Issue | PR、交付与合入 | 核查证据 |
| --- | --- | --- |
| [#179](https://github.com/zhangjszs/physical-modelvis/issues/179) | [PR #213](https://github.com/zhangjszs/physical-modelvis/pull/213) · `dbc366c` → `0311062` | 光控线路按实际分压节点连接。0/0.5/5/20/1000 lx 的 2D 与 3D 状态专项通过。 |
| [#180](https://github.com/zhangjszs/physical-modelvis/issues/180) | [PR #214](https://github.com/zhangjszs/physical-modelvis/pull/214) · `6025b8d` → `c26665c` | 电荷守恒，正/负/零电荷的两箔片张角与播放使用引擎数据。 |
| [#181](https://github.com/zhangjszs/physical-modelvis/issues/181) | [PR #215](https://github.com/zhangjszs/physical-modelvis/pull/215) · `c0bf2f6` → `cfe98ac` | 只截一缝入射路径。条纹横移保持间距，极值维持可见相位。 |
| [#185](https://github.com/zhangjszs/physical-modelvis/issues/185) | [PR #216](https://github.com/zhangjszs/physical-modelvis/pull/216) · `a3977f9` → `9de296c` | 相对论速度与 α/β/γ 切换径迹通过引擎、Canvas 和 Three.js 专项。 |
| [#186](https://github.com/zhangjszs/physical-modelvis/issues/186) | [PR #217](https://github.com/zhangjszs/physical-modelvis/pull/217) · `8be890f` → `4768588` | 试验频数、种子复现、高 λ 与实际 3D 直方图读数通过。 |
| [#188](https://github.com/zhangjszs/physical-modelvis/issues/188) | [PR #218](https://github.com/zhangjszs/physical-modelvis/pull/218) · `76ad63f` → `4c977ad` | 色散单位与 λ=d 掠射、λ>d 缺级通过。#202 跟踪共用 rig 的其他映射。 |
| [#187](https://github.com/zhangjszs/physical-modelvis/issues/187) | [PR #219](https://github.com/zhangjszs/physical-modelvis/pull/219) · `bb25193` → `d1ef37f` | AM 两个时间窗、CSV 原始时间坐标、3D 频率与 2D 过调幅通过。 |
| [#182](https://github.com/zhangjszs/physical-modelvis/issues/182) | [PR #220](https://github.com/zhangjszs/physical-modelvis/pull/220) · `68a548bd` → `d2db600` | 核心 11 项、前端 97 项。Chromium 实测斜入射 Canvas/WebGL，Three.js 播放中保留 R 差异和近零反射。 |
| [#208](https://github.com/zhangjszs/physical-modelvis/issues/208) | [PR #221](https://github.com/zhangjszs/physical-modelvis/pull/221) · `e6087a34` → `1756398` | 逐轨时间戳、末区间、碰撞前后和定位/单步守卫通过。1.5 s 两轨分别在 2.5 / 6 m。 |
| [#209](https://github.com/zhangjszs/physical-modelvis/issues/209) | [PR #222](https://github.com/zhangjszs/physical-modelvis/pull/222) · `62627e16` → `c363547` | 过底点向悬点投影、静止释放、阻尼和偏置悬点差分通过，前端 a-t 读取二维加速度。 |
| [#167](https://github.com/zhangjszs/physical-modelvis/issues/167) | [PR #225](https://github.com/zhangjszs/physical-modelvis/pull/225) · `cc311fc2` → `6e09b70` | D71 两处安装步骤注入六个场景，退避 5/10/20 s，最后退出码原样返回。 |
| [#210](https://github.com/zhangjszs/physical-modelvis/issues/210) | [PR #226](https://github.com/zhangjszs/physical-modelvis/pull/226) · `884b9ea0` → `605fe7a` | F-t 符号、单位和零值，动量按引擎曲线和对象语义，缺测和切场通过。 |
| [#227](https://github.com/zhangjszs/physical-modelvis/issues/227) | [PR #229](https://github.com/zhangjszs/physical-modelvis/pull/229) · `dbedd849` → `5dc28b9` | 320/390 px 真实点击相机和开关尺并拖动，标准桌面布局与抽屉探针通过。 |

## 其余开放单

- M12 后续批次 [#198](https://github.com/zhangjszs/physical-modelvis/issues/198)、[#199](https://github.com/zhangjszs/physical-modelvis/issues/199)、[#200](https://github.com/zhangjszs/physical-modelvis/issues/200)、[#201](https://github.com/zhangjszs/physical-modelvis/issues/201)、[#202](https://github.com/zhangjszs/physical-modelvis/issues/202)、[#203](https://github.com/zhangjszs/physical-modelvis/issues/203)。#198 需分清金属内部和空腔。当前 E=500 V/m 时接地使引擎外侧探针降为零，且腔电荷 0/5 μC 的剖面相同。后续另回归 #180。#199 核对三种电路的阻值与内阻。#200 统一面积单位与介电响应。#201 核对 2D 多普勒的真实控制名。#202 核查波动光学的剩余 rig 映射。#203 按四场景分别验收。
- [#212](https://github.com/zhangjszs/physical-modelvis/issues/212) · needs-info。Scientific Graphics 只读单摆纵切窗口与对外范围待 Owner 决定。
- [#191](https://github.com/zhangjszs/physical-modelvis/issues/191) → [#171](https://github.com/zhangjszs/physical-modelvis/issues/171) → [#189](https://github.com/zhangjszs/physical-modelvis/issues/189) · blocked。M12 收口后按 D75 顺序，#189 合入前安排 Owner 预览。[#44](https://github.com/zhangjszs/physical-modelvis/issues/44) 按 D44 保持 blocked/parked。
