# ADR-0002：Task 管理流程，Project 承载工作区

- 状态：已接受
- 日期：2026-07-23

## 背景

需求和 Bug 需要统一管理，但 OD 已经拥有成熟的创建 Project、Web Chat、文件树、文件查看和 Artifact 预览能力。

## 决策

新 Task 默认与一个 OD Project 建立 1:1 关系：

- Task 管理类型、状态、Workflow、Stage、审批、资源和自动化。
- Project 管理 Primary Conversation、Message、Project File、Artifact 和预览。
- 创建 Task 时原子创建 Project 和第一条原始 Prompt Message。
- 历史 OD Project 可以暂时没有 Task。

## 结果

- 不重写第二套聊天和文件工作区。
- Task Timeline 和 Project Chat 使用相同 Message，不复制数据。
- 后端存储可以迁移，但用户体验必须保留。
