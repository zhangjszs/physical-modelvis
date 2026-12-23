# Scientific Graphics｜一个月主线冲刺

- 目标窗口：2026-12-05 至 2027-01-05。日期是目标，不等同完成承诺；原 [26 周设计](architecture-review.md) 保留任务范围与边界，不把增强项冒充已交付。
- 起点：`82500052fd7038d2729bf90aca07e1c7db2ea782`。[#263](https://github.com/zhangjszs/physical-modelvis/issues/263)、[#264](https://github.com/zhangjszs/physical-modelvis/issues/264)、[#267](https://github.com/zhangjszs/physical-modelvis/issues/267)、[#269](https://github.com/zhangjszs/physical-modelvis/issues/269) 已完成核心单摆、独立数据、时间轴、读数和速度矢量；这不是全部场景或真机性能验收。
- Create 不重做 [#191](https://github.com/zhangjszs/physical-modelvis/issues/191) 的放置/拖放和 [#171](https://github.com/zhangjszs/physical-modelvis/issues/171) 的平抛装配。合成 CSV 标明来源，组合台批量播放不写成实时物理。

| 窗口 | 交付 | 可核对的完成条件 |
| --- | --- | --- |
| 12/05–12/11 | Create / Fields 第一条可重复路径（[#272](https://github.com/zhangjszs/physical-modelvis/issues/272)） | 单一匀强磁场示例内能分清场线和粒子轨迹。正反 seek、暂停/续播、相机转动不重复求解或追踪静态场线；真实拖放一次有效松手只提交一次。零场匀速直线、匀强磁场速率与半径、原平抛基准均有证据。 |
| 12/12–12/18 | 收拢组合台边界；一个 Discover 小专题展开 | 用已有器材选一节光电效应。第一成果只需一个可键盘操作的结构高亮/说明；画面操作前后求解数据一致，区分阈值解释与装置示意。 |
| 12/19–12/25 | Discover 交付；Gallery 与作者接入示例 | 两个独立数据源的可走通入口、一页作者教程。补未完成的窄屏、单位和缺测验收；记录哪些是真实浏览器观测、哪些不是实体设备。 |
| 12/26–01/05 | 证据包、门禁和缓冲 | 固定 SHA，完整工程检查、四项浏览器探针和场景巡检；对比包体、播放帧时和资源释放。可重复的操作与数值记录写入交付；Owner 实机体验列作未测而不冒充已过。 |

约束：只做单摆、一个组合台示例、一个 Discover 专题及必要的文档。不为赶时间砍测试、安全或尺寸门禁。固定步进实时求解仍是探索，除非先证明暂停/恢复及不同渲染帧率的一致性；否则交付清晰标注的批量回放。不做引擎重写、全场景迁移、独立发包、正式版本或 WebOS 部署联动。不可完成的事项保留为明确缺口，不以首轮实现代替验收。

## W25–26｜真机复演入口

[2026-12-14 验收状态](acceptance-status-2026-12-14.md) 按实际被测提交区分最新生产巡检、桌面 GPU 对照与未测项目。

[W25 固定 SHA 自动化证据与真机待填表](evidence-w25-2026-12.md) 记录构建来源、实跑退出码和软件渲染边界。

[W25–26 当前软件验收基线](evidence-software-w25-w26-2026-12.md) 汇总截至 12 月 11 日的 26 周软件切片、固定产物复验、已知限制和真机交接。

按 [真机验收单](device-acceptance.md) 在同一构建上记录单摆播放和暂停、20 次切场、CSV 缺测及光电管讲解。云端软件渲染可验证流程，不能代替桌面 GPU 或实体手机的视觉、帧时和资源验收。

## 组合场渲染边界

组合台的电场线与磁场线独立更新。场线由对应场源、开关和密度决定；粒子轨迹仍由引擎按电磁叠加进行批量求解与回放。拖动场源只给所在图层临时降低密度，松手恢复。另一图层的场源没有变化时，不重算也不替换其几何。

生产预览可用 [组合场回放探针](../../scripts/verify-composition-field-playback.cjs) 复跑：用 `BASE_URL` 和 `DIST_DIR` 指向同一份构建，观察匀强磁场示例的场线几何和轨迹替换。该探针验证回放与交互，不替代真机帧时或实际 GPU 验收。

[快速续播触控诊断](composition-touch-activation-2026-12.md)区分了生产预览中的失效与无应用依赖的浏览器对照；实体手机仍待复演。

## W19｜独立固定步长夹具

[调度夹具](../../visualization/src/scientific/fixedStepFixture.ts) 使用整数微秒累加、固定 `dt` 和每帧步数上限；暂停保留不足一步的余量，恢复不补算后台时间。超预算的完整步明确返回为 `droppedUs`，不在后续帧追补。[单测](../../visualization/tests/unit/fixedStepFixture.test.ts) 用独立恒加速度样例验证 30／60／144 FPS 与不均匀帧间隔在同一物理时刻严格一致。该夹具未接生产组合台，Boris 轨迹仍是批量回放。

## W11–14、W18、W20–22 与 W24｜主线对照

| 范围 | 已纳入当前契约 | 边界 |
| --- | --- | --- |
| W11–14 | 物理量文字与线型、3D 包围盒取景、世界锚点避让、Trail / Strobe / Path | 只接入已验收场景，不迁移 123 个教材实验 |
| W18 | 静态 SI 场采样和栅格缓存：库仑、直导线、匀强区域硬边界 | 场线仍独立追踪，Boris 仍批量回放 |
| W20–22 | 光电管 K / A 键盘导览、独立展示时钟、示意玻壳位移 | 不改变物理结果或添加数值光电流 |
| W24 | [作者接入指南](author-quick-start.md)：局部材质、静态绑定校验、场缓存、图表保峰与断线 | 绑定示例不替换命令式 Rig；显示滤波不进入 GraphPanel |

[科学视觉语言与 Discover 生产证据](visual-language-discover-evidence-2026-12.md)保留上一轮固定构建结果；桌面真机 GPU 与实体手机仍使用原验收单。

[离散事件、只读绑定与高密曲线固定构建证据](event-binding-dense-verification-2026-12.md)记录这一轮碰撞、Gallery 与独立曲线的端到端对拍。

[W15 参数极值与灰阶验收](visual-limits-w15-2026-12.md)记录暂停环视、同帧读数和仍待修的窄视口构图。
