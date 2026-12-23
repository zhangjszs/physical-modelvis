# Scientific Graphics｜W11、W13、W14 与 W20–22 阶段验收

被测主干：`8c5260d2622da3bf2ad705f980e8503f4bfdbbc2`。干净检出，Node `v24.22.3`、Chromium `140.0.7339.186`，无头软件渲染。本文补充本轮证据，不替换 [W25 历史档案](evidence-w25-2026-12.md)。

## 分阶段交付

| 条目 | 主干提交 | 独立验证 |
| --- | --- | --- |
| W11 量纲视觉 | [d1e3385](https://github.com/zhangjszs/physical-modelvis/commit/d1e33854b4bf0ba62d4079d85a3b50c5b178c5c9) | 177 项定向测试。速度实线、加速度虚线、力点划线都有名称与单位；摆球受力箭头是分力示意，不冒充合力或定量读数。 |
| W13 世界锚点 | [305d6fc](https://github.com/zhangjszs/physical-modelvis/commit/305d6fc565f3a9e6adb7f21f27ba72e810608ee4) | 25 项定向测试；1440×900 的摆球、支点、阴极、阳极标签及引线皆可见、与控件交集为 0。720×450 / DPR 2 下保留了单摆支点标签与主读数；没有安全位置时隐藏装饰标签，键盘入口不撤除。 |
| W14 轨迹证据 | [8b88f2c](https://github.com/zhangjszs/physical-modelvis/commit/8b88f2cce382735f302bdcf717c355c3211fcd06) | 92 项定向测试。实测抛体 0.373→0.731 s 时 Trail 完成段 122→239、Strobe 2→3 点，预测 Path 固定 991 段；回到 0 s，Trail 清空。合成 CSV 1.200 s 不补缺测端点，1.550 s 恢复末段插值。 |
| W20–22 光电导览 | [8c5260d](https://github.com/zhangjszs/physical-modelvis/commit/8c5260d2622da3bf2ad705f980e8503f4bfdbbc2) | 161 项定向测试。键盘 Enter→Tab→Space→Enter 完成 K/A 切换和复位；暂停在 0 s，玻壳 z 0→0.2199→0，透明度 0.22→0.04008→0.22，显示的 700 THz、极限频率 556 THz、遏止电压 0.59 V 与逸出状态不变。工程测试在同一时刻比较原始引擎结果；引擎未提供定量电流通道，只验证逸出/电流示意状态。 |

四个代码阶段各自通过完整 `npm run precheck` 后才进入下一步。W14 早期完整检查发现原有场景路由扫描器把多行对象误认为分支结束；调用移回与原契约一致的形态，没有改门禁。

## 固定 SHA 生产复验

在根目录锁定 Node/依赖后：

```bash
npm ci
VITE_BASE_PATH=/physical-modelvis/ npm run precheck
VITE_BASE_PATH=/physical-modelvis/ npm run -w visualization preview -- --host 127.0.0.1
BASE_URL=http://127.0.0.1:4173/physical-modelvis/ node scripts/verify-scientific-playback-smoke.cjs
BASE_URL=http://127.0.0.1:4173/physical-modelvis/ DIST_DIR=visualization/dist node scripts/verify-composition-field-playback.cjs
QA_BASE=http://127.0.0.1:4173/physical-modelvis/ QA_LIMIT=0 QA_STRICT=error QA_PERF_TIER=nightly node scripts/verify-qa-sweep.cjs
```

产物 SHA-256 清单摘要：`7f8f2cb5ceb3d8d3a5722a5bca772ca77e31c7f38332db58f071674c60740aec`（50 个产物）。

| 检查 | 退出码 | 核对结果 |
| --- | ---: | --- |
| 完整 precheck | 0 | Core 1265、Visualization 2181、Bridge 5 项通过；物理自检 11/11。 |
| GraphPanel 包体与模块 | 0 | **121,904 / 122,880 B gzip**，余量 976 B；新增视觉模块不在 GraphPanel sourcemap 的模块列表。 |
| 科学图形生产探针 | 0 | 平抛数值与换视图、单摆 CSV 缺测、暗亮 720×450 / DPR 2，HUD 与四类控件交集均为 0。 |
| 组合场生产探针 | 0 | 401 个样本、播放/绕转时场线重建 0 次、拖拽替换轨迹 1 次。 |
| 123 场景严格巡检 | 0 | 123/123 OK，WARN 0，ERROR 0；意外 WebGL 丢失 0 次，主动销毁触发的预期丢失 182 次。 |

巡检回放原始 Inter CSS/WOFF2 字节，未替换应用请求、未屏蔽日志或放低门禁。

独立检查 sourcemap 验证三维/图例模块边界，只用于模块归属证明；实际 gzip 与浏览器探针均测同一份未注入 sourcemap 的生产构建。

## 证据边界

无头 Chromium 只作为功能与布局证据。桌面真机 GPU、实体手机、持续帧时和显存均未测。不改变 `physics-core` 求解、组合台批量 Boris 回放、React 19 延期项、既有 W25 证据或包体/测试门禁；未打 Tag 或发布正式版本。
