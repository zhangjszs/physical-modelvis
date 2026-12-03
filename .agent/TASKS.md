# TASKS

> 2026-12-03 · 远端 GitHub 为状态真源。M12 共 12 项，加 #211、#224，共 14 个缺陷已关闭。

## 当前顺序

1. [#191](https://github.com/zhangjszs/physical-modelvis/issues/191) · 组合实验台可控放置。M12 和 #166 前置已完成。
2. [#171](https://github.com/zhangjszs/physical-modelvis/issues/171) · #191 验收后推进固定平抛与沙盒装配纵切。
3. [#189](https://github.com/zhangjszs/physical-modelvis/issues/189) · #171 后独立推进视觉壳；合入前保留 Owner 预览。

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

## M12 收口和暂缓项

- #192–#203、#211、#224 已进入主干 `64c8bbd` 并按 completed 关闭。整批 3,362 测试和 11 层自检通过；[主干 CI 与 Pages 部署](https://github.com/zhangjszs/physical-modelvis/actions/runs/47059825520) 成功；Chromium 对发布产物复查对应 23 个场景，均可切换并显示画布。各 Issue 保留其专项证据。
- [#212](https://github.com/zhangjszs/physical-modelvis/issues/212) · 单摆只读数据源 RFC 已有草案，实施窗口与对外范围待 Owner。
- [#44](https://github.com/zhangjszs/physical-modelvis/issues/44) · 维持 D44 的 blocked/parked 决定。
