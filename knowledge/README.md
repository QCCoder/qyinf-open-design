# AI 自动开发 SaaS Knowledge

- 状态：已批准的 Knowledge 设计基线，待实施验证
- 更新时间：2026-07-27
- 来源：`docs/superpowers/specs/2026-07-26-product-management-and-od-boundary-design.md`
- 适用范围：AI 自动开发公网 SaaS

本目录是产品设计、需求、原型范围和执行进度的 Knowledge 根目录。它使后续参与者能从已确认文档恢复产品目标、边界、决策和验证证据，而不依赖易失的聊天上下文。

## 阅读顺序

| 顺序 | 文档 | 负责回答 |
|---|---|---|
| 01 | [01-product-design.md](01-product-design.md) | 核心产品实体、关系、边界和完成定义是什么 |
| 02 | [02-system-architecture.md](02-system-architecture.md) | 控制面、执行面和服务边界如何细化 |
| 03 | [03-domain-model.md](03-domain-model.md) | 数据模型、不变量和状态持久化如何细化 |
| 04 | [04-data-storage.md](04-data-storage.md) | 数据、对象和索引如何保存 |
| 05 | [05-api-and-events.md](05-api-and-events.md) | Web、`od` CLI、执行面和外部系统如何通信 |
| 06 | [06-worker-and-ai-cli.md](06-worker-and-ai-cli.md) | Worker 如何安全调用 AI CLI |
| 07 | [07-skills-and-workflows.md](07-skills-and-workflows.md) | Skill、资源、Policy 和后台执行如何协作 |
| 08 | [08-knowledge-system.md](08-knowledge-system.md) | Knowledge、Citation 和 Proposal 审核如何运行 |
| 09 | [09-automation-and-interactions.md](09-automation-and-interactions.md) | 自动化和外部交互如何支持 Task |
| 10 | [10-security-and-deployment.md](10-security-and-deployment.md) | 隔离、凭据和部署安全如何细化 |
| 11 | [11-ui-and-prototype.md](11-ui-and-prototype.md) | 用户界面与原型如何呈现产品模型 |
| 12 | [12-verification-and-migration.md](12-verification-and-migration.md) | 迁移、验证和发布如何证明产品要求 |

执行任务时读取与任务相关的文档；`01-product-design.md` 始终是理解核心关系的起点。

## 权威性与维护规则

- `01-product-design.md` 拥有核心产品实体、关系、边界、状态和完成定义。
- `02–12` 只能细化 `01-product-design.md`，不能覆盖或重新定义其中的关系。
- `requirements/` 定义可观察的产品行为和验收标准，并引用负责的设计章节。
- `prototypes/` 描述待验证的交互，不替代产品实体或业务边界。
- `progress/` 描述执行顺序、Gate、计划和证据，不得缩减产品范围或重新定义产品模型。
- 文档冲突是需要修复的缺陷；更详细的文档不能静默地与 `01-product-design.md` 矛盾。
- 聊天结论只有写入 Knowledge 后才是可恢复上下文；未确认内容必须明确标记。
- 产品设计、需求、原型范围或执行顺序变化时，先更新相应 Knowledge，再继续后续工作。
- `progress/` 是运行时工作的可读快照，不替代 Task、Run、Message、Artifact 或审计的运行时数据。

## 业务资料

- [requirements/product-requirements.md](requirements/product-requirements.md)：可追踪的产品行为与验收标准。
- [prototypes/clickable-prototype.md](prototypes/clickable-prototype.md)：交互验证范围与证据。
- [progress/status.md](progress/status.md)：当前执行状态与 Gate。
- [progress/tasks.md](progress/tasks.md)：执行顺序、任务依赖和验证记录。
- `bugs/`：已确认 Bug 的复现、根因和解决知识。

## 维护要求

每份设计、需求、原型或进度文档应标明状态、更新时间和来源；细化设计还应标明依赖。Requirement、Bug、Task、Project、Conversation、Artifact、Skill、Knowledge Resource 和 Task Result Reference 的含义以 `01-product-design.md` 为准。新增细节必须引用该模型，而不是创建平行实体、状态机或完成定义。
