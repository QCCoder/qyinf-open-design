# Automation 与 Interaction

- 状态：已批准的设计基线，待实施验证
- 更新时间：2026-07-27
- 来源：`docs/superpowers/specs/2026-07-26-product-management-and-od-boundary-design.md`
- 依赖：`05-api-and-events.md`、`07-skills-and-workflows.md`

## 1. 自动化原则

Automation 是受 Workspace Policy 约束的 Task 辅助能力，不是独立的业务状态机。它以 Task 事件为主路径、恢复扫描为补偿路径；重复事件不得重复创建 Run、Interaction、Message、外部结果或通知。用户必须能看到触发原因、使用资源、权限决定和等待原因。

Automation 只能：

- 创建或分派 Task。
- 启动或继续一个 Project Studio Run。
- 发送 Task 问题或审批请求。
- 观察外部结果。

它不得引入独立状态模型，不得替代 Task Service 的状态、验收或完成决定，也不得用 AI 文本覆盖 Policy。自动化可以提交 `request_acceptance`，但只有 Workspace Policy 明确配置的低风险、客观判定器才可决策；生产合并/部署/验证、数据迁移、权限变更和不可逆操作固定要求人工验收。

## 2. Rule 与 Policy

Rule 保存触发 Task 事件、条件、预算、允许的 Skill/CLI/Capability、批准要求、禁止动作、版本、启停和执行窗口。Rule 使用受限条件模型，不执行用户上传的控制面脚本。

Policy 依次检查 Workspace 与请求者权限、Task 前置条件、Project 与专属 Conversation 绑定、预算与暂停开关、Resource/凭据/Worker Capability、Skill 授权、外部副作用和人工审批要求，返回 `allow`、`allow_with_limits`、`require_input`、`require_approval` 或 `deny`。

Triage 可以建议 Requirement/Bug 的 Task 拆分、Resource Binding、信息缺口与风险；它不能选择或推进另一套状态。已允许的执行由 Project Studio 创建或继续 Run，Task Service 仍记录命令、结果、验收证据与审计。

## 3. 恢复、并发与外部结果

恢复扫描只补偿缺少 Automation Decision 的合格 Task、已允许但未创建的 Run、到期 Lease、已回答但未处理的 Interaction，以及失败的 Outbox、Webhook 和通知。它复用实时路径的幂等键和 Task commands。

Workspace 有并发、时间、Token 和金额预算；调度器对低优先级 Task 采用公平老化。外部结果以 Task + 目标 + 意图键去重；超预算、权限不足或不可安全重试时，Task 显示明确等待或阻塞原因。

## 4. Interaction 合同

每个 Interaction 显式绑定以下版本化上下文：

- Workspace、Task、Project 和专属 Conversation。
- 请求者与允许回答者。
- 问题或审批 Schema、Artifact/批准版本和 Task Context 版本。
- 关联 Run、到期时间、Channel Delivery 与幂等键。

回答必须通过 Interaction ID 或签名 Token 关联，验证身份、Workspace、Task、Conversation、请求者和版本后才可写入。回答被写入对应专属 Conversation、Task Timeline 与 Audit；自然语言不能被猜测性地绑定到其他 Task。

## 5. 渠道与故障处理

Task Studio 是问题和审批的首要入口，刷新后可恢复待回答或只读的已结束状态。企业微信和邮件只能通过签名入口、唯一回复地址或受验证的 Callback 关联 Interaction；群机器人仅用于通知。

第一份合法回答在同一事务中写入 Answer、Conversation、Task Event、Audit 和 Outbox，并将 Interaction 标记为 answered。若该 Interaction 正是当前 `waiting_reason`/`resume_condition` 的等待对象，Task Service 记录条件已满足；原请求者、负责人或 `task.resume` 权限主体随后可通过统一恢复命令回到“进行中”，自动化不能绕过恢复前置条件。迟到回答返回已接受版本，不重复启动 Run。渠道失败可以重试或回退，不能阻塞其他 Task，也不能在通知中泄露代码、凭据或敏感附件。
