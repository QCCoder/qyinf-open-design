# CXIN Workspace Backlog Loop Agent

当前项目方向：面向日常开发的 Workspace Backlog Loop Agent。

## 先读这里

重新开上下文或接手开发时，请先读：

1. `knowledge/index.md`
2. `knowledge/decisions/workspace-backlog-loop-current-decisions.md`
3. `knowledge/product/overview.md`
4. `knowledge/progress/current-status.md`

## 当前工作方式

- 产品代码改造仓库：`qyinf-open-design/`
- 产品代码当前基线仍来自 OpenDesign fork；后续产品代码分支需按 Phase 1 计划另行确认。
- 当前规划分支：`develop`
- OD 参考仓只读：`/Users/qiancheng/Documents/Workspace/cxin/cxin-open-design/od`
- 产品规划、状态、todo：`knowledge/`

## 产品目标

把现有 OpenDesign 工作台能力重归位为一个日常开发 agent：

- Workspace 承载产品线级代码、知识库、backlog、skill/plugin 和执行上下文。
- Backlog 需求默认自动触发需求设计和实施计划。
- 设计和实施计划必须人工确认后才能进入 worktree 执行。
- Skill/plugin 是统一扩展概念，可来自个人库或团队库，并安装到 workspace。
- 任务结束后生成知识库和 skill/plugin 的 Loop proposal，经人工审查后再应用。

## 注意

`qyinf-open-design/` 是独立 Git 仓库，不纳入本根仓库提交。

OD 旧第一层入口已从主路径隐藏，但其中的 automations、plugins、integrations、design systems、project artifact 等能力会按新产品语义保留或归位。
