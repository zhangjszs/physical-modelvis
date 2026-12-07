# Scientific Graphics｜四阶段生产复验

被测主干：`17d230d0414344ddc154e167a1fa2d446548bc10`。工作区检出该提交后为空；本文件只记录复验，不替换 [W25 历史归档](evidence-w25-2026-12.md)。

| 阶段 | 交付 | 验证概要 |
| --- | --- | --- |
| 1 图表包体 | [f927d03](https://github.com/zhangjszs/physical-modelvis/commit/f927d03f139ce9a07e77d142eefc18cd3e01d065) | [构成与试验](graph-bundle-profile.md)：状态拆块反增，ESM 别名只省 7 字节，均撤回；预检与科学图形探针退出 0 |
| 2 托管播放 | [cbd12b4](https://github.com/zhangjszs/physical-modelvis/commit/cbd12b4d88e23abb832cbeb2091ca3017e05f008) | 协调器与 store 定向 11/11、预检、科学图形探针及两个回退开关同时关闭的生产构建均退出 0 |
| 3 W19 | [17d230d](https://github.com/zhangjszs/physical-modelvis/commit/17d230d0414344ddc154e167a1fa2d446548bc10) | 固定步长夹具 4/4，预检退出 0；30/60/144 FPS 与不规则间隔在同一时刻逐位一致；未接生产组合台 |

## 同一生产产物

Linux，Node 24.22.3、npm 11.19.1、无头 Chromium 140.0.7339.186（ANGLE Vulkan SwiftShader 软件渲染）。以下是复现时的仓库命令；本次预检消费根目录锁文件的干净安装，`precheck` 内部执行引擎及前端构建。

```sh
git checkout --detach 17d230d0414344ddc154e167a1fa2d446548bc10
npm ci
export VITE_BASE_PATH=/physical-modelvis/
npm run precheck
npm exec -w visualization -- vite preview --host 127.0.0.1 --port 4236 --strictPort
```

在另一个终端（根目录）运行；若使用系统 Chromium，以 `BROWSER_EXECUTABLE`、`COMPOSITION_CHROME_EXECUTABLE` 或脚本支持的浏览器参数指定同一可执行文件。

```sh
export BASE_URL=http://127.0.0.1:4236/physical-modelvis/
export DIST_DIR=visualization/dist
node scripts/verify-scientific-playback-smoke.cjs
node scripts/verify-composition-field-playback.cjs
HEADED=0 node scripts/measure-pendulum-browser.cjs "$BASE_URL" "$(git rev-parse HEAD)" desktop
QA_BASE="$BASE_URL" QA_LIMIT=0 QA_STRICT=error QA_PERF_TIER=nightly node scripts/verify-qa-sweep.cjs
```

## 数据与边界

| 检查 | 退出码 | 实测 |
| --- | --- | --- |
| 根目录 `npm run precheck` | 0 | Core 1265、Visualization 2164、Bridge 5；11 层物理自检 11 通过；录制源 4 个可达模块，无 `physics-core` 运行时依赖 |
| 科学图形回放 | 0 | 平抛、单摆换源/缺测/恢复、W15 暗亮主题均过；720×450 CSS、DPR 2，四个遮挡交集均为 0 |
| 组合场回放 | 0 | 401 样本，回放和转动相机时场线重建 0 次，拖动轨迹替换 1 次 |
| 单摆软件渲染 | 0 | 1440×900、DPR 1；播放 242 次 rAF 间隔，p50/p95 33.4/50.1 ms；暂停 p50/p95 16.7/16.7 ms、绘制 0 次、时间不前进、无页面异常 |

| gzip 预算口径 | dc7d230 | 17d230d | 上限 |
| --- | ---: | ---: | ---: |
| 入口（KiB） | 13.5 | 13.5 | 70 |
| GraphPanel（字节） | 121,904 | 121,904 | 122,880 |
| Three（KiB） | 147.7 | 147.7 | 175 |

W19 是独立夹具，不是实时 Boris。最小改动候选只省 7 字节，图表的 976 字节余量仍是后续风险。W12 3D 包围盒取景未做；(8250005) 对照真机 GPU 帧时、显存以及实体手机仍为**未测**，按 [真机验收单](device-acceptance.md) 回填。

## 123 场景全量巡检

- 使用 `verify-qa-sweep.cjs` 的严格 nightly 档，目录 123 项全跑，未跳过场景、参数边界、抽屉或 OCR；交互一致性按脚本默认频率抽样，并保留每 20 场景重载的既有行为。
- **云环境直连**退出 1：场景 OK 117、ERROR 6、WARN 0；旁路监听的控制台错误 8 次，JavaScript `pageerror` 0，意外 `webglcontextlost` 0。六个被判 ERROR 的场景均在重载边界（21、41、61、81、101、121），所记录错误均为 `net::ERR_EMPTY_RESPONSE`；不计作全绿。
- **相同构建、原字体补给**退出 0：场景 OK **123/123**、ERROR 0、WARN 0；抽屉 123/123、交互抽样 12。控制台原始错误 1（未启动的本机 OCR 后端 `localhost:3001/api/ocr/health`；为探针既定的预期环境项，应用页面错误 0）、JavaScript `pageerror` 0、意外 `webglcontextlost` 0。旁路监听记录 182 个丢失事件，均与应用显式释放对应；记录到 182 次显式释放调用，不把页面导航销毁或显式释放归作资源故障。
- 严格性能样本：JavaScript 堆增量 0.4/12 MB；计量趟单次切场最长 1504/10000 ms，0 项超预算。这不是物理显存或真机帧时。
- 只在浏览器上下文中重放保存的原 Google Inter CSS/WOFF2 字节；不篡改任何应用请求，不过滤控制台消息，也不调整巡检判定。浏览器旁路记录分离应用主动调用 `WEBGL_lose_context.loseContext` 与未显式触发的事件。两次都对初始生产产物清单复核，未变更预览文件。
- 构建清单 SHA-256 `4a0ed7230a9aeb754ba583ee72540c0df1af9844937ac597a72b01ea13b36d89`（49 个文件）；直连巡检 JSON SHA-256 `8a452cd45d28f42ef59ef12a94692dffe093f9e045cd378ea4dd7712a7e33983`；原字体补给 JSON SHA-256 `380f206431945c5948e05ab87379810c517476f9efe8737019f6048c690fffea`。
- 远端固定 SHA：[CI / Pages](https://github.com/zhangjszs/physical-modelvis/actions/runs/47835429074)、[CodeQL](https://github.com/zhangjszs/physical-modelvis/actions/runs/47835429014)、[OpenSSF Scorecard](https://github.com/zhangjszs/physical-modelvis/actions/runs/47835429079) 均成功。
