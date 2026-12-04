# PhysVis Agent 工程约定

PhysVis 是高中物理教学仿真平台。`physics-core` 是零依赖 TypeScript 引擎，`visualization` 是 React 工作台，包含 Canvas 2D、Three.js 3D 和独立的组合实验台。UI 文案与项目文档使用中文。

## 提交与协作

- 个人维护默认以最新远端 `main` 为基线，自审 diff 并通过适用的本地检查后提交，快进推送 `main`；核对对应提交的 GitHub CI。按完整逻辑变更提交，相关回归一起交付，集中推送。工作区有他人改动或本地提交时，使用干净检出隔离。
- PR 是可选工具，个人维护无需等待外部或独立 Review。复杂或高风险改动可用 PR 留证、拆分或协调；现有远端门禁不得绕过。持续跟踪才创建 Issue，优先复用已有 Issue 和 PR。保留 Git 钩子、编译、测试与安全扫描；禁止强推、编造验证、放宽安全边界或未经授权发布正式版本及打 Tag。
- 常规任务直接实施并报告结果。涉及跨会话恢复、Owner 特别要求的验收或需 Owner 决策时，按 [协作工作流](docs/WORKFLOW.md) 读取相关记录。

## 物理与渲染契约

- **引擎与场景**。模型继承 `PhysicsModelBase`，声明唯一 `ModelType`、必需参数和单位，经 `physics-core/src/models/index.ts` 聚合注册。保留引擎的输入校验和 SI 单位换算。场景参数的名称、单位、默认值和范围要与 `buildProblem` 的映射一致。
- **渲染真源**。修改轨迹、物理读数或随动渲染前，读 [渲染审计](docs/rendering-physics-audit.md) 中对应场景。存在引擎数据时，2D/3D、图表和读数使用对应结果。轨迹用 [`getFrame(result, time, trajectoryIndex)`](visualization/src/utils/frameUtils.ts) 采样，标量走引擎序列和现有采样逻辑。保留已有空结果回退的适用条件，物理常量从引擎导入。
- **类型化读取**。按 [图表注册表](physics-core/src/types/chart-registry.ts) 确认键的模型语义和单位，使用 `chartsOf` / `getChart`，新键同步登记。`extra` 传入 [对应守卫](visualization/src/rendering/engineExtraAccess.ts)，新结果形状扩展守卫，`meta` 直接读类型字段。避免用双重断言绕开契约。
- **3D 边界**。平面匀强复合场沿用 `em-combined-field`。3D、非匀强或组合场沿用 [`boris3d`](physics-core/src/physics/boris3d.ts) / [`fields3d`](physics-core/src/physics/fields3d.ts)，`TrajectoryPoint3D` 保持独立，`SimulationResult` 的轨迹保持 2D。改工作台 3D 切场时保留 [`useSceneRig`](visualization/src/components/workbench/useSceneRig.ts) 的场景缓存和过期加载保护。
- **OCR 凭证**。模型供应商密钥由 `visualization/server` 后端读取，放在服务器环境变量中。Pages 只发布前端构建产物。

## 本地验证与交付

- 运行时看 [`mise.toml`](mise.toml) 和 [CI](.github/workflows/ci.yml)。首次检出在根目录运行 `npm ci`。前端消费 `physics-core/dist`，改引擎后先运行 `npm run build:core`，再运行前端测试、类型检查或浏览器验证。
- 按改动范围验证。文档检查链接、命令和规则一致性。代码调试可用 `npm run test:core`、`npm run test:viz` 或 `npm exec -w visualization -- vitest run <文件>`。缺陷复现及回归应覆盖触发条件。物理改动核对独立预期、单位和相关边界，画面或交互改动在真实浏览器核对受影响的操作和读数。
- 测试数量变化时用 `npm run count:sync` 同步 README 与 `docs/plan.md` 的统计标记。提交前自审 diff，核对变更范围、兼容性及验证证据。推送由 pre-push 运行 `npm run precheck`，也可用该命令单独诊断。GitHub CI 另在 Pages 子路径的生产预览上运行浏览器探针。
- 交付报告实际改动以及本地验证、对应提交的 CI、Pages 部署和运行验收各自的状态。列出失败、未验证项或阻塞。

## 按任务查阅

- 新增模型、场景或 rig → [开发指南](docs/DEVELOPMENT_GUIDE.md) 和 [实验设计](docs/experiment-design-spec.md)。
- 数值验证或自检分层 → [物理自检](docs/self-check-loop.md)。
- 工作台交互或样式 → [UI 设计系统](docs/ui-design-system.md)。
