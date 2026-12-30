# WP06 实验数据分析与教学闭环 — 交付报告

- 仓库：`physical-modelvis`（PhysVis）
- 合并基线：`03c6d67`（`fa8d487` + `/home/trae/shared/stage2/merged/merged-cumulative.patch`）
- WP06 提交：`a1213fa`（本地提交，未推送）
- 日期：2026-12-30
- 范围：分析侧 12 项能力 + 教学侧 24 节 × 12 段闭环；**未重做 WP02–WP05**

---

## 1. 结论摘要

| 项目 | 结果 |
| --- | --- |
| `npm run precheck` | **退出码 0**（含 11 层物理自检 11 PASS / 0 FAIL） |
| 单元/组件测试 | core **1315**（135 文件）+ viz **2575**（142 文件）= **3890**，较基线 **+65** |
| 新增分析测试 | **50** 例（读数/差值/切线/积分/拟合/理论对照/CSV/工作台） |
| 新增教学测试 | **15** 例（12 段结构契约 + 面板交互 + 记录持久化） |
| 首屏体积 | **15.5 kB / 70 kB** |
| 分析面板懒 chunk | **10.6 kB / 60 kB** |
| 六档视口 × 深浅主题验收 | 分析+教学 **40/40 PASS**，控制台 0 error |
| 修改前基线截图 | **38/38 PASS**（同一脚本 `WP06_BEFORE=1`） |
| 实验数量 | **123 个场景保持不变**（未改场景注册表/模型） |

---

## 2. 分析侧：12 项能力落地

全部读数绑定物理量与单位，禁止裸数；量纲由 `divideUnits` / `multiplyUnits` 推导（如 `m/s`、`m/s²`、`m·s`、`N/m`）。

| # | 能力 | 实现位置 | 单位/真源口径 | 测试 |
| --- | --- | --- | --- | --- |
| 1 | 多物理量联动图表 | `AnalysisWorkbench` 曲线 chip + 双纵轴 | 每条曲线用引擎 `charts` 的 `yLabel/yUnit` | `analysis-workbench.test.tsx` |
| 2 | 图表缩放与平移 | 原生 `wheel` + Pointer 拖拽 + 复位 | 以 x 轴物理量范围裁剪，端点插值 | 浏览器 40/40 |
| 3 | 时间游标同步 | 游标滑杆 ↔ store `currentTime`/`setCurrentTime` | 仅 `xUnit='s'` 且可播放时启用 | 同步测试断言 store 写回 |
| 4 | 任意位置读数 | `sampleAt` + 读数卡片 | 越界返回 `null`（显示「越界」），不夹取端点 | `chart-analysis.test.ts` |
| 5 | 两点差值 | `twoPointDelta`（A/B 游标） | Δx/Δy 各带原单位，割线斜率带推导单位 | 差值测试 |
| 6 | 切线斜率 | `tangentSlope`（中心差分/单侧差分标注） | 斜率单位由量纲除法得出 | 抛物线 2t 验证 |
| 7 | 曲线积分面积 | `integrateArea`（梯形法，带符号+绝对） | 面积单位 = yUnit·xUnit | 匀速 v=3 → 6 m |
| 8 | 线性拟合 | `linearFit` + 图上虚线 | 斜率/截距/R²/n 全带单位 | R²=1 精确恢复 |
| 9 | 参数对比 | 读 compareResults，按同一物理量取游标读数 | 表头带参数名与单位 | 浏览器验收 |
| 10 | 理论值与实验值对比 | `theoryMetrics.ts`：22/24 节公式预设 + 手动输入 | 理论仅用参数算，实验仅从序列取，相对误差判定 | 24 例引擎回归 |
| 11 | CSV 导出 | `buildAnalysisCsv` | 每列表头带单位；含元信息/差值/积分/拟合/理论/记录/原始曲线 | `analysis-export.test.ts` |
| 12 | 实验截图导出 | 2D 板画布 `toBlob`，3D 回退图表 SVG→PNG | 无新依赖 | 浏览器验收 |

**技术约束遵守**

- 图表仍为 **Recharts**，显示降采样复用 [`seriesDownsample`](file:///workspace/physical-modelvis-zghhoczx/visualization/src/scientific/seriesDownsample.ts)，未引入任何新图表库。
- 分析面板由 `DataDrawer` **懒加载**，不进入首屏；首屏 15.5 kB（预算 70 kB）。
- 取数只读引擎 `charts`（`nativeSeriesOf`），不修改 `SimulationResult`、不改求解器、不改 `frameUtils`。

---

## 3. 教学侧：24 节 × 12 段闭环

### 3.1 结构扩展（不另建体系）

- 新增 [`teachingFlow.ts`](file:///workspace/physical-modelvis-zghhoczx/visualization/src/scenes/teachingFlow.ts)：定义 `TeachingFlow / TeachingSection / TeachingKeyframe / TeachingRecordField` 与 12 段固定顺序、结构校验。
- 新增 [`classroomFlows.ts`](file:///workspace/physical-modelvis-zghhoczx/visualization/src/scenes/classroomFlows.ts)：24 节**差异字段**（目的/原理/器材/步骤/参数控制要点/观察/关键帧/记录字段/误差来源/拓展判定），由 `buildTeachingFlow` 与既有 5 段 `ClassroomScript` 装配。
- [`classroomScripts.ts`](file:///workspace/physical-modelvis-zghhoczx/visualization/src/scenes/classroomScripts.ts) 增加 `getTeachingFlow(sceneId)` / `getAllTeachingFlows()`，与 5 段脚本同源同 sceneId。
- 12 段：**目的 → 原理 → 器材 → 步骤 → 预测问题 → 参数控制 → 观察现象 → 数据记录 → 理论推导 → 误差分析 → 实验结论 → 思考与拓展**。

### 3.2 课堂能力

| 能力 | 实现 |
| --- | --- |
| 关键帧讲解 | 每节 3–4 个关键帧（t + 应见现象），一键 `setCurrentTime` 定位；静态图表场景 t=0 并提示无时间轴 |
| 课堂演示模式 | 全段自由翻阅 + 「关键帧连播」（2.2 s/帧）+ 沿用「下一步：进入启发演示 / 一键载入黄金参数并播放」快捷入口 |
| 学生自主探究模式 | 「预测问题」全部答对、「思考与拓展」答对才解锁下一段；进度条 + 重置 |
| 实验记录 | 参数字段自动带出、测量字段手填；按 sceneId 持久化 `localStorage`；导出 CSV（表头带单位） |
| 判定与操作 | 预测题复用既有 `quizzes`（含错因解析）；每段提供载入黄金参数/发起对比/定位关键帧/打开分析工具等动作 |

### 3.3 内容质量约束

- 每段 `summary` 一句话、`items` ≤4 条；结构校验 `validateTeachingFlow` 强制 12 段齐全、无缺失段/重复段、记录字段单位非空、关键帧 ≥3。
- 器材/步骤/公式/误差均为该实验独有（如气垫导轨的挡光片与两个光电门、单摆的摆长=线长+球半径、电阻定律的螺旋测微器测直径）。
- 未登记理论预设的 2 节（`em-combined`、`hooke-law`）明确回退「手动输入理论值」，不臆造公式。

---

## 4. 约束核对

| 约束 | 状态 | 证据 |
| --- | --- | --- |
| 保留 123 个实验 | ✅ | 未改 `sceneRegistry` / 场景定义 |
| 不改 physics-core 求解器 | ✅ | `git diff 03c6d67 HEAD` 无 `physics-core/src` 变更 |
| 不改 3D rig 与 EquipmentStage | ✅ | 无 `components/simulation3d` / `rendering/rigs` 变更 |
| 不动 α 散射板书公式 | ✅ | 无 `radiation-deflection` / 相关板书文件变更 |
| 不改 WP04 的 2D 板书版面 | ✅ | 无 `boardLayout/boardKit/SimulationCanvas/chapter1Scenes` 变更 |
| 沿用 Recharts + seriesDownsample | ✅ | 见 `AnalysisWorkbench` / `chartAnalysis.downsampleForDisplay` |
| 首屏 70 kB 预算 | ✅ | 15.5 kB / 70 kB |
| 禁止针对审计脚本特判 | ✅ | 无按脚本名/审计键分支；理论对照为通用公式与通用采样 |
| precheck 必须绿 | ✅ | 退出码 0，11 层自检全 PASS |

---

## 5. 取数接口与分块变更（最小化说明）

1. `DataDrawer`：新增「数据图表 / 分析工具」页签与 `initialTab` 属性；**GraphPanel / ModelChartPanel 内部未改**。
2. `WorkbenchScene`：新增 `dataTab` 状态与 `physvis:open-analysis` 事件监听（供教学面板「打开分析工具」动作）；原「数据/图像」按钮仍默认打开图表页。
3. `vite.config.ts`：因图表库出现两个懒消费者，显式拆出 `vendor-recharts`；**未改首屏依赖**。
4. `check-bundle-size.mjs`：新增 `vendor-recharts-` 120 kB（沿用原 GraphPanel 图表额度）、GraphPanel 收紧至 20 kB；首屏预算 70 kB 未改。
5. `styles.css`：仅新增分析/12 段面板样式与窄屏抽屉高度，未改板书排版规则。

> 未改动 `SimulationResult` 类型、`chart-registry`、`frameUtils`、`engineExtraAccess`。

---

## 6. 回归与验证

### 6.1 命令与结果

```text
npm ci                                  # 基线
npm run build:core                      # OK
npm run precheck                        # 退出码 0
  ├─ typecheck                          # OK
  ├─ lint                               # 0 error（既有 19 warning）
  ├─ format:check                       # OK
  ├─ sweep:test + npm test              # 3890 passed
  ├─ test:bridge                        # OK
  ├─ count:check                        # OK（core 1315 / viz 2575 / 3890）
  ├─ build:viz + check:bundle           # 首屏 15.5 kB；懒 chunk 全通过
  ├─ check:publish                      # OK
  └─ selfcheck                          # 11 层 11 PASS
```

### 6.2 物理回归重点

- 22 个理论对照预设全部用**真实引擎**跑默认演示参数，断言相对误差 ≤ 容差（多数 ≤5%，普朗克常量 ≤2%）。
- 额外覆盖**斜抛默认参数**（v₀=20、θ=45°、h₀=2）：飞行时间与射程误差 ≤1%，修正了「只按 √(2h/g) 计算平抛时间」的隐患。
- 积分/拟合/周期估计均用解析函数构造断言（匀速积分 6 m、y=3x+1 拟合 R²=1、余弦周期 2 s）。

### 6.3 浏览器验收

脚本：[`scripts/verify-wp06-ui.cjs`](file:///workspace/physical-modelvis-zghhoczx/scripts/verify-wp06-ui.cjs)

- 六档视口：320×640、390×844、768×1024、1366×768、1440×900、1920×1080
- 深浅主题：`dark`、`light`
- 覆盖：分析面板（7 张卡片 + SVG 图表 + 单位文本）、12 段选择器（12 项）、观察现象关键帧（≥3）、数据记录写入
- 结果：**40/40 PASS**，控制台 **0 error**；修改前基线同脚本 **38/38 PASS**

---

## 7. 修改前后截图

目录（均已复制到共享目录，且**不进入累积补丁**）：

- `screens-after/`：**38 张 PNG + manifest.json**
  - `analysis_<视口>_<主题>.png`（12）
  - `analysis-cards_<视口>_<主题>.png`（12，滚动到读数/差值/切线/积分/拟合/对比/理论卡片）
  - `classroom_<视口>_<主题>.png`（12，12 段 · 观察现象）
  - `record_1440x900_<主题>.png`（2，数据记录行）
- `screens-before/`：**24 张 PNG + manifest.json**
  - `data_<视口>_<主题>-before.png`（12，旧版数据抽屉）
  - `classroom_<视口>_<主题>-before.png`（12，旧版 5 段教案）

命名规则：`<能力>_<宽>x<高>_<dark|light>.png`，基线文件带 `-before` 后缀。

---

## 8. 提交清单（23 个文件）

**新增（13）**

- `scripts/verify-wp06-ui.cjs`
- `visualization/src/analysis/{chartAnalysis,buildAnalysisSeries,theoryMetrics,analysisExport}.ts`
- `visualization/src/components/analysis/AnalysisWorkbench.tsx`
- `visualization/src/scenes/{teachingFlow,classroomFlows}.ts`
- `visualization/tests/analysis/{chart-analysis,theory-metrics,analysis-export}.test.ts`
- `visualization/tests/analysis/analysis-workbench.test.tsx`
- `visualization/tests/guidance/{teaching-flow.test.ts,classroom-script-panel.test.tsx}`

**修改（10）**

- `visualization/src/components/guidance/ClassroomScriptPanel.tsx`
- `visualization/src/components/workbench/{DataDrawer,WorkbenchScene}.tsx`
- `visualization/src/scenes/classroomScripts.ts`
- `visualization/src/styles.css`
- `visualization/vite.config.ts`
- `scripts/check-bundle-size.mjs`
- `README.md`、`docs/plan.md`（`count:sync` 测试数标记）

**本地提交**：`a1213fa feat(wp06): 实验数据分析工作台与 24 节 12 段教学闭环`（未推送）

**累积补丁**：`wp06-cumulative.patch`（`git diff 03c6d67 HEAD`，23 文件，+5280/−197，排除 `deliverables/`）

---

## 9. 交付物与校验

共享目录：`/home/trae/shared/stage3/wp06/`

- `WP06-REPORT.md`
- `wp06-cumulative.patch`
- `screens-after/`、`screens-before/`
- `SHA256SUMS.txt`

校验命令：

```bash
cd /home/trae/shared/stage3/wp06 && sha256sum -c SHA256SUMS.txt
```

---

## 10. 剩余问题与 WP07 建议

1. **3D 截图导出**：Three.js 画布未开启 `preserveDrawingBuffer`，当前 3D 场景导出回退为分析图表；WP07 可在「导出」动作内做一次性离屏渲染取帧，避免常开该选项带来性能回退。
2. **理论对照与参数快照**：理论值取当前 store 参数，实验值取最近一次结果；若用户改参后尚未重跑，会出现短暂口径不一致。建议 `SimulationResult.meta` 增加输入参数快照（引擎类型扩展需单独评审）。
3. **多曲线上限**：当前双纵轴同时显示 2 条曲线，第 3 条需切换；若课堂需要三量同屏，WP07 可增加第三轴或归一化副图。
4. **理论预设覆盖**：22/24 节有自动公式，`em-combined` 与 `hooke-law` 为手动输入；可补齐速度选择器与弹簧振子的可测指标。
5. **记录存储**：实验记录仅存本机 `localStorage`，跨设备/班级汇总需后端能力，超出当前纯前端边界。
6. **截图脚本**：验收脚本覆盖分析与教学主路径；WP07 可把「参数对比表」「缩放/平移前后」也纳入固定截图矩阵，便于视觉回归。
7. **测试数量标记**：已用 `npm run count:sync` 回写 README 与 `docs/plan.md`，后续新增用例需继续同步。
