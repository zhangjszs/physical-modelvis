# Scientific Graphics｜核心模块生产复验

被测提交：`3bd689dd3ba32ecc2599c880d159c59d26e3ac1e`。五阶段串行执行；此文档提交不含运行时代码。

| 交付 | 主干提交 | 专项证据 |
| --- | --- | --- |
| 材质配方与高亮隔离 | `e882cc1` | 134 个专项回归通过；Chromium 光电管键盘导览和淡出恢复通过 |
| 静态场景绑定 v1 | `adf7eb3` | 6 个用例通过：正常、非法形状、环与引用、类型／单位、缺主和缺辅 |
| W18 静态场采样 | `8516fde` | 5 个用例通过：SI 单位、库仑与直导线标度、匀强区硬边界及缓存 |
| 保峰断线降采样与 W24 作者指引 | `3bd689d` | 4 个用例通过：10 万点、峰谷、缺口、空短序列与非法参数 |

## 同一份生产构建

Node `v24.22.3`，Chromium 140 无头软件渲染。构建基准为 `VITE_BASE_PATH=/physical-modelvis/ npm run precheck`；产物 SHA-256 清单摘要 `ae5fde75823890d7a6e2d2dd1c79efc1822261271a1f0a22a0e6b69e30de5d52`。

- 根目录 `precheck` 退出 0：Core 1,265、Visualization 2,198、Bridge 5；物理自检 11/11。
- GraphPanel **121903 / 122,880 B gzip**，未超过本轮 121,904 B 上限。独立 sourcemap 检查未发现新增模块进入 GraphPanel；静态绑定示例、静态采样器和降采样器不接现有生产入口。
- `verify-scientific-playback-smoke.cjs` 退出 0：平抛换视图、单摆 CSV 缺测；W15 暗亮 720×450 CSS／DPR 2，控制区交集均为 0。
- `verify-composition-field-playback.cjs` 退出 0：401 个样本；播放／绕转期间静态场线重建 0 次，拖拽时替换粒子轨迹 1 次。组合台保留原有批量求解。
- 桌面真机 GPU、实体手机、真实帧时和显存均未测。123 场景结果属于[上一轮固定构建](visual-language-discover-evidence-2026-12.md)，不计入本轮。

复跑：执行上述带基路径的 precheck 后启动 `npm run -w visualization preview -- --host 127.0.0.1`，在另一个终端以 `BASE_URL=http://127.0.0.1:4173/physical-modelvis/ DIST_DIR=visualization/dist` 分别运行仓库根目录 `scripts/` 下两个探针。
