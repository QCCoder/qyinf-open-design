# 知识库更新日志

## 2026-07-12

- 将 `knowledge/` 重置为 Workspace Backlog Loop Agent 的四层目录骨架：`product/`、`architecture/`、`decisions/` 和 `progress/`。
- 删除旧产品、架构和进度文档，保留目录供后续任务按当前方向重建。
- 建立新的当前决策记录，并将它作为产品、架构和进度文档重建期间可直接阅读的当前真源。
- 恢复根入口 `index.md`、更新日志 `log.md` 和 OKF 检查脚本 `scripts/okf-check.sh`。


## 2026-07-12 完成记录

- 完成 `knowledge/` 全量重建：产品层、架构层、决策层和进度层均已切换到 Workspace Backlog Loop Agent。
- 完成 README 恢复入口更新，新会话应从当前决策、产品总览和当前状态继续。
- 完成 Phase 0 状态收口，下一步进入 Phase 1 Workspace Backlog Design Loop。
- OKF 检查通过，并新增本地 Markdown 链接和 Phase 0 状态守卫。

## 2026-07-12 基线对齐

- 确认 `qyinf-open-design` 已重置到 `main` 分支（OD 上游）；Workbench 分支 `codex/od-workbench-phase1` 的 `wb_*` 原语已随重置丢弃，不作为基线。
- 将架构层与进度层的"当前实现"表述向下修正到 main 真实状态：会话认证、workspace、Repository Binding、skill/plugin 安装态、backlog 等均标注为未实现；api-map 的相关 `current` 标记改为 `planned`，Execution 的 current 改为真实的 `/api/agents`、`/api/runs`、`/api/chat`。
- OD 旧第一层入口当前仍在主导航可见，待 Phase 1+ 按当前决策隐藏。
- 知识库与代码基线对齐完成，下一步进入 Phase 1 Workspace Backlog Design Loop 设计 spec。

## 2026-07-12 Phase 1 设计与取舍落库

- 完成 Phase 1 Workspace Backlog Design Loop 设计 spec：`docs/superpowers/specs/2026-07-12-phase1-workspace-backlog-design-loop-design.md`。
- 新增 [Phase 1 范围与取舍决策](/decisions/phase1-scope-decisions.md)：核心 = 完整设计闭环 − 用户体系；右边界停在 `approved_for_execution`；skill 复用 `skills.ts`、不碰 OD plugins；用户体系后置到 Phase 4。
- 进度层（执行计划、开发计划登记）指向 spec，P1 状态改为"设计完成，待实施"。

## 2026-07-12 Phase 1 Slice 1.1 实现

- Slice 1.1（workspace 基座）实现完成：`qyinf-open-design` 新建 `cxin-main` 集成分支（从 `main` 切出），Slice 1.1 以 merge commit `b6812427d` 合入。
- 交付：Loop 域脚手架（`migrateLoop` + `registerLoopRoutes`）、`workspaces` + `audit_log` 持久化、HTTP 路由、`packages/contracts` DTO、`od workspace` / `od audit` CLI（双轨）。13 个 loop 测试全绿。
- 验证：全 daemon 套件 4364 pass / 4 已知环境相关 fail（`chat-route`、`connection-test`，`main` 上也有）/ 0 loop 失败；`pnpm guard` 54/54；`pnpm typecheck` exit 0。
- 流程：6 个 task 逐个 subagent 实现 + 逐 task review + opus 整支 review + 1 个 Important fix（CLI `res.ok` 守卫）。
- 分支策略：`main` 跟踪上游 OD 不动；CXIN 工作集中在 `cxin-main`；后续 slice 从 `cxin-main` 切、合回 `cxin-main`。

## 2026-07-12 Phase 1 Slice 1.2 计划

- 完成 Slice 1.2（Repository Binding 仓库绑定）实施计划：`docs/superpowers/plans/2026-07-12-phase1-slice-1.2-repo-binding.md`。
- 范围：`workspace_repositories` 表（code|knowledge、git|local）、绑定/刷新/删除/只读文件浏览路由、`od repo` CLI（双轨）；git 用 `execFile('git')` 不引库；文件浏览带路径穿越守卫；知识库每 workspace ≤1；审计 `repo_bound`/`repo_refreshed`/`repo_removed`。
- 下一步：在 `cxin-main` 上切 `cxin/p1-slice-1.2-repo-binding` 实现。

## 2026-07-13 Phase 1 Slice 1.2 实现

- Slice 1.2（Repository Binding 仓库绑定）实现完成并合入 `cxin-main`（merge `5e955e13b`）；slice 分支已删。
- 交付：`workspace_repositories` 持久化；`loop/git.ts`（`cloneRepo`/`refreshRepo` 经 `execFile('git')`，不引库）；repo 路由（绑定/列表/刷新/删除 + 只读文件浏览，带路径穿越守卫）；contracts `repo.ts`；`dataDir` 串过 `registerLoopRoutes`；`od repo` CLI（双轨）。知识库每 workspace ≤1。
- 验证：24 个 loop 测试全绿；全 daemon 套件 4384 pass / 5 已知环境相关 fail（`chat-route`、`connection-test`、`mcp-spawn` flake）/ 0 loop 失败；`pnpm guard` 54/54；`pnpm typecheck` exit 0。整支 opus review：可合并，无 Critical/Important。
- 流程：6 个 task 逐个 subagent 实现 + 逐 task review + 1 个 Important fix（本地源 DELETE 不删用户路径的测试 + 守卫收紧）。
- **Slice 1.4 前置收紧**（opus review 指出，已记入执行计划）：`refreshRepo` 吞掉 `pull --ff-only` 失败（working tree 可能 stale 却报 `ok`）；文件浏览符号链接逃逸（词法守卫）。分析读取工作树前需收紧。

## 2026-07-13 Phase 1 Slice 1.3 计划

- 完成 Slice 1.3（Skill/Plugin 库 + Workspace 安装态）实施计划：`docs/superpowers/plans/2026-07-13-phase1-slice-1.3-skill-plugin.md`。
- 范围：3 张表（`skill_plugin_library_items`/`_versions`/`workspace_skill_installations`）、库 CRUD+版本、`POST /api/skills/import-scan`（复用 `skills.ts` `listSkills`/`findSkillById`，SKILL.md 作内容源）、workspace 安装态路由（install/update/uninstall，每 workspace 每 item 唯一）、`od skill-plugin`/`od skill-installation` CLI（双轨）。
- 取舍（沿用决策）：SKILL.md 作内容真源、复用 `skills.ts`、不碰 OD plugins；弃 `od.*` 设计字段，snapshot 只留 name/description；个人库（团队库留 P4）。
- 下一步：在 `cxin-main` 上切 `cxin/p1-slice-1.3-skill-plugin` 实现。

## 2026-07-13 Phase 1 Slice 1.3 实现

- Slice 1.3（Skill/Plugin 库 + Workspace 安装态）实现完成并合入 `cxin-main`（merge `10e70bb8e`）；slice 分支已删。
- 交付：3 张表（`skill_plugin_library_items`/`_versions`/`workspace_skill_installations`，含 `UNIQUE(workspace_id, library_item_id)`）；库 CRUD + 版本（自动 minor-bump）；`POST /api/skills/import-scan` 桥（复用 `skills.ts` `listSkills`/`findSkillById`，SKILL.md 作内容源，snapshot 只留 name/description，sha256 digest，**不碰 OD plugins**）；workspace 安装态路由（install/update/uninstall，每 ws 每 item 唯一 → 400，版本须属该 item）；`od skill-plugin`/`od skill-installation` CLI（双轨，9 分支，`res.ok` 守卫）。
- 验证：全 daemon 套件 4399 pass / 5 已知环境相关 fail（`chat-route`、`connection-test`、`mcp-spawn` flake）/ 0 loop 失败；`pnpm guard` 54/54；`pnpm typecheck` exit 0。整支 opus review：可合并。
- 流程：5 个 task 逐 subagent 实现 + 逐 task review + 1 个 Important fix（import-scan 重导改为 upsert——加版本而非重复 item）。Contract 改名 `InstallSkill*` → `InstallSkillPlugin*`（避开 `api/registry.ts` 的 `export *` 冲突）。
- 轻微项（defer）：CLI 非-remove 分支 `res.json()` 在 `res.ok` 前（继承自 `runRepoCli`）；DELETE 先删 item 后删 versions（无 FK）；若干测试覆盖缺口（cross-workspace 404、version-mismatch、审计断言）。

## 2026-07-13 Phase 1 Slice 1.4 计划

- 完成 Slice 1.4（Backlog Requirement + Agent 分析 → Design Plan）实施计划：`docs/superpowers/plans/2026-07-13-phase1-slice-1.4-backlog-analysis.md`。
- 范围：3 表（`backlog_requirements`/`design_plans`/`analysis_runs`）+ 状态机（draft→queued_for_analysis→analyzing→design_ready，停在 design_ready）+ `loop/analysis-orchestrator.ts`（`runAnalysis`，镜像 `memory-llm.ts` 的 `callLocalCli` spawn 模式，`agentRunner` 可注入便于单测，复用 `composeSystemPrompt`，repo+skill 上下文装配，tolerant JSON 解析）+ `/analyze`/`/retry` 路由 + design-plan GET + `od backlog` CLI（双轨）。顺带收紧 1.2 的 `refreshRepo`（pull 失败不再吞）+ 文件浏览 symlink 守卫。
- 决策：SSE `analysis-events` 后置（P1.4 analyze 同步 await 或 auto-trigger fire-and-forget，客户端轮询）；不碰 Review Gate（1.5）。
- 下一步：在 `cxin-main` 上切 `cxin/p1-slice-1.4-backlog-analysis` 实现。

## 2026-07-13 Phase 1 Slice 1.4 实现

- Slice 1.4（Backlog Requirement + Agent 分析 → Design Plan）实现完成并合入 `cxin-main`（merge `b8ea640c8`）；slice 分支已删。
- 交付：3 表（`backlog_requirements`/`design_plans`/`analysis_runs`）+ 状态机（draft→queued_for_analysis→analyzing→design_ready，**停在 design_ready**，Review Gate 留 1.5）+ `loop/analysis-orchestrator.ts`（`runAnalysis` 镜像 `memory-llm.ts` `callLocalCli`，`agentRunner` 可注入便于单测，复用 `composeSystemPrompt` + repo/skill 上下文装配 + tolerant Design Plan JSON 解析）+ `/analyze`/`/retry`/`/pause` + design-plan GET + `od backlog` CLI（双轨）。
- 顺带收紧 1.2：`refreshRepo` 不再吞真 `pull` 失败；文件浏览跳过 symlink。
- 验证：全 daemon 套件 4424 pass / 4 已知环境相关 fail（`chat-route`、`connection-test`）/ 0 loop 失败；`pnpm guard` 54/54；`pnpm typecheck` exit 0。整支 opus review：可合并。
- 流程：5 个 task 逐 subagent 实现 + 逐 task review + 1 个 Task-2 fix（审计 afterState）+ 1 个整支 fix（orchestrator 生产路径加固：跳过 `.git`/dotfiles、`child.once('error')`、non-Error msg、SIGKILL）。
- 决策记录：分析编排直接 spawn agent（复用 spawn 原语 + 自持久化 `analysis_runs`，不用 `/api/runs` SSE，因 chat-run id 非持久）；SSE `analysis-events` 后置到 1.5。`executing`/`delivered` 状态保留但 P1 不可达。
- 轻微项（defer）：`GET /design-plans/:planId` 未做 workspace 作用域（P4 多用户前补）；若干测试覆盖缺口。

## 2026-07-13 Phase 1 Slice 1.5 计划

- 完成 Slice 1.5（Review Gate / Approval Record）实施计划：`docs/superpowers/plans/2026-07-13-phase1-slice-1.5-review-gate.md`。
- 范围：`approval_records` 表（不可变）+ 状态机扩展（`design_ready → approved_for_execution`）+ `POST /design-plans/:planId/review`（原子事务：写 approval_record + 设 plan_status + 迁移 requirement approve→approved_for_execution / changes→queued_for_analysis / reject→closed + 审计）+ approvals GET + `od review` CLI（双轨）。
- **范围调整**：本 slice 只做 Review Gate 后端（完成 spec 的"可审查设计闭环"——design_ready→人审→approved），CLI/API 端到端可用。**全前端作为后续单独 slice**（前端全自动构建无视觉评审风险高，留作明确下一步）。
- 下一步：在 `cxin-main` 上切 `cxin/p1-slice-1.5-review-gate` 实现。

## 2026-07-13 Phase 1 Slice 1.5 实现 + Phase 1 设计闭环后端完成 🎯

- Slice 1.5（Review Gate / Approval Record）实现完成并合入 `cxin-main`（merge `53e02eeed`）；slice 分支已删。
- 交付：`approval_records`（不可变）+ `design_ready→approved_for_execution` 状态迁移 + `POST /design-plans/:planId/review`（**原子事务** `db.transaction`：approval_record + plan_status + requirement 迁移 + 审计，approve/changes_requested/reject）+ approvals GET + `od review` CLI（双轨）。
- **Critical 修复**：本 slice 给 `design_ready` 加 `approved_for_execution` 时，意外让 Slice 1.4 的 PATCH 路由可被客户端直接 `PATCH {status:approved_for_execution}` 绕过 Review Gate。已修（PATCH client 状态 allowlist `queued_for_analysis|draft|closed`）+ 门禁回归测试。审计移入原子事务。
- 验证：全 daemon 套件 4439 pass / 5 已知环境相关 fail（`chat-route`、`connection-test`、`mcp-spawn` flake）/ 0 loop 失败；`pnpm guard` 54/54；`pnpm typecheck` exit 0。整支 opus review：修复后可合并。
- **🎯 Phase 1 Workspace Backlog Design Loop 后端完成（Slices 1.1-1.5）**：workspace → 仓库绑定 → skill/plugin 安装态 → backlog 需求（状态机）→ agent 自动分析 → Design Plan → Review Gate（人审）→ `approved_for_execution`，CLI/API 端到端可用并通过测试。用户体系后置 Phase 4。
- 下一步二选一：**Slice 1.6 全前端**（workspace 壳层 + 导航重构 + backlog/审查/skills/repos 页 + 全链路 e2e），或 **Phase 2 Worktree Execution Loop**（从 `approved_for_execution` 的 Design Plan 创建 Execution Task + 隔离 worktree 执行/验证/交付 diff）。

## 2026-07-13 Phase 1 Slice 1.6 计划（Loop 全前端）

- 完成 Slice 1.6（Loop Web 前端）实施计划：`docs/superpowers/plans/2026-07-13-phase1-slice-1.6-loop-frontend.md`。
- 范围决策（与用户对齐）：**并行入口、最小改动**（App.tsx 是接入缝，不碰 3000 行 EntryShell）；**走 OD i18n 补齐 19 locale**（zh-CN+en 真实，其余 en 兜底）。
- 交付：router 加 `workspaces`/`workspace` route kind + App.tsx 渲染分支 + EntryNavRail 一个 Workspaces 入口；新 `providers/loop.ts`（plain fetch，mirror OD）；`components/loop/` 下 WorkspacesView/WorkspaceView/BacklogView/RequirementReviewView/SkillsView/ReposView（CSS Modules + tokens + `@open-design/components`）；`loop.*` i18n keys（19 locale）；Playwright 全链路 e2e（workspace→backlog→analyze→review→approved，fake agent）。
- daemon 端点（1.1-1.5）已全部就绪，本 slice 不改 daemon；CLI 双轨已满足。
- 下一步：在 `cxin-main` 上切 `cxin/p1-slice-1.6-loop-frontend` 实现。

## 2026-07-13 Phase 1 Slice 1.6 实现 + 🎉 Phase 1 全部完成

- Slice 1.6（Loop Web 前端）实现完成并合入 `cxin-main`（merge `37cb40a65`）；slice 分支已删。
- 交付：router `workspaces`/`workspace` route kind（+ parse/build round-trip）+ **App.tsx 接入缝**（不碰 3000 行 EntryShell）+ EntryNavRail 一个 Workspaces 入口（`navigate` 直连，绕开 EntryShell tab 系统）+ `providers/loop.ts`（plain fetch，18+ helper）+ 6 视图（WorkspacesView/WorkspaceView/BacklogView/RequirementReviewView/SkillsView/ReposView，CSS Modules + tokens + `@open-design/components`）+ `loop.*` i18n 19 locale（zh-CN+en 真实，17 en 兜底）。daemon 未改（1.1-1.5 端点）。
- 范围决策（与用户对齐）：**并行入口最小改动**（App.tsx 接入缝）+ **走 OD i18n 补齐 19 locale**。Review Gate UI 仅在 `design_ready`+`draft` 时启用（匹配后端不变量）。
- 验证：`pnpm --filter @open-design/web typecheck` + `build` exit 0；`pnpm guard` 干净。每个 task 逐 sonnet review 通过。**e2e + opus 整支 review 按用户要求跳过**（视觉验收代替）。已知遗留（defer）：providers 吞 HTTP 错误→视图 error/retry 失效（daemon-down 显示为 empty）；silent skills 变更失败；OD 旧入口未隐藏；skills 未 per-workspace 落盘。
- 数据目录统一：`qyinf-open-design/workspace/`（`OD_DATA_DIR`，gitignored）。
- **🎉🎉 Phase 1 Workspace Backlog Design Loop 全部完成（后端 1.1-1.5 + 前端 1.6）。设计闭环 CLI/API 与浏览器端到端可用。**
- 下一步：**Phase 2 Worktree Execution Loop**（从 `approved_for_execution` 的 Design Plan 创建 Execution Task + 隔离 worktree + 执行/验证/交付 diff），或 Phase 1 前端打磨。

## 2026-07-15 Loop Agent 新用户引导（onboarding 重做）实现

- 新 Loop onboarding 主入口落地：创建 Workspace → 导入项目资源（可选）→ 可选配置 Local CLI/BYOK → 进入 Workspace Overview。旧 Open Design 登录、Cloud/AMR、Newsletter、Design System 强引导不再作为 onboarding 主路径（旧 `OnboardingView` 保留但不再是主入口）。
- 统一 Workspace Resource 视图：`code`/`knowledge` 复用 Repository Binding（抽出共享 `repo-binding.ts` 给 repo 路由与 resource 路由复用），`design_brand`/`other` 走轻量 `workspace_resources` 记录（只记录用途+来源，不接旧 OD 设计系统导入器）。新增 `/api/workspaces/:id/resources` list/create/delete + `od workspace-resource list|add|remove`（`--json`）。
- Workspace Overview 配套下一步卡片（导入项目 / 配置运行环境 / 创建需求 / 使用 OD 原生能力）+ 已导入资源摘要，由统一资源视图和 runtime 状态驱动；`onboardingCompleted` 语义改为 Loop onboarding completed（不改 schema）。
- 验证：daemon 17 测试 + web 6 测试全绿；`pnpm guard` exit 0（先清理了本地 macOS `.DS_Store` 垃圾文件）；`pnpm --filter @open-design/daemon typecheck` exit 0；web 我方代码 0 非 locale 类型错误。
- 已知遗留（非本次引入）：`apps/web/src/i18n/locales/zh-CN.ts` 与 `zh-TW.ts` 各有 ~225 个历史重复 key（单/双引号两份，值相同），导致 `pnpm --filter @open-design/web typecheck` 与根 `pnpm typecheck` 报 450 个 TS1117；`cxin-main` HEAD 即已存在（本次 0 新增），属 Phase 1 i18n 历史问题，待单独去重，不在 onboarding 范围内。
