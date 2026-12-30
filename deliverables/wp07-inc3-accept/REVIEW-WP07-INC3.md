# WP07 增量 3 独立复审报告 — 自由实验台 UI

> 角色：独立测试/验收（只读，不改业务代码）
> 仓库：`physical-modelvis`
> 基线：`fa8d487`（`fix(optics): clarify demonstration timing and place labels at ray origins`）
> 被测补丁：`/home/trae/shared/stage4/wp07-inc3/wp07-inc3-cumulative.patch`
> 补丁 SHA256：`cecc8fc2003ac6682f084b9f534ed54ac4f983e14ea4214389f2286960ec544a`（`sha256sum -c SHA256SUMS.txt` 全部 OK）
> 复现工作树：`/tmp/wp07-inc3`（detached `fa8d487` + `git apply` 174 文件）
> 对照基线：`/tmp/base-fa8d487`（detached `fa8d487`，独立 `npm ci` + build）
> 验收时间：2026-12-30/31

---

## 0. 结论

| 对象 | 结论 | 说明 |
| --- | --- | --- |
| **WP07 增量 3（自由实验台 UI）** | **PARTIAL** | 主流程闭环成立（入口/创建编辑/播放/测量/历史/JSON/分享/求解器切换/六档视口全部通过），但 **「全局阻尼」在 UI 上无法开启**（勾选即回弹、系数框永久禁用），需求 2 的「重力/阻尼」只完成重力一半，属必修缺陷。另有 2 项易误读观察与 1 项校验口径偏差 |
| **WP07 整体** | **PARTIAL** | 增量 1/2 的引擎契约、golden 门禁与能力表通过；增量 3 有 1 个必修 UI 缺陷。**另有范围问题**：本「累积补丁」并非只含 WP07（含 WP06 图表分包、光学标签、播放时钟钳制、4 个模型 + 2 个场景改动），导致「123 场景行为不变」在补丁层面不成立（4 个场景默认输出相对 `fa8d487` 变化），且 golden 基线是在补丁树上重抓的，`golden 9/9` 不能自证与基线一致 |
| 独立浏览器断言 | **97 项，0 项意外失败** | 功能 74（含 1 项确认缺陷）、六档视口×主题 12、历史覆盖 7、物理抽查 4；另复核开发者脚本 35/35 |
| 静态/门禁 | **通过** | `npm run precheck` 退出 0；4048（1411 + 2637）；`count:check` 文档一致；`golden 9/9`；能力表 114；`selfcheck` 11 层全 PASS；`check:docs` 0 断链；`check:publish` dry-run OK |

**一句话**：功能面验收基本达标，但**阻尼入口是硬伤**；同时补丁范围与「123 场景不变」的证据链需要 Owner 澄清，在此之前不能给增量 3 / WP07 记 PASS。

---

## 1. 环境与复现

| 项 | 值 |
| --- | --- |
| 补丁应用 | `git apply` 无冲突，174 文件（+33134 / −2228） |
| 安装 | `npm ci` 324 packages |
| 构建 | `npm run build:core` → `npm run build:viz` 成功 |
| 预览 | `vite preview --port 4173`（被测）、`4174`（基线） |
| Node | **v22.23.4**（`mise.toml` 要求 26 —— 环境偏差，见 §8） |
| 浏览器 | Playwright 1.66.1 + Chromium/Chrome 157.0.8103.38（Linux, Xvfb） |
| 只读声明 | 未修改任何业务源码；仅 `/tmp` 工作树应用补丁、构建并在工作区 `deliverables/` 写入验收产物（Git 未跟踪） |

---

## 2. 逐项核验（对应用户 10 条）

### 1) 入口、123 导航与路由、懒 chunk、首屏预算 —— PASS

| 检查 | 结果 |
| --- | --- |
| 顶栏进入 | 「🧰 自由实验台」可见、可点击，进入后画布渲染 |
| 与基线目录逐项对比 | 基线 147 项 vs 被测 147 项，**文本与顺序完全一致**；唯一差异是新增「自由实验台」按钮；「🧪 组合实验台」始终 1 个 |
| 返回后 | 目录仍 147 项，路由/入口未变 |
| 懒加载 | 首屏资源中 **无** `FreeLab` chunk；进入后加载 `FreeLab-B_JLp01M.js` |
| chunk 体积 | 构建日志 38.64 kB / gzip **12.39 kB**；`check:bundle` 12.1 kB（预算 60） |
| 首屏预算 | 16.3 kB / 70 kB（`index.html 0.6 + css 14.4 + js 1.3`），未破 |
| 既有预算 | `vendor-physics` 172.5/185、`vendor-three` 147.7/175 均未放宽；实验层独立 `vendor-experiment` 16.8/60 |

### 2) 创建/编辑 —— **PARTIAL（阻尼缺陷）**

| 检查 | 结果 |
| --- | --- |
| ＋物体 / 删除 | 通过；删除最后一个被拒并提示「至少需要保留一个物体」 |
| 拖拽移动 | 通过；只改初始位置，一次拖拽 = 一步历史，撤销精确还原 |
| Shift+拖拽初速 | 通过；`vx/vy` 写入，换算符合 `Δ/(0.15 s)`（±3%，含视口夹取） |
| 质量/半径/位置/初速 | 通过；数值输入改 2.5 → 滑块同步 2.5；滑块拖到 3.5 → 输入同步 3.5（同一路径） |
| 重力 | 通过；开启时 `g=0` 被拒并给出 `environment.gravity.value` 路径 |
| **全局阻尼** | **FAIL（缺陷 D1）**：勾选「全局阻尼」立即回弹为未选中，提示 `environment.damping.coefficient（阻尼已开启但系数为 0…）`；而系数输入框又因 `enabled=false` 永久禁用，形成死锁。只能通过 JSON 导入 `enabled:true, coefficient>0` 才能开启（引擎与物理均正确，缺陷在 UI 入口） |
| 地面 μ/e | 通过；μ=0.3 / e=0.5 写入；开启地面后解析解自动降级 RK4 并给出原因 |
| 碰撞 | 通过；开关/恢复均可；等质量 `e=0.6` 对心碰撞读数 `v1=0.4 / v2=1.6`，与理论一致 |
| `pin` | 通过；t=1.0 s 位置保持 (0, 2) |
| `horizontal-guide` | 通过；t=1.0 s 时 x=1、y 保持 2 |
| 弹簧 | 通过；配置只有 `body + anchor`（物体↔固定锚点） |
| 非法值路径 | 仅跨字段/JSON 非法会按字段路径拒绝；数值控件越界是**静默夹取**（如质量 0→0.1），见 D4 |

### 3) 播放 —— PASS

| 检查 | 结果 |
| --- | --- |
| 单一时间源 | 源码核对：free-lab 目录内唯一计时入口是 `requestAnimationFrame → advance() → PlaybackController.tick`；无 `setInterval`/`Date.now`/第二时钟 |
| 播放/暂停 | 播放 0.8 s 推进到 t≈0.80；暂停后 0.6 s 内时间与读数**逐字不变** |
| 重置/单步 | 重置=0；前进一步=+0.01 s（dt）；后退一步=0 |
| 进度/速度 | 进度条可 seek；4× 档 0.45 s 墙钟推进到 1.78 s |
| seek 一致性 | 拖到 0.617 s 被吸附到采样帧 0.620 s，画布重绘 8 647 px，读数 `y=0.116 / v=6.076` 与解析解一致；读数帧 #62 同步 |
| 说明 | 时间轴按输出采样帧量化（0.617→0.620），与「读数取最近帧」口径一致 |

### 4) 测量 —— PASS

| 检查 | 结果 |
| --- | --- |
| 8 件工具 | 坐标尺/速度计/秒表/弹簧测力计/支持力/摩擦力/能量表/动量计全部渲染，读数带单位 `m / m/s / s / N / J / kg·m/s` |
| 最近帧 | 读数 = `round(t/dt)` 帧；t=1.001 与 1.004 同为 #100，读数逐字相同 |
| 与解析值抽查（地面关、自由落体 y₀=2, g=9.8） | 高度 y(1)=-2.900 vs 解析 -2.900；速率 v(1)=9.800 vs 9.800；总机械能 19.600 vs ½mv²+mgy=19.600；\|p_y\|=9.800 vs mv=9.800 |
| 弹簧 | y(t)=1.500,1.127,0.603,0.739,1.303,1.462,1.087 → 非单调、围绕解析平衡 1.01 m 振动（中点 1.051）；弹力 11.373 N |
| 全关/全开 | 全关后无读数行；全开恢复 |

### 5) 历史 —— PASS

| 检查 | 结果 |
| --- | --- |
| 深度 | 65 次编辑后撤销计数封顶 **60** |
| 60 步撤销/重做 | 60 次撤销后质量精确回到 1.5 且栈耗尽（0）；60 次重做回到 7.5 |
| 手势合并 | 一次滑块拖动（多次 onChange）= **1** 步 |
| 空手势 | 原地按下松开不产生历史步 |
| 覆盖 | 创建/删除/参数/拖拽/约束(pin)/弹簧 七类编辑各自撤销一步即还原（7/7） |

### 6) JSON 与分享 —— PASS

| 检查 | 结果 |
| --- | --- |
| 严格拒绝 | 注入 `legacyField` 与 `bodies[0].position.z` → 导入失败，**两条路径全部列出**；配置未被修改 |
| ignore 模式 | 导入成功，`ignoredPaths：legacyField、bodies[0].position.z` 显示在面板 |
| 导出 | 纯配置，无未知字段 |
| 分享链接 | `#free-lab=<token>`（不新增 path 路由）；新页面打开复现质量 2.5；**刷新后仍在实验台且质量 2.5** |

### 7) Solver —— PASS（2 项观察）

| 检查 | 结果 |
| --- | --- |
| analytical/euler/rk4 切换 | 切换后导出 JSON **逐字节相同**（配置不变），画面重绘 |
| 误差表 | 10 行（euler/rk4 × substeps 1/2/4/8/16），参考分支 `free-2d`；RK4 末档误差 8.17e-13、Euler 实测阶 1.000 |
| 参考解独立性 | 源码核对 + 表格文案：参考解只能是解析闭式解；解析不可用时 `SolverUnavailableError` 拒绝用数值解自证 |
| 解析不可用时 | 按钮禁用，提示「解析解不可用：…误差对比需要独立参考解，因此已禁用」 |
| 观察 D2 | 禁用后**旧误差表仍留在面板**（未清空），易被误读为当前配置有效 |
| 观察 D3 | RK4 高 substeps 的「实测阶」显示 **−2.988**：误差已到 1e-13 舍入噪声，表格未提示该含义 |

### 8) 六档视口 × 深浅主题 —— PASS

12/12 通过：320×640、390×844、768×1024、1366×768、1440×900、1920×1080 × dark/light；
无横向溢出（`scrollWidth == clientWidth`），画布 302×258 → 1292×888，主题类正确，**0 console error / 0 pageerror**。
截图见 [evidence/screens](evidence/screens)。

拖拽边界行为（如实）：默认配置轨迹 x 恒为 0，视口 x 仅 [-0.5, 0.5]，拖到画布外会被**夹到视口边界**（实测 `x=0.5, y=3.94`），不会丢失物体；Shift 拖拽初速同样被夹取（vx 上限 3.333 m/s）。这是报告已声明的限制，但横向可拖范围很窄，建议后续做相机平移或放大边距。

### 9) 回归门禁 —— PARTIAL

| 检查 | 结果 |
| --- | --- |
| `precheck` | **退出码 0**（build:core → typecheck → lint → format → docs → sweep → test → bridge → count:check → build:viz → bundle → publish → selfcheck） |
| 测试数 | 1411（142 文件）+ 2637（149 文件）= **4048**，`count:check` 文档 13 个数字/3 处标记一致 |
| golden | `solver-golden-parity.test.ts` **9/9 通过**（123 场景元数据 + 逐点容差） |
| 能力表 | `solver-capabilities.test.ts` 17/17 通过，`MODEL_TYPES`/`CAPABILITIES` 均 **114**；`docs/wp07/SOLVER-CAPABILITY-TABLE.md` 合计 114 |
| 自检 | `selfcheck` 11 层 11 PASS；`check:docs` 58 文件 0 断链；`check:publish` dry-run 通过 |
| skip/only | 全仓 `it.skip/it.todo/it.only` 计数 **0** |
| **断言改动** | 补丁修改了 4 个既有测试文件：`alpha-scattering-board`（5 条整串断言拆为 10 条子串断言，等价）；`m11-wave2`（删除 4 条几何断言并替换为更宽的 4 条，**属放宽**）；`pendulum/projectile-playback-store`（期望值 0.25→0.05 等，因新增 50 ms 单帧钳制，属行为变更后的适配） |
| **场景数值变化** | 用同一 golden 脚本在干净 `fa8d487` 重建基线后比对：**4/123 场景默认输出变化**（见下表），与报告「未改一行模型与场景」不一致 |
| **golden 基线自证** | `wp07-solver-golden.json` 是补丁新增文件、在补丁树上抓取；因此 `golden 9/9` 只能证明"此后不再漂移"，**不能证明与 `fa8d487` 一致** |

| 场景 | 模型 | 最大相对差 | 位置 |
| --- | --- | --- | --- |
| force-composition | force-composition | **170.7%** | traj0[2] 字段 6 |
| photoresistor | photoresistor | 75.0% | traj0[0] 字段 4 |
| bulb-vi | circuit | 9.86% | chart `vx_t[8]` |
| circuit | circuit | 7.69% | chart `vx_t[2]` |

原因：补丁修改了 `physics-core/src/models/{circuit,force-composition,photoresistor,sound-waveform}.ts` 与 `visualization/src/scenes/{classroomScripts,cavendish,force-composition}`（7 文件）。这些改动**不属于增量 3 的自由实验台 UI**（随补丁混入），但既然交付形态是「一个累积补丁」，复审只能按补丁整体判定：**「123 场景行为不变」不成立**；123 场景 ID 集合与目录导航本身未变（已逐项比对）。

### 10) 弹簧「仅物体↔锚点」如实性 —— PASS

- 配置 schema 只有 `{ body, anchor, stiffness, naturalLength, damping }`，UI 标题写明「弹簧（连物体与固定锚点）」，没有双体弹簧入口，也没有假装支持。
- 画面弹簧折线由**当前帧物体位置 + 锚点**绘制（`rendering.ts`），不存在用 CSS/定时器伪造振动。
- 物理核对：自由落体 + 弹簧的 y(t) 呈非单调振动并围绕解析平衡 `y_eq = a − L₀ − mg/k = 1.01 m`（实测中点 1.051 m），弹力读数 11.373 N 与 `k·Δx` 一致。
- 需求原文「物体间或锚点」中的**物体↔物体未实现**，属已知部分完成项（引擎契约限制）。

---

## 3. 缺陷与观察清单

### D1（必修）全局阻尼在 UI 上不可开启

- **复现**：进入自由实验台 → 右侧「🌍 环境」→ 勾选「全局阻尼 F = −c·v」。
- **预期**：开启阻尼后可调节系数 c（或开启时自动给非零默认值）。
- **实际**：勾选立即回弹为未勾选；提示
  `参数被拒绝：…environment.damping.coefficient（阻尼已开启但系数为 0；如不要阻尼请关闭 damping.enabled）`；
  且「阻尼系数 c」输入框因 `disabled={!enabled}` 永久禁用，用户无路可走。
- **唯一绕过**：导出 JSON → 手改 `environment.damping = { enabled: true, coefficient: 0.4 }` → 导入（导入后 UI 正常显示、物理正确 v(1)=0.736≈2e⁻¹）。
- **现场截图**：[06-damping-defect.png](evidence/screens/06-damping-defect.png)（开关未勾选、系数滑块置灰、红色提示带字段路径）；JSON 导入后可用的对照见 [02-damping-json-import.png](evidence/screens/02-damping-json-import.png)。
- **定位**：`visualization/src/components/free-lab/FreeLabInspector.tsx:173-190` 的 `disabled={!environment.damping.enabled}` 与 `physics-core/src/experiment/free-lab/config.ts:534-539` 的跨字段拒绝互相锁死。
- **建议**：开启时若 c=0 自动补默认值（如 0.1）；或允许在禁用态编辑系数；或把「开启但系数 0」的拒绝下移到求解前提示。

### D2（次要）解析解不可用后旧误差表未清空

`setGround`/`commit` 不清 `comparison`，`SolverPanel` 在按钮禁用时仍渲染旧表。建议在配置变化或参考解不可用时清空并提示"对比结果已失效"。

### D3（次要）RK4「实测阶」在噪声水平显示负值

RK4 误差已到 1e-13（机器精度），`observedOrder` 为 `-2.988`。建议误差 ≤ 1e-10 时显示「≈机器精度」或 `—`，避免课堂误读为"阶数为负"。

### D4（口径）数值控件越界静默夹取，不按字段路径拒绝

`NumberField.emitClamped` 在 `[min,max]` 截断（质量 0→0.1、位置 11→5），store 收不到非法值，因此不会给路径提示；只有"结构合法但物理矛盾"（g=0 且开启、c=0 且开启）与 JSON 未知字段才会按路径拒绝。与需求「非法值按字段路径拒绝」的字面要求存在偏差，需产品确认是否接受"控件层夹取"。

### D5（范围/证据）累积补丁含非 WP07 改动，且 golden 自证

见 §2.9：WP06 图表分包、光学标签、播放 50 ms 钳制、4 模型 + 2 场景改动都在同一补丁里；golden 基线在补丁树重抓；4 个场景相对 `fa8d487` 数值变化。**建议**：拆分补丁，或明确这些改动已由其他 WP 验收；golden 基线改为在 `fa8d487` 上抓取并提交为独立基线。

### D6（已声明限制）画布视口夹取导致横向可编辑范围过窄

默认配置视口 x∈[-0.5, 0.5]、y∈[-21.54, 3.94]，拖拽/Shift 初速均被夹在边界；本次如实复现（`x=0.5, y=3.94`），不视为缺陷，但建议后续做相机平移。

---

## 4. 与开发者报告（`WP07-INCREMENT3-REPORT.md`）的差异

| 报告表述 | 复审结果 |
| --- | --- |
| 「重力、全局阻尼」可编辑 | 重力可；**阻尼 UI 不可开启**（D1），报告未披露 |
| 「123 个实验未改一行模型与场景」 | 累积补丁层面**不成立**：7 个模型/场景文件改动，4 场景数值变化（D5）。若仅指增量 3 段可能成立，但补丁无法分离 |
| 「golden 9 例对拍通过（证明 123 场景未变）」 | 测试通过，但基线在补丁树重抓，**不能自证与 `fa8d487` 一致** |
| 「未删测试、未降阈值」 | 无删除/skip/only；但 `m11-wave2` 有 4 条几何断言被更宽断言替换（放宽），播放类期望值随 50 ms 钳制改变 |
| 误差对比表 | 参考解确为解析解、无自证；但旧表残留（D2）、RK4 负阶未提示（D3）报告未列 |
| 35 项浏览器验收 | 本次独立复跑 **35/35 PASS**，与报告一致；但该脚本未覆盖阻尼开启，故未发现 D1 |

---

## 5. WP07 整体状态

- **增量 1（求解器路由/契约）**：门禁与 114 能力表、golden 9/9 通过，未见回归（本次未重做其全部专项）。
- **增量 2（实验契约/引擎）**：自由实验台引擎行为抽查正确（自由落体、弹簧振动、碰撞、地面反弹/摩擦、阻尼），单位与守恒量成立。
- **增量 3（UI）**：**PARTIAL** —— 主流程闭环可用，但 D1 使「阻尼」这一需求项在 UI 上不可达；D2/D3/D4 影响可读性与校验口径；D5 影响"123 场景不变"的结论。
- **结论**：**WP07 整体 PARTIAL**。修复 D1（并澄清 D5 的补丁范围/基线口径）后可复评 PASS；D2/D3/D4 建议同批修复。

---

## 6. NOT_TESTED 清单（明确未覆盖）

1. **Node 26**：实际用 Node 22.23.4 运行（`mise.toml` 要求 26）。precheck 全绿，但 V8 版本差异对浮点末位/哈希类断言有潜在影响（仓库已有 `GOLDEN-DETERMINISM.md` 记录）。
2. **非 Chromium 浏览器**：Firefox/Safari、真机 iOS/Android、触摸/手写笔拖拽未测。
3. **3D 与组合实验台**：自由实验台仅 2D；Three.js 器材、组合实验台联动未回归。
4. **性能**：多体 + 高 substeps 的误差对比同步计算卡顿、超长轨迹内存、长时播放掉帧未量化。
5. **分享链接长度上限**：大配置（多物体/多弹簧）base64url 长度接近 URL 限制时的行为未测。
6. **存储异常**：localStorage 配额满/隐私模式/坏存档（代码有 try/catch，未做真实故障注入）。
7. **画布浮层**：多物体读数重叠、缩放/拖动、避让未测；HC/无障碍（键盘操作、屏幕阅读器）未测。
8. **跨会话/多标签**：两个标签同时编辑同一配置的 last-write-wins 行为未测；后台标签节流下的时间轴表现仅从代码钳制推断。
9. **弹簧物体↔物体**：未实现，未测（需求原文含"物体间"）。
10. **123 场景逐个 UI 渲染**：只验证了 scene ID 集合/导航一致与默认数值（4 个场景有差异），未逐场景跑浏览器交互。

---

## 7. 证据清单

| 文件 | 内容 |
| --- | --- |
| [evidence/functional-results.json](evidence/functional-results.json) | 74 项功能断言逐项结果（含 D1/D2/D3 观察） |
| [evidence/layout-results.json](evidence/layout-results.json) | 六档视口 × 深浅主题 12 项（溢出/画布尺寸/console） |
| [evidence/history.log](evidence/history.log) | 历史覆盖 7/7（创建/删除/参数/拖拽/约束/弹簧 + 重做） |
| [evidence/physics-sanity.log](evidence/physics-sanity.log) | 碰撞/地面反弹/摩擦/阻尼物理抽查 |
| [evidence/baseline-nav.log](evidence/baseline-nav.log) | 基线 vs 被测目录 147 项逐项一致 |
| [evidence/golden-vs-baseline.log](evidence/golden-vs-baseline.log) | 在 `fa8d487` 重抓 golden 与补丁基线比对 → 4 场景差异 |
| [evidence/golden-test.log](evidence/golden-test.log) | golden 9/9 |
| [evidence/capability-test.log](evidence/capability-test.log) | 能力表 114（17 用例） |
| [evidence/precheck.log](evidence/precheck.log) | `npm run precheck` 全量输出，EXIT:0 |
| [evidence/count.log](evidence/count.log) | 1411 / 2637 / 4048，文档一致 |
| [evidence/bundle.log](evidence/bundle.log) | 首屏 16.3/70 kB；FreeLab 12.1 kB；各懒 chunk 预算 |
| [evidence/dev-verify.log](evidence/dev-verify.log) | 开发者 35 项脚本独立复跑 35/35 |
| [evidence/verify-free-lab-result.json](evidence/verify-free-lab-result.json) | 上述脚本机器可读结果 |
| [evidence/environment.log](evidence/environment.log) | Node/Playwright/Chrome 版本、补丁哈希、工作树路径 |
| [evidence/screens/](evidence/screens) | 35 张截图：功能 6（含阻尼缺陷现场）+ 六档×双主题 12 + 开发者脚本 17 |

---

## 8. 复现命令（本次实际执行）

```bash
git worktree add --detach /tmp/wp07-inc3 fa8d487
cd /tmp/wp07-inc3
git apply /home/trae/shared/stage4/wp07-inc3/wp07-inc3-cumulative.patch
npm ci
npm run build:core && npm run build:viz
npm run precheck                 # EXIT 0
cd visualization && npx vite preview --port 4173 --strictPort &
node scripts/verify-free-lab.cjs # 35/35
# 独立脚本（本次编写，位于 /tmp/accept）：functional / layout / history / physics-sanity / baseline-nav / compare-golden
```
