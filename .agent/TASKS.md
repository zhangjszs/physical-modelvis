# TASKS

> 2026-11-29 GitHub Issues 镜像。当前队列 8 项，M11 5 / 13，开放单合计 30。每项以 Issue 正文及最新 Planner 评论为准。

## 验收与执行门槛

- [#205](https://github.com/zhangjszs/physical-modelvis/issues/205) · done，已[独立验收](https://github.com/zhangjszs/physical-modelvis/issues/205#issuecomment-7257969201)。[PR #207](https://github.com/zhangjszs/physical-modelvis/pull/207) 合入 `ce9cc0f`。独立门禁结果为 3,275 测试、11 层自检及 #177 两条回归通过。 [主分支 Node 26 CI](https://github.com/zhangjszs/physical-modelvis/actions/runs/46277001951) 已通过，含四项生产预览浏览器探针。[Pages 部署](https://github.com/zhangjszs/physical-modelvis/actions/runs/46277427893) 已在同一提交成功。
- [#204](https://github.com/zhangjszs/physical-modelvis/issues/204) · done。D80 的 Owner 授权答复已关闭。
- 队列按顺序执行，#205 主干门禁验收是 Wave 2/3 的共同前置。每单运行表中专项和 `npm run precheck`，记录真实画面/交互证据。新增测试需 `npm run count:sync`。每单在同一 Issue 回写，不开重复工单。

## M11 执行队列

> [Milestone 5](https://github.com/zhangjszs/physical-modelvis/milestone/5)。8 项均开放，`priority:P1`、`ready-for-agent`。前四单为验收返工。

| 顺序与任务 | 问题与反例 | 范围、依赖与验收 | 必跑专项 |
| --- | --- | --- | --- |
| 1. [#179](https://github.com/zhangjszs/physical-modelvis/issues/179) 光控开关分压线路 · [验收细则](https://github.com/zhangjszs/physical-modelvis/issues/179#issuecomment-7257914749) | 2D 电源/地复用端点且 LDR、定值电阻接反。暗态图示约 0.119 V，求解器为 11.881 V。 | 2D 接线与真实采样节点遵循 D69。检查暗亮边界及 2D/3D 灯、三极管状态与引擎一致。 | `light-control-switch.test.ts`、`m11-wave2-physics.test.ts`。浏览器拖动照度。 |
| 2. [#180](https://github.com/zhangjszs/physical-modelvis/issues/180) 静电感应箔片张角 · [验收细则](https://github.com/zhangjszs/physical-modelvis/issues/180#issuecomment-7257918200) | 近距强电荷时报告 89.52°，3D 两叶夹角 179.04°，播放仍改变张角。 | 2D/3D 两叶夹角等于模型张角。播放同源。零电量无正电符号。保留电荷守恒。 | `electrostatic-models.test.ts`、`m11-wave2-physics.test.ts`。浏览器播放核查。 |
| 3. [#181](https://github.com/zhangjszs/physical-modelvis/issues/181) 双缝薄片位置与屏幕相位 · [验收细则](https://github.com/zhangjszs/physical-modelvis/issues/181#issuecomment-7257921212) | 薄片位于缝后且 3D 覆盖两缝。极限输入的理论位移 7.895 个间距，3D 实画 3.765 个。 | 按 D70 只拦光源至一缝的路径。在大平移时按可见极值保持周期相位与条纹轴向。 | `interference.test.ts`、`m11-wave2-physics.test.ts`。核查无薄片、常用与 150 mm 大位移在两个视口的几何。 |
| 4. [#182](https://github.com/zhangjszs/physical-modelvis/issues/182) 薄膜斜入射相位、光路与强度 · [验收细则](https://github.com/zhangjszs/physical-modelvis/issues/182#issuecomment-7257925443) | 默认材料在 89° 时引擎 R=90.41%，2D 中央条纹用 3.96%。播放抹平 3D 强度差，斜入射相长相消还会标反。 | 斜入射 s/p 标签、曲线、2D/3D 反射方向及播放亮度同源，保留正入射和等折射率极限。依赖 #181 合入，共用波动光学 rig。 | `thin-film.test.ts`、`m11-wave2-physics.test.ts`、`single-source-contract.test.ts`。浏览器核查斜入射与暗反射。 |
| 5. [#185](https://github.com/zhangjszs/physical-modelvis/issues/185) β 射线磁场偏转 · [验收细则](https://github.com/zhangjszs/physical-modelvis/issues/185#issuecomment-7241637908) | 5 MeV、0.5 T 默认 β 的 51 个轨迹点停在原点，非相对论速度为 1.326×10⁹ m/s。 | 按相对论动量、绝对电荷求有限半径，速度小于 c。α/β 同向入射而偏转相反，γ 走直线，2D/3D 接引擎轨迹。 | 放射线专项引擎与 rig 测试。浏览器切换 α/β/γ。 |
| 6. [#186](https://github.com/zhangjszs/physical-modelvis/issues/186) 衰变次数与抽样鲁棒性 · [验收细则](https://github.com/zhangjszs/physical-modelvis/issues/186#issuecomment-7241638749) | nTrials=100/5000 均只抽 1000 次。λ=800/1000 均得均值 730.268，分布失真。 | 频数严格合计到 nTrials，固定种子前缀可复现，支持 λ≤1000 并校验独立均值和方差。2D/3D 柱高随数据更新。 | 衰变模型与 3D 直方图专项。复核 100/1000/5000 次与高 λ。 |
| 7. [#188](https://github.com/zhangjszs/physical-modelvis/issues/188) 光栅色散单位和可见缺级 · [验收细则](https://github.com/zhangjszs/physical-modelvis/issues/188#issuecomment-7241639526) | 默认误报 0.520 rad/nm，应为约 0.520 mrad/nm。 | 使用真实色散单位和缺级条件，区分 λ→d 和一级极大不存在的输入。2D 用真实一级角。共享 3D 映射归 M12 #202。 | 光栅模型和 2D 渲染专项。核查默认、临界和不同级次。 |
| 8. [#187](https://github.com/zhangjszs/physical-modelvis/issues/187) AM 双时间窗采样与读数 · [验收细则](https://github.com/zhangjszs/physical-modelvis/issues/187#issuecomment-7241640337) · [时间精度补充](https://github.com/zhangjszs/physical-modelvis/issues/187#issuecomment-7257932305) | 默认长窗采样率 266.7 kHz 对 1 MHz 载波混叠。100 MHz 短窗 801 点量化为 41 个横坐标。 | 短窗保留四周期和原始时间精度。长窗按采样条件或抗混叠有界包络输出。CSV 与 3D 频率/波长一致，2D 保持 #20。 | 电磁波专项、CSV、单一真源测试。覆盖频率比、m=0.01/0.8/1/2 和 m=0 拒绝、浏览器 3D。 |

## M12 后继队列

> [Milestone 6](https://github.com/zhangjszs/physical-modelvis/milestone/6) · 12 项开放，均为 `priority:P2` 待排。D75 规定在 M11 13/13 关闭后启动。前三项为下一批候选顺序。

| Issue | 工作 | 证据与验收方向 |
| --- | --- | --- |
| [#193](https://github.com/zhangjszs/physical-modelvis/issues/193) | 离心滑动与能量 | 默认动能 1.125→328.106 J。独立切线解核对临界衔接、光滑面速度/动能守恒与实际 2D/3D 位置。采样时刻先做验收，非采样边界与 #208 有关。 |
| [#194](https://github.com/zhangjszs/physical-modelvis/issues/194) | 绝热压缩与量纲 | r=9 的关键帧 2.736 L、2,195.58 kPa，曲线却固定到 0.246 L、63,915.98 kPa。核对 r=1/9/20/30 的终点以及 pV^γ 数值、轴名和单位。 |
| [#192](https://github.com/zhangjszs/physical-modelvis/issues/192) | 熔化平台与播放时间 | 默认液相比例一直为 1，温度无平台。核对平台上的相分数、关键帧确在显示范围内及 2D 秒到分钟转换。 |
| [#195](https://github.com/zhangjszs/physical-modelvis/issues/195) | 玻尔巴尔末谱线排序 | 确认 Hα–Hδ 与实际波长和说明插值对应。 |
| [#196](https://github.com/zhangjszs/physical-modelvis/issues/196) | 宇宙射线通量 | 校验 1,500 m 连续性及 30 km 有界性，场景与 #185 分开。 |
| [#197](https://github.com/zhangjszs/physical-modelvis/issues/197) | 三场景 3D rig 误绑 | 逐景核对器材与控件是否匹配真实模型。 |
| [#198](https://github.com/zhangjszs/physical-modelvis/issues/198) | 静电屏蔽控件 | 依赖 #180 的共享 rig 验收。 |
| [#199](https://github.com/zhangjszs/physical-modelvis/issues/199) | 电路阻值和内阻 | 跟随 #179 的电路语义复验，按场景别名和引擎真源更新。 |
| [#200](https://github.com/zhangjszs/physical-modelvis/issues/200) | 电容器面积与介质板 | 统一 m² 语义，补 epsilonR 联动和工程比例。 |
| [#201](https://github.com/zhangjszs/physical-modelvis/issues/201) | 多普勒 2D 参数 | 对齐 sourceFreq/soundSpeed 及引擎数据。 |
| [#202](https://github.com/zhangjszs/physical-modelvis/issues/202) | 波动光学 rig 参数 | 依赖 #181/#182/#188 的共享 rig 和光栅验收。 |
| [#203](https://github.com/zhangjszs/physical-modelvis/issues/203) | 3D 参数与低压半径 | 逐一核对霍尔效应、双摆、滑摩与电子衍射。 |

## 架构审计待排

| Issue | 状态 | 当前边界 |
| --- | --- | --- |
| [#208](https://github.com/zhangjszs/physical-modelvis/issues/208) 跨场景回放插值 | P2，待排 | 下界夹取、末区间、第二轨按独立时间戳。保护碰撞跳变与手动单步语义。 |
| [#209](https://github.com/zhangjszs/physical-modelvis/issues/209) 单摆二维总加速度 | P2，待排 | 用过底点的向心投影和邻点速度差分，复核实际 a-t。 |
| [#211](https://github.com/zhangjszs/physical-modelvis/issues/211) 电磁复合场图表时间精度 | P2，待排 | 0.01 s 时横坐标从 1001 个缩为 101 个。负责 GraphPanel。#187 负责 AM 引擎序列。 |
| [#210](https://github.com/zhangjszs/physical-modelvis/issues/210) 动量和力曲线量纲 | P3，待排 | 先确认可达的实际入口，再验证质量关联和缺测，保留引擎已有 F_t。 |
| [#212](https://github.com/zhangjszs/physical-modelvis/issues/212) 单摆只读数据源 RFC | P2 / needs-info | 非采样时刻依赖 #208。总加速度待 #209。待 Owner 确认 Scientific Graphics 纵切范围与实施窗口。 |

## 后置产品、工程维护与冻结

- [#191](https://github.com/zhangjszs/physical-modelvis/issues/191) · P2、blocked。M11/M12 收口后做组合实验台可控放置。
- [#171](https://github.com/zhangjszs/physical-modelvis/issues/171) · P2、blocked。#191 后做 Sandbox M0 共享器材与平抛纵切。
- [#189](https://github.com/zhangjszs/physical-modelvis/issues/189) · P2、blocked。#171 后推进工作台改版，合入前需 Owner 预览。
- [#167](https://github.com/zhangjszs/physical-modelvis/issues/167) · P3、待排。D71 的 CI 与 QA Chromium 安装步骤退避重试。
- [#44](https://github.com/zhangjszs/physical-modelvis/issues/44) · P2、blocked、parked。按 D44 冻结 React 19。
