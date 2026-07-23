# ADR-0005：Skill、Workflow 与 Resource 分离

- 状态：待统一审核
- 日期：2026-07-23

## 背景

代码仓库、Knowledge、自动开发步骤和 AI 操作需要组合，但不能让一份 Prompt 同时承担流程、权限和数据存储。

## 决策

- Workflow 定义什么时候执行和等待什么 Gate。
- Skill 定义具体如何执行并声明所需 Capability。
- Resource Binding 定义允许访问的仓库、Commit 和模式。
- Policy 决定本次是否批准 Capability。
- Worker 负责落实文件、凭据、网络和进程限制。
- 保持标准 `SKILL.md`，产品扩展放在可选 `od:` 字段。

## 结果

- Skill 可以跨 Workflow 复用。
- 资源和知识不会被封装进不可审计 Prompt。
- Skill 声明不是权限，历史 Run 使用不可变 Snapshot。
