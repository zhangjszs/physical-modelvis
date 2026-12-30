# 阶段 3 合并冲突清单 · WP06 × 阶段 2 合并树（含 P2 修复）

> 补丁：`/home/trae/shared/stage3/wp06/wp06-cumulative.patch`（23 文件）
> WP06 基线：`03c6d67`（`fa8d487` + 阶段 2 合并补丁，测试计数 **3825**）
> 目标树：`c64bb11`（阶段 2 合并 + 第二阶段 P2 修复，测试计数 **3826**）
> 合并结果提交：`01e324a`

---

## 1. 应用方式

```bash
git apply --reject /home/trae/shared/stage3/wp06/wp06-cumulative.patch
```

- **21 / 23 文件**直接应用成功（含 14 个新增文件与 7 个既有文件的改动）。
- **2 个文件**产生 `.rej`：`README.md`、`docs/plan.md`，均为测试计数标记行。
- 处理方式：删除 `.rej`，不采用任一侧数字，由 `npm run count:sync` 依合并后实测重写。`.rej` 未入库。

## 2. 冲突明细

| 文件 | 冲突位置 | WP06 侧 | 合并树侧（P2 修复后） | 最终采用 |
| --- | --- | --- | --- | --- |
| `README.md` | 第 15 行表格计数标记 | `core 1315 / viz 2575 / 总计 3890` | `core 1315 / viz 2511 / 总计 3826` | `core 1315 / viz 2576 / 总计 3891`（实测） |
| `README.md` | 第 206–210 行代码块 | `viz 2575 / Total 3890` | `viz 2511 / Total 3826` | `viz 2576 (142 files) / Total 3891`（实测） |
| `docs/plan.md` | 第 17 行计数标记 | `viz 2575 (142 files) = 3890 (2026-12-30 实测)` | `viz 2511 (136 files) = 3826 (2026-12-30 实测)` | `viz 2576 (142 files) = 3891 (2026-12-30 实测)` |

推导：合并树 3826（阶段 2 的 3825 + P2 一致性回归 1）+ WP06 新增 65 = **3891**；
其中 viz `2511 + 65 = 2576`，文件数 136 → 142。

## 3. 无冲突范围核对

- **源码无冲突**：WP06 未触碰 `physics-core/**`、`visualization/src/rendering/**`、
  `visualization/src/components/simulation3d/**`、`components/simulation/**`、`store/simulationStore.ts`。
- **测试无删除**：WP04 的 168 例板书测试、WP05 的 33 例 3D 测试、P2 的 1 例一致性回归全部保留；
  WP06 的 65 例（50 分析 + 15 教学）全部落地。
- **门禁未放宽**：`check-bundle-size.mjs` 的改动只是把图表库从 GraphPanel 拆到独立
  `vendor-recharts`（沿用原 120 kB 额度）并把 GraphPanel 收紧到 20 kB；首屏预算 70 kB 未改。
- **WP04/WP05 语义保留**：`vite.config.ts` 的 `vendor-board`、`scene-mechanics` manualChunks 原样保留，
  与 WP06 新增的 `vendor-recharts` 并列；`styles.css` 只新增分析/教学样式。

## 4. 结论

冲突均为测试计数快照，不涉及逻辑或物理语义；按“实测重写、取并集”解决，无文件被整体丢弃，
无测试被删除，无门禁被放宽。
