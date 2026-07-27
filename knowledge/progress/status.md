# 当前状态

- 状态：已批准的实施前基线
- 更新时间：2026-07-27
- 来源：`../01-product-design.md`、`../12-verification-and-migration.md`
- 当前状态：产品模型与 Knowledge 设计已完成书面重整，等待实施启动
- 应用代码状态：尚未开始
- 当前门禁：以已批准的 ProductItem、Task 与 Project Studio 边界为实施基线

## 已确认的设计结论

- Requirement 和 Bug 是产品事项，拥有结构化详情、决定、原型引用、关联 Tasks 与聚合进度；Task 是独立、可执行、可验收的工作单元。
- 一个产品事项可以拆分多个 Tasks；每个 AI Task 绑定一个 Project 和一条专属 Conversation。
- Task Studio 是 Task 的业务外壳，中心复用既有 Project Studio 组件与数据，不复制聊天、文件或 Artifact。
- 同一 Project 内的 Task 输出默认私有；Project 全局、Task 私有和逐版本明确共享由 Owner/Visibility/Share Grant 区分，跨 Task 读取默认拒绝。
- Project 保持独立入口，可无代码、无 Git、无部署权限地使用 Conversation、文件、Artifact、Skill 和 AI CLI。
- Task Context 与 Task commands 是 Skill 接入边界；Task Service 持有状态、验收、完成和审计权。
- 完成由 Task 的交付目标、结果和验收证据决定；等待可按条件恢复，验收拒绝/返工回到进行中；生产合并、部署、验证与回滚是完整能力并要求人工决策。
- Knowledge 是审核后的 Git 真相；Proposal 由已接受决定、Artifact、Bug 验证、交付证据或显式请求触发。
- Automation 只能辅助 Task 创建/分派、Run、Interaction 和外部结果观察，且受 Workspace Policy 控制，不定义独立状态模型。

## 下一步（依赖顺序）

1. 产品事项与 Task 信息架构。
2. Task Studio / Project Studio 组合证明。
3. Task Context 与 command Contract。
4. 持久化与授权。
5. 完整验收流程、同 Project 跨 Task 内容隔离和 Web/CLI 双入口证明。

每项开始时读取相关 Knowledge、当前代码和模块 `AGENTS.md`，生成即时实施 Plan，完成后记录验证结果与偏差。当前不创建超范围应用代码、不连接真实服务，也不将旧的流程中心设计视为已确认。
