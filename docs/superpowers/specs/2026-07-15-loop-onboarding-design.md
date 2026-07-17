# Loop Agent 新用户引导设计

日期：2026-07-15
状态：已确认的设计草案
范围：Workspace Backlog Loop Agent 的新 onboarding / welcome 流程

## 目标

重做旧 OD-first onboarding，让新用户进入符合 Loop Agent 产品方向的流程。

新的 onboarding 不再围绕 Open Design 登录、Cloud / AMR、newsletter、Design System 强引导或旧 Project-first welcome 展开，而是服务当前主线：

```text
创建 Workspace
→ 导入项目资源
→ 配置运行环境
→ 进入 Workspace Overview
```

Workspace 是唯一顶层容器。无论用户导入的是代码仓库、知识库、设计资料、品牌资料、文档还是其他资源，都归到 Workspace 下面；不再把“无代码项目”拆回旧 Project 概念。

## 已确认决策

- 不使用旧 Open Design 登录页。
- onboarding 中不出现 Cloud / AMR / Open Design 登录。
- 第一版预留未来自己的账号体系，但 UI 不显示登录，也不要求用户登录。
- onboarding 完整创建 Workspace。
- onboarding 支持导入项目资源，但资源可跳过。
- 导入资源时必须选择用途类型。
- 第一版导入来源支持 Git URL 和本地路径文本输入。
- 本地路径第一版不使用系统文件夹选择器。
- 设计与品牌资料第一版只记录资源类型，不直接接旧 OD 设计系统创建、网站抓取或文件上传流程。
- 运行环境配置保留，但可跳过。
- 运行环境只显示 Local CLI 和 BYOK，不显示 Cloud / AMR。
- onboarding 完成后进入 Workspace Overview。
- Workspace Overview 要配套更新空状态和下一步卡片。
- 继续复用 `onboardingCompleted` 配置字段，但语义改为 “Loop onboarding completed”。
- 不在旧 `EntryShell.tsx` 的旧 onboarding 上继续叠复杂逻辑；新增 Loop onboarding 组件，旧组件暂时保留但不再作为主入口。

## 不再保留为主路径的旧能力

以下旧 OD onboarding 能力不再作为新用户主路径：

- `登录 Open Design` / Open Design Cloud 登录。
- AMR 登录作为默认入口。
- Newsletter 邮箱订阅。
- Design System 作为最后一步强引导。
- Project-first 创建推荐。
- first artifact / first generation 旧 funnel 作为 onboarding 主目标。

其中 Design System、OD 原生产物、artifact 生成等能力不是删除，而是归位到 Workspace 内的资源和后续入口。

## 新流程

### Step 1：创建 Workspace

用途：建立用户的唯一顶层工作容器。

字段：

- Workspace 名称，必填。
- Workspace 描述，可选。

文案定位：

> Workspace 是你的工作区，可以承载代码、知识库、设计资料、需求、执行记录和产物。

完成规则：

- 创建成功后得到 `workspaceId`。
- 如果创建失败，停留在当前步骤并显示错误。
- 不要求账号登录。

### Step 2：导入项目资源

用途：把用户已有项目资源挂到 Workspace 下。

该步骤可跳过。跳过后仍然可以完成 onboarding，进入空 Workspace。

资源字段：

- 用途类型，必选：
  - `code`：代码
  - `knowledge`：知识库 / 文档
  - `design_brand`：设计与品牌资料
  - `other`：其他
- 来源类型，必选：
  - `git`：Git URL
  - `local`：本地路径
- 来源地址，必填：
  - Git URL 或本地绝对路径文本。
- 显示名，可选。

规则：

- 可以导入 0 个、1 个或多个资源。
- 第一版 Git URL 和 local path 走现有 Repository Binding 能力或其轻量扩展。
- `code` 和 `knowledge` 可以映射到现有 repo binding 的类型。
- `design_brand` 和 `other` 第一版只记录资源类型和来源，不在 onboarding 中启动旧 OD 设计系统导入器。
- 第一版引入统一的 `Workspace Resource` 逻辑对象用于 Overview 展示和 onboarding 结果汇总。
- `code` 和 `knowledge` 资源创建现有 Repository Binding，并在 Overview 中以 Workspace Resource 的形式展示。
- `design_brand` 和 `other` 资源写入轻量 Workspace Resource 记录，不触发旧 OD 设计系统导入器。

### Step 3：配置运行环境

用途：让用户选择后续 agent 分析和执行用什么运行方式。

该步骤可跳过。没有 runtime 时仍可进入 Workspace，但 Overview 和后续分析/执行入口要提示配置。

显示选项：

- Local CLI
- BYOK
- 稍后配置

不显示：

- Cloud
- AMR
- Open Design 登录

Local CLI 能力：

- 扫描本地可用 agent。
- 展示可用 CLI，例如 Claude Code、Codex、Cursor、Gemini、OpenCode 等。
- 用户选择默认 agent。
- 可运行测试。

BYOK 能力：

- 选择 provider / protocol。
- 填写 base URL。
- 填写 API key。
- 填写或选择 model。
- 可运行连接测试。

跳过规则：

- 用户可以选择稍后配置。
- 跳过不阻止 onboarding 完成。
- 进入 Workspace 后，Overview 显示“配置运行环境”下一步卡片。

### Step 4：完成页

用途：确认 onboarding 结果，并送用户进入 Workspace。

展示：

- Workspace 创建成功。
- 已导入资源数量和类型。
- runtime 是否已配置。
- 如果没有资源，提示“可以稍后导入项目”。
- 如果没有 runtime，提示“自动分析和执行前需要配置运行环境”。

主按钮：

```text
进入 Workspace
```

点击后：

- 设置 `onboardingCompleted = true`。
- 进入 `/workspaces/:workspaceId`。

## Workspace Overview 配套改造

新 onboarding 完成后进入 Workspace Overview，因此 Overview 必须能承接空 Workspace、只有设计资料的 Workspace、只有知识库的 Workspace、只有 runtime 的 Workspace 等状态。

### 下一步卡片

Overview 第一版展示这些卡片：

1. **导入项目**
   - 没有任何资源时高亮。
   - 支持继续添加代码、知识库、设计资料或其他资源。

2. **配置运行环境**
   - 没有 runtime 时高亮或提示。
   - 入口指向 Local CLI / BYOK 配置。

3. **创建需求**
   - 有代码资源时优先推荐。
   - 进入 Backlog 创建需求。

4. **使用 OD 原生能力**
   - 有 `design_brand` 或 `other` 资源时推荐。
   - 第一版可以链接到现有设计系统、产物生成或保留轻量入口。
   - 不在 onboarding 中强制用户创建 Design System。

5. **查看已导入资源**
   - 展示资源用途、来源、同步状态和错误。

### 推荐逻辑

- 没有资源：推荐“导入项目”。
- 没有 runtime：推荐“配置运行环境”。
- 有 `code` 资源：推荐“创建需求”。
- 有 `knowledge` 资源：提示它会作为分析上下文。
- 有 `design_brand` 资源：推荐“使用 OD 原生能力”或“创建设计系统”。
- 有 `other` 资源：提示用户后续可补充用途或转换为更明确类型。

## 代码结构建议

避免继续膨胀旧 `EntryShell.tsx` 的旧 onboarding。

新增组件：

```text
apps/web/src/components/loop/LoopOnboardingView.tsx
apps/web/src/components/loop/LoopOnboardingView.module.css
```

接入方式：

- `view === 'onboarding'` 时渲染新的 `LoopOnboardingView`。
- 旧 `OnboardingView` 暂时保留，避免一次性删除牵扯旧 analytics / tests / settings。
- 后续确认无引用后，再做旧 onboarding 清理。

Provider / API 复用：

- Workspace 创建复用现有 workspace API。
- 资源导入优先复用现有 repo binding API，并扩展用途类型。
- runtime 配置复用现有 config / settings 保存逻辑。
- Local CLI 扫描复用现有 agents 检测逻辑。
- BYOK 测试复用现有 provider test / model list 能力。

## 数据与状态

### `onboardingCompleted`

继续复用现有字段：

```text
onboardingCompleted: boolean
```

新语义：

```text
Loop onboarding completed
```

这样第一版不需要改 daemon config schema。

### 导入资源用途类型

第一版至少需要表达：

```text
code | knowledge | design_brand | other
```

第一版采用统一的 Workspace Resource 逻辑对象：

- `code` 和 `knowledge` 继续使用现有 Repository Binding 作为真实后端能力，并投影为 Workspace Resource 展示。
- `design_brand` 和 `other` 使用轻量 Workspace Resource 记录保存用途、来源类型、来源地址、显示名和状态。
- Overview 只依赖统一资源视图，不直接关心底层是 Repository Binding 还是轻量资源记录。

这样既保留 Phase 1 已有代码/知识库能力，又允许无代码项目进入同一个 Workspace 模型。

## 错误处理

- Workspace 创建失败：停留在创建步骤，展示错误和重试。
- Git URL clone / binding 失败：资源卡片显示失败原因，允许删除、修改后重试，也允许跳过继续。
- Local path 无效：资源卡片显示路径错误，允许修改。
- Local CLI 扫描不到 agent：展示空状态，允许稍后配置或切 BYOK。
- BYOK 测试失败：展示失败原因；用户可以选择返回修改，或跳过 runtime 配置。第一版不把测试失败的 BYOK 配置作为已配置 runtime。
- 完成 onboarding 不要求资源和 runtime 全部成功。

## 测试策略

第一版应覆盖：

- 首次启动时进入新 Loop onboarding。
- 不显示 Open Design 登录 / Cloud / AMR / newsletter / Design System 强引导。
- 可以创建 Workspace 并完成 onboarding。
- 可以跳过资源导入和 runtime 配置。
- 可以添加 Git URL 资源并选择用途类型。
- 可以添加 local path 资源并选择用途类型。
- 用途类型必选。
- 完成后设置 `onboardingCompleted = true`。
- 完成后进入 Workspace Overview。
- Overview 根据没有资源 / 没有 runtime / 有不同资源类型显示正确下一步卡片。

## 不在本次范围内

- 自有账号体系登录和团队成员权限。
- AMR / Cloud 登录入口。
- Newsletter 订阅。
- onboarding 内直接创建 Design System。
- onboarding 内直接上传文件、抓取网站或解析 DESIGN.md。
- onboarding 内创建第一条 Backlog Requirement。
- 删除旧 onboarding 代码和旧 analytics 合约；本次只切换主入口。
