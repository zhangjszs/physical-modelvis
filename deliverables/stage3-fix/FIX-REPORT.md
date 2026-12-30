# 阶段 3 缺陷修复报告 · C12 分析截图取源 + 关键帧越界定位

> 仓库：`physical-modelvis`（PhysVis）
> 修复提交：`662a21d fix(stage3): 修正分析截图取源与关键帧越界定位`
> 基线：`388e23d`（阶段 3 合并树，测试 3891）；累积补丁仍相对 stage1 `fa8d487`

---

## 1. 结论摘要

| 项目 | 结果 |
| --- | --- |
| C12（中）分析截图守卫 | 已修复：按 `data-render-mode` + `.canvas-wrapper` 画布来源判定；2D 板书截图真实导出 |
| 关键帧越界（低） | 已修复：`clampKeyframeTime` 夹取到物理时长，列表与提示显示实际定位时刻 |
| 新增回归 | **6 例**（截图来源 4 + 2D 导出 1 + 关键帧 1），无删除测试、无放宽门禁 |
| `npm run build:core` | **退出码 0** |
| `npm run precheck` | **退出码 0**（11 层自检 11 PASS） |
| 测试总数 | **3897**（core 1315 / 135 + viz 2582 / 143）= 3891 + 6 |
| 浏览器验收 | 2D 15 场景 **54/54**；3D **37/37** |
| 累积补丁 | **108 文件 / +16634 / −2188**，干净 `fa8d487` 上 `git apply` 通过 |

---

## 2. C12：分析截图按实际渲染模式取源

### 2.1 根因

`AnalysisWorkbench.tsx` 的 `captureBoardPng()` 用 `document.querySelector('.projectile-3d-stage')` 判断是否 3D：

```ts
if (document.querySelector('.projectile-3d-stage')) return null;   // 常驻容器 → 恒真
const canvas = document.querySelector('.stage-viewport canvas') ...
```

`.projectile-3d-stage` 是 `StageRenderer` 的常驻容器，2D 板画布也挂在其下，守卫恒真：
2D 板画布 `toBlob` 分支成为死代码，导出永远走图表，且误报「3D 画布未开启 preserveDrawingBuffer」。

### 2.2 修复

1. [`SceneStage.tsx`](../../visualization/src/components/workbench/SceneStage.tsx)：舞台视口暴露真实模式
   `<div className="stage-viewport" data-render-mode={show3D ? '3d' : '2d'}>`。
2. 新增 [`analysisScreenshot.ts`](../../visualization/src/analysis/analysisScreenshot.ts)：`resolveScreenshotTarget()`
   按「模式 + 画布来源」判定：
   - `data-render-mode !== '3d'` 且 `.stage-viewport .canvas-wrapper canvas` 有效 → **board**（直接 `toBlob`）；
   - 3D（或只剩 `.projectile-3d-stage canvas`）→ **chart**，原因固定为 preserveDrawingBuffer；
   - 其它 → **chart**，原因为「未检测到可截取的 2D 板书画布」。
3. [`AnalysisWorkbench.tsx`](../../visualization/src/components/analysis/AnalysisWorkbench.tsx)：导出先取板书，
   失败时用 `resolveScreenshotTarget()` 返回的**实际原因**拼提示；图表 SVG 捕获迁入同一模块。
4. 新增 [`analysis-screenshot.test.ts`](../../visualization/tests/analysis/analysis-screenshot.test.ts)（4 例）与
   [`analysis-workbench.test.tsx`](../../visualization/tests/analysis/analysis-workbench.test.tsx) 的 C12 用例（1 例）：
   - 2D 板画布即使仍在常驻 3D 容器内，也判定为 board（旧守卫恒真的回归）；
   - 板画布 `toBlob` 产物带合法 PNG 签名/IHDR，与图表 PNG **字节不同**；
   - 组件级导出下载 `*_board.png`、提示「已导出 2D 板书截图」，不出现 `*_chart.png`。

---

## 3. 关键帧越界：显示实际夹取后的时间

### 3.1 根因

机械能守恒 `energy-conservation` 的落地关键帧固定写 `t = 2 s`，默认 `h0 = 10 m` 时物理时长仅
`√(2h/g) = 1.4286 s`。`locate()` 直接 `setCurrentTime(2)`（被静默夹取），提示仍是「已定位到 t = 2 s」。

### 3.2 修复

- [`teachingFlow.ts`](../../visualization/src/scenes/teachingFlow.ts)：新增
  `clampKeyframeTime(t, totalDuration)`，夹取到 `[0, totalDuration]`；
- [`ClassroomScriptPanel.tsx`](../../visualization/src/components/guidance/ClassroomScriptPanel.tsx)：
  - 定位使用夹取后的时刻，提示写明「关键帧 t = 2 s 超出本段时长 1.43 s，已定位到 t = 1.43 s」；
  - 关键帧列表同步显示「t = 2 s（超出时长，实际 1.43 s）」；
  - 关键帧连播同样走夹取，不再依赖播放器的静默 clamp。
- [`classroom-script-panel.test.tsx`](../../visualization/tests/guidance/classroom-script-panel.test.tsx)：
  新增 1 例，断言时长 1.4286 s、定位后 `currentTime = 1.4286`、提示含 `1.43 s` 且不含「已定位到 t = 2 s」。

---

## 4. 前后证据（`evidence/`）

| 文件 | 内容 |
| --- | --- |
| `before-c12.log` | 同一份 C12 用例在修复前代码（`388e23d`）上运行：`findByText('已导出 2D 板书截图')` 超时失败 |
| `before-keyframe.log` | 同一份关键帧用例在修复前代码上运行：列表未显示实际时刻，断言失败 |
| `after-tests.log` | 修复后 3 个测试文件 **18 / 18 通过** |
| `after-2d.log` | 2D 15 场景 6 档视口 × 深浅主题 **54 / 54 通过** |
| `after-3d.log` | 3D **37 / 37 通过**（24 核心 smoke / 20 轮上下文回收 / 40 次切场 / 丢失恢复 / 负向回退） |

修复前证据的取法：`git worktree` 检出修复前提交，仅替换成新测试文件（不改源码），
在 jsdom 下运行；修复后在同一工作树运行同一批测试。

2D 抽查说明：脚本对每个视口重新打开页面（画布尺寸在首次布局时确定），只做版面健全性
（宽 ≥200、高 ≥300、宽高比 0.3–3.5）、像素结构（颜色数 ≥6、非背景 ≥1%）与 0 console/page error 判定，
不做逐字节截图对比（画布高度随目录/抽屉状态变化）。

---

## 5. 门禁与复现

```bash
npm run build:core     # 退出码 0
npm run precheck       # 退出码 0；3897 tests（core 1315 + viz 2582）
```

`precheck` 覆盖：typecheck → lint → format:check → check:docs → sweep:test → test → test:bridge →
count:check → build:viz → check:bundle → check:publish → selfcheck（11 层 11 PASS）。

```bash
git checkout fa8d487
git apply /path/to/merged-cumulative.patch   # 108 文件
npm ci && npm run build:core && npm run precheck
```

---

## 6. 交付与未验证

- 累积补丁排除 `deliverables/`；`evidence/` 仅在交付目录提供，不入补丁。
- 未推送、未跑远端 CI/Pages（无凭证）。
- 未做真机 GPU / 触屏验证；3D 用例在 SwiftShader 的真实 WebGL 管线下通过。
- 修复不涉及引擎、求解器与读数来源；`physics-core` 零改动。
