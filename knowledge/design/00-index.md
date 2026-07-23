# 系统设计索引

- 状态：完整草案，等待产品负责人统一审核
- 更新时间：2026-07-23
- 适用范围：AI 自动开发公网 SaaS

本目录是编码前的系统设计真相源。后续聊天必须先按任务需要读取相关文档，不应把整套设计一次性塞入上下文。

## 阅读顺序

| 顺序 | 文档 | 负责回答 |
|---|---|---|
| 01 | [01-product-design.md](01-product-design.md) | 产品是什么、范围和已确认原则是什么 |
| 02 | [02-system-architecture.md](02-system-architecture.md) | 系统如何拆分、OD 能力如何保留和演进 |
| 03 | [03-domain-model.md](03-domain-model.md) | 核心实体、关系、状态和不变量是什么 |
| 04 | [04-data-storage.md](04-data-storage.md) | 数据分别保存在哪里、如何隔离和恢复 |
| 05 | [05-api-and-events.md](05-api-and-events.md) | Web、CLI、Worker 和外部渠道如何通信 |
| 06 | [06-worker-and-ai-cli.md](06-worker-and-ai-cli.md) | 部署机器如何调用本地 AI CLI 并恢复任务 |
| 07 | [07-skills-and-workflows.md](07-skills-and-workflows.md) | Skill 与 Workflow 如何编排和版本化 |
| 08 | [08-knowledge-system.md](08-knowledge-system.md) | Knowledge 如何读取、提案、审核和索引 |
| 09 | [09-automation-and-interactions.md](09-automation-and-interactions.md) | AI 如何自动触发、提问和接收外部回答 |
| 10 | [10-security-and-deployment.md](10-security-and-deployment.md) | 多租户、凭据、Worker 隔离和公网部署如何实现 |
| 11 | [11-ui-and-prototype.md](11-ui-and-prototype.md) | OD Project、聊天、文件工作区和原型如何呈现 |
| 12 | [12-verification-and-migration.md](12-verification-and-migration.md) | 如何测试、迁移、发布和判断里程碑完成 |

## 依赖关系

```text
01 产品设计
└── 02 总体架构
    ├── 03 领域模型
    │   ├── 04 数据存储
    │   └── 05 API 与事件
    ├── 06 Worker 与 AI CLI
    │   └── 07 Skill 与 Workflow
    │       ├── 08 Knowledge
    │       └── 09 Automation 与 Interaction
    ├── 10 安全与部署
    └── 11 UI 与原型
        └── 12 验证与迁移
```

编号表示推荐阅读顺序，不表示所有模块必须串行实现。06、08、09、10 和 11 可以在共享 Contract 稳定后分里程碑开发。

## 决策记录

- [ADR-0001：整体 Fork OD](decisions/0001-fork-open-design.md)
- [ADR-0002：Task 与 Project](decisions/0002-task-project-relationship.md)
- [ADR-0003：控制面与 Worker](decisions/0003-control-plane-and-worker-isolation.md)
- [ADR-0004：关系状态与事件](decisions/0004-relational-state-and-event-log.md)
- [ADR-0005：Skill、Workflow 与 Resource](decisions/0005-skill-workflow-resource-boundary.md)

## 设计权威性

- 本目录定义目标系统。
- `requirements/` 定义用户需求和验收标准。
- `prototypes/` 定义待验证的交互，不得覆盖系统安全或数据约束。
- `progress/` 只记录当前进度、Gate 和即时 Plan。
- 原 OD 的 `docs/`、`specs/` 和当前实现是迁移输入，不是本产品目标架构的最终真相源。
- 文档冲突时，编号更具体的系统设计优先于 `01-product-design.md` 中的概述；ADR 优先于一般说明。

## 编码门禁

系统设计统一审核通过前不得开始原型或业务编码。审核通过后，也必须从 `progress/tasks.md` 领取任务，在任务开始时读取最新 Knowledge 和代码，生成即时实施 Plan 并写入 `progress/plans/`。

## 有意延后到对应任务的参数

以下内容不是系统架构缺口，不阻塞本次设计审核：

- 产品正式名称、Logo 和品牌文案。
- 首个 Git Provider Adapter 的实现顺序。
- 具体套餐价格、默认预算和 Worker 配额数值。
- 生产 UI 的最终 URL 命名，由可点击原型确认信息架构后固定。
- 新增纯包和 Worker 入口的最终文件名，由对应里程碑读取当时代码后确定。

## 统一审核重点

本轮只需一次审核，重点确认：

1. Task 管理流程、OD Project 保留聊天和文件工作区的 1:1 关系。
2. 控制面与 Worker 分离，初期不强制 Docker。
3. PostgreSQL、对象存储、Git Knowledge 和 Secret Manager 的职责分工。
4. Skill、Workflow、Resource 和 Policy 的边界。
5. 自动触发、企微/邮件 Interaction 和第一回答获胜规则。
6. 原型确认、即时 Plan、代码开发、PR 和 Knowledge Proposal 的 Gate。
7. 公网 SaaS 的多租户、审计、恢复和迁移要求。
