# Scientific Graphics 作者接入指南

## 先复演两种数据源

打开 [PhysVis](https://zhangjszs.github.io/physical-modelvis/)，进入「实验示例」：

- **求解器 · 单摆仿真**：改摆长、暂停，然后在「数据/图像」里拖动游标。2D、3D 与曲线应保持同一时刻。
- **独立数据 · 单摆 CSV 回放**：它是小角度解析式生成的合成样本，非实测、非 PhysVis 求解器导出。依次选 0.90、1.20、1.50、0.90 秒；在 1.20 秒没有样本，不能保留旧摆球或把曲线连过去。退出后恢复原仿真。

## 作者改哪里

1. 把独立数据照 [示例元数据及复现方法](../../visualization/src/scientific/fixtures/README.md) 交代来源、分发许可、时间窗口、表头及缺测阈值。这个适配器只支持内部小样本，不用上传任意文件。
2. 输入统一 SI：时间 s、位置 m、速度 m/s、摆角 rad。悬点为原点，x 向右、y 向上。把渲染坐标转换留在 2D/3D 边界，不改输入数据。
3. 用 [Provider](../../visualization/src/scientific/pendulumProvider.ts) 暴露有界只读帧。替换来源时发布新 run ID，过期帧丢弃；[Timeline](../../visualization/src/scientific/playbackTimeline.ts) 负责唯一时钟。不要把 UI 的 rAF 又变成第二个推进者。
4. 真实零与缺失不同：零保留；空字段或区间断点返回缺失，不跨段插值；元数据单位错误则拒绝输入。不要用趋势平均、临近帧或默认物理常数填充缺测数值。

## 提交前验收

从仓库根目录运行 `npm ci`、`npm run build:core` 与 `npm run precheck`。修改适配器时至少复跑 `cd visualization && npx vitest run tests/unit/recordedPendulumSource.test.ts tests/workbench/pendulum-playback-store.test.ts`；用同一时间点比较图表与摆球，再测试缺测、换场后旧数据不落入新场景、退出恢复、键盘与触摸。记录精确 SHA、视口、定量结果及未做的真机检查。

回退时可用 `VITE_PENDULUM_TIMELINE=off` 构建：CSV 入口禁用，单摆走旧路径。若只是撤下入口，保留数据来源说明与已有回归，不发布新版本，也不调整生产安全策略。

## 第二个工作台场景：抛体

抛体复用同一个播放调度器，不再由 2D 或 3D 舞台推进自己的时钟。当前结果和时刻一致才允许采样，2D 板书、3D 小球、图表读数使用同一帧。抛体保留引擎原有的 y 向上坐标和落地端点，不套用单摆的角度、坐标转换或 CSV 契约。组合台、比较曲线和其它场景不迁移。

平抛夹具用 h₀=5 m、v₀=10 m/s、g=10 m/s²、角度 0°，落地为 1 s、10 m；还要检查非采样时刻、回退单步和调参后旧回调失效。仅回退此场景时用 `VITE_PROJECTILE_TIMELINE=off` 构建，保留单摆新路径。

展示层统一由[同帧读取器](../../visualization/src/scientific/currentFrameReader.ts)管理：装配层为当前运行绑定结果和一个取样函数，消费者必须拿同一个结果、运行编号和时刻才能读到帧。只保留最近一次采样（空帧也计入），换源或切场立即清理。这个模块不定义物理量、坐标或缺测插值策略，仍由各数据源处理。

## W24｜静态绑定、视觉与数据处理

- **场景契约**：从[单摆声明示例](../../visualization/src/scientific/fixtures/pendulumSceneBinding.ts)起步，用[校验器](../../visualization/src/scientific/sceneBindingSchema.ts)检查版本、实体关系和通道。配置显式声明坐标框架、通道形状与单位；缺主位置拒绝运行，缺可选角度只隐藏对应标注并报告原因。资产键留给受控宿主注册表解析，不能执行表达式。现有单摆继续用命令式 Rig。
- **语义与图形（W11–14）**：用[物理量语义](../../visualization/src/scientific/quantitySemantics.ts)同时区分文字、单位与线型。W12 取景合并主体和轨迹，不夺回用户手动视角；[世界锚点](../../visualization/src/scientific/overlayLayout.ts)遇安全区不足让位给读数与控件。已走 Trail、等时 Strobe 和预测 Path 不互换，缺测断开；材质只共享[标量配方](../../visualization/src/components/simulation3d/materialRecipes.ts)。
- **场采样（W18）**：[静态场采样器](../../visualization/src/components/composition/staticFieldSampling.ts)在物理坐标（m）调用引擎，返回 E（N/C）和 B（T）。改动场源新建版本；冻结时间片和采样栅格决定唯一缓存项，不把视角或播放游标纳入键。此采样器是独立数据入口，不替换组合台既有场线追踪或 Boris 批量回放。
- **结构讲解（W20–22）**：光电管玻壳由独立[展示时钟](../../visualization/src/scientific/animationClock.ts)控制。选中 K / A 改变展示，不推进求解时间；界面标注示意位移，不把定性发射当成数值光电流。
- **图表**：[显示降采样](../../visualization/src/scientific/seriesDownsample.ts)在各段采样桶内保留峰谷和首尾，遇 `null` 断开。缺口比桶密集时优先保缺口，不承诺硬点数上限。不把显示点用于求解、测量或游标；本轮未接入 GraphPanel，明细仍读原始数据。
