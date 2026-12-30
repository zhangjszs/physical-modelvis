# WP07 增量 3 最终 Delta 复核报告（D1–D6 修复验证）

> 角色：独立测试/验收（只读，不改业务代码）
> 仓库：`physical-modelvis`
> 基线：`fa8d487`
> 被测补丁：`/home/trae/shared/stage4/wp07-inc3-fix/wp07-inc3-cumulative.patch`（**177 文件**）
> 补丁 SHA256：`7dde61df9237e1edf5cf3d71e1e5873a2f93d8accc88224078cb1a2d255f3505`（`sha256sum -c` 全部 OK）
> 工作树：`/tmp/wp07-fix`（detached `fa8d487` + patch）、`/tmp/wp07-old`（旧 inc3 补丁）、`/tmp/wp07-inc2`（inc2-fix2 补丁）、`/tmp/base-fa8d487`（干净基线）
> 环境：Node v22.23.4 / Playwright 1.66.1 / Chromium 157；`vite preview :4173`

---

## 0. 最终结论

| 对象 | 结论 |
| --- | --- |
| **WP07 增量 3（自由实验台 UI）** | **PASS** |
| **WP07 整体** | **PASS**（附 3 条范围/环境备注，见 §6） |

D1–D6 全部按预期修复，独立复验 **17/17** 通过；开发者 41 项浏览器验收独立复跑 **41/41** 通过；`precheck` 退出 0、**4067** 测试、`count:check` 一致、golden 9/9、能力表 114、无 skip/only、fix 增量无删断言/放宽。

---

## 1. D1 全局阻尼 —— PASS

| 检查 | 实测 |
| --- | --- |
| 勾选立即生效 | 勾选后 `checked=true`，系数框 **不再禁用** |
| 系数自动 0.1 | 输入框与导出配置均为 `coefficient: 0.1` |
| 可调 | 改为 0.4 后配置/读数一致 |
| 真实衰减 | 播放 1.1 s，总机械能 **9.8 J → 5.552 J**（单调下降） |
| 取消再开启 | 关闭时 `{enabled:false, coefficient:0.4}`；再开启恢复 **0.4**（未回落到 0） |
| JSON 回归 | `enabled:true, coefficient:0` 仍被拒绝：`environment.damping.coefficient（阻尼已开启但系数为 0…）` |

现场截图：[D1-damping.png](evidence/D1-damping.png)。修复点：`setDamping` 开启时若系数 ≤0 取 `lastDampingCoefficient`（默认 0.1）；系数框仅按 `enabled` 禁用，开启后立即可编辑。

## 2. D2 旧误差表清空 —— PASS

- 解析解可用时运行对比：表存在（1 张）。
- 开启地面导致解析解不可用后：**旧表消失（0 张）**，面板只显示原因：
  `解析解不可用：物体在仿真时长内触地…误差对比需要独立参考解，因此已禁用。`
- 截图：[D2-comparison-cleared.png](evidence/D2-comparison-cleared.png)。

## 3. D3 机器精度显示 —— PASS

- RK4 5 档（substeps 1/2/4/8/16）第 4 列逐个单元格显示 **「机器精度」**（5/5）。
- 表中 **不再出现任何负阶**（旧版末档 −2.988 已消失）。
- Euler 仍显示数字阶 `1.000`；首行无前序档位显示 `—`。
- 机器精度解释段落存在（`free-lab-machine-precision`）。
- 截图：[D3-machine-precision.png](evidence/D3-machine-precision.png)。

## 4. D4 越界夹取提示 —— PASS

- 质量输入 `0` → 值变为 `0.1`，提示：
  **「质量 m 已调整到允许范围 0.1–10 kg（输入 0，采用 0.1）」**。
- 等待 1.2 s 后提示仍在（未被同一次提交的 notice 覆盖/清空）。
- 截图：[D4-clamp-notice.png](evidence/D4-clamp-notice.png)。

## 5. D5 范围与回归证据 —— PASS

| 检查 | 独立结果 |
| --- | --- |
| 118 场景逐点一致 | **属实**：在干净 `fa8d487` 用同一脚本重抓 123 场景，与当前 dump 逐点哈希比对：**118 一致 / 5 差异** |
| 5 场景 / 4 模型 | **属实**：`force-composition`(force-composition, 9.10e+1)、`sound-waveform`(sound-waveform, 结构差异)、`circuit`(circuit, 结构差异)、`photoresistor`(photoresistor, 3.00e+0)、`bulb-vi`(circuit, 结构差异) |
| inc3 相对 inc2 引擎零差异 | **属实**：`wp07-inc2-fix2` 树 vs 当前树 `physics-core/src` **`diff -rq` 无差异**；旧 inc3 树 vs 当前树亦无差异（fix 未碰引擎） |
| m11 四条断言恢复精确等式 | **属实**：`width → toBeCloseTo(slabW, 10)`、`x+width → toBeCloseTo(...)`、`y → toBeCloseTo(...)`、`height → toBeCloseTo(h,10)`（旧版 4 条范围断言已删除） |
| 50 ms 钳制说明覆盖 pendulum/projectile | **属实**：报告 §10.4 逐行列出 pendulum（1.000→0.05、0.250→0.05、5.000→0.15）与 projectile（0.750→0.05）；测试内亦有就地注释 |

说明：`golden 9/9` 的基线仍在补丁树上抓取，本身不能证明与 `fa8d487` 一致；本次用**干净基线快照比对**补上了这块证据，结论是「恰好 5 个既有场景因补丁内其他工作包（circuit/photoresistor/force-composition/sound-waveform 模型与 bulb-vi/circuit 场景）而变化，其余 118 个逐点一致」。

## 6. D6 取景与远距离拖拽 —— PASS

- `fitViewport` 最小视野 **4 m × 3 m**：默认配置独立复算跨度 ≥4/≥3，通过。
- 连续拖拽突破旧 ±0.5 m 夹取，物体初始位置 x 达到 **17.4066 m**（超过用户给的 ≈13.79），释放后物体仍位于画布内（screenX=406，画布宽 812）。
- 「适配内容」按钮存在，点击后只复位视野，**导出配置逐字节不变**。
- 截图：[D6-fit-viewport.png](evidence/D6-fit-viewport.png)。

---

## 7. 回归门禁

| 门禁 | 结果 |
| --- | --- |
| `npm run precheck` | **EXIT 0**（build:core → typecheck → lint → format → docs → sweep → test → bridge → count → build:viz → bundle → publish → selfcheck） |
| 测试数 | physics-core **1411**（142 文件）+ visualization **2656**（150 文件）= **4067** |
| `count:check` | 13 个数字 / 3 处标记与实跑一致 |
| golden / capability | golden **9/9**；`freeLabComparison` 3/3；能力表 **114**（17 用例） |
| 浏览器验收 | 开发者脚本 **41/41 PASS**（含六档视口×深浅主题、拖拽/分享/读数/控制台 0 error） |
| 自检/文档/发布 | selfcheck **11 层 11 PASS**；`check:docs` 0 断链；`check:publish` dry-run 通过 |
| skip/only | 全仓 **0** |
| 删断言/放宽 | fix 增量内无删断言；`m11-wave2` 由宽范围断言**加强**为精确等式；新增 D1/D2/D4/机器精度/对比清理用例。既有 `alpha-scattering` 的整串断言拆为等价子串断言（标签拆成两次绘制，前一轮已判定等价），`pendulum/projectile` 期望值随 50 ms 钳制改写并已书面说明 |
| 包体 | 首屏 **16.3/70 kB**；FreeLab **13.35 kB gzip**（check 13.0/60）；各懒 chunk 预算通过 |

---

## 8. 残留备注（不影响 PASS）

1. **补丁范围**：5 个场景/4 个模型的数值差异来自补丁内其他工作包，不属于自由实验台 UI；增量 3 段引擎零差异已被独立证实。若后续单独发版，建议在变更说明中列出这 5 个场景。
2. **golden 基线**：fixture 仍在补丁树生成；建议下一轮把基线快照固化为 `fa8d487` 的独立文件，避免自证。
3. **环境**：本次仍为 Node 22.23.4，`mise.toml` 要求 26；precheck 全绿，但浮点末位类断言在 Node 26 下未复跑。
4. FreeLab chunk 从 12.39 → **13.35 kB gzip**（新增 D1–D6 逻辑与对比辅助），仍远低于 60 kB 预算。

---

## 9. NOT_TESTED

非 Chromium 浏览器与移动触摸；Node 26；3D/组合实验台；多体高 substeps 性能；分享 URL 长度上限；localStorage 配额/坏存档；浮层重叠与无障碍；多标签并发；弹簧物体↔物体（未实现）；123 场景逐个浏览器交互（仅快照与导航）。

---

## 10. 证据

| 文件 | 内容 |
| --- | --- |
| [evidence/delta-results.json](evidence/delta-results.json) | D1–D4/D6 共 17 项独立断言逐项结果 |
| [evidence/D1-damping.png](evidence/D1-damping.png)、[D2](evidence/D2-comparison-cleared.png)、[D3](evidence/D3-machine-precision.png)、[D4](evidence/D4-clamp-notice.png)、[D6](evidence/D6-fit-viewport.png) | D1–D6 现场截图 |
| [evidence/dev-verify.log](evidence/dev-verify.log) | 41/41 浏览器验收日志（EXIT 0） |
| [evidence/scene-diff-118-5.md](evidence/scene-diff-118-5.md) | 干净 `fa8d487` vs 当前：118 一致 / 5 差异明细 |
| [evidence/inc3-engine-diff.log](evidence/inc3-engine-diff.log) | inc2→inc3、旧 inc3→fix 的 `physics-core/src` 零差异 |
| [evidence/precheck.log](evidence/precheck.log) | precheck 全量输出（EXIT 0） |
| [evidence/count.log](evidence/count.log) | 1411 / 2656 / 4067，文档一致 |
| [evidence/bundle.log](evidence/bundle.log) | 首屏 16.3/70，FreeLab 13.0/60 |
| [evidence/golden+comparison.log](evidence/golden+comparison.log) | golden 9/9 + 对比表 3/3 |
| [evidence/capability.log](evidence/capability.log) | 能力表 114（17 用例） |
| [evidence/screens/](evidence/screens) | 开发者 18 张验收截图 |

复现命令：`git worktree add --detach /tmp/wp07-fix fa8d487 && cd /tmp/wp07-fix && git apply <patch> && npm ci && npm run build:core && npm run build:viz && npm run precheck && npx vite preview --port 4173`，随后运行 `scripts/verify-free-lab.cjs` 与本次独立 delta 脚本。
