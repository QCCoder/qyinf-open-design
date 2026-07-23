# 验证、迁移与交付门禁

- 状态：完整草案，等待统一审核
- 更新时间：2026-07-23
- 依赖：`02-system-architecture.md` 至 `11-ui-and-prototype.md`

## 1. 验证原则

- 每个 Bugfix 优先建立可失败的 Red Spec。
- 功能实现任务在存在可观察行为时先写失败测试，再完成最小实现。
- 测试选择最轻但能观察真实症状的层级。
- Contract、领域状态和安全边界必须自动化验证。
- AI CLI 使用 OD Mock CLI 和录制事件回放，避免测试依赖模型。
- 完成声明必须附带当前运行的验证证据。
- 每个里程碑有独立 Spec、即时 Plan、测试和人工 Gate。

## 2. 单元测试

覆盖：

- Task、Stage、Run、Job 和 Interaction 状态流转。
- Task 1:1 Project 不变量。
- Task Event Sequence 和乐观并发。
- Workflow 图校验、条件和 Gate。
- Policy、RBAC、Capability 和 Resource Binding。
- Job Lease、Fence Token、重试和 Checkpoint。
- Skill 与 Workflow Snapshot。
- Knowledge Citation、Proposal 和过期判断。
- 幂等键和 Error Shape。

## 3. Contract 测试

- Web、CLI 和 Daemon 使用同一 DTO。
- SSE Event 和 Worker Event 可向前兼容解析。
- API Error Code 稳定。
- CLI `--json` 输出匹配 Contract。
- `--prompt-file` 正确处理长 Prompt。
- 旧 Project、Chat 和 File API 兼容路径。
- 未授权 Workspace ID 不返回资源存在性。

## 4. 集成测试

- PostgreSQL 事务 + Outbox + Inbox。
- 对象上传、File Version 和 Artifact ready 原子性。
- 队列重复投递与幂等消费。
- Worker 注册、Lease、心跳、失联和迟到 Fence Token。
- Mock CLI 的正常、提问、工具、失败、取消和 Resume Event。
- 多 Git 仓库检出、分支、Diff、Commit 和 PR。
- Knowledge Index、Citation、Proposal、Merge 和重建。
- 企微签名 Callback、身份映射和邮件入站。
- Secret Manager 短期授权和撤销。

## 5. 端到端测试

### 需求

```text
创建需求
→ 自动 Triage
→ 澄清
→ 原型
→ 企微或网页确认
→ Spec
→ 即时 Plan
→ Plan 确认
→ 多仓库开发
→ 验证
→ PR
→ Knowledge Proposal
```

### Bug

```text
创建 Bug
→ 复现
→ Red Test
→ 诊断
→ 修复
→ 验证
→ PR
→ 复盘 Proposal
```

### 并发与恢复

- 多个 Task 同时等待不同 Interaction，回答不会串线。
- Worker 在关键 Stage 崩溃后从 Checkpoint 恢复。
- 队列重投不重复消息、Artifact、Commit、PR 或通知。
- SSE 断线重连后 Timeline 顺序一致。
- 多仓库部分失败正确进入等待决策。

## 6. 安全测试

- 跨 Workspace API、对象、搜索、日志和队列访问失败。
- Worker 无法读取其他 Workspace 残留文件和凭据。
- Artifact HTML/JS 无法访问宿主页面。
- 恶意 Skill 不能扩大 Shell、网络和 Git 权限。
- Callback 重放、伪造 Interaction Token 和越权回答失败。
- Prompt、日志、Artifact 和 Context Package 不泄露 Secret。
- 下载链接过期、撤销和 Workspace 绑定生效。

## 7. 故障注入

- PostgreSQL、对象存储、队列和 Secret Manager 短时不可用。
- Git Provider 限流、Webhook 重复和 PR 创建超时。
- Worker 心跳丢失、进程无法终止和清理失败。
- CLI 输出损坏、版本不兼容、认证过期和上下文超限。
- 企微投递失败、邮件延迟和重复回答。
- Knowledge 基线变化导致 Proposal 冲突。

每类故障必须定义可重试、需人工处理或不可恢复分类。

## 8. 性能与运行目标

首期目标：

- 普通 API 在正常负载下 p95 小于 500ms，不含文件上传和流式生成。
- 已持久化 Task Event 在 2 秒内出现在在线 Task Studio。
- Task 创建后 10 秒内产生 Automation Decision 或明确等待原因。
- Worker Heartbeat 丢失后在配置的 Lease 窗口内重新调度。
- Project 文件列表在分页和增量加载下支持大型项目。
- Knowledge 搜索返回 Citation，不因向量服务故障阻塞全文检索。

具体容量值在压测后写入里程碑验收，不在系统设计中假定无限扩展。

## 9. 原型验收

第一版可点击原型必须验证 `11-ui-and-prototype.md` 的 11 项交互，并额外检查：

- 静态路由可直接打开。
- 页面设置 noindex。
- 无真实 API 请求和外部凭据。
- 中文、键盘操作和 720px 响应式。
- 创建 Task、打开 Artifact、确认原型会改变同一模拟 Project/Chat 状态。
- 聚焦 Prototype 测试、Web Typecheck、Web Build 和仓库 `pnpm guard` 全部通过。

原型只验证信息架构，不能证明后端安全或执行能力。

## 10. 需求追踪

| Requirement | 主要设计 | 核心验证 |
|---|---|---|
| R-001 Workspace 与资源 | 03、04、08、10 | 多租户与多仓库集成 |
| R-002 统一任务 | 03、05、11 | 列表、状态和创建 E2E |
| R-003 Task Studio | 03、05、11 | Project/Chat/File 兼容 E2E |
| R-004 Skill 与 Workflow | 07 | Snapshot 和 Workflow Contract |
| R-005 自动触发与恢复 | 06、09 | 幂等、Lease、Checkpoint |
| R-006 外部确认 | 05、09、10 | 多任务 Interaction 和验签 |
| R-007 开发与交付 | 06、07 | 多仓库 Commit/PR |
| R-008 Knowledge 成长 | 08 | Citation、Proposal 和索引重建 |

## 11. 迁移阶段

### Phase 0：Knowledge 与原型

- 完成系统设计统一审核。
- 生成可点击原型。
- 确认 Task、Project、Chat、File Workspace 和 Resource 信息架构。

### Phase 1：SaaS 基础与 Task Studio

- 登录、Workspace、Membership。
- PostgreSQL 与对象存储。
- 迁移 OD Project、Conversation、File 和 Artifact。
- Task 1:1 Project 和统一列表。

### Phase 2：Resource、Skill 与 Worker

- Git Code/Knowledge Resource。
- Resource Binding 和 Skill Snapshot。
- Worker Protocol、Context Package 和一个本地 CLI。

### Phase 3：Workflow 与 Automation

- Workflow、Stage、Run、Job、Lease 和 Checkpoint。
- 需求/Bug Workflow。
- Rule、Policy、Triage 和恢复扫描。

### Phase 4：Interaction

- 网页 Question/Approval。
- 企业微信自建应用。
- 邮件兜底。

### Phase 5：交付与 Knowledge 闭环

- 多仓库验证、Commit 和 PR。
- Knowledge Proposal、审核、合并和索引刷新。
- 安全、预算、审计和故障演练。

## 12. OD 数据迁移

- 迁移工具可重复执行并输出逐项报告。
- 历史 Project 不强行创建虚假 Task。
- 聊天顺序、文件 Hash、Artifact 和链接必须校验。
- 导入失败按 Project 隔离，不回滚已验证的其他 Project。
- 新旧读取可以在 Feature Flag 下短期并行比对。
- 切换后原存储保持只读回退窗口，回退不接受双写。

## 13. 发布策略

- 每个 Phase 使用 Feature Flag 和内部 Workspace 试运行。
- Schema 先向前兼容扩展，再切换读写，最后清理旧路径。
- Worker Protocol 支持控制面与 Worker 的滚动升级窗口。
- 公网开放前完成安全上线门禁。
- 不在同一个发布中同时进行大规模数据迁移和不可回退协议删除。

## 14. 即时 Plan 门禁

系统设计审核完成后：

1. 从 `progress/tasks.md` 领取下一个解除依赖的任务。
2. 读取相关编号设计、需求、当前代码和模块 `AGENTS.md`。
3. 生成当前仓库状态下的详细实施 Plan。
4. 用户确认后写入 `progress/plans/`。
5. 执行完成后记录验证证据和计划偏差。

不得恢复被删除的全局超长 Plan，也不得让一次编码任务同时跨越多个 Phase。
