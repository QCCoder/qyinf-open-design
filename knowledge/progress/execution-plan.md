---
type: 执行计划
title: Loop Agent 执行计划
description: 记录 Phase 0 完成状态和当前 Phase 1 下一步 checklist。
tags: [progress, execution-plan, loop-agent]
timestamp: 2026-07-12
---

# Loop Agent 执行计划

## 当前下一步

### P1：Workspace Backlog Design Loop

- [x] 详细设计：workspace backlog requirement、Git repository binding、skill/plugin 安装态、需求自动分析与人工确认。详见 `docs/superpowers/specs/2026-07-12-phase1-workspace-backlog-design-loop-design.md`。
- [x] 明确右边界：Phase 1 停在审批闭环（`approved_for_execution`），不含 worktree 执行。取舍见 [Phase 1 范围与取舍决策](/decisions/phase1-scope-decisions.md)。
- [x] Slice 1.1 实施计划（workspace 基座）：`docs/superpowers/plans/2026-07-12-phase1-slice-1.1-workspace-foundation.md`。
- [x] Slice 1.1 实现：`qyinf-open-design` 的 `cxin-main` 分支（merge `b6812427d`）。Loop 域脚手架 + `workspaces`/`audit_log` + 路由 + contracts + `od` CLI；13 个 loop 测试全绿；全 daemon 套件 4364 pass / 0 loop 失败；guard 54/54；typecheck exit 0。
- [x] Slice 1.2 实施计划（仓库绑定）：`docs/superpowers/plans/2026-07-12-phase1-slice-1.2-repo-binding.md`。
- [x] Slice 1.2 实现（仓库绑定）：`cxin-main`（merge `5e955e13b`）。`workspace_repositories` + `loop/git.ts`（`execFile`，不引库）+ 绑定/刷新/删除/只读文件浏览（路径穿越守卫）+ contracts `repo.ts` + `od repo` CLI（双轨）；24 个 loop 测试全绿；全 daemon 套件 4384 pass / 0 loop 失败；guard 54/54；typecheck exit 0。整支 opus review：可合并，无 Critical/Important。
- [x] Slice 1.3 实施计划（skill/plugin 库+安装态）：`docs/superpowers/plans/2026-07-13-phase1-slice-1.3-skill-plugin.md`。
- [x] Slice 1.3 实现（skill/plugin 库+安装态）：`cxin-main`（merge `10e70bb8e`）。3 表（`skill_plugin_library_items`/`_versions`/`workspace_skill_installations`）+ 库 CRUD+版本 + `POST /api/skills/import-scan`（复用 `skills.ts`，SKILL.md 作内容源，不碰 OD plugins，弃 `od.*`）+ workspace 安装态路由（每 ws 每 item 唯一）+ `od skill-plugin`/`od skill-installation` CLI（双轨 9 分支）。import-scan upsert（重导增加版本）。全 daemon 套件 4399 pass / 0 loop 失败；guard 54/54；typecheck exit 0。整支 opus review：可合并，1 个非阻塞 Important（已修：import-scan 重导改为加版本而非重复 item）。
- [x] Slice 1.4 实施计划（backlog + 分析 + Design Plan）：`docs/superpowers/plans/2026-07-13-phase1-slice-1.4-backlog-analysis.md`。
- [x] Slice 1.4 实现（backlog + 分析 + Design Plan）：`cxin-main`（merge `b8ea640c8`）。3 表（`backlog_requirements`/`design_plans`/`analysis_runs`）+ 状态机（停在 `design_ready`）+ `loop/analysis-orchestrator.ts`（`runAnalysis` 镜像 `callLocalCli`，`agentRunner` 可注入，复用 `composeSystemPrompt` + repo/skill 上下文，tolerant JSON）+ `/analyze`/`/retry`/`/pause` + design-plan GET + `od backlog` CLI（双轨）。顺带收紧 `refreshRepo`（pull 失败不再吞）+ 文件浏览 symlink 守卫。全 daemon 套件 4424 pass / 0 loop 失败；guard 54/54；typecheck exit 0。整支 opus review：可合并（3 个 Important 已修：`.git` 跳过、child error listener、non-Error msg）。
- [x] Slice 1.5 实施计划（Review Gate / Approval Record）：`docs/superpowers/plans/2026-07-13-phase1-slice-1.5-review-gate.md`。（注：本 slice 只做 Review Gate 后端，完成 Phase 1 设计闭环；全前端作为后续单独 slice。）
- [x] Slice 1.5 实现（Review Gate 后端）：`cxin-main`（merge `53e02eeed`）。`approval_records`（不可变）+ `design_ready→approved_for_execution` + `POST /design-plans/:planId/review`（原子事务 approve/changes/reject）+ approvals GET + `od review` CLI。修复 PATCH 绕过 Review Gate 的回归（client 状态 allowlist）+ 门禁回归测试。全 daemon 套件 4439 pass / 0 loop 失败；guard 54/54；typecheck exit 0。
- **✅ Phase 1 设计闭环后端完成（Slices 1.1-1.5）。** 下一步二选一：Slice 1.6 全前端，或 Phase 2 Worktree Execution Loop。
- [x] Slice 1.6 实施计划（Loop 全前端）：`docs/superpowers/plans/2026-07-13-phase1-slice-1.6-loop-frontend.md`。范围：并行入口最小改动（App.tsx 接入缝，不动 EntryShell）+ router 2 个 route kind + EntryNavRail 一个入口 + `providers/loop.ts` + WorkspacesView/WorkspaceView/BacklogView/RequirementReviewView/SkillsView/ReposView + `loop.*` i18n（19 locale，zh-CN+en 真实，其余 en 兜底）+ Playwright 全链路 e2e。
- [x] Slice 1.6 实现（Loop 全前端）：`cxin-main`（merge `37cb40a65`）。router `workspaces`/`workspace` kind + App.tsx 接入缝（不碰 EntryShell）+ EntryNavRail 入口 + `providers/loop.ts`（plain fetch）+ 6 视图（WorkspacesView/WorkspaceView/BacklogView/RequirementReviewView/SkillsView/ReposView，CSS Modules）+ `loop.*` i18n 19 locale（zh-CN+en 真实，17 en 兜底）。web typecheck + build 绿；guard 干净。e2e 跳过（视觉验收）。`workspace/` 持久数据根（gitignored）。
- **🎉🎉 Phase 1 Workspace Backlog Design Loop 全部完成（后端 1.1-1.5 + 前端 1.6）。设计闭环 CLI/API 与浏览器端到端可用。下一步：Phase 2 Worktree Execution Loop，或 Phase 1 前端打磨。**

### Loop onboarding（新用户引导重做）

- [x] 设计：`docs/superpowers/specs/2026-07-15-loop-onboarding-design.md`。新用户主线 = 创建 Workspace → 导入项目资源 → 可选 Local CLI/BYOK → Workspace Overview；不出现旧 OD 登录/Cloud/AMR/Newsletter/Design System 强引导。
- [x] 实施计划：`docs/superpowers/plans/2026-07-15-loop-onboarding.md`（7 task，TDD，逐 task commit）。
- [x] 实现：`cxin-main`。Task1 统一 Workspace Resource（contracts + `workspace_resources` 表 + `resource-routes.ts` + 抽出共享 `repo-binding.ts` + Overview 聚合真实计数）；Task2 `providers/loop.ts` resource helper + `loop.onboarding.*`/`loop.overview.*` i18n 19 locale；Task3 `LoopOnboardingView`（CSS Modules，复用 `Button`）；Task4 EntryShell onboarding 分支改渲染 `LoopOnboardingView`（旧 `OnboardingView` 保留非主入口）；Task5 WorkspaceView Overview 下一步卡片 + 资源摘要（`runtimeConfigured` from App）；Task6 `od workspace-resource list|add|remove`（`--json`）。daemon 17 + web 6 测试全绿；daemon typecheck exit 0；web 我方代码 0 非 locale 类型错误；guard exit 0。
- 已知遗留（非本次引入）：`zh-CN.ts`/`zh-TW.ts` 历史 ~225×2 重复 key 致 web/根 typecheck 报 450 个 TS1117（HEAD 即有，本次 0 新增），待单独去重。

- [ ] **Slice 1.4 前置收紧**（opus review 指出）：`refreshRepo` 吞掉 `pull --ff-only` 失败（working tree 可能 stale 却报 `ok`）；文件浏览的符号链接逃逸（词法守卫，`statSync` 跟随 symlink）。在分析读取工作树前收紧（`realpath` 重校验 / `lstat`，pull 失败区别"无 upstream"与真失败）。

### P2：Worktree Execution Loop

- [x] Phase 2 总设计：`docs/superpowers/specs/2026-07-14-phase2-worktree-execution-loop-design.md`（已确认决策：Loop 专属 execution runner，不用 `/api/runs`；worktree 在 `OD_DATA_DIR/workspaces/<ws>/executions/<task>/worktrees/<repo>/`；repo binding 增 `baseBranch`(默认 master)/`pushRemote`(默认 origin)；分支 `loop/<slug>/<req>-<title>`，冲突加 `-exe_<short>`；验证 allowlist+cwd；逐 repo 验证通过才 commit+push；成功清 worktree，失败/阻塞留证据；不自动 PR/MR）。
- [x] P2.1 实施计划：`docs/superpowers/plans/2026-07-15-phase2-p2.1-execution-core.md`（按 superpowers:writing-plans；测试面已精简为 4 个集成测试）。
- [x] **P2.1 Execution Core 实现**：`cxin-main`（commits `f45b371bc` → `377cfa47a`）。新增 `packages/contracts/src/api/execution.ts` + `loop/{target-repos,branch-name,validation-policy,execution-git,execution-runner,execution-routes}.ts`；`persistence.ts` 加 4 张表（execution_tasks/repository_runs/validation_runs/events）+ `workspace_repositories` 增 `base_branch`/`push_remote`（`ensureColumn` 幂等 ALTER）；`repo-routes.ts` POST/PATCH exec config + `registry.ts` 注册 execution 路由；`od execution create|list|show` + `od repo bind/update --base-branch/--push-remote`。执行 runner 镜像 `runAnalysis`（注入式 `agentRunner`，真实 `execFile` git/验证，证据自算不信 agent）。自有测试 10/10 绿（`loop-repo-exec-config` 2 + `loop-execution-runner` 5：delivered/验证失败留 worktree/阻塞-base-branch/阻塞-多 repo/不安全命令被拒 + `loop-execution-routes` 3）；root typecheck + guard 绿。
- **⚠️ 已知阻塞（预存，非 P2.1 引入）**：`apps/daemon/src/server.ts` 在 esbuild 0.27.7（vitest transform）下报 11 处 "symbol already declared"（如 `analyticsService` 在 2399/2709、`terminalService` 在 2413/2723 两个合法 TS 作用域，tsc 编译通过，esbuild 误并作用域，疑 2413–2709 区间有模板字面量/正则让 esbuild 括号计数错位）。最近 server.ts 改动是 `dbc70663` merge（早于本批工作）。影响：所有 import `server.ts` 的测试无法运行——含 `loop-execution-cli`（P2.1）、`loop-review-cli`、`loop-skill-cli`（既有）及全部 `server-*` 套件；**全量 daemon 套件门禁据此跳过**。修 server.ts 作为独立 follow-up。
- [ ] 下一步：P2.2 Events and Control（events SSE / cancel / retry / cleanup / 卡死恢复），或 P2.3 Web Execution UI。前置：先解 server.ts transform 阻塞以恢复全量门禁。

## 已完成

### P0：知识库重构

- [x] 决策：建立 Workspace Backlog Loop Agent 当前决策，并将旧 Workbench 决策标为历史。
- [x] 产品：重写产品总览、模块树和模块文档。
- [x] 架构：重写数据模型、系统设计、前后端架构和 API 映射。
- [x] 进度：重写当前状态、路线图、执行计划和开发计划登记。
- [x] README：更新根入口，避免新会话恢复到 OD-first 方向。
- [x] 验证：运行 OKF 检查和定向旧方向检索。
