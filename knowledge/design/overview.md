# 产品设计概览

- 状态：已确认基线
- 更新时间：2026-07-22
- 来源：产品讨论与完整产品设计文档

## 产品目标

建设一个独立的公网 SaaS。用户在 Workspace 中创建需求或 Bug 后，系统围绕同一个 Task 持续完成澄清、原型、Spec、开发计划、代码开发、测试和 PR，并把聊天与所有可打开产物保存在一条主时间线中。

## 产品边界

- 基于 Open Design 整体 Fork 后独立演进，不与另一个产品拼接。
- AI 执行复用部署机器上的本地 CLI，不在首期自研通用 Agent Runtime。
- Workspace 是成员、权限、代码仓库、Knowledge、Skills、Workflow、Automation、凭据和 Task 的隔离边界。
- 一个 Workspace 可以绑定多个 Git 代码仓库，以支持微服务任务。
- Knowledge 也是 Git 资源；Skill 负责检索、引用和提出变更，不绕过审核直接写入可信知识。
- 需求和 Bug 使用统一 Task 模型，通过 `type`、动态字段和 Workflow Skill 区分。

## 核心模型

```text
Workspace
├── Members / Policies / Secrets
├── Code Repositories (0..n)
├── Knowledge Repositories (0..n)
├── Skills / Workflows / Automations
└── Tasks
    ├── Canonical Chat
    ├── Stages / Runs / Checkpoints
    ├── Resource & Skill Snapshots
    ├── Interactions
    └── Artifacts / Commits / Pull Requests
```

## 关键原则

1. Workflow 决定什么时候做，Skill 决定具体怎么做。
2. 每次 Run 固化资源 Commit 与 Skill 版本，保证结果可复现。
3. 确定性规则先判断任务是否允许自动启动，AI Triage 再选择 Workflow、资源和风险等级。
4. 原型确认、权限提升、不可逆 Git 操作和 Knowledge 提升必须人工审核。
5. 企业微信或邮件回复通过明确的 Interaction 关联 Task、Stage 和问题，不能根据一句“可以”猜测任务。
6. 控制面与可销毁 Worker 分离；Worker 使用短期凭据，禁止自动合并和部署。

## Knowledge 标准结构

```text
knowledge/
├── README.md
├── design/
├── requirements/
├── bugs/
├── prototypes/
└── progress/
```

PostgreSQL 与 Artifact Store 是运行时真相源；Git Knowledge 是经确认的长期知识真相源。`progress/` 只能从运行时状态生成快照，不能反向覆盖 Task 状态。
