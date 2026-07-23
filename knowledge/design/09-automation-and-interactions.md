# Automation 与 Interaction

- 状态：完整草案，等待统一审核
- 更新时间：2026-07-23
- 依赖：`05-api-and-events.md`、`07-skills-and-workflows.md`

## 1. 自动触发原则

- 事件驱动是主路径，周期扫描是恢复路径。
- 确定性 Rule 和 Policy 先执行，AI Triage 后执行。
- 自动化只能授予预先声明的低风险能力。
- 任意重复事件不能创建重复 Job、Interaction、Message 或 PR。
- 用户始终能看到“为什么启动、使用什么资源、等待什么”的解释。

## 2. Automation Rule

Rule 包含：

- 触发 Event：Task 创建、字段变化、标签变化、定时窗口或人工命令。
- 条件：Task Type、状态、优先级、标签、负责人、时间和 Resource。
- 动作：启动 Triage、选择固定 Workflow、请求信息或通知。
- 预算：并发、时间、Token、金额和重试。
- 允许的 CLI、模型、Skill 和 Capability。
- 必须经过的 Approval Gate。
- 明确禁止动作。
- Rule Version、启停状态和执行窗口。

Rule 使用受限条件模型，不执行用户上传的控制面脚本。

## 3. 触发流程

```text
Task Event
→ Rule Matcher
→ Workspace Concurrency / Budget
→ Deterministic Policy Gate
→ Triage Job
→ Workflow + Resource Recommendation
→ Final Policy Decision
→ Queue Stage or Create Interaction
```

每一步保存输入版本、命中原因和 Decision，便于用户理解和审计。

## 4. Policy Gate

检查顺序：

1. Task 和 Rule 是否有效。
2. Workspace、用户和自动化是否有权限。
3. 并发、预算、执行窗口和暂停开关。
4. Resource、凭据和 Worker Capability 是否可用。
5. 所需 Skill 是否已安装并授权。
6. 请求的 Shell、网络、Git 写入和外部副作用。
7. 必须人工确认的风险。

结果：

- `allow`
- `allow_with_limits`
- `require_input`
- `require_approval`
- `deny`

Policy 结果不可由 AI 文本覆盖。

## 5. Triage

Triage Skill 可以：

- 建议 Task Type 和动态字段。
- 选择 Workflow Version。
- 推荐代码与 Knowledge Resource Binding。
- 评估信息完整性和风险。
- 生成需要用户确认的问题。

最终 Resource 写权限、预算和 Capability 仍由 Policy 决定。

## 6. 调度和恢复扫描

周期恢复扫描只处理：

- 符合规则但没有 Automation Decision 的 Task。
- 已允许但没有 Job 的 Stage。
- Lease 已过期且可重试的 Run。
- Interaction 已回答但 Stage 未恢复。
- Outbox、Webhook 和通知投递失败。
- 超过期限仍处于 running 的任务。

扫描使用与实时触发相同的幂等键和领域命令，不实现第二套状态逻辑。

## 7. 并发与公平

- Workspace 有最大并发 Task 和 Job。
- 单个 Workspace 不能长期占满共享 Worker Pool。
- Scheduler 支持优先级但对低优先级任务提供老化提升。
- 同一 Task 的互斥 Stage 不能并发运行。
- 多仓库 fanout 使用 Task 级预算，并受 Workspace Job 上限约束。
- 超预算时进入 waiting_approval 或 blocked，并说明差额。

## 8. Interaction 模型

Interaction 绑定：

- Workspace
- Task
- Project 与 Primary Conversation
- Workflow Stage 与 Run
- 问题 Schema
- 允许回答者
- Artifact/Approval Version
- 过期时间
- Channel Delivery

回答必须明确关联 Interaction，禁止让 AI 根据自然语言猜任务。

## 9. 网页渠道

Task Studio 是首要回答入口。Question Form 和 Approval Card 保留 OD 交互方式：

- 回答写入 Primary Conversation。
- 表单 Schema 由 Interaction 固定。
- 页面刷新后仍能恢复待回答状态。
- 过期或已回答表单只读显示结果。

## 10. 企业微信

首期采用企业微信自建应用处理可交互消息和回调：

- 出站消息包含 Task 编号、问题摘要、过期时间和签名操作入口。
- 回调完成企业身份到 Workspace User 的映射。
- 回复指定消息或点击操作按钮时携带 Interaction Token。
- 群机器人 Webhook 只用于通知，不作为自由文本回答的可靠入口。
- 无法关联的“可以”等消息返回用户有权处理的待办列表，不直接完成任何 Interaction。

## 11. 邮件

- 邮件是企微失败或用户偏好的兜底渠道。
- 使用唯一回复地址或签名链接关联 Interaction。
- 入站邮件验证 DKIM/服务商签名、收件地址 Token 和允许回答者。
- 引用历史邮件正文在写入 Conversation 前裁剪和脱敏。
- 多次回复只有第一个合法版本获胜。

## 12. 第一回答获胜

回答事务：

1. 锁定 Interaction 并检查状态和版本。
2. 验证身份、权限、Token、Schema 和过期时间。
3. 写 Interaction Answer。
4. 将回答写入 Primary Conversation。
5. 追加 Task Event 和 Outbox。
6. 原子更新 Interaction 为 answered。

其他渠道的迟到回答返回已接受结果，不重复恢复 Stage。

## 13. 投递与故障

- 每个 Channel Delivery 独立保存状态、服务商 ID、尝试次数和下次重试时间。
- Task Studio 投递成功不依赖企微或邮件。
- 企微失败按策略重试并回退邮件。
- Interaction 过期可以创建新版本，旧 Token 立即失效。
- Channel Adapter 故障不允许阻塞控制面其他 Task。
- 通知内容默认不包含代码、密钥或敏感附件，只提供受鉴权链接。
