# ADR-0003：控制面与 Worker 分离

- 状态：已接受
- 日期：2026-07-23

## 背景

公网 SaaS 需要多租户权限和持久业务状态，而 AI CLI 需要在有代码、工具链和凭据的机器上执行。

## 决策

- 控制面处理鉴权、事务、Workflow、队列、Interaction 和审计，不执行客户代码。
- Worker 通过 Lease 领取 Job，在隔离环境调用本地 AI CLI。
- Worker 只主动连接控制面。
- 业务层依赖统一 `ExecutionSandbox`，不依赖 Docker。
- 初期允许独占 Worker 机器或独立系统用户；容器/虚拟机作为后续 Driver。

## 结果

- 可以使用部署机器上的现有 CLI 和登录状态。
- Worker 故障通过 Checkpoint 和 Lease 恢复。
- 初期机器利用率较低，但安全边界清晰。
- 提高共享密度前必须增加更强隔离和逃逸测试。
