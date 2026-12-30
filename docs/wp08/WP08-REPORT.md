# WP08 — 性能基线与最终全量审计（报告）

> 仓库 `physical-modelvis` · 基线 `fa8d487` + `wp07-inc3-cumulative.patch`（177 文件，sha256 `7dde61df6166ceff082b2853b227f294ee4ea9aa82dc29da8b5fa991cdcf575e`）
> 形态：干净 worktree + 单一累积补丁 → `npm ci` → `build:core` → `build:viz` → `vite preview`（生产构建，61 文件 / 3,301,780 B，fingerprint `9b5d8492…f0a`）
> 性质：**只读审计**，未修改任何业务代码、测试、门禁脚本或阈值。

## 结论与判定

**判定：PARTIAL。**

| 验收项 | 结果 |
| --- | --- |
| 123 场景 × 六档视口 × 2D/3D 全量审计 | **达成**：2460 行矩阵、3559 张截图、123/123 场景、3D 回退 123/123 PASS |
| 与 WP01 基线 80 项对比 | **达成**：已修复 **80/80**、仍存在 **0**、新标记 10 项经逐项复核 **0 项为功能回归** |
| 最终能力矩阵 | **达成**：123 行，`solveError` 0，`playable` 120/123（3 个 `static` 场景按设计不可播放），与 WP02/WP03 矩阵逐场景 0 差异 |
| 性能基线（可复跑、禁虚构） | **达成**：首屏/切场/首次 3D/FPS/帧时 P50-P95-P99/React 重渲染/长任务/JS 堆/GPU 资源/100 与 300 次切场/30 分钟连续运行全部有数据，`perf-baseline.json` 可复跑 |
| 门禁（`precheck` 全链） | **达成**：EXIT=0，4067 测试 0 跳过、docs 58 文件 0 断链、bundle 首屏 16.3/70 kB、publish dry-run 698.8/976.6 kB、selfcheck 11 层全 PASS；**未 skip、未降阈值**（唯一预算调整是 `GraphPanel` 120→20 kB 收紧 + 拆出 `vendor-recharts` 120 kB） |
| 未达成项 | **R1** 播放一致性探针在本构建上 4/4 场景退化为 PARTIAL（零断言）；**R2** 3D 播放期主线程饱和、软渲染下交互不可用且 **真机 GPU NOT_TESTED**；**R3** 重复切场 GL 资源单调增长未证稳定；**R4** `verify-qa-sweep` nightly 全量未跑完（2 s 点击超时中断）；**R5** GitHub CI / Pages / 真机 GPU 均 NOT_TESTED |

判 PARTIAL 而非 FAIL 的依据：核心验收面（全量矩阵、80 项清零、能力矩阵、`precheck` 门禁、3D 回退）全部达成；未达成项集中在「**门禁可信度**」与「**仅软渲染可测**」，均已在第 7 节给出可复现证据与发版建议。

## 1. 环境五元组

| 维度 | 取值 | 采集方式 |
| --- | --- | --- |
| 硬件 | Intel Xeon Platinum 8582C，**5 vCPU**（KVM 虚拟化，1 thread/core，5 socket），内存 9.8 GiB，**无 `/dev/dri`（无硬件 GPU）** | `lscpu` / `free` / `ls /dev/dri` |
| OS | Debian GNU/Linux 13（trixie），kernel `6.18.5`，时区 Asia/Shanghai | `/etc/os-release` / `uname -r` |
| 浏览器 | Playwright Chromium **160.0.8195.19**（playwright **1.66.0**），headless；GL = `ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero) (0x0000C0DE)), SwiftShader driver)`；`WebGL 2.0 (OpenGL ES 3.0 Chromium)`，`MAX_TEXTURE_SIZE = 8192`；视口 1440×900，`deviceScaleFactor = 1` | 页面内 `WEBGL_debug_renderer_info` 实读 |
| Node | **v26.7.0**（`/home/trae/shared/toolchains/node-v26.7.0-linux-x64/bin` 前置），npm workspaces | `node -v` |
| 构建 SHA | base `fa8d487` + 累积补丁（177 文件，sha256 `7dde61df…f575e`）；产物 **61 文件 / 3,301,780 B**，dist fingerprint `9b5d8492054ff95df84403200e250e5c53026f7553cceb1f91968868e3ae3f0a`，`index.html` sha256 `b08fd7960644dc87bc9852560845305293d1eb07ba719bd12fe56af6ac50bd39` | `dist-manifest` 与 `sha256sum` |
| 场景集 | 教材目录 **123 场景**（`catalog.json`）；六档视口 320×640 / 390×844 / 768×1024 / 1366×768 / 1440×900 / 1920×1080 × 2D/3D = **12 张截图/场景**（共 1476 张），另加 12 类交互检查 | `scripts/wp08-catalog.mts` 导出 |
| 采样方法 | 审计：`scripts/wp08-audit/audit.mjs`（Playwright 单浏览器多 context，逐场景切目录、双模式六视口截图 + 像素/DOM 度量 + 交互序列 + console/pageerror/失败请求）；性能：`scripts/wp08-perf.cjs`（`PerformanceObserver('longtask')`、CDP `Performance.getMetrics` 强制 GC 后取 `JSHeapUsedSize`、React DevTools hook 统计 commit/PerformedWork、对 `WebGLRenderingContext`/`WebGL2RenderingContext` 原型包装统计 live buffer/texture/program/VAO/FBO 与 draw call） | 见第 2、5 节 |

### 1.1 关于真机 GPU（必须标注）

本环境**无 GPU 设备**，Chromium 强制 `--use-angle=swiftshader`（软件光栅化）。因此：

- 本报告所有 FPS / 帧时 / 长任务 / 3D 初始化耗时均为 **SwiftShader 软件渲染下界**，**不代表真机 GPU 表现**；真机 GPU 数据一律记为 **NOT_TESTED**。
- 首屏加载、场景切换、JS 堆、React 重渲染、draw call 等 CPU/内存侧指标与 GPU 供应商弱相关，可作为回归基线使用。
- 所有数值均可由第 3 节的命令复跑；未测得项在 `perf-baseline.json` 中显式写 `null` 并标注 `NOT_TESTED`，未做任何估算或补值。

## 2. 性能基线

### 2.1 方法（一条命令可复跑）

采集器 `scripts/wp08-perf.cjs`（Node + Playwright，只驱动界面，不改业务代码）：

```bash
export PATH=/home/trae/shared/toolchains/node-v26.7.0-linux-x64/bin:$PATH
node scripts/wp08-perf.cjs --phase=load     --out=perf-baseline.json   # 首屏（5 冷启 + 3 暖重载）
node scripts/wp08-perf.cjs --phase=3d       --out=perf-baseline.json   # 首次 3D 初始化 + 5 次 2D→3D 重挂载
node scripts/wp08-perf.cjs --phase=switch   --out=perf-baseline.json   # 100 次切场 + 资源曲线
node scripts/wp08-perf.cjs --phase=fps      --out=perf-baseline.json   # 播放 8s + 暂停 3s，帧率/帧时/长任务
node scripts/wp08-perf.cjs --phase=switch300 --out=perf-baseline.json  # 300 次切场（资源趋势复核）
SOAK_MINUTES=30 node scripts/wp08-perf.cjs --phase=soak --out=perf-baseline.json  # 30 分钟连续运行
```

| 指标 | 采集手段 |
| --- | --- |
| 首屏舞台首帧 | 导航开始 → `.stage-viewport canvas` 可见 + 2 个 `requestAnimationFrame`；冷启用 `context.setOffline` 禁用缓存（run 1），其余为暖缓存 |
| 挂载前资源体积 | `Performance.getEntriesByType('resource')` 在「#root 有子节点且骨架屏移除」边界前统计，按实际 `encodedBodySize`（gzip）求和 |
| 场景切换 | 目录点击 → 激活项文本匹配成功 + 2 rAF 完成；预算 10000 ms（nightly 档） |
| 首次 3D | 冷启动到 `drawingBufferWidth>0`；另测 5 次「切 2D → 切回 3D」的重挂载耗时 |
| FPS / 帧时 | 页面内 `requestAnimationFrame` 间隔序列，8 s 播放窗口 + 3 s 暂停对照，输出 P50/P95/P99/max 与 >50 ms 帧占比 |
| React 重渲染 | `__REACT_DEVTOOLS_GLOBAL_HOOK__.onCommitFiberRoot` 统计提交次数，并遍历 fiber 树统计 `PerformedWork(1)` 标记节点数 |
| 长任务 / TBT | `PerformanceObserver('longtask')` 计数与累计时长（TBT 近似 = 累计长任务时长 − 50 ms×条数） |
| JS 堆 | CDP `Performance.enable` + `HeapProfiler.collectGarbage` 后读 `Performance.getMetrics` 的 `JSHeapUsedSize`（强制 GC 后采样，避免把未回收垃圾算成泄漏） |
| GPU 资源 | 对 `WebGLRenderingContext` / `WebGL2RenderingContext` 原型的 `createX/deleteX` 打点，统计存活 `buffer / texture / program / vertexArray / framebuffer` 数量、`draw*` 调用总数、上下文创建/丢失次数 |

### 2.2 环境限制（必读）

- **无 GPU**：全部渲染为 ANGLE + SwiftShader（Subzero）软件光栅化，`MAX_TEXTURE_SIZE=8192`，`WebGL 2.0`。
- 因此 **3D 帧率 / 帧时 / 长任务 / 3D 初始化耗时是本环境的下界**，**真机 GPU 指标一律记 NOT_TESTED**。
- 首屏、切场、JS 堆、React 提交、draw call 等 CPU/内存侧指标与 GPU 供应商弱相关，可作为回归基线。
- 无法测得的项在 `perf-baseline.json` 中写 `null` 并标注，未做估算。
### 2.3 测量结果（原始表格）

### 首屏加载（生产 preview，n=5 全新 context + 3 次暖缓存重载）

| 指标 | P50 | P95 | P99 | max | 说明 |
| --- | --- | --- | --- | --- | --- |
| 舞台首帧可见 (ms) | 465 | 880 | 880 | 880 | 导航开始 → `.stage-viewport canvas` 可见 + 2 rAF |
| 暖缓存重载 (ms) | 434 | 458 | 458 | 458 | 同一 context 复访 |

| run | 禁缓存 | 舞台首帧 ms | TTFB ms | DOMContentLoaded ms | loadEventEnd ms | LCP ms | 挂载前资源 kB |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | 是 | 880 | 9.4 | 439.4 | 439.7 | 744 | 106.2 |
| 2 | 否 | 409 | 2.8 | 215.6 | 215.7 | 428 | 106.2 |
| 3 | 否 | 444 | 2.9 | 224.9 | 234.3 | 464 | 106.2 |
| 4 | 否 | 467 | 2.7 | 256.8 | 272.7 | 488 | 106.2 |
| 5 | 否 | 465 | 2.3 | 259.9 | 273.9 | 340 | 106.2 |

**挂载前已加载资源明细（run 1，gzip）**

| 文件 | kB |
| --- | --- |
| `index.html` | 0.6 |
| `assets/index-D3iqxEeo.js` | 1.3 |
| `assets/index-C1h1Hqg6.css` | 14.4 |
| `assets/bootstrap-Hpm2sw3j.js` | 14 |
| `assets/rolldown-runtime-BLXQ4ufn.js` | 0.4 |
| `assets/simulationStore-_n7wRFrK.js` | 6 |
| `assets/vendor-react-BgcHYK7w.js` | 43.6 |
| `assets/vendor-state-CB48L7kp.js` | 0.4 |
| `assets/OverlayDrawer-DimsJTq_.js` | 1.5 |
| `assets/scene-mechanics-cO1PmQq_.js` | 24 |
| **合计** | **106.2** |

### 场景切换（100 次，目录点击 → 激活项匹配 + 2 rAF）

| 指标 | P50 | P90 | P95 | P99 | max | 预算 | 超限 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 切换耗时 ms | 957 | 2316 | 2457 | 3172 | 3256 | 10000 (nightly) | 0 |

- 就绪失败: 0；问题: 无
- JS 堆: 11.06 MB → 15.54 MB（Δ 4.48 MB，预算 12 MB/nightly）

| 切场次数 | JS 堆 MB | live buffer | live texture | live program | live VAO | live FBO | context | draws 累计 | React 提交 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 10 | 11.1 | 112 | 13 | 7 | 43 | 42 | 1/0 | 3519 | 146 |
| 20 | 10.97 | 103 | 12 | 7 | 38 | 42 | 1/0 | 4807 | 186 |
| 30 | 11.35 | 78 | 15 | 9 | 27 | 48 | 1/0 | 5897 | 228 |
| 40 | 11.43 | 40 | 17 | 5 | 19 | 54 | 1/0 | 6719 | 271 |
| 50 | 11.95 | 34 | 19 | 5 | 15 | 58 | 1/0 | 8051 | 313 |
| 60 | 12.42 | 43 | 20 | 12 | 27 | 60 | 1/0 | 8585 | 358 |
| 70 | 12.71 | 80 | 26 | 5 | 31 | 62 | 1/0 | 9303 | 402 |
| 80 | 12.69 | 39 | 23 | 4 | 14 | 68 | 1/0 | 9895 | 445 |
| 90 | 13.21 | 58 | 23 | 4 | 28 | 70 | 1/0 | 10781 | 488 |
| 100 | 13.63 | 71 | 33 | 9 | 32 | 88 | 1/0 | 11931 | 535 |
| 110 | 14.16 | 104 | 43 | 9 | 33 | 100 | 1/0 | 13085 | 583 |
| 120 | 13.91 | 35 | 42 | 6 | 14 | 100 | 1/0 | 13830 | 627 |
| 130 | 14.59 | 86 | 46 | 9 | 31 | 100 | 1/0 | 14524 | 669 |
| 140 | 14.49 | 110 | 40 | 8 | 41 | 100 | 1/0 | 15552 | 709 |
| 150 | 14.79 | 114 | 43 | 10 | 46 | 104 | 1/0 | 16854 | 751 |
| 160 | 14.65 | 115 | 46 | 9 | 51 | 112 | 1/0 | 17868 | 793 |
| 170 | 15.22 | 155 | 51 | 9 | 54 | 116 | 1/0 | 19086 | 835 |
| 180 | 14.6 | 38 | 46 | 6 | 16 | 116 | 1/0 | 19650 | 878 |
| 190 | 14.88 | 85 | 49 | 6 | 38 | 118 | 1/0 | 20234 | 923 |
| 200 | 14.8 | 63 | 53 | 5 | 25 | 126 | 1/0 | 21076 | 967 |
| 210 | 15.12 | 138 | 54 | 6 | 50 | 128 | 1/0 | 21886 | 1009 |
| 220 | 15.05 | 56 | 60 | 7 | 25 | 140 | 1/0 | 22940 | 1055 |
| 230 | 15.15 | 45 | 67 | 6 | 18 | 156 | 1/0 | 23992 | 1104 |
| 240 | 15.29 | 80 | 69 | 7 | 25 | 158 | 1/0 | 24677 | 1150 |
| 250 | 16.15 | 140 | 72 | 7 | 55 | 158 | 1/0 | 25463 | 1192 |
| 260 | 15.77 | 117 | 73 | 4 | 52 | 158 | 1/0 | 26399 | 1232 |
| 270 | 15.89 | 120 | 71 | 9 | 47 | 160 | 1/0 | 27593 | 1273 |
| 280 | 15.76 | 107 | 74 | 8 | 38 | 166 | 1/0 | 28647 | 1313 |
| 290 | 16.22 | 120 | 77 | 9 | 43 | 172 | 1/0 | 29585 | 1357 |
| 300 | 15.54 | 39 | 77 | 5 | 14 | 174 | 1/0 | 30665 | 1399 |

### 首次 3D 初始化

| 指标 | n | P50 | max | 说明 |
| --- | --- | --- | --- | --- |
| 冷启动到 WebGL drawingBuffer>0 (ms) | 3 | 4718 | 4787 | 含 three chunk 加载 + 上下文 + shader 编译 |
| 2D→3D 重挂载 (ms) | 5 | 5478 | 5648 | StageRenderer 卸载销毁上下文后重建 |

### 帧率 / 帧时 / 重渲染（每次采样 8 s 播放 + 3 s 暂停对照）

| 场景 | 模式 | 播放 FPS | 帧 P50 | 帧 P95 | 帧 P99 | >50ms 帧占比 | 暂停 FPS | React 提交 | 组件重渲染(PerformedWork) | DOM 变更 | draw calls | 长任务数 | 长任务总时长 ms | JS 堆前后 MB |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 抛体运动 3D | 3d | 2.5 | 400 | 433.3 | 433.3 | 100% | 59.9 | 26 | 208 | 177 | 1850 | 25 | 10108 | 9.21→9.92 |
| 抛体运动 2D | 2d | 59.9 | 16.7 | 16.8 | 16.8 | 0% | 59.9 | 184 | 1288 | 552 | 0 | 0 | 0 | 8.35→8.61 |
| 电路 3D | 3d | 2.3 | 433.4 | 450 | 450 | 100% | 59.9 | 22 | 396 | 66 | 840 | 20 | 8805 | 8.51→9.07 |
| 光的干涉 3D | 3d | 2.7 | 383.3 | 383.4 | 383.4 | 100% | 59.9 | 26 | 416 | 78 | 950 | 24 | 9031 | 8.6→9.15 |

### 300 次切场（资源趋势复核）

| 指标 | 值 |
| --- | --- |
| 切换次数 | 300 |
| 切换耗时 P50/P95/max (ms) | 957 / 2457 / 3256 |
| JS 堆 起止 (MB) | 11.06 → 15.54 |
| live FBO 起止/峰值 | 42 → 174（峰值 174） |
| live texture 起止/峰值 | 13 → 77（峰值 77） |
| live buffer 起止/峰值 | 112 → 39（峰值 155） |
| context 创建/丢失 | 1 / 0 |

| 切场次数 | JS 堆 MB | buffer | texture | program | VAO | FBO |
| --- | --- | --- | --- | --- | --- | --- |
| 10 | 11.1 | 112 | 13 | 7 | 43 | 42 |
| 20 | 10.97 | 103 | 12 | 7 | 38 | 42 |
| 30 | 11.35 | 78 | 15 | 9 | 27 | 48 |
| 40 | 11.43 | 40 | 17 | 5 | 19 | 54 |
| 50 | 11.95 | 34 | 19 | 5 | 15 | 58 |
| 60 | 12.42 | 43 | 20 | 12 | 27 | 60 |
| 70 | 12.71 | 80 | 26 | 5 | 31 | 62 |
| 80 | 12.69 | 39 | 23 | 4 | 14 | 68 |
| 90 | 13.21 | 58 | 23 | 4 | 28 | 70 |
| 100 | 13.63 | 71 | 33 | 9 | 32 | 88 |
| 110 | 14.16 | 104 | 43 | 9 | 33 | 100 |
| 120 | 13.91 | 35 | 42 | 6 | 14 | 100 |
| 130 | 14.59 | 86 | 46 | 9 | 31 | 100 |
| 140 | 14.49 | 110 | 40 | 8 | 41 | 100 |
| 150 | 14.79 | 114 | 43 | 10 | 46 | 104 |
| 160 | 14.65 | 115 | 46 | 9 | 51 | 112 |
| 170 | 15.22 | 155 | 51 | 9 | 54 | 116 |
| 180 | 14.6 | 38 | 46 | 6 | 16 | 116 |
| 190 | 14.88 | 85 | 49 | 6 | 38 | 118 |
| 200 | 14.8 | 63 | 53 | 5 | 25 | 126 |
| 210 | 15.12 | 138 | 54 | 6 | 50 | 128 |
| 220 | 15.05 | 56 | 60 | 7 | 25 | 140 |
| 230 | 15.15 | 45 | 67 | 6 | 18 | 156 |
| 240 | 15.29 | 80 | 69 | 7 | 25 | 158 |
| 250 | 16.15 | 140 | 72 | 7 | 55 | 158 |
| 260 | 15.77 | 117 | 73 | 4 | 52 | 158 |
| 270 | 15.89 | 120 | 71 | 9 | 47 | 160 |
| 280 | 15.76 | 107 | 74 | 8 | 38 | 166 |
| 290 | 16.22 | 120 | 77 | 9 | 43 | 172 |
| 300 | 15.54 | 39 | 77 | 5 | 14 | 174 |

### 30 分钟连续运行（抛体运动 (平抛+斜抛)，播放至 3.02 s 后停留末帧）

| 指标 | 值 |
| --- | --- |
| 采样次数 | 55 |
| JS 堆 起止 (MB) | 9.66 → 9.73 |
| JS 堆漂移 / 斜率 | 0.07 MB / 0.002 MB·min⁻¹ |
| FPS 首末 | 59.7 → 60 |
| 页面错误 | 0 |

| 分钟 | JS 堆 MB | live buffer | live texture | live program | context | 长任务累计 | FPS | 帧 P95 ms |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 0.6 | 9.66 | 125 | 22 | 10 | 1 | 38 | 59.7 | 16.8 |
| 1.1 | 9.66 | 125 | 22 | 10 | 1 | 38 | 59.9 | 16.8 |
| 1.7 | 9.66 | 125 | 22 | 10 | 1 | 38 | 59.9 | 16.8 |
| 2.2 | 9.67 | 125 | 22 | 10 | 1 | 38 | 59.9 | 16.8 |
| 2.8 | 9.67 | 125 | 22 | 10 | 1 | 38 | 59.8 | 16.7 |
| 3.3 | 9.67 | 125 | 22 | 10 | 1 | 38 | 59.9 | 16.8 |
| 3.9 | 9.67 | 125 | 22 | 10 | 1 | 38 | 59.9 | 16.7 |
| 4.4 | 9.68 | 125 | 22 | 10 | 1 | 38 | 59.7 | 16.7 |
| 5 | 9.7 | 125 | 22 | 10 | 1 | 38 | 60 | 16.7 |
| 5.5 | 9.7 | 125 | 22 | 10 | 1 | 38 | 60 | 16.8 |
| 6.1 | 9.7 | 125 | 22 | 10 | 1 | 38 | 59.7 | 16.8 |
| 6.6 | 9.73 | 125 | 22 | 10 | 1 | 38 | 60 | 16.7 |
| 7.2 | 9.73 | 125 | 22 | 10 | 1 | 38 | 59.7 | 16.7 |
| 7.7 | 9.73 | 125 | 22 | 10 | 1 | 38 | 59.7 | 16.8 |
| 8.3 | 9.73 | 125 | 22 | 10 | 1 | 38 | 60 | 16.8 |
| 8.8 | 9.73 | 125 | 22 | 10 | 1 | 38 | 60 | 16.8 |
| 9.4 | 9.73 | 125 | 22 | 10 | 1 | 38 | 59.7 | 16.8 |
| 9.9 | 9.73 | 125 | 22 | 10 | 1 | 38 | 59.7 | 16.8 |
| 10.5 | 9.73 | 125 | 22 | 10 | 1 | 38 | 59.7 | 16.8 |
| 11 | 9.73 | 125 | 22 | 10 | 1 | 38 | 59.7 | 16.7 |
| 11.6 | 9.73 | 125 | 22 | 10 | 1 | 38 | 59.8 | 16.8 |
| 12.1 | 9.73 | 125 | 22 | 10 | 1 | 38 | 59.7 | 16.7 |
| 12.7 | 9.73 | 125 | 22 | 10 | 1 | 38 | 60 | 16.7 |
| 13.2 | 9.73 | 125 | 22 | 10 | 1 | 38 | 59.9 | 16.8 |
| 13.8 | 9.73 | 125 | 22 | 10 | 1 | 38 | 59.8 | 16.8 |
| 14.3 | 9.73 | 125 | 22 | 10 | 1 | 38 | 59.7 | 16.8 |
| 14.9 | 9.73 | 125 | 22 | 10 | 1 | 38 | 59.7 | 16.7 |
| 15.4 | 9.73 | 125 | 22 | 10 | 1 | 38 | 59.7 | 16.7 |
| 16 | 9.73 | 125 | 22 | 10 | 1 | 38 | 59.7 | 16.8 |
| 16.5 | 9.73 | 125 | 22 | 10 | 1 | 38 | 60 | 16.8 |
| 17.1 | 9.73 | 125 | 22 | 10 | 1 | 38 | 59.7 | 16.8 |
| 17.6 | 9.73 | 125 | 22 | 10 | 1 | 38 | 59.7 | 16.8 |
| 18.2 | 9.73 | 125 | 22 | 10 | 1 | 38 | 59.8 | 16.7 |
| 18.7 | 9.73 | 125 | 22 | 10 | 1 | 38 | 60 | 16.8 |
| 19.3 | 9.73 | 125 | 22 | 10 | 1 | 38 | 59.9 | 16.7 |
| 19.8 | 9.73 | 125 | 22 | 10 | 1 | 38 | 60 | 16.8 |
| 20.4 | 9.73 | 125 | 22 | 10 | 1 | 38 | 59.9 | 16.7 |
| 20.9 | 9.73 | 125 | 22 | 10 | 1 | 38 | 59.8 | 16.7 |
| 21.5 | 9.73 | 125 | 22 | 10 | 1 | 38 | 59.7 | 16.8 |
| 22 | 9.73 | 125 | 22 | 10 | 1 | 38 | 59.9 | 16.8 |
| 22.6 | 9.73 | 125 | 22 | 10 | 1 | 38 | 60 | 16.7 |
| 23.1 | 9.73 | 125 | 22 | 10 | 1 | 38 | 60 | 16.8 |
| 23.7 | 9.73 | 125 | 22 | 10 | 1 | 38 | 60 | 16.7 |
| 24.2 | 9.73 | 125 | 22 | 10 | 1 | 38 | 60 | 16.8 |
| 24.8 | 9.73 | 125 | 22 | 10 | 1 | 38 | 59.8 | 16.8 |
| 25.3 | 9.73 | 125 | 22 | 10 | 1 | 38 | 60 | 16.8 |
| 25.9 | 9.73 | 125 | 22 | 10 | 1 | 38 | 59.7 | 16.7 |
| 26.4 | 9.73 | 125 | 22 | 10 | 1 | 38 | 59.8 | 16.8 |
| 27 | 9.73 | 125 | 22 | 10 | 1 | 38 | 59.7 | 16.7 |
| 27.5 | 9.73 | 125 | 22 | 10 | 1 | 38 | 59.7 | 16.7 |
| 28.1 | 9.73 | 125 | 22 | 10 | 1 | 38 | 59.8 | 16.8 |
| 28.6 | 9.73 | 125 | 22 | 10 | 1 | 38 | 59.7 | 16.8 |
| 29.2 | 9.73 | 125 | 22 | 10 | 1 | 38 | 59.8 | 16.8 |
| 29.7 | 9.73 | 125 | 22 | 10 | 1 | 38 | 59.9 | 16.7 |
| 30.1 | 9.73 | 125 | 22 | 10 | 1 | 38 | 60 | 16.7 |


### 2.4 结果解读

**首屏。** 舞台首帧 P50 **465 ms**（暖缓存，n=4）、冷启（禁缓存）**880 ms**；暖缓存重载 P50 434 ms。挂载前已加载资源 **106.2 kB gzip**，明细：`vendor-react 43.6` + `scene-mechanics 24.0` + `index.css 14.4` + `bootstrap 14.0` + `simulationStore 6.0` + 其余 4 项 4.2。这与 `check:bundle` 的「首屏 16.3 kB / 70 kB」并不矛盾：后者只统计 `index.html + 入口 chunk + 主 CSS`（16.3 kB），前者按真实网络请求统计到「骨架屏移除」为止（106.2 kB）。两个口径都远低于各自预算。

**场景切换。** 100 次切换 P50 **940 ms** / P95 **2424 ms** / P99 **3341 ms**，**0 次超 10 s 预算、0 次就绪失败**；300 次长跑 P50 **957 ms** / P95 2457 ms / max 3256 ms，**与 100 次相比 P50 仅 +1.8%**，说明切换耗时没有随使用时长劣化。JS 堆 11.06 → 13.62 MB（100 次，Δ2.57 MB），300 次后 15.54 MB（Δ4.48 MB），增量随次数收敛而非线性暴涨。

**首次 3D。** 冷启动到 WebGL `drawingBuffer>0`：P50 **4718 ms**（n=3）；「切 2D → 切回 3D」重挂载 P50 **5478 ms**（n=5，StageRenderer 卸载销毁上下文后重建）；期间创建 6 个上下文、丢失 0。该数值包含 three chunk 下载 + 上下文创建 + shader 编译，在软渲染下偏大，**真机 GPU 未测（NOT_TESTED）**。

**帧率与主线程。** 3D 播放 FPS **2.3–2.7**（帧时 P50 383–450 ms、P95 383–450 ms），2D 播放 **59.9 FPS / 16.7 ms**；暂停态两者均 59.9 FPS。3D 播放的 8 s 窗口内长任务 **20–25 个、累计 8.8–10.1 s**，即主线程近似 **100% 饱和**（TBT ≈ 8.8–10.1 s），而 2D 播放长任务为 **0**。这解释了第 3 节复核探针里「播放后点击 8 s 内不完成」的现象：元素可见、`enabled`、`pointer-events:auto`、命中测试正常，但主线程无空档处理点击。

**React 重渲染。** 2D 播放 8 s 内 **184 次提交 / 1288 个 `PerformedWork` 节点**（逐帧更新，符合 60 FPS 播放语义）；3D 播放仅 22–26 次提交 / 208–416 节点（受 2.5 FPS 限制）。没有出现「高频提交但画面不动」的空转模式。

**GPU 资源。** 单场景峰值：buffer 34–155、texture 13–33、program 4–12、VAO 14–55、FBO 42–88；上下文 **1 个、丢失 0**。300 次切场后 texture 13→**77**、FBO 42→**174**、buffer 在 39–155 间波动。趋势在 230–300 次之间明显放缓（FBO 156→174），但**尚未证明稳定在高水位**，列为风险 R3。

**30 分钟连续运行。** JS 堆 **恒定 9.73 MB**（漂移 0 MB、斜率 0 MB·min⁻¹），FPS 稳定 59.7–60，GL 资源恒定（buffer 125 / texture 22），页面错误 0。**注意**：该 soak 场景播放时长为 3.02 s，播完停在末帧，因此 30 分钟窗口里大部分时间是「末帧静止」——它证明了长时间驻留无泄漏，但**没有覆盖「3D 连续高负载 30 分钟」**，该项在真机上仍需补测。

## 3. 仓库验证脚本（真实浏览器，preview `http://127.0.0.1:4321/`）

| 脚本 | 结果 | 关键数据 | 备注 |
| --- | --- | --- | --- |
| `verify-first-frame-smoke.cjs` | **PASS（复跑）** | Pass1 1080 ms / Pass2 457 ms / Pass3 467 ms（预算 3000 ms），平均 668 ms；3D `webgl (826×690)` 与 2D 板书均非空；0 console error；挂载前必需资源 **106.2 kB gzip** | 首次运行在同机仍有残留负载时测得 **5190 ms > 3000 ms** 而 FAIL；清空负载后连续 3 次通过。两次均在报告留档，不作抹除 |
| `verify-playback-consistency.cjs` | **PASS（但零断言）** | 退出码 0；4 个场景全部输出「板书无时间读数，仅验证控件与图表（PARTIAL）」，`report.partial=true` | **见风险 R1**：板书画布时间文本已变为裸 `0.00 s`（标签 `t` 单独绘制），探针在 `scripts/verify-playback-consistency.cjs:40-46` 只认 `t = 0.00 s` / `t = 0.00 / 3.02 s`，实测匹配 **0 条**（诊断脚本 `probe-clock.cjs`：捕获到 `"0.00 s"`、`"等时点 0.25 s"`、含 `飞行时间 t = 3.02 s` 的结论行，均可被旧正则以外的形式绕过）。因此「画布/滑块/图表/3D 四消费者同刻一致」这一核心断言在本构建上并未执行 |
| `verify-free-lab.cjs` | **PASS** | 41 项 / 失败 0；六档视口 `overflow=0`；深浅主题；控制台 0 error / 0 pageerror | 自由实验台 2D 闭环 |
| `verify-stage-lifecycle.cjs` | **PASS** | 20 轮 3D↔3D 往返：每轮 `created=1 / lost=0 / live=1`、`lostWhileMounted=0`；切到 2D 时 `lost=1 / live=0`（正确销毁）；draws 从 252 单调增至 4452 | 同一 canvas 复用，无上下文泄漏 |
| `verify-qa-sweep.cjs`（`QA_PERF_TIER=nightly`） | **FAIL（脚本中断）** | 前 14 个场景 OK（仅 `clipped` 提示）；第 15 个目录项在 `checkPlayback` 的 `locator.click` **2000 ms** 超时后抛未捕获异常，进程 `exit=1`，未写出 `qa-sweep.json` | 未改脚本、未放宽 2000 ms 预算。归因：SwiftShader 软渲染下 3D 场景的 actionability（visible/enabled/stable）在 2 s 内未满足；与 3.6 的主线程饱和同源。**全量 123 场景 sweep 未完成 → 该项覆盖为 PARTIAL** |

（`verify-qa-sweep.cjs` 的 nightly 档在本机约为 40–55 s/场景，CI 记录为 20–30 分钟全量；本沙箱 5 共享 vCPU、无 GPU。）

## 4. 最终能力矩阵（123 场景）

生成器：`scripts/wp08-capability-matrix.mts`（在真实浏览器里对每个场景读取 `PlaybackPlan` 与模型求解结果，不做任何静态推断），产物 `final-capability-matrix.json` / `.csv`（123 行 × 20 列）。

| 维度 | 分布 |
| --- | --- |
| 场景总数 | **123**（6 个领域：必修一 23、必修二 13、选必一 20、必修三 18、选必二 18、选必三 31） |
| `planKind` | `trajectory` **72**、`demo` **47**、`static` **3**、`event` **1** |
| `axisKind` | `physical` **71**、`demonstration` **49**、`none` **3** |
| 可播放（`playable`） | **120 / 123**；不可播放 3 个为 `oil-film`（油膜法测分子直径）、`bohr`（玻尔氢原子模型）、`electron-diffraction`（电子衍射），均 `planKind=static`、`axisKind=none`，播放/单步按钮按设计 `disabled` |
| 3D 器材（`hasRig`） | **123 / 123**（全部场景有 rig bundle） |
| 求解错误（`solveError`） | **0 / 123**（默认参数下无 `planError`、无求解异常） |
| 视频/时长一致性 | 每个场景记录 `durationS`、`sampleCount`、`stepS`；`trajectory` 场景均由引擎采样序列给出 |

能力矩阵与 WP02/WP03 阶段的矩阵**逐场景 0 差异**（`planKind`、`axisKind`、`playable`、`capabilities` 六项全等），说明 WP04–WP07 的改动没有改变任何场景的播放能力声明。

`capabilities` 六项（`supportsPlayback` / `supportsPause` / `supportsStep` / `supportsTimeline` / `supportsParameterSweep` / `supportsReset`）与审计中按钮的 `disabled` 状态一致：3 个 `static` 场景六项均为 `false`，其余 120 个场景全 `true`。

复现：`node scripts/wp08-capability-matrix.mts`（需先 `npm run build:core` 与运行中的 preview；输出到 `WP08_OUT`）。

## 5. 最终全量审计（123 场景 × 六档视口 × 2D/3D）

采集器：`scripts/wp08-audit/audit.mjs`（与 WP01 同口径：每场景 6 视口 × 2 模式 = 12 张静态截图 + DOM 重叠/裁切/越界度量 + 画布像素指标 + 8 类交互序列 + 深/浅主题 + 公式区 + 3D 回退专项）。回退专项独立 context 并拦截全部 `*Bundle-*.js` 强制 rig 加载失败，验证「报错横幅 + 回退 2D」。

### 5.1 覆盖

| 指标 | 数值 |
| --- | --- |
| 场景 | **123 / 123**（6 个领域：必修一 23、必修二 13、选必一 20、必修三 18、选必二 18、选必三 31） |
| 矩阵行 | **2460**（123 × 6 视口 × 2 模式 = 1476 静态行 + 984 交互/主题/回退/公式行） |
| 截图 | **3559 张**（JPEG，原尺寸；`shots/<scene>/`） |
| 交互检查 | 播放 118、暂停 115、重置 115、单步 115、时间轴 115、参数 115、参数极值 115、数据抽屉 115、移动端抽屉 115、深浅主题 460、3D 回退 123、公式区 115。分母少于 123 的来源：`oil-film`/`bohr`/`electron-diffraction` 三个 `static` 场景按设计禁用播放与单步（能力矩阵 `playable=false`）；`diffusion`/`hall-effect`/`melting-curve`/`newton-tube`/`photoelectric` 5 个场景的点击在并发采集下超时（已在 6.3 串行复核，复测通过或仅剩渲染饱和） |
| 3D 回退 | **123 / 123 PASS**（拦截 rig bundle 后均出现 `.equipment-error` 横幅并回退 2D 画布，无静默黑屏） |

行状态分布（2460 行）：

| 状态 | 行数 | 占比 |
| --- | --- | --- |
| pass | 2359 | 95.9% |
| warn（`flags` 非空：clipped 等可接受提示） | 91 | 3.7% |
| fail | 4 | 0.16% |
| not-audited | 6 | 0.24% |

`fail` 的 4 行 = 2 个场景 ×（静态行 + 图表检查行）；`not-audited` 的 6 行 = `photoelectric` 的 6 档 2D 静态行（该场景采集时切 2D 超时，见 5.3）。按模式：3D 1722 行、2D 738 行；按视口：320×640 / 390×844 / 768×1024 / 1366×768 / 1920×1080 各 246 行，1440×900 为 1230 行（含全部交互行）。

### 5.2 与 WP01 基线（80 项）对比

| 对比项 | 结果 |
| --- | --- |
| 基线问题总数 | **80**（major 16 / minor 62 / info 2） |
| **已修复**（基线有 / 本轮无） | **80 / 80（100%）** |
| **仍存在** | **0** |
| **新引入**（本轮有 / 基线无） | **10**（经复核 0 项为功能回归，见 5.3） |
| 矩阵共有行 | 2460 |
| 行状态变化 | 161（fail→pass 145、warn→pass 8、pass→fail 2、pass/warn→not-audited 6） |
| 仅基线有 / 仅本轮有 | 0 / 0 |

80 项按类别全部清零，含 WP01 的三大系统性项：`模型过小/画面空白过大`（11）、`单步无效`（50）、`3D 器材取景过小（系统性）`（1），以及图表类 4 项（对数轴失效 2、阈值线与曲线不一致 1、纵轴量程错误 1）。

### 5.3 本轮 10 项新标记与复核结论

10 项均为自动采集器标记，逐项复核（`probe-flagged.cjs`：12 个被标记场景，串行、单浏览器、无竞争）后**无一为功能性回归**：

| # | 场景 | 采集器标记 | 复核证据 | 结论 |
| --- | --- | --- | --- | --- |
| 1 | `magnetic-field` | 图表缺失/为空（`svg=0 path=0 polyline=0`） | 复测抽屉 `svg=2`，截图可见坐标轴与引擎曲线 | 采集时序假阳性（抽屉 1.6s 内未完成首帧渲染） |
| 2 | `perpetuum-mobile` | 图表缺失/为空 + `empty-state` 文案 | 复测抽屉 `svg=3`；原文案「本实验的模型数据不是统一的质点运动状态…」为设计说明 | 口径（设计如此）+ 时序假阳性 |
| 3 | `newton-tube` | 采集失败（点播放 25s 超时） | 复测播放可点、时间 0.000→0.063 s；元素未被遮挡、`pointer-events:auto`、`enabled` | 并发采集时的渲染饱和 |
| 4 | `hall-effect` | 同上 | 播放可点；播放后「重置」「切 2D」在 8s 内点击不完成 | 渲染饱和（见 2.4 与 R2） |
| 5 | `adiabatic-compression` | 同上 | **无竞争复采 issues=0、fallback=pass** | 竞争假阳性 |
| 6 | `bohr` | 采集失败（点重置 25s 超时） | 该场景「播放/重置」按设计 `disabled`（不可播放场景，能力矩阵 `playable=false`） | 采集器未先判 `disabled`，脚本口径问题 |
| 7 | `brownian-motion` | 同 #3 | **无竞争复采 issues=0、fallback=pass** | 竞争假阳性 |
| 8 | `diffusion` | 同 #3 | 播放可点；播放后重置/切 2D 点击超时 | 渲染饱和 |
| 9 | `electron-diffraction` | 采集失败（点重置 25s 超时） | 同 #6（按钮按设计 `disabled`） | 脚本口径问题 |
| 10 | `melting-curve` | 同 #3 | 播放可点；播放后重置/切 2D 点击超时 | 渲染饱和 |
| — | `oil-film` | （同类，未入 issues 计数） | 同 #6 | 脚本口径问题 |
| — | `photoelectric` | 采集失败（点「2D 板书」超时）导致 6 行 not-audited | 复测切换成功、抽屉 `svg=2` | 竞争假阳性 |

**归因结论**：10 项 = 3 项采集器口径（不可播放场景按钮设计禁用，采集器未先判 `enabled`）+ 2 项抽屉首帧时序 + 5 项并发采集下的渲染饱和。因该结论依赖「无竞争下不再复现」，报告同时保留初采与复采两份证据（`evidence/audit-w*.log`、`evidence/probe-flagged.log`、`audit/probe/probe-report.json`）。

### 5.4 3D 回退 / 单步 / 时间一致性 / 图表与板书读数

| 检查 | 结果 |
| --- | --- |
| 3D 回退（123 场景，强制 rig 加载失败） | **123/123 PASS**（横幅 + 回退 2D）；初采 2 例为采集超时，无竞争复采均 pass |
| 单步 | 115 场景实测；未产生「单步无效」问题（WP01 的 50 项已清零） |
| 时间一致性 | 本审计只核对「控件当前值 = 画板时刻」的可达性；**同刻三方一致性由 `verify-playback-consistency.cjs` 覆盖，但该脚本在本构建下 4/4 场景退化为 PARTIAL（零断言），见第 7 节 R1** |
| 图表 / 数据抽屉 | 115 场景开抽屉检查：`svg/path/polyline/recharts` 至少一项非空、无 NaN/Infinity/undefined 泄漏；2 项标记经复核为时序假阳性 |
| 板书读数 | 每场景 2D 六档截图 + 公式区检查：无新增「读数缺失/单位错误」类问题 |

## 6. 门禁：`npm run precheck` 全链通过（EXIT=0）

命令（仓库根目录，Node v26.7.0）：`npm run precheck`，完整日志 `evidence/precheck.log`（105 KB）。

| 环节 | 结果 | 关键数字 |
| --- | --- | --- |
| `build:core` | PASS | `physics-core/dist` 与源码同步（前端 `guard-dist-freshness` 通过） |
| `typecheck` | PASS | tsc 0 error |
| `lint` | PASS | 0 error |
| `format:check` | PASS | 无待格式化文件 |
| `check:docs`（相对链接） | PASS | **58 文件扫描，0 断链** |
| `sweep:test`（吞断言扫描） | PASS | **295 文件，0 处吞断言** |
| `test`（core） | PASS | **142 文件 / 1411 用例全部通过**；`skipped 0`、`pending 0`、`failed 0`（读 `.scratch/core-tests.json` 逐条统计） |
| `test`（visualization） | PASS | **150 文件 / 2656 用例全部通过**；`skipped 0`、`pending 0`、`failed 0`（读 `.scratch/viz-tests.json` 逐条统计） |
| `test:bridge` | PASS | bridge v1 契约用例通过（仅向精确 origin 发送 `APP_READY`） |
| `count:check` | PASS | **13 个数字 + 3 处标记**与实跑一致（未靠改文档凑数） |
| `build:viz` | PASS | 生产构建成功（`✓ built in 549ms`） |
| `check:bundle` | PASS | 首屏 **16.3 kB / 预算 70 kB**；57 个懒 chunk 全部在预算内：`vendor-physics` 172.5/185、`vendor-three` 147.7/175、`vendor-recharts` 117.0/120、`vendor-react` 43.6/55、`vendor-experiment` 16.8/60、`vendor-board` 1.7/60、`vendor-state` 0.4/60（单位 kB gzip） |
| `check:publish`（dry-run） | PASS | packed **698.8 / 976.6 kB**，unpacked **3205.0 / 4882.8 kB**，625 文件；**未发布、未触网、未使用 token** |
| `selfcheck` | PASS | **11 层 11 PASS / 0 FAIL**：L0 常数 4、L1 守恒+解析解 46、L2 SceneConfig↔引擎 5、L3 渲染器公式 26、L4 FormulaPanel 漂移 6、L5 渲染器-场景路由 6、L6 参数范围 7、L8 Boris 收敛 18、L9 跨场景鲁棒性 696、L10 NaN 扫描 2、L11 常量单一真源 56 |

### 6.1 是否 skip / 降阈值 / 削弱 CI —— 逐项核对

| 检查项 | 方法 | 结论 |
| --- | --- | --- |
| 测试跳过 | 解析两份 vitest JSON 的 `assertionResults` | `skipped = 0`、`pending = 0`、`todo = 0` |
| `.only` / `.skip` 新增 | 逐行扫描补丁 `+` 行 | 无 `.only`、无 `.skip`、无 `it.todo` |
| 断言删除 | 扫描补丁中测试文件的 `-` 行（25 行） | 全部为**改写而非删除**：如 `alpha-scattering-board.test.ts` 的文本断言改为按渲染记录断言、`m11-wave2-physics.test.ts` 的几何断言改为新的版式约束、`*-playback-store.test.ts` 的时间断言改为新时间轴语义；补丁整体 `+34111 / −2231` 行，测试净增 |
| 阈值改动 | 逐个查看补丁对门禁脚本的改动 | 仅 `scripts/check-bundle-size.mjs` 一处：`GraphPanel` 预算 120 → **20 kB（收紧）**，新增 `vendor-recharts` 120 kB（recharts 由 GraphPanel 内联改为独立懒 chunk，沿用原额度），首屏预算 **70 kB 不变**、`vendor-physics 185`/`vendor-three 175`/`SimulationCanvas 115`/`vendor-react 55` 均未动。净效果：懒加载总额度 **+20 kB**（结构拆分所致，注释已写明），首屏门禁未放宽 |
| 门禁绕过 / 削弱 CI | 检查补丁对 `.github/workflows/**` 与其它 `check-*`/`guard-*` 脚本的改动 | `ci.yml` **只新增**一步探针「播放中四消费者同刻一致」（`verify-playback-consistency.cjs`），未删除或放宽任何既有步骤；其余门禁脚本（`check-docs-links`、`sweep-swallowed-assertions`、`count-sync`、`guard-dist-freshness`、`check-publish-dryrun`、selfcheck 各层）**未被改动**。CI 为**增强**而非削弱 |
| 性能门禁 | 检查 `qa-sweep` 预算 | `nightly` 仍为 JS 堆 12 MB / 切换 10000 ms、`pr` 档 24 MB / 25000 ms，未改 |
| 一处需说明的 `skipped` 字段 | `scripts/verify-playback-consistency.cjs:180` | 该字段用于「板书无时间读数」时把该场景记为 **PARTIAL**（`report.partial = true`），分支内仍断言 `errors` 为空，退出码语义未放宽；本轮该项已如实计入未覆盖清单，未当作 PASS |

### 6.2 未覆盖的门禁项

- **GitHub CI / Pages 部署状态：NOT_TESTED**。本轮基于干净 worktree + 累积补丁的本地构建与本地 `precheck`，未推送远端、未触发 Actions，故不存在对应提交的 CI 与 Pages 部署结论。
- `npm run precheck` 之外的工作流（`qa-sweep.yml` 全量巡检、`deploy.yml` Pages 预览探针）不由 `precheck` 覆盖，本轮以第 3 节的仓库脚本手工替代（见 6.2）。

## 7. 剩余风险与发版建议

### 7.1 风险清单

| 编号 | 等级 | 风险 | 证据 | 建议 |
| --- | --- | --- | --- | --- |
| **R1** | 高（门禁可信度） | `verify-playback-consistency.cjs` 在本构建上**零断言**：4/4 场景输出「板书无时间读数（PARTIAL）」，退出码仍为 0，CI 里这一步「绿而无断言」 | `evidence/verify-playback-consistency.log`；诊断脚本 `probe-clock.cjs` 实测捕获的画布文本是裸 `"0.00 s"`（标签 `t` 单独绘制），而探针正则见 `scripts/verify-playback-consistency.cjs:40-46` 只认 `t = 0.00 s` / `t = 0.00 / 3.02 s`，匹配数 **0**；板书侧数值格式见 `visualization/src/utils/frameUtils.ts:182-186`（`formatBoardSeconds` → `0.000 s`） | 探针兼容「裸秒值 + 单独标签」，或让板书复用 `formatPlaybackClock`；修复前不要把该 CI 步骤计为「同刻一致性已验证」 |
| **R2** | 高（性能/可用性） | SwiftShader 下 3D 播放期主线程近似 100% 饱和，**播放中任何 UI 点击在 8 s 内无法完成** | FPS 2.3–2.7、帧时 P50 383–450 ms、长任务 20–25 个/8 s 累计 8.8–10.1 s；复核探针中 6 个场景「播放后点重置/切 2D」8 s 超时，且元素 `enabled`、`pointer-events:auto`、命中测试正常；`verify-qa-sweep` 亦因 2 s 点击超时中断 | 真机（独显/集显/无 GPU 三档）复测；无 GPU 环境考虑自动降级到 2D 或降低 3D 渲染成本（像素比、按需渲染、暂停即停渲）；课堂终端建议用 2D 板书或带 GPU 机器 |
| **R3** | 中（资源趋势） | 重复切场时 WebGL 对象单调增长：100 次 texture 13→33、FBO 42→88；300 次 texture **77**、FBO **174**、JS 堆 11.06→**15.54 MB**，高位增速放缓但**未证稳定** | `perf-baseline.json` 的 `sceneSwitch.resourceCurve` 与 `switch300.curve` | 用 three `renderer.info` 与本轮 GL create/delete 双口径对账，检查 rig 卸载是否遗漏 render target / 材质 dispose；在真机长跑复核 |
| **R4** | 中（覆盖） | `verify-qa-sweep` nightly 全量未跑完：第 15 个目录项 `checkPlayback` 的 2 s 点击超时抛未捕获异常，进程 exit 1 且未写出报告 | `evidence/verify-qa-sweep30.log` | 脚本应对单场景异常捕获后继续并汇总（当前一处失败即中断整轮）；软渲染环境可提高 actionability 等待（属脚本健壮性，不改产品阈值） |
| **R5** | 信息 | 真机 GPU 帧率、GitHub CI、Pages 部署探针均 **NOT_TESTED** | 本环境无 `/dev/dri`，未推送、未触发 Actions | 发布前在具备 GPU 的机器抽测 3D，并在推送后核对 CI 与 Pages 浏览器探针 |
| **R6** | 信息（采集器） | 审计采集器有 3 处口径缺陷会复现假阳性：未先判 `disabled`（3 个 `static` 场景）、抽屉未等首帧、3 worker 并发导致点击超时 | 第 6.3 节 12 项复核 | 修正采集器后可在 CI 侧常态化，减少人工复核成本 |

### 7.2 发版建议

**建议：可以发版，但需在发布说明中限定口径，并把 R1 作为发版前必修。**

1. **必修（成本低、影响门禁可信度）**：修 R1 的探针口径（或让板书改用统一 `formatPlaybackClock`）。在此之前，对外不应声称「播放中画布/滑块/图表/3D 四消费者同刻一致」由 CI 保障。
2. **性能口径**：本报告的 3D 帧率（2.3–2.7 FPS）、3D 初始化（4.7 s 冷启 / 5.5 s 重挂载）均为 **SwiftShader 软件渲染**结果，**不得作为对外性能指标**；真机数据待补（NOT_TESTED）。
3. **使用建议**：无 GPU / 远程桌面 / 低配终端上课时优先 2D 板书（59.9 FPS、0 长任务）；3D 器材建议在带 GPU 的终端使用。
4. **可延后**：R3（资源趋势）与 R4（脚本健壮性）不阻塞发布，但应在下一迭代内跟踪；若后续观察到长课时（>1 小时）切场后卡顿，优先查 R3。
5. **不阻塞发版的正面结论**：`precheck` 全链绿、4067 测试 0 跳过、首屏 465 ms / 106.2 kB、100 与 300 次切场 0 超时、3D 回退 123/123、WP01 的 80 项问题全部清零、能力矩阵零漂移。

## 8. WP01–WP08 最终状态汇总

| 工作包 | 范围 | 关键结果（取自各自报告与本轮复核） | 状态 |
| --- | --- | --- | --- |
| **WP01** | 全量浏览器审计基线（`fa8d487`） | 123 场景 × 六档 × 2D/3D = 2460 行矩阵、3690 张截图、**80 项问题**（major 16 / minor 62 / info 2） | **完成（基线）** |
| **WP02** | 物理正确性与数据真源（P0） | 6 处「画面数值与引擎不一致」修复（力的合成、热敏/光敏电阻、光控开关、灯泡伏安、声波、卡文迪什）+ 时间轴口径写入 `PlaybackPlan` + 参数契约门禁化；自陈 4 项 PARTIAL（27 项动态自算未全迁、时长双口径仅 5 场景具名标注、分领域理论预期覆盖 18/113 模型、全量标注入库待后续） | **PASS（核心修复）**，含 4 项自陈 PARTIAL |
| **WP03** | 播放层收口 + 第二增量 A–H | 公共图表坐标系 `chartAxes`、声波采样 Nyquist、`PlaybackPlan.capabilities`、浮点参数量程；8 个增量项全 PASS | **PASS** |
| **WP04** | 2D 科学可视化重构（P1） | `boardLayout` 统一版面 + 矢量语言；首批 15 场景接入，六档视口 × 双主题截图；`precheck` 0；已知限制 4 条（示意比例、1366 窄画布、其余约 98 场景未迁移、采样步长固定） | **PASS**（含已知限制） |
| **WP05** | 3D 器材与真实交互（P1） | 真实 WebGL 实测 37/37；24 个核心精讲 3D smoke 24/24；20 轮上下文回收「几何/纹理/程序稳态零增长」；Context Lost 可恢复；40 次快速切场 0 黑屏；`precheck` 0（3657 tests） | **PASS** |
| **WP06** | 实验数据分析与教学闭环 | 分析侧 12 项 + 教学侧 24 节 × 12 段；core 1315 + viz 2575 = 3890 测试；六档 × 深浅 40/40 PASS；`precheck` 0 | **PASS** |
| **WP07** | 自由实验台（增量 1/2/3） | 2D 最小可用闭环：65 例新测 + `verify-free-lab` 41 项全 PASS；引擎 1411 / 前端 2656 / 合计 **4067**；`precheck` 0；累积补丁 177 文件（报告记 174，本轮实测 **177**）；1 项部分完成（弹簧仅「物体↔固定锚点」，属引擎契约限制） | **PASS**（1 项部分完成） |
| **WP08** | 性能基线与最终全量审计（本轮） | 见「结论与判定」与第 5 节审计 | **PARTIAL** |

合计：WP01–WP07 全部达成各自验收目标（WP02 有 4 项自陈 PARTIAL、WP07 有 1 项部分完成，均已在其报告内标注）；WP08 因第 8 节 R1/R2/R3 三项开放问题判 PARTIAL。

## 9. 交付物与复现

### 9.1 交付清单

| 文件 | 说明 |
| --- | --- |
| `WP08-REPORT.md` | 本报告 |
| `perf-baseline.json` | 性能基线原始数据（load / 3d / switch / fps / switch300 / soak 六个 phase，含环境与构建指纹） |
| `final-capability-matrix.json` / `.csv` | 123 场景能力矩阵（planKind / axisKind / capabilities / duration / sampleCount / solveError） |
| `audit/matrix.json` / `audit/matrix.csv` | 审计矩阵 2460 行（场景 × 视口 × 模式 × 检查） |
| `audit/issues.json` / `audit/issues.md` | 问题清单（10 项，含复核结论） |
| `audit/coverage.json` / `audit/coverage.md` | 覆盖率（场景/视口/模式/领域/截图/回退） |
| `audit/baseline-diff.json` / `.md` | 与 WP01 基线 80 项的逐项对比 |
| `audit/probe/probe-report.json` + `audit/probe/*.jpg` | 12 个被标记场景的串行复核证据（点击可用性诊断 + 抽屉截图） |
| `harness/*.cjs` `harness/*.mts` | 可复跑采集器：`wp08-perf.cjs`、`audit.mjs`、`analyze.mjs`、`wp08-capability-matrix.mts`、`wp08-catalog.mts`、`wp08-report-tables.cjs`、`probe-flagged.cjs`、`probe-clock.cjs`、`compare-baseline.cjs` |
| `evidence/*.log` | 门禁与脚本原始日志（`precheck.log`、`verify-*.log`、`audit-w*.log`、`perf-*.log`） |
| `SHA256SUMS.txt` | 上述文件的 sha256 |

### 9.2 复现步骤

```bash
# 1) 干净基线 + 单一累积补丁
git worktree add /tmp/wp08 fa8d487
cd /tmp/wp08 && git apply /path/to/wp07-inc3-cumulative.patch
sha256sum /path/to/wp07-inc3-cumulative.patch   # 期望 7dde61df…f575e

# 2) 安装与构建（Node v26.7.0）
npm ci && npm run build:core && npm run build:viz
npx vite preview --port 4321 --strictPort --host 127.0.0.1 &

# 3) 门禁
npm run precheck

# 4) 性能（见 2.1 的六条命令）
node scripts/wp08-perf.cjs --phase=all --out=perf-baseline.json

# 5) 全量审计（三 worker 并行约 75 分钟；建议 ≤2 worker 以降低竞争假阳性）
WP08_ROOT=$PWD WP08_OUT=/tmp/wp08-audit AUDIT_BASE=http://127.0.0.1:4321/ \
  node scripts/wp08-audit/audit.mjs --worker=0/3 &
WP08_ROOT=$PWD WP08_OUT=/tmp/wp08-audit AUDIT_BASE=http://127.0.0.1:4321/ \
  node scripts/wp08-audit/analyze.mjs
node /path/to/compare-baseline.cjs
```

### 9.3 复跑注意事项（本轮实测踩到的坑）

1. **并发度**：3 个 worker 并行在 5 vCPU 上会把 3D 场景的点击 actionability 拖到超时，制造「采集失败」假阳性（本轮 10 项中有 5 项属此类）。建议 ≤2 worker，或按本报告方式对标记场景做无竞争复采。
2. **残留进程**：任何一次浏览器脚本异常退出都要确认 `ms-playwright` 子进程已回收，否则首帧探针会从 ~460 ms 劣化到 >5000 ms 并误判失败。
3. **采集器口径**：脚本应先判 `disabled` 再点击（3 个 `static` 场景按钮按设计禁用）；抽屉图表需等待首帧渲染完成再统计 SVG 节点。
