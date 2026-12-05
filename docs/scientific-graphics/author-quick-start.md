# Scientific Graphics 作者接入指南

## 先复演两种数据源

打开 [PhysVis](https://zhangjszs.github.io/physical-modelvis/)，进入「实验示例」：

- **求解器 · 单摆仿真**：改摆长、暂停，然后在「数据/图像」里拖动游标。2D、3D 与曲线应保持同一时刻。
- **独立数据 · 单摆 CSV 回放**：它是小角度解析式生成的合成样本，非实测、非 PhysVis 求解器导出。依次选 0.90、1.20、1.50、0.90 秒；在 1.20 秒没有样本，不能保留旧摆球或把曲线连过去。退出后恢复原仿真。

## 作者改哪里

1. 把独立数据照 [示例元数据及复现方法](../../visualization/src/scientific/fixtures/README.md) 交代来源、分发许可、时间窗口、表头及缺测阈值。这个适配器只支持内部小样本，不用上传任意文件。
2. 输入统一 SI：时间 s、位置 m、速度 m/s、摆角 rad。悬点为原点，x 向右、y 向上。把渲染坐标转换留在 2D/3D 边界，不改输入数据。
3. 用 [Provider](../../visualization/src/scientific/pendulumProvider.ts) 暴露有界只读帧。替换来源时发布新 run ID，过期帧丢弃；[Timeline](../../visualization/src/scientific/pendulumTimeline.ts) 负责唯一时钟。不要把 UI 的 rAF 又变成第二个推进者。
4. 真实零与缺失不同：零保留；空字段或区间断点返回缺失，不跨段插值；元数据单位错误则拒绝输入。不要用趋势平均、临近帧或默认物理常数填充缺测数值。

## 提交前验收

从仓库根目录运行 `npm ci`、`npm run build:core` 与 `npm run precheck`。修改适配器时至少复跑 `cd visualization && npx vitest run tests/unit/recordedPendulumSource.test.ts tests/workbench/pendulum-playback-store.test.ts`；用同一时间点比较图表与摆球，再测试缺测、换场后旧数据不落入新场景、退出恢复、键盘与触摸。记录精确 SHA、视口、定量结果及未做的真机检查。

回退时可用 `VITE_PENDULUM_TIMELINE=off` 构建：CSV 入口禁用，单摆走旧路径。若只是撤下入口，保留数据来源说明与已有回归，不发布新版本，也不调整生产安全策略。
