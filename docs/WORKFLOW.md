# PhysVis 协作工作流

[AGENTS.md](../AGENTS.md) 定义工程契约与验证入口。[开发指南](DEVELOPMENT_GUIDE.md) 提供模型、场景和渲染开发步骤。

## 日常交付

1. 查看工作树、暂存区和最新远端 `main`，只带入本次任务的改动。当前检出包含他人的工作或本地独有提交时，从远端基线建立干净的临时检出。
2. 复用现有模块和验证入口。按行为或缺陷选回归用例，审查完整 diff，把实现与相关测试放进同一个逻辑提交。普通任务在当前会话交付即可。
3. 个人维护默认以最新远端 `main` 为基线，适用的本地验证通过后直接快进推送 `main`，并核查对应提交的远端 CI。用一次推送交付已验证的逻辑改动。保留 pre-push 和远端门禁。远端前移时更新基线，复核合入后的差异并重跑受影响验证。
4. PR 是可选工具；个人维护不强制创建 PR 或等待外部/独立 Review。重大架构、破坏性或安全关键变更可以用短期分支和 PR 留证，不得绕过实际分支保护、编译、测试或安全扫描。沿用既有 PR 时，检查当前 head 和目标分支；有冲突或门禁未通过不得合入。常规可 squash，需要保留单独审计、回滚或发布边界时可保留提交。禁止编造验证结果、放宽安全策略或未经授权发布正式版本及打 Tag。
5. 核对远端提交和对应 CI。`main` 推送的 CI 通过后会发布同一运行的前端构建产物。部署任务成功和真实页面验收分别报告。涉及画面、交互或性能的直推，在推送前运行受影响场景的浏览器验证，场景巡检的触发条件见 [QA 工作流](../.github/workflows/qa-sweep.yml)。

提交主题沿用仓库的 Conventional Commits，存在关联 Issue 时使用 `Refs #编号`。需要跨会话推进、独立验收或跟踪阻塞时，优先复用 GitHub 上的 Issue，确认无重复后再建单。评论集中记录认领、决策、阻塞和交付证据。涉及不可逆操作、权限变更或超出委托范围的处理，由 Owner 明确授权。

## 按需派单与恢复

用户指定 Planner、Executor、独立验收或恢复已派发的任务时，读取原 Issue、最新评论、标签、依赖和已有 PR。GitHub Issues 记录当前任务状态与验收要求，`.agent/TASKS.md` 镜像队列，`.agent/PLAN.md` 记录里程碑和执行顺序，`.agent/DECISIONS.md` 保存已确认决策。恢复中断任务时，按需查看 `.agent/HANDOFF.md` 与实际交付提交。已经派发的任务沿用其技术验收标准和交付记录；Owner 明确指定独立验收时才将独立验收列为该单要求，有原 PR 的返工可继续更新原 PR。

- **Executor** 按现有派单落实改动，把基线与交付 SHA、验证条件、结果及未验证项回写原 Issue。需要 PR 时附原 PR 和当前 head。交回独立验收的单沿用现有 `in-review` 约定。
- **Planner 或 Reviewer** 按交付 SHA 独立核对 diff、验收标准、对应 CI 和实际行为，提交更新后重验受影响的结论。需要修订时在原 Issue 留可复现反例。验收结论与合入、关单、部署的授权分别处理。
- 跨会话有待恢复的状态时，在原 Issue 或既有交接文件留可定位的证据与下一步。队列、决定或交接发生实质变化时更新对应记录。已有证据时链接原记录即可。

Scientific Graphics 专项按需使用 [Reviewer 提示词](scientific-graphics/reviewer-prompt.md) 与 [Executor 提示词](scientific-graphics/executor-prompt.md)。分诊看 [Issue 操作](agents/issue-tracker.md) 和 [标签](agents/triage-labels.md)。讨论架构边界或领域术语时看 [领域文档约定](agents/domain.md) 和适用的 [ADR](adr/README.md)。
