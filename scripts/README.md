# 自动化验证与自检脚本 (Scripts)

本目录包含 PhysVis 的物理引擎多层自检、自动化端到端冒烟测试以及浏览器环境校验脚本。

---

## 📋 脚本全览

| 脚本文件 | 运行时 | 主要职责 | 依赖条件 |
| :--- | :--- | :--- | :--- |
| `self-check.mjs` | Node.js | **11 层物理自检** (L0-L6 + L8-L11；无 L7)：验证物理常数、守恒律、单源真理契约、公式漂移、输出 NaN 及 694+ 极限参数数值鲁棒性 | 无需外部服务，直接运行 |
| `count-tests.mjs` | Node.js | **测试数统计单源**：实跑 core+viz 并输出测试数；`--check` 校验 README/plan 三处标记行与实跑一致（precheck/CI 内置），`--write` 回写；`--from-report` 复用已有报告不重跑 | 依赖已产出的 vitest JSON 报告（`.scratch/`） |
| `verify-3d-smoke.cjs` | Playwright | **3D 实验仪器冒烟**：测试 14 个代表性 3D/2D 场景双轮切换与 Rig 渲染稳定性 | 需本地 Dev Server 运行中 |
| `verify-e1-render-smoke.cjs` | Playwright | **基础 2D 渲染冒烟**：验证抛体、自由落体、机械波、分子扩散、布朗运动真实绘制 | 需本地 Dev Server 运行中 |
| `verify-guidance-smoke.cjs` | Playwright | **课堂引导系统冒烟**：验证引导面板步进、回退、关闭及场景重定向 | 需本地 Dev Server 运行中 |
| `verify-scientific-playback-smoke.cjs` | Playwright | **科学图形同帧回归**：平抛数值及切视图、单摆 CSV 缺测、W23 Gallery 两源与录制分包失败回退、W15 暗亮同帧与 200% 等效视口（720×450 CSS、DPR 2）、390×844 单摆与光电管触控仿真 | CI 使用生产构建预览；本地指定 `BASE_URL` |
| `verify-playback-rollback.mjs` | Node.js | **生产回退构建矩阵**：单独禁用单摆、平抛或碰撞的托管时间轴，逐项执行录制源依赖及原有包体门禁 | 先 `npm ci` 和 `npm run build:core`；不覆盖默认 `dist` |
| `verify-playback-consistency.cjs` | Playwright | **播放中四消费者同刻一致**：1x 播放并在中途注入 600 ms 主线程阻塞，逐帧对比画布读数、滑块、图表游标与 3D 读数；校验画布总时长与滑块 `max` 同源、暂停收敛、切 3D 不丢时间 | CI 使用生产构建预览；本地指定 `BASE_URL`，报告写 `PB_OUT` |
| `verify-stage-lifecycle.cjs` | Playwright | **20 轮单摆 ↔ 平抛**：每次等待目标 3D 读数和实际绘制，检查单一 Canvas、复用上下文及 2D 退出回收 | CI 在生产预览以系统字体运行；本地指定 `BASE_URL` |
| `verify-composition-field-playback.cjs` | Playwright | **组合场回放诊断**：观察场线几何与轨迹替换；校验桌面游标、环视、拖放与松手，以及 390×844 触控回放、暂停恢复与环视 | `BASE_URL` 和 `DIST_DIR` 指向同一份本地生产构建 |
| `verify-dense-series.cjs` | Playwright | **高密曲线对拍**：独立 SVG 中的峰谷、缺测断线、原始游标和按需加载 | CI 使用同一生产构建预览；本地指定 `BASE_URL` |
| `verify-ocr-mount.cjs` | Playwright | **OCR 拍照解题挂载冒烟**：验证入口按钮、弹窗打开、识别状态流转与关闭 | 需本地 Dev Server 运行中 |
| `verify-3d-scene-switching.js` | 浏览器控制台 | **全量场景切换测试**：零依赖脚本，在浏览器 DevTools 控制台直接执行，全自动化遍历 123 个场景 | 浏览器控制台直接执行 |
| `capture-screenshots.mjs` | Playwright | **README 界面演示截图一键复采**：自构建生产产物 + 自起停 `vite preview`，采集 6 张关键界面到 `docs/screenshots/`（两遍复采逐字节一致） | 需 playwright 与系统中文字体 |

---

## 🚀 运行方式

### 1. 物理引擎 11 层自检 (本地门禁与 CI 核心)

```bash
# 通过 npm 一键调用
npm run selfcheck

# 或直接使用 Node 运行
node scripts/self-check.mjs
```

> **注意**：修改 `physics-core/src/**` 源码后，需先执行 `npm run build:core`（重建 dist），再运行自检。

---

### 2. 测试数统计与文档一致性校验 (本地门禁与 CI 核心)

统计口径来自各包 `npm test` 产出的 vitest JSON 报告；文档三处测试数以 `<!-- test-count -->` 标记定位（README 顶部行、README 测试覆盖块、`docs/plan.md` 当前测试数行），不触碰 plan.md 中的历史测试数快照。

```bash
npm run count          # 实跑 core+viz 并输出统计
npm run count:check    # 校验三处与实跑一致 (precheck/CI 内置, 只读已有报告不重跑)
npm run count:sync     # 实跑并回写文档三处标记行
```

> **注意**：报告只由全量 `npm test` 产出；`self-check.mjs` 的分层调用已改为直接跑 vitest、不写该报告，故任何顺序下 `count:check --from-report` 校验到的都是全量结果。

---

### 3. Playwright 自动化冒烟测试

冒烟测试通过无头浏览器模拟真实用户操作，检测 Canvas/Three.js 渲染上下文是否出现未捕获异常。

**W25–26 回退构建。** 在根目录先运行 `npm ci` 和 `npm run build:core`，再运行 `node scripts/verify-playback-rollback.mjs`。三项分别只关一个开关，各自在临时目录按 `/physical-modelvis/` 构建；不修改默认构建。主 CI 在默认包体检查之后自动运行同一命令；它不替代 `npm run precheck` 或浏览器验收。播放所有权与旧路径单步另外由 `playback-rollback-store.test.ts` 验证。

**W15 单摆生产复演。** 用 `npm run build:viz` 后启动 `npm run -w visualization preview`，再运行 `BASE_URL=http://localhost:4173/ node scripts/verify-scientific-playback-smoke.cjs`；若构建使用子路径，`BASE_URL` 也须带同一子路径。W15 段用 720×450 CSS 视口、DPR 2 模拟 1440×900 在 200% 缩放下的可用空间，不等同于真机或浏览器菜单缩放。输出暗/亮读数、主读数与控件矩形、交集面积和实际 DPR。另在 390×844、DPR 2 的 Chromium 触控仿真下点击进入／退出 CSV 示例，对精确设置的正向与反向游标校验读数、缺测时隐藏的 HUD 和速度箭头、图表断线；不替代实体手机。

**W20–22 光电管触控。** 同一脚本在 390×844 CSS、DPR 2 下点按阴极 K、阳极 A、再次点按复位，核对教学说明、导览与播放条不重叠，以及 1 s 时的扫频游标、CanvasTexture 标牌数值和定性逸出状态在展示过渡前后不变。不测定量电流或实体手机。

修前 `d53ffef` 的同尺寸复现中，读数面板底边为 432 px，压进顶部为 386 px 的播放条；打开数据后舞台仅剩 3 px。探针还检查面板在舞台和工作区的裁切边界，避免只核对视口而漏报。

**运行步骤：**
1. 先在一个终端启动前端服务：
   ```bash
   cd visualization
   npm run dev -- --port 3000
   ```
2. 在另一个终端执行对应冒烟测试：
   ```bash
   # 3D 实验仪器冒烟
   npm run test:smoke:3d        # 或 node scripts/verify-3d-smoke.cjs

   # 核心渲染冒烟
   npm run test:smoke:render    # 或 node scripts/verify-e1-render-smoke.cjs

   # 课堂引导流程冒烟
   npm run test:smoke:guidance  # 或 node scripts/verify-guidance-smoke.cjs

   # OCR 拍照解题面板冒烟
   npm run test:smoke:ocr       # 或 node scripts/verify-ocr-mount.cjs
   ```

---

### 4. 浏览器控制台 123 全场景遍历 (`verify-3d-scene-switching.js`)

适用于本地重构 3D Rig 或切换机制时的快速视觉与性能体检：
1. 启动并打开前端应用（例如 `http://localhost:5173` 或 `http://localhost:3000`）。
2. 按 `F12` 打开浏览器开发者工具，切换到 **Console** 面板。
3. 复制 `scripts/verify-3d-scene-switching.js` 全部内容，粘贴到控制台并回车。
4. 脚本将自动遍历 123 个场景，并在控制台输出每一个场景的切换耗时、渲染模式及最终统计。

### 5. 3D 舞台资源生命周期（20 轮往返）

启动一份生产构建的 Vite 预览；按实际预览路径设置 `BASE_URL`：

```sh
BASE_URL=http://127.0.0.1:4173/physical-modelvis/ node scripts/verify-stage-lifecycle.cjs
```

若环境无法访问 Inter 外部样式表，可单独复跑资源生命周期：给同一命令加
`STAGE_LIFECYCLE_FONT_MODE=system`。它只在探针浏览器内用空 CSS 替换当前页面的
Inter 样式表，要求恰好命中一次，并在 JSON 中记录 `fontMode` 与 `fontResponses`。
仍严格检查所有浏览器错误、上下文计数与绘制；默认联网模式不变。此模式不验证外部字体、
字体版式或真机 GPU 帧时。

可用 `BROWSER_EXECUTABLE` 指定 Chromium。输出 JSON 包含每次切换中实际绘制过的 WebGL2 上下文累计数、已经离开 DOM 且收到丢失事件的上下文数量和舞台 Canvas 数。两种 3D 场景间切换时，上下文创建与丢失累计数应保持不变；切回 2D 应恰好释放当前一个已绘制的 3D 上下文；主动卸载与舞台仍挂载时的意外丢失分别记录。这是资源生命周期软件回归，不测显存，也不能代替桌面 GPU 或实体手机验收。

### 6. 123 场景连续巡检（不刷新）

渲染器跨 3D 场景复用后，可对同一份生产预览启用连续会话，避免每 20 个场景的整页刷新清掉累积问题：

```sh
QA_CONTINUOUS=1 QA_STRICT=error QA_BASE=http://127.0.0.1:4173/physical-modelvis/ node scripts/verify-qa-sweep.cjs
```

报告应显示 `session.reloads = 0` 且 `session.documentsLoaded = 1`；活跃舞台意外丢失 WebGL 上下文或浏览器报告达到上下文上限时，`session.stageContextFindings` 记录场景并使探针失败。切换到 2D 后主动释放 Canvas 不算异常。默认巡检和 CI 口径不变；这不是显存或真机帧时测量。

每场景报告的 `playback` 分别记录主时间轴是否实际推进、暂停或自然播完后是否稳定、拖到末尾的目标与实测值。无仿真结果、时间轴因此禁用时标为 `skip`，不会计入通过。静态场景若有演示时间轴，仍检查控件行为，不把演示秒数当成物理结果。抽屉打开时也只校验工作台的主滑块。
