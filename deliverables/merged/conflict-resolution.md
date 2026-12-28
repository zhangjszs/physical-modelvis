# WP05 合并冲突解决清单（阶段 2 · WP04 × WP05）

> 合并方式：在 WP04 分支 `trae/agent-0ed75c0b15944453`（HEAD `b94b13c`）上
> `git apply --reject /home/trae/shared/stage2/wp05/wp05-cumulative.patch`
> 合并提交：`3f373a3 merge(wp05): 合并 3D 器材交互升级与 WP04 2D 板书体系`
> 基线：`fa8d487`（stage1）→ `1bb0efe`（WP02/WP03）→ `f3d6d81`（WP04）→ `b94b13c`（WP04 证据）→ `3f373a3`（WP05 合并）

## 1. 结论

| 类别 | 数量 | 说明 |
| --- | --- | --- |
| 补丁涉及文件 | 24 + 2 | 22 个改动 + 8 个新增源码/测试/脚本，另有 2 个文档 |
| Git 冲突文件 | **2** | `README.md`、`docs/plan.md` |
| 源码 / 测试冲突 | **0** | WP05 未触碰 WP04 的 `rendering/**`、`boardLayout`、`boardKit`、`SimulationCanvas` |
| 删除任一方测试 | 无 | 合并后测试只增不减 |
| 放宽门禁 | 无 | 预算、计数、自检全部保持原阈值 |

`git apply --reject` 只在上述 2 个文档上留下 `.rej`，源码与测试全部干净应用；`.rej` 文件已删除，未进入任何提交。

## 2. 冲突逐条处理

### 2.1 `README.md`（2 处，均为测试计数标记行）

| 位置 | WP04 侧（当前分支） | WP05 补丁侧 | 处理 |
| --- | --- | --- | --- |
| 第 18 行 `<!-- test-count -->` | core 1315 / viz **2477** / 总计 **3792** | core 1315 / viz **2342** / 总计 **3657** | 取并集后由 `npm run count:sync` 依实测重写 |
| 第 208–210 行代码块 | viz 2477（132 files）/ Total 3792 | viz 2342（133 files）/ Total 3657 | 同上 |

### 2.2 `docs/plan.md`（1 处）

| 位置 | WP04 侧 | WP05 补丁侧 | 处理 |
| --- | --- | --- | --- |
| `- 测试数: ... <!-- test-count -->` | core 1315 (135) + viz 2477 (132) = 3792 | core 1315 (135) + viz 2342 (133) = 3657 | 取并集后由 `count:sync` 重写 |

### 2.3 解决逻辑（不是"任选一方"）

两条计数来自不同基线，都不适用于合并结果，因此**既不采用 2477/3792，也不采用 2342/3657**：

```
WP05 基线 viz 2309
  + WP04 新增 168 例 = 2477（WP04 侧数值）
  + WP05 新增  33 例 = 2510（合并实测）
core 1315 不变
合计 1315 + 2510 = 3825   （= 3792 + 33）
```

- 由 `npm run count:sync` 读取真实测试统计重写标记，避免手写漂移；
- `npm run count:check` 在 `precheck` 中通过，证明标记与实测一致；
- 三方数值可交叉验证：`3792 + 33 = 3825`，`2309 + 168 + 33 = 2510`。

## 3. 语义并集核对（确认"互不覆盖"）

| 关注点 | WP04 侧 | WP05 侧 | 合并后 |
| --- | --- | --- | --- |
| 2D 板书布局 | `rendering/boardLayout.ts`、`boardKit.ts`、15 场景迁移 | 未涉及 | 原样保留（60 张截图与 WP04 逐字节一致） |
| 2D 画布 | `components/simulation/SimulationCanvas.tsx` | 未涉及 | 未改动 |
| 3D 器材 | 未涉及 | `simulation3d/**`、rigs、`EquipmentStage`、`StageRenderer` | 全部落地 |
| 工作台 | 无冲突 | `SceneStage` / `WorkbenchScene` / `useSceneSimulation` | WP05 版（含 `onFallback(reason, { deviceLevel })`） |
| Store / 类型 | 无冲突 | `stageEditEpoch`、`applyStageEdit`、`__physvisStore` | WP05 版，未改动 2D 语义 |
| 样式 | 无冲突 | `styles.css` 增量类 | 保留，2D 截图零差异 |
| 测试 | 168 例板书测试 | 33 例 3D 测试 | **全部保留，合计 +201** |

## 4. 未解决 / 需关注

无阻塞项。尚未推送（无远端凭证），补丁已在干净 `fa8d487` 工作树验证可 `git apply`。
