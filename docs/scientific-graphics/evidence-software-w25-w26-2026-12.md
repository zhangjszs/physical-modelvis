# Scientific Graphics｜W25–26 软件验收基线

本次被测提交：`d98a4f0f53c1431f0a9e64fa9e3cd788e42b6c96`。这份记录补充而不覆盖 [W25 历史证据](evidence-w25-2026-12.md)。这里的通过项限于已实现的软件路径；真机 GPU 与实体手机留到软件架构收尾后统一复演。

## 26 周计划对照

| 周次 | 已交付的软件切片 | 不作扩大解释 |
| --- | --- | --- |
| W1–10 | 单摆受控时间轴与同帧读数；独立合成 CSV、非均匀采样、单位和缺测；[固定构建证据](evidence-w25-2026-12.md) | CSV 非实测；允许缺测断线，不用邻帧或零填充 |
| W11–15 | [视觉语义](visual-language-discover-evidence-2026-12.md)：量纲、线型、世界锚点、轨迹与矢量；[W12 三维取景实现](https://github.com/zhangjszs/physical-modelvis/commit/4d8a00d)；W15 双主题等效缩放 | 取景和语义仅涵盖已验收路径；720×450 CSS / DPR 2 不等于真机 |
| W16–19 | [静态场缓存与单位边界](scientific-modules-verification-2026-12.md)、[批量回放与固定步长夹具](head-production-recheck-2026-12.md) | 生产组合台仍批量求解后回放；固定步长只在独立夹具验证 |
| W20–22 | [光电管导览](visual-language-discover-evidence-2026-12.md)的结构标注与展示动画时钟独立于物理 | 玻壳淡出属示意；不承诺通用剖切或教材场景批量迁移 |
| W23–24 | [Gallery 双源、声明式标注与高密曲线](event-binding-dense-verification-2026-12.md)、[冷加载与失败恢复](https://github.com/zhangjszs/physical-modelvis/commit/a87f964626111faa91bb4c5f7f25bbb1417fde02)、[作者复现指南](author-quick-start.md) | 展示降采样只在独立高密入口；游标读源数据；Schema 未替代全部命令式 Rig |
| W25–26 | 固定提交软件复验；[三种独立回退已进 CI](https://github.com/zhangjszs/physical-modelvis/commit/71a5e2d78eb395bcf99f03bdfa34cdc3f671995e) | W26 实机复演未测，不标为完成 |

## 固定构建与复现

在独立干净检出中运行。前端生产构建与包体由 `precheck` 生成及校验；以下本地探针共用该产物。浏览器用无头 Chromium；如 Playwright 默认浏览器不可用，可指定兼容本机的 Chromium。强制软件渲染时不要把 rAF 或上下文指标写成 GPU 性能。

```sh
git checkout --detach d98a4f0f53c1431f0a9e64fa9e3cd788e42b6c96
npm ci
export VITE_BASE_PATH=/physical-modelvis/
npm run precheck
npm exec -w visualization -- vite preview --host 127.0.0.1 --port 4173 --strictPort
```

另开终端，在仓库根目录运行：

```sh
export BASE_URL=http://127.0.0.1:4173/physical-modelvis/
export DIST_DIR=visualization/dist
node scripts/verify-scientific-playback-smoke.cjs
node scripts/verify-dense-series.cjs
node scripts/verify-composition-field-playback.cjs
HEADED=0 node scripts/measure-pendulum-browser.cjs "$BASE_URL" "$(git rev-parse HEAD)" desktop
node scripts/verify-stage-lifecycle.cjs
QA_BASE="$BASE_URL" QA_STRICT=error QA_CONTINUOUS=1 QA_PERF_TIER=nightly node scripts/verify-qa-sweep.cjs
```

远端 [精确提交 CI](https://github.com/zhangjszs/physical-modelvis/actions/runs/48702625456/job/149705733620) 的四项标准探针（首帧、抽屉、Portal 令牌、导学）、科学图形、高密曲线、三种回退构建及 Bridge 双构建步骤均执行成功；[Pages 部署](https://github.com/zhangjszs/physical-modelvis/actions/runs/48702625456/job/149707473275)、[CodeQL](https://github.com/zhangjszs/physical-modelvis/actions/runs/48702625460)、[Scorecard](https://github.com/zhangjszs/physical-modelvis/actions/runs/48702625562) 均成功。远端构建和以下本地重复验证分别记账。

## 本地软件复验结果

Linux · Node 26.15.0 · npm 11.21.3 · Chromium 158.0.8127.0。使用隔离目录解包的 Chromium，以 ANGLE / SwiftShader 启动。各探针使用同一个 Pages 子路径预览。

| 本地命令 | 退出码 | 实测 |
| --- | ---: | --- |
| `npm ci`、`VITE_BASE_PATH=/physical-modelvis/ npm run precheck` | 0 / 0 | Core 1,265、Visualization 2,210、Bridge 5；物理自检 11/11；独立录制入口 4 个可达模块，未拉入 physics-core 运行时 |
| `verify-scientific-playback-smoke.cjs` | 0 | 平抛同帧与双向 seek；碰撞 0.399 s 为 +5/−5，0.400 s 为 −5/+5 m/s；Gallery 冷启动不拉录制包、打开只请求一次，模拟加载失败后可回到求解器。390×844 CSS 触控仿真的单摆 CSV 缺测与光电管 K/A 导览通过 |
| W15 同探针 | 0 | 720×450 CSS / DPR 2。暗色 1.371 s 摆角 HUD/图表 −6.4°/−6.38°、速度 0.74/0.74 m/s；亮色 0.731 s 为 −9.8°/−9.76°、0.62/0.62 m/s。两主题读数边界 L/T/R/B 为 23/97/697/173 CSS px；四个控件交集均 0 px² |
| `verify-dense-series.cjs` | 0 | 原始 12,000 点 → 显示 186 点，峰 250.125、谷 −190.375，3 段线和 2 个断口；1.001 s 读未绘制原始样本，4.101 s 保持缺测 |
| `verify-composition-field-playback.cjs` | **1** | 桌面通过：401 样本，播放或环视场线重建 0，有效松手只替换轨迹 1 次；390×844 软件触控在单指环视后再次点「播放」，脚本第 146 行等游标推进 16 s 超时。未改断言或加等待兜底，不计为全绿 |
| `measure-pendulum-browser.cjs … desktop` | 0 | 1440×900 / DPR 1，实际 WebGL 826×690，渲染器自报 ANGLE Vulkan SwiftShader。约 10 s 播放 rAF p50/p95 49.9/83.2 ms、7,887 次 draw；约 10 s 暂停 0 次 draw、游标不动、未捕获错误 0。只作软件观测 |
| `verify-stage-lifecycle.cjs` | 原样 **1**；字体对照 **0** | 原样错误定位到 Google Inter CSS 的 ERR_EMPTY_RESPONSE。仅在浏览器重放原 Inter CSS/WOFF2 字节后，单摆↔抛体 20 轮切换始终 1 个 Canvas、1 个活跃 WebGL 上下文，未见挂载中丢失；退出到 2D 后活跃 0 |
| 生产全量巡检首次尝试 | **124** | 本地设置的 360 s 上限中断；日志完成 42/123 项，未出汇总，不当作全量通过 |

补跑前的远端全量场景参考是 [`71a5e2d` 的 nightly 巡检](https://github.com/zhangjszs/physical-modelvis/actions/runs/48499139049/job/148988787280)，走开发服务器：123/123 OK，零 ERROR/WARN，播放与抽屉均 123/123，抽样交互 12 场景，脚本重载 6 次，未监测 WebGL 上下文异常。[至本次被测提交的差异](https://github.com/zhangjszs/physical-modelvis/compare/71a5e2d...d98a4f0)只涉及工作流、验证脚本及文档；这个巡检不是当前生产构建的新成绩。上表 20 轮生命周期对照也不等同于全量巡检或显存测量。

字体对照只替换请求到的同一外部字体字节，保留原始失败退出码，未改产物、探针判定或应用网络请求。

## 2026-12-11｜生产全量巡检补跑

`d98a4f0` 的同一份 Pages 子路径构建，使用 Node 26.15.0、npm 11.21.3、无头 Chromium 158.0.8127.0 / SwiftShader。06:35:54–06:59:07 UTC，耗时 23 分 13 秒；按上面的严格连续模式命令执行，外层上限 25 分钟，未跳过参数、抽屉或 OCR 面板。巡检前后 52 个文件逐项校验一致，与本页清单 SHA-256 相同。

- **退出 0；123/123 场景通过**，0 ERROR、0 WARN；播放、数据抽屉各 123/123。抽查 12 个场景的参数和游标，未发现读数不同步。只加载一份文档，无刷新、无舞台 WebGL 上下文异常。
- 严格 nightly 性能子集 30 场景 × 2 趟：JS 堆 27.2 → 27.3 MB，增量 0.1 MB（预算 12 MB）；最长单次切场 367 ms（预算 10,000 ms）。这是软件渲染与浏览器堆数据，不是显存或真机性能数据。
- 此次直连未重放字体。Inter CSS 请求失败，未启动的本地 OCR 后端健康检查也连接失败；OCR 面板打开、状态提示、关闭均通过，未验证 OCR 服务推理。首次超时、组合场快速触控失败和另一次字体对照的生命周期结果均保留，不被此次全量结果覆盖。

## 最短实机复核顺序（留到统一验收）

| 证据层级 | 对应范围 |
| --- | --- |
| 已实测 | 已实现的软件路径、连续 123 场景播放与抽屉、同帧数值、CSV 缺测和三路回退。仅以各探针实际采样与构建为准。 |
| 仅代码或夹具覆盖 | 固定步长一致性来自独立夹具，不是生产 Boris 实时步进；12 个场景交互抽样不代表逐项验证了所有参数组合。 |
| 仍需人工观察 | 真机 GPU 帧时和资源、实体手机、真实缩放与可读性；尤其是组合场环视后的立即续播。 |

1. 桌面沿 [#284](https://github.com/zhangjszs/physical-modelvis/issues/284) 用同一机器做基线 `8250005` → 候选 `640095b` → 候选 → 基线，再做 20 轮切场并记实际 GPU renderer、rAF 和可确认资源数据。
2. 手机先在组合场单指环视后**立即**点播放。记录设备和浏览器。若失败，再单独记录等一拍是否恢复，不把延时当作通过；接着按 [设备验收单](device-acceptance.md) 跑四条路径。
3. 桌面补真实 200% 缩放与深浅主题；桌面结果记 #284，手机单独记录，不用软件模拟替代。

## 包体与产物同一性

同一 Node zlib 默认压缩口径，基线从 #284 双版本包解出并校验 48 个文件；当前 52 个文件的路径和 SHA-256 与 #284 的 `640095b4bdc484234a26c7c066757e36cdcdcde9` 候选逐项相同。当前清单 SHA-256 为 `a3cf2eae9b4f40e5d115affbf1bf2d3f853416d8a6bfa48efb44c1b04cb24b00`（相对路径排序，`sha256sum` 格式）。

| gzip 口径（字节） | 基线 `8250005` | 当前 | 预算 |
| --- | ---: | ---: | ---: |
| HTML 与直接引用的入口资源 | 13,549 | 14,032 | 71,680 |
| GraphPanel | 121,447 | 122,120 | 122,880 |
| Three | 150,943 | 151,241 | 179,200 |

GraphPanel 只余 **760 B**；依旧不将独立高密入口打进图表块。远端首帧探针另测挂载前必需资源 **77.7 KiB gzip**，和上表静态入口不是一个口径。

## 已知边界与待实机

- `VITE_PENDULUM_TIMELINE=off`、`VITE_PROJECTILE_TIMELINE=off`、`VITE_COLLISION_TIMELINE=off` 可以各自回退；本地共用产物使用默认开启配置。
- 先前独立软件触控诊断在 390×844 的组合场路径复现：单指环视后 70–100 ms 内点播放，按钮收到 down/up 但 Chromium 未派发 click。约 500 ms 后点按可恢复；该等待只作定位线索，不是修复，也没有写进通过条件。此段来自历史诊断，不替代本轮结果，不能外推到实体手机。
- 桌面真实 GPU 双版本帧时、20 次切场显存／系统资源、实体手机四条路径与真实浏览器缩放均为**未测**；按 [设备验收单](device-acceptance.md) 与 [#284](https://github.com/zhangjszs/physical-modelvis/issues/284) 统一回填。现有双版本包因候选产物逐项相同，可用于复演；记录包内构建 SHA，不把当前文档提交冒充被测构建。
- 不改求解器、历史归档、回退政策、依赖或部署配置；不发布版本。W26 真机以及增强项仍不能算已验收。
