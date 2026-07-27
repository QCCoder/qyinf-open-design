# 可点击原型范围

- 状态：已批准的原型范围，待实施验证
- 更新时间：2026-07-27
- 来源：[01-product-design.md](../01-product-design.md)、[11-ui-and-prototype.md](../11-ui-and-prototype.md)

## 验证目标

原型验证用户能否理解 Requirement/Bug、Task、Project 与 Knowledge/Skills 的关系：产品事项可拆分为 Tasks；Task Studio 包装且复用 Project Studio；Projects 可独立使用且可无代码；Task 的完成由声明交付目标和验收证据决定。

## 必须出现的页面与可点击行为

1. Requirement/Bug 统一列表，支持类型、`draft|active|closed|archived`、Owner 和 Labels 筛选，并进入各自结构化详情。
2. Requirement 详情展示 Owner、Labels、目标、决定、原型引用、关联 Tasks 与聚合进度；Bug 详情展示 Owner、Labels、现象、环境、复现、验证与关联 Tasks；关闭/恢复产品事项不改变 Task。
3. 从任一产品事项拆分并创建多个 Tasks，Task 显示交付目标与验收标准。
4. Task Studio 显示 Task header、产品事项 context、状态/结果/验收 panels，以及复用的 Project Studio 中心区；File/Artifact 标记 Project 全局、本 Task 私有或明确共享。
5. Task 绑定 Project 后创建一条专属 Conversation；原 Project 的普通 Conversation 保持不变。
6. 一个无代码 Project 可独立创建、聊天、上传文件和运行，不展示 Git 或部署为必填项。
7. 模拟已安装 Skill 读取受授权 Task Context，并通过受控命令报告进度、Artifact 或验证结果。
8. Task 只有在声明交付目标匹配结果、且有权决策者记录验收证据后才可完成；原型覆盖等待恢复、验收拒绝/返工，并说明生产目标不得自动验收。
9. Knowledge 页面展示 Git Resource、Citation、Proposal Diff、评审、合并和再索引状态。
10. 同一 Project 的第二个 Task 看不到第一个 Task 的私有 File/Artifact；用户显式共享具体版本后才可查看，新版本重新回到私有。

## 主流程

```text
打开 Requirement 或 Bug
→ 查看结构化详情与已有决定
→ 拆分 Task 并声明交付目标
→ 选择已有或新建 Project
→ 进入 Task Studio 的专属 Conversation
→ Skill 读取 Task Context 并报告结果
→ 用户核对 Artifact/外部结果并记录验收证据
→ 打开 Knowledge Proposal 并完成评审
```

## 原型约束

- 固定模拟数据和前端内存状态；刷新恢复初始数据。
- 不调用真实 AI、Git、Knowledge 索引、消息服务、部署服务或 Daemon API。
- 独立 `noindex` 路由，不进入生产导航；全部关键文案使用中文。
- 720px 宽度下无水平溢出，键盘可完成关键操作。
- 不实现后端 Contract、认证、真实权限或外部副作用。
- 不展示或暗示独立的通用流程构建器、编排器或另一套 Project Studio。

## 体验后问题

- Requirement/Bug 的差异、结构化详情和 Task 聚合是否清楚？
- Task Studio 与可独立使用的 Project Studio 是否不会被误解为两套工作区？
- 专属 Conversation、Task Context、交付目标和验收证据之间的关系是否可理解？
- Knowledge Proposal 审核是否与日常聊天和 Project 工作区边界清晰？
