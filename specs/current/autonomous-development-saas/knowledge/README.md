# AI 自动开发 SaaS Knowledge

本目录用于保存已经确认、能够跨任务复用的产品上下文。它的首要目标是：即使聊天记录被压缩、执行任务更换或 AI 运行中断，后续参与者仍能从这里恢复产品目标、约束、当前进度和下一步。

## 阅读顺序

1. `design/overview.md`：理解产品边界和核心模型。
2. `requirements/product-requirements.md`：理解首期需求与验收标准。
3. `prototypes/clickable-prototype.md`：理解第一版可点击原型要验证什么。
4. `progress/status.md`：确认当前处于哪个阶段。
5. `progress/tasks.md`：只从这里领取下一项任务。

Bug 相关知识统一进入 `bugs/`，不另建一套任务系统。

## 维护规则

- Knowledge 优先于聊天摘要；聊天中形成的新结论，只有写入本目录后才算可恢复上下文。
- 每份文档必须写明状态、更新时间和来源。未确认内容标记为“待确认”，不能伪装成既定决策。
- 产品设计、需求、原型范围或任务顺序发生变化时，先更新 Knowledge，再开始下一项工作。
- `progress/` 是可读进度快照，不替代未来产品中的 Task、Run、Message 和 Artifact 运行时数据。
- 当前阶段禁止直接开始应用代码：只有 `K-002 Knowledge 基线确认` 完成后，才能领取 `P-001`。

## 与完整设计文档的关系

- [完整产品设计](../../../../docs/superpowers/specs/2026-07-22-autonomous-development-saas-design.md)保存详细论证和系统设计。
- 本目录保存执行时最常用的稳定结论，避免每次都重新读取整段历史聊天。
- 在独立产品 Fork 正式建立后，本目录结构应迁移为 Workspace 的 Git Knowledge 根目录；当前先放在 `specs/current/`，避免把规划资料误当成 OD 运行时数据。
