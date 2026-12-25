# ServiceFlow Agent — 演示前端

面向「到家服务预约售后」的演示前端：**Vite + React 19 + TypeScript + 原生 CSS**（无重型 UI 框架）。

## 快速启动

### 本机开发（Vite）

```powershell
# 终端 1（在 ai-project 根目录）：常驻启动 Redis(若可用)/MySQL + 后端 + MCP（会重置合成库；Ctrl+C 停止）
powershell -ExecutionPolicy Bypass -File .\scripts\start-local-stack.ps1

# 终端 2：进入前端
cd ai-project/frontend
Copy-Item .env.example .env   # 可选，默认代理到 http://127.0.0.1:18080
npm.cmd install
npm.cmd run dev
```

打开 http://localhost:5173 。登录页输入演示账号或一键登录（密码统一 `Demo@1234`）。

### Docker Compose（已验证）

在 `ai-project` 根目录构建 jar 并 `docker compose up -d --build`（详见根 [README](../README.md)），然后打开 http://localhost:3000 。nginx 反代 `/api` 到 backend，并关闭 SSE 的 proxy buffering。

### 环境变量

| 变量 | 默认值 | 说明 |
|---|---|---|
| `VITE_API_BASE_URL` | `http://127.0.0.1:18080` | 仅 Vite dev/preview 的 `/api` 代理目标 |

浏览器一律用相对路径 `/api/...`。Vite dev、Vite preview（`vite.config.ts`）和 nginx 生产容器（`nginx.conf`）都配置了 `/api` 代理；浏览器不直接跨域访问后端。

## 验证命令

```powershell
cd ai-project/frontend
npm.cmd test        # 27 个单元测试（状态机/确认条件/错误映射/脱敏/时区/确认摘要/步骤进度/会话标题/GFM Markdown/SLOT_EXPIRED 映射）
npm.cmd run build   # tsc --noEmit && vite build
```

## 功能

- **登录页**：用户名/密码 + 三个演示账号一键登录；JWT 存 localStorage（带过期时间自动退出）；顶栏演示账号切换会重新登录并中止旧身份请求；有退出按钮。
- **客户 AI 对话**：会话历史/新建对话；发送消息走 `POST /api/conversations/{id}/messages/stream` 的 SSE，用户消息乐观上屏（Enter 发送、Shift+Enter 换行）；`AgentProgressPanel` 把真实 `TOOL_STARTED/TOOL_FINISHED` 事件显示为中文步骤清单（如“查询订单与当前预约 ✓ 321 ms”）；最后用 `done` 的 ChatReply 更新。
- **会话列表标题**：取每个会话首条用户消息、合并空白、截断 28 字作为可读摘要（新对话显示“新对话”）；纯前端派生，不改后端字段。
- **待确认卡片**：只有 `status=PENDING` 且未过期时可点“确认改约”；结构化“原预约 → 新预约”对比卡（日期时间 + 技师，移动端上下堆叠）；请求中禁用；确认成功后刷新订单摘要/工单；`pendingConfirmation` / `lastTraceId` / `handoffTicketId` 从**后端历史接口**恢复，刷新/清 sessionStorage 仍可恢复。
- **订单与预约**：订单列表、当前预约、可用时段；点击“用这个时段改约”仅预填到对话框，不直接改数据。
- **我的工单**：列表、详情、事件时间线、手工建单；详情下方显示相似历史工单（分数/原因），可点击跳转。订单/预约/可用时段/AUTO_ASSIGNED 等主界面状态已中文化。
- **坐席工作台**：状态服务端筛选 + 优先级当前页筛选、工单详情、claim、内部备注、状态机推进、CLOSED 后禁用操作；AUTO_ASSIGNED 自动分派事件显示在时间线；HIGH/HANDOFF_REQUESTED 高亮。
- **Trace 抽屉**：按需请求 `/api/traces/{traceId}`，参数/结果脱敏后以纯文本 `<pre>` 渲染（不使用 `dangerouslySetInnerHTML`）。
- **Markdown**：assistant 回复由 `react-markdown 10.1.0 + remark-gfm 4.0.1` 渲染（表格、嵌套有序/无序列表、代码块、加粗等）；不解析原始 HTML，用户消息保持纯文本。

## 演示身份（仅本地合成账号，非生产凭证）

| 身份 | 用户名 | 密码 | 说明 |
|---|---|---|---|
| 林女士 | `customer_lin` | `Demo@1234` | 订单 1001 日常保洁 / 1002 空调清洗 |
| 周先生 | `customer_zhou` | `Demo@1234` | 订单 1003 日常保洁 |
| 陈坐席 | `agent_chen` | `Demo@1234` | 全部工单，可认领/备注/推进 |

后端只接受登录得到的 JWT，固定 `demo-*` Token 已移除。

切换演示账号时：
1. 用该账号重新调用 `/api/auth/login` 获取新 JWT；
2. 成功后用 `AbortController.abort()` 取消上一个身份正在进行的全部请求，替换 controller；
3. 清理上一个身份的 sessionStorage 暂存、重置会话/选中态/草稿并重新挂载页面，避免串号。

## 联调结果（2026-12-25，增强版 + Apple 风视觉收口）

- 全栈 Docker Compose + 真实浏览器 **A–E 43/43**：JWT 登录（token 为三段式并持久化）、SSE `text/event-stream`、步骤进度面板、改约前后对比卡、会话摘要标题、待确认前 5001、确认后 5004 + RESCHEDULE 工单、坐席认领/备注/已解决/已关闭、投诉转人工高优工单、503 错误输入保留且不假成功、无未捕获异常/额外 console error。
- 增强场景 **9/9**：演示账号一键登录；清除 sessionStorage 后 reload 仍恢复后端 PENDING 卡片；两个 AFTER_SALES 工单自动分派给坐席 3（IN_PROGRESS + AUTO_ASSIGNED）；相似工单面板显示匹配工单。
- 联调修复：
  1. `React.StrictMode` 下卸载 cleanup 误 abort 共享 AbortController，导致首屏所有请求 `ERR_ABORTED`、永远“加载中”；
  2. assistant Markdown 星号原样显示 → 最终改为 GFM（表格/嵌套列表/代码块，3 个渲染测试）；
  3. 后端 prompt：明确要求转人工时立即调用 `request_human_handoff`，不先追问；
  4. Docker 时区：容器 UTC 导致 `expiresAt` 早 8 小时、卡片立即“已过期” → 镜像/MySQL `TZ=Asia/Shanghai` + 前端 `parseApiDate` 按 +08:00 解析无偏移 API 时间；
  5. Redis 缓存跨 DB reset 残留 → reset 后清 `serviceflow:slots:*`/`serviceflow:rate:*`。
- 收口续作（Gemini 用尽额度后）：确认对比卡、SSE 步骤进度、会话摘要标题、GFM Markdown、订单/预约/时段/AUTO_ASSIGNED 中文化；不涉及后端接口。详见 [视觉收口报告](../docs/09-视觉收口报告.md)。
- 详细修复和复跑证据见 [前端联调报告](../docs/07-前端联调报告.md)、[增强版交付报告](../docs/08-增强版交付报告.md)。

## 已知限制 / 后续建议

- JWT 没有 refresh/撤销列表/SSO；演示密码固定；JWT secret 必须显式配置且没有默认值。到期自动回登录页，不自动刷新 token。
- SSE 是阶段/工具进度 + done 最终答复，不是逐 token；Trace 抽屉只显示脱敏后的步骤摘要。
- `GET /api/tickets` 仍只支持 status 服务端筛选，priority 是当前页前端过滤；相似工单为词法余弦（非 embedding）。
- 写请求（POST/PATCH）失败或超时时不盲目重试，界面提示“先刷新状态确认结果”；输入在错误时保留。
- 前端是演示级：无移动端专门适配、无多语言、无实时通知。

## 手动验收清单（A–E）

- **A. 准备改约方案**：以林女士登录 → 新建会话 → 发送：`请帮我把订单 1001 的日常保洁预约改到 5004 这个时段。`  
  → 预期：显示 SSE 进度与回复；待确认卡片出现；订单摘要中订单 1001 仍为 `5001`（不会自动改约）。可刷新浏览器确认卡片仍由后端历史恢复。也可从「订单与预约」页的可用时段点“用这个时段改约”，只预填到对话框。
- **B. 显式确认改约**：点击卡片“确认改约”（请求中按钮禁用）  
  → 预期：返回执行结果，自动刷新订单与工单；订单 1001 预约变 `5004`，出现 RESCHEDULE 工单；Trace 抽屉能看到 `reschedule_appointment` / `create_ticket`。
- **C. 坐席处置工单**：切换为陈坐席 → 查看队列 → 选中工单  
  → 预期：未认领时状态按钮禁用；点击“认领工单（Claim）”后可加备注、推进 `RESOLVED`、`CLOSED`；CLOSED 后操作按钮禁用；事件时间线完整。
- **D. 投诉转人工**：切回林女士发送投诉/转人工消息  
  → 预期：回复下方显示转人工提示与 `handoffTicketId`；点查看详情可见 `HIGH` 优先级与 `HANDOFF_REQUESTED` 时间线。
- **E. 错误与降级**：未配置 `DEEPSEEK_API_KEY`（503 MODEL_NOT_CONFIGURED）或 Agent 失败（502 AGENT_EXECUTION_FAILED）  
  → 预期：友好错误横幅、输入保留、不白屏、不新增虚假成功消息；写请求失败提示先刷新状态确认结果。
- **F. 增强场景**：创建两个 AFTER_SALES 工单 → 陈坐席队列看到自动分派、`AUTO_ASSIGNED` 时间线、相似工单面板；待确认方案刷新后仍可确认。
