# PhysVis 文档中心 (Documentation)

欢迎查阅 PhysVis（高中物理教学可视化仿真平台）的项目文档体系。

本文档作为全库文档的主索引，帮助开发者、物理教师和贡献者快速定位所需的技术与教学规范。

---

## 📑 文档分类导航

```text
docs/
├── 入门与开发 ─────── DEVELOPMENT_GUIDE.md, WORKFLOW.md
├── 物理与渲染契约 ─── rendering-physics-audit.md, experiment-design-spec.md, self-check-loop.md
├── UI 与视觉设计 ──── ui-design-system.md, design-system-preview.html
├── 规划与路线图 ───── plan.md
├── 架构决策记录 ───── adr/
├── AI / 协作指引 ──── agents/
├── 专题架构协作 ───── scientific-graphics/
└── 历史归档与复盘 ─── archive/
```

---

### 1. 入门与开发规范 (Getting Started)

| 文档 | 说明 | 适用对象 |
| :--- | :--- | :--- |
| [AGENTS.md](../AGENTS.md) | Agent 工程契约与按任务查阅的技术约束。 | Agent 与维护者 |
| [DEVELOPMENT_GUIDE.md](./DEVELOPMENT_GUIDE.md) | 本地构建、专项验证与开发入口。 | 搭建环境、修改模型或场景、排查问题时 |
| [WORKFLOW.md](./WORKFLOW.md) | 主干交付、进入 PR 的条件及按需启用的 Planner / Executor 协作。 | 提交改动或启动协作时 |
| [CONTRIBUTING.md](../CONTRIBUTING.md) | 环境准备、快速启动与开源贡献。 | 贡献者 |

---

### 2. 物理仿真与渲染契约 (Physics & Rendering Contracts)

| 文档 | 说明 | 核心内容 |
| :--- | :--- | :--- |
| [rendering-physics-audit.md](./rendering-physics-audit.md) | **渲染单一真源审计表**：按场景查阅渲染数据来源与迁移状态。 | 单一真源规范、防漂移契约 |
| [3D_CORE_STANDARDIZATION_SUMMARY.md](./3D_CORE_STANDARDIZATION_SUMMARY.md) | **高中核心精讲 (24 节) 3D 实验标准化总结**：24 节核心实验 3D 物理器材建模、柔和光影与随动机制。 | 3D 真实实验器材升级 |
| [experiment-design-spec.md](./experiment-design-spec.md) | **实验设计规范**：人教版 176 个实验的模型抽象、交互面板设计与图表规范。 | 物理模型开发 |
| [self-check-loop.md](./self-check-loop.md) | **11 层物理自检闭环**：L0-L6 + L8-L11 守恒律、数值鲁棒性与解析解差分验证体系详解。 | 质量工程 / 引擎维护 |

---

### 3. 视觉与 UI 设计系统 (UI & Design System)

| 文档 | 说明 | 形式 |
| :--- | :--- | :--- |
| [ui-design-system.md](./ui-design-system.md) | **设计系统说明书**：深色玻璃拟态（Glassmorphism）、Token 定义、色彩阶度与布局排版。 | Markdown 规范 |
| [design-system-preview.html](./design-system-preview.html) | **设计系统交互预览**：在浏览器中直接打开，体验颜色阶元、滑块、弹窗与毛玻璃质感。 | 独立交互 HTML |

---

### 4. 路线图与架构决策 (Roadmap & Architecture)

| 文档 / 目录 | 说明 |
| :--- | :--- |
| [plan.md](./plan.md) | 阶段 3 渲染迁移、历史里程碑与演进计划。 |
| [adr/](./adr/) | **架构决策记录 (ADR)**：记录重大技术选型、架构重构及其权衡。详见 [adr/README.md](./adr/README.md)。 |
| [rendering-structure-survey.md](./rendering-structure-survey.md) | **渲染层结构治理调查**：重复度普查 + 巨型文件分批拆分路线（#103 数据落档；派生实施需用户放行，见 DECISIONS D31）。 |
| [composition-l6-equipment-survey.md](./composition-l6-equipment-survey.md) | **组合实验台 L6 候选器材评估**：7 候选 × 5 维度，推荐批条形磁铁 + 匀强磁场区（#94；已落地 #113/#114）。 |
| [composition-reuse-boundary.md](./composition-reuse-boundary.md) | **组件复用边界调查**：7 组候选 / 6 接口草案 / 3 实施单 α→β→γ（#131）。 |
| [ui-visual-token-spec.md](./ui-visual-token-spec.md) | **UI 视觉规范调查**：7 类分歧 + token 六类全表 + 3 验证组件（#130）。 |

---

### 5. AI 协作与历史归档 (AI Workflows & Archives)

| 目录 | 说明 |
| :--- | :--- |
| [agents/](./agents/) | 按需查阅的领域文档、Issue 跟踪和分诊约定。 |
| [.agent/TASKS.md](../.agent/TASKS.md) | 已启用批次的执行队列与验收证据。与 GitHub 当前 Issue 一起核对。 |
| [Scientific Graphics 审计](./scientific-graphics/architecture-review.md) | 专题架构审计与候选项。启动专题协作时使用对应的 [Reviewer](./scientific-graphics/reviewer-prompt.md) 和 [Executor](./scientific-graphics/executor-prompt.md) 提示词。 |
| [archive/](./archive/) | **历史归档**：阶段性验证记录、历史交付文档、3D 引擎修复总结、历史代码质量报告等。 |
