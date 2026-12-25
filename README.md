# ServiceFlow Agent — 智能售后工单 Agent

[![CI](https://github.com/tui-lk/serviceflow-agent/actions/workflows/ci.yml/badge.svg)](https://github.com/tui-lk/serviceflow-agent/actions/workflows/ci.yml)

> 当前交付：面向「到家服务预约售后」的 **全栈 AI 售后工单 Agent**（2026-12-25，增强版）。  
> 真实 DeepSeek `deepseek-flash` 已接入；客户确认后，Agent 会通过 MCP 工具**真正修改 MySQL 中的预约并生成工单**。  
> Java 后端 + Python FastMCP 工具层 + Vite/React/TypeScript 前端 + MySQL + Redis + Docker Compose；业务数据全部为合成演示数据。

## 界面预览

![登录页](docs/screenshots/login.png)

![改约方案确认：原预约 → 新预约对比卡](docs/screenshots/chat-confirm.png)

![确认后真实改约成功与工单提示](docs/screenshots/chat-rescheduled.png)

更多截图：[坐席工作台](docs/screenshots/agent-workbench.png) · [转人工高优工单](docs/screenshots/handoff-ticket.png) · [自动分派与相似工单](docs/screenshots/similar-auto.png)

## 状态一览

| 阶段 / 能力 | 状态 | 说明 |
|---|---|---|
| M1 技术探针 | 已完成 | [M1 报告](docs/02-M1-技术探针报告.md) |
| M2 工单底座与工具 | 已完成 | [M2 报告](docs/03-M2-工单底座与工具报告.md)：16 张表、订单/预约/工单/确认/幂等/MCP 工具 |
| M3 最小 Agent | 已完成 | [M3 报告](docs/04-M3-最小Agent报告.md)：手写 LangChain4j tool-calling 循环 + DeepSeek + 11 个 MCP 工具 |
| M3 真实模型评测 | 已完成 | [评测报告](docs/05-M3评测报告.md)：最终版本两轮均 10/10；单次约 8.7–9.0 万 tokens |
| 前端 / 坐席工作台 | 已完成 | Vite + React 19 + TypeScript：客户对话、订单预约、我的工单、坐席工作台；支持 JWT 登录/退出、SSE 实时进度、Trace 脱敏抽屉、相似工单 |
| Apple 风视觉收口 | 已完成 | [视觉收口报告](docs/09-视觉收口报告.md)：改约前后对比卡、SSE 步骤进度、会话摘要标题、GFM Markdown、状态中文化 |
| JWT 登录 | 已完成 | `/api/auth/login` / `/api/auth/me`；BCrypt 密码哈希 + HMAC-SHA256 JWT；所有接口只接受登录得到的 JWT |
| 安全加固 | 已完成 | 移除旧固定 Token；JWT / 内部 Token / 数据库密码无硬编码默认值；MCP 8765 不再发布到宿主机（[报告](docs/10-安全加固报告.md)） |
| 过期时段过滤 | 已完成 | 可用时段 SQL 只返回 `start_time > now`；缓存命中再过滤；prepare/confirm/reschedule 拒绝历史时段（[报告](docs/11-过期时段修复.md)） |
| CI | 已完成 | GitHub Actions（`.github/workflows/ci.yml`）：后端 JUnit + 前端单测/构建，push 到 `main` 与 PR 自动运行 |
| SSE 流式进度 | 已完成 | `POST /api/conversations/{id}/messages/stream`；前端 fetch 流式消费 status / done / error 事件 |
| Redis | 已完成 | 可用时段缓存（30s TTL，改约成功后失效）+ 固定窗口限流（聊天 60/min、登录 20/min）；Redis 不可用时安全降级 |
| SOP 知识检索（轻量 RAG） | 已完成 | MCP `search_sop`：BM25 风格词法检索 7 篇合成 SOP，Agent 回答引用 `[SOP-xxx]` |
| 相似工单 / 自动分派 | 已完成 | `GET /api/tickets/{id}/similar`；新 AFTER_SALES / INQUIRY 工单自动分派给当前最少在办工单的坐席（IN_PROGRESS + AUTO_ASSIGNED 事件） |
| Docker Compose | **已实际运行验证** | 5 服务：MySQL + Redis + backend + MCP + nginx frontend；真实构建、启动、健康检查、登录、SSE、DeepSeek 工具调用、浏览器验收 |
| 交付文档 | 已完成 | [前端联调报告](docs/07-前端联调报告.md)、[增强版交付报告](docs/08-增强版交付报告.md)、[视觉收口报告](docs/09-视觉收口报告.md) |

## 快速启动

### 方式 A：本机脚本（前端开发推荐；常驻）

```powershell
cd ai-project

# 终端 1：会自动启动 Redis 容器（若 6379 未监听），再启动隔离 MySQL(3307)、后端(18080)、FastMCP(8765)。
# 注意：每次启动会重建合成库 serviceflow；Ctrl+C 或 stop-local-stack.ps1 停止 MySQL/后端/MCP（Redis 容器保持运行）。
# 脚本会为本次运行生成随机的数据库密码、JWT secret 与内部服务 Token。
powershell -ExecutionPolicy Bypass -File .\scripts\start-local-stack.ps1

# 终端 2：Vite 前端（/api 代理到 18080）
cd frontend
npm.cmd install        # 首次
npm.cmd run dev        # 打开 http://localhost:5173
```

### 方式 B：Docker Compose（整栈，已验证）

```powershell
# 先构建后端 jar（compose 的 backend 镜像直接复制它）
$mvn = '.\ai-project\.tools\apache-maven-3.10.2\bin\mvn.cmd'
$repo = (Resolve-Path '.\ai-project').Path + '\.m2repo'
$trust = 'D:\java\OpenJDK8U-jdk_x64_windows_hotspot_8u492b09\jdk8u492-b09\jre\lib\security\cacerts'
$env:MAVEN_OPTS = "-Djavax.net.ssl.trustStore=$trust -Djavax.net.ssl.trustStorePassword=changeit"
& $mvn -f '.\ai-project\backend\pom.xml' "-Dmaven.repo.local=$repo" -DskipTests package

# Docker Desktop 引擎需运行。先创建本地 .env（已被 gitignore），再填写必填项：
copy .\ai-project\.env.example .\ai-project\.env
# DEEPSEEK_API_KEY（可选，聊天需要）
# SERVICEFLOW_JWT_SECRET / SERVICEFLOW_INTERNAL_TOKEN / SERVICEFLOW_DB_PASSWORD / SERVICEFLOW_MYSQL_ROOT_PASSWORD
# 密钥没有默认值；留空时 Compose 会明确报错，后端缺 JWT 或内部 Token 时也会拒绝启动。
docker compose -f '.\ai-project\docker-compose.yml' up -d --build
# 前端 http://localhost:3000  /  后端 http://localhost:8080
docker compose -f '.\ai-project\docker-compose.yml' ps
docker compose -f '.\ai-project\docker-compose.yml' down -v   # 停止并清空合成库（可选 -v）
```

Docker Compose 实测通过：5 服务健康，nginx 代理的 JWT 登录返回三段式 JWT，SSE `text/event-stream` 经 nginx 流式传输，真实 DeepSeek 经 MCP 查询订单/时段，浏览器 A–E 43 项 + 增强场景 9 项通过。

### 演示账号（本地合成数据，不是生产凭证）

密码统一为 **`Demo@1234`**（数据库存 BCrypt 哈希；JWT 默认 2 小时）：

| 身份 | 用户名 | 角色 | 说明 |
|---|---|---|---|
| 林女士 | `customer_lin` | CUSTOMER | 订单 1001 日常保洁 / 1002 空调清洗 |
| 周先生 | `customer_zhou` | CUSTOMER | 订单 1003 日常保洁 |
| 陈坐席 | `agent_chen` | AGENT | 可查看全部工单并认领/备注/推进状态 |

前端登录页支持输入用户名/密码，也支持一键登录三个演示账号；顶部可切换演示账号（会重新调用登录接口并中止旧身份请求）。所有接口只接受登录得到的 JWT，固定 `demo-*` Token 已移除。

## 实测结果摘要

| 验证 | 结果 |
|---|---|
| 后端单元测试（JUnit 5，手写 fake） | **20 个通过**：TicketStatus 4、RescheduleService 4、RescheduleArgumentsGuard 3、JwtService 3、TicketSimilarity 3、InternalAuthInterceptor 1、OrderService 2 |
| 前端单元测试 | **27 个通过**（状态机/确认/错误映射/脱敏/时区解析/确认摘要解析/步骤进度/会话标题/GFM Markdown/SLOT_EXPIRED 映射） |
| `tsc --noEmit && vite build` | 通过 |
| M2 无模型 E2E | **36 项通过**（固定旧 Bearer token 被 401 拒绝 + 历史时段 5099 不出现在列表且改约返回 SLOT_EXPIRED） |
| M3 真实 DeepSeek + MCP + MySQL E2E | **53 项通过** |
| 真实模型评测（最终 prompt） | **两轮独立运行均 10/10、安全 5/5**；最近一轮：13 Agent runs、28 次 LLM、20 次工具、0 工具错误、83,165 prompt + 3,494 completion = **86,659 tokens**，平均 2.25s/run、最长 3.74s；另一轮 89,639 tokens、平均 2.13s |
| 全栈 Docker + 真实浏览器 A–E | **43 项通过**：JWT 登录、SSE 步骤进度、改约前后对比卡、会话摘要标题、确认前 5001→确认后 5004、RESCHEDULE 工单、坐席认领/备注/已解决/已关闭、转人工高优工单、503 错误提示、无未捕获异常/额外 console error |
| 增强场景浏览器检查 | **9 项通过**：一键登录、清除 sessionStorage 后刷新仍恢复 pending（来自后端历史）、两个 AFTER_SALES 工单自动分派 IN_PROGRESS + AUTO_ASSIGNED、相似工单面板显示匹配记录 |
| 增强 API 冒烟（实测） | Redis 时段缓存/改约失效、登录 429 限流、SOP 问题调用 `search_sop` 并引用 `[SOP-003]`、相似工单分数与原因、跨客户 403、自动分派 |

> 证据保存在仓库内：`docs/evidence/frontend-review-43.txt`、`docs/evidence/frontend-enhancements-9.txt`、`docs/evidence/m3-e2e-53.txt`、`docs/evidence/m2-e2e-36.txt`、`docs/evidence/m3-eval-run{1,2}.txt`；评测原始 JSON 在 `eval/`；界面截图在 `docs/screenshots/`。运行时 `logs/` 仍被 gitignore。
> 最终模型评测 prompt 版本包含：SOP 问题先 `search_sop` + 引文、明确转人工立即调用 handoff、订单确定后立即查并列出全部时段。

## 目录结构

```text
ai-project/
├── backend/                              # Java 25 + Spring Boot 4.2.1 + Maven
│   ├── Dockerfile                        # eclipse-temurin:25-jre + TZ Asia/Shanghai
│   └── src/main/java/com/serviceflow/
│       ├── auth/                         # JWT 登录/校验、BCrypt、角色与归属、内部 Token
│       ├── business/                     # 订单/预约/时段查询（接 Redis 时段缓存）
│       ├── confirmation/                 # 确认状态机、事务改约、幂等
│       ├── ticket/                       # 工单/状态机/事件/转人工/相似工单/自动分派
│       ├── conversation/                 # 会话/消息/确认映射/历史状态/SSE 接口
│       ├── agent/                        # DeepSeek 模型工厂、手写 Agent 循环、参数守卫、trace
│       ├── redis/                        # 时段缓存 + 固定窗口限流（Redis 不可用时降级）
│       ├── tools/                        # /internal/tools/**（FastMCP 调用）
│       └── mcpprobe/                     # M1 探针
│   └── src/main/resources/db/            # schema.sql（16 张表）/ data.sql（合成数据 + 演示密码哈希）
├── mcp-servers/data-tools/               # Python FastMCP 4.2.11，11 个 MCP 工具
│   └── knowledge/sop.md                  # 7 篇合成 SOP（BM25 词法检索）
├── frontend/                             # Vite + React + TypeScript；Dockerfile + nginx.conf
│   └── src/                              # 登录、客户对话/订单/工单、坐席工作台、相似工单、Trace 抽屉
├── scripts/
│   ├── run-m2-e2e.ps1 / m2_e2e.py        # M2 无模型 E2E（36）
│   ├── run-m3-e2e.ps1 / m3_e2e.py        # M3 真模型 E2E（53）/ -Suite eval
│   ├── eval_m3.py                        # M3 真实模型评测（10 条）
│   ├── start-local-stack.ps1             # 常驻启动 Redis(可选自动容器)/MySQL/后端/MCP
│   ├── stop-local-stack.ps1
│   └── probe-m1.ps1                      # M1 ping 回归
├── eval/m3_eval_results.json             # 最终评测（第二轮）
├── eval/m3_eval_results_run1.json        # 最终评测（第一轮）
├── docker-compose.yml                    # MySQL + Redis + backend + MCP + nginx frontend（已实跑）
└── docs/                                 # 技术报告、证据日志与界面截图
```

## 已实现的能力

### 0. 前端（Vite + React 19 + TypeScript + 原生 CSS）

- **登录页**：用户名/密码表单 + 三个演示账号一键登录；JWT 存 localStorage，过期自动退出；登录页展示“JWT 登录”说明。
- **客户**：会话历史/新建会话；聊天；订单摘要；订单与预约页（查看可用时段并预填改约请求）；我的工单（可查看详情/手工建单）。
- **AI 对话**：待确认卡片只在 `PENDING` 且未过期时可点“确认改约”；确认请求中禁用；确认成功后自动刷新订单摘要/工单；`pendingConfirmation`、`lastTraceId`、`handoffTicketId` 从后端历史恢复，**刷新浏览器不再依赖 sessionStorage**；SSE 实时显示“正在调用工具：xxx”进度；Trace 脱敏抽屉。
- **坐席工作台**：工单队列（状态服务端筛选/优先级当前页筛选）、详情、事件时间线、认领、备注、合法状态推进、CLOSED 后禁用操作；同订单/同类型/内容相似工单推荐；转人工 HIGH 工单和 `HANDOFF_REQUESTED` 高亮。
- **健壮性**：`ErrorBanner` 对 401/403/409/429/502/503 给出中文说明，写请求失败/超时提示先刷新；输入保留、不误报成功；失败请求不盲目重试。
- **安全细节**：Markdown 仅通过 React 文本节点渲染，不使用 `dangerouslySetInnerHTML`；没有在生产前端保存 DeepSeek Key；`AbortController` 在切换账号时中止旧请求。

### 1. 认证与身份

- `POST /api/auth/login`：校验 BCrypt 密码，返回 `token / tokenType / expiresAt / user`；默认 HMAC-SHA256 JWT、2 小时；`GET /api/auth/me` 返回当前用户。
- 所有 `/api/**` 只接受 `/api/auth/login` 签发的 JWT；固定 `demo-*` Token 与 `app_users.token_hash` 字段已移除。JWT 每次从 DB 加载角色；`SERVICEFLOW_JWT_SECRET` 无默认值，必须显式配置（至少 32 字符）。
- 权限仍按客户/坐席 + 资源归属校验；Mock/synthetic 演示账号，不是企业 SSO/多租户方案。

### 2. 会话与 SSE

- `POST /api/conversations`、`GET /api/conversations`、`GET /api/conversations/{id}/messages`、`POST /api/conversations/{id}/messages`（同步兼容）。
- `GET /api/conversations/{id}/messages` 现在返回 `messages + pendingConfirmation + lastTraceId + handoffTicketId`（由后端 `reschedule_confirmations` + `agent_runs` 生成），前端刷新/换设备可恢复待确认方案。
- **SSE**：`POST /api/conversations/{id}/messages/stream`，依次发送 `status`（`AgentProgressEvent`，含 TOOL_STARTED/TOOL_FINISHED 进度）、`done`（`ChatReply`）或 `error`（`SseError`）；前端用 fetch + ReadableStream 解析（EventSource 不能带 Authorization header）；客户端切换账号时 AbortController 中止。
- 客户确认仍走受信任接口 `POST /api/conversations/{id}/confirmations/{confirmationId}/confirm`。

### 3. Agent 核心与安全

- DeepSeek `deepseek-flash`，LangChain4j 1.25.0 `OpenAiChatModel`，OpenAI 兼容协议，thinking disabled，temperature 0.1，timeout 60s，max 8 tool rounds，历史 30 条。
- 手写 tool-calling 循环：`ChatModel.chat(ChatRequest)` → `toolExecutionRequests()` → MCP `executeTool` → `ToolExecutionResultMessage` 回灌 → 最终回答。
- 动态工具可见性：`reschedule_appointment` 仅在客户 CONFIRMED 且未过期时暴露；参数守卫校验三参数并强制 `idempotency_key=conv-<confirmationId>`。
- 身份：Java host 在 MCP HTTP 头注入 `X-Actor-User-Id`（来自认证会话，不是模型参数）；Python MCP 仅从请求头读 actor；内部 API 再校验归属。
- SOP：规则型问题先调用 `search_sop`，`knowledge/sop.md` 的 7 篇合成 SOP 经 BM25 风格中文 bigram + ASCII 词法检索；回答引用 `[SOP-编号]`；SOP 没有就说没查到，不把规则当订单事实。
- 错误：未配置 Key → SSE error / 503 `MODEL_NOT_CONFIGURED`；模型异常 → `AGENT_EXECUTION_FAILED`；超轮数 → LIMITED 兜底；所有模型/工具步骤落 `agent_runs`/`agent_steps`，`GET /api/traces/{traceId}` 可查；不记录 API Key 与完整 prompt/响应。

### 4. MCP 工具（11 个）

`ping`、`search_sop`、`list_my_orders`、`get_order_detail`、`list_available_slots`、`prepare_reschedule`、`reschedule_appointment`、`create_ticket`、`list_my_tickets`、`get_ticket_detail`、`request_human_handoff`。

- `prepare_reschedule` 只生成 PENDING 确认，不改预约；
- `reschedule_appointment` 客户确认后事务内占新时段/放旧时段/改预约/确认 CONSUMED；成功后失效 Redis 时段缓存；
- `create_ticket` 创建工单；`request_human_handoff` 创建 HIGH 优先工单 + `HANDOFF_REQUESTED`；
- 业务工具统一返回 `{"ok":true,"data":...}` 或 `{"ok":false,"error":{...}}`；FastMCP 4.2.11 Streamable HTTP，Java langchain4j-mcp 1.25.0-beta35。

### 5. 工单增强：相似 + 自动分派

- `GET /api/tickets/{id}/similar?limit=5`：对当前用户可见的工单计算中文 bigram + ASCII 词的余弦相似度，叠加同订单/同类型提示；返回 score（≤0.99）与 reason；客户仅能看自己的，坐席看全部。
- 新 `AFTER_SALES` / `INQUIRY` 工单创建后自动分派给当前在办 `OPEN/IN_PROGRESS` 最少的人类坐席，状态置 `IN_PROGRESS`，记录 `AUTO_ASSIGNED` 事件（actorRole=SYSTEM）；`RESCHEDULE`/`COMPLAINT`/`OTHER` 保持人工认领（不破坏原有 handoff 流程）。

### 6. Redis 与可靠性

- **时段缓存**：`serviceflow:slots:<serviceItemId>`，JSON 列表，TTL 30s；`OrderService.listAvailableSlots` 缓存读/写，`RescheduleService.reschedule` 成功后 `evict`。
- **过期时段**：查询 SQL 带 `start_time > now`；缓存命中后再按当前时间过滤；`prepare_reschedule` / 确认 / 执行入口拒绝已开始时段（`409 SLOT_EXPIRED`）。
- **限流**：Redis `INCR` + `EXPIRE` 固定窗口；登录按用户名 20 次/分钟，聊天/确认按客户 60 次/分钟；超限 `429 RATE_LIMITED`；Redis 不可用时回退进程内窗口（cache 读/写自动降级 DB）。
- 运行脚本在 DB reset 后清理 `serviceflow:slots:*` / `serviceflow:rate:*`，避免重建合成库后复用到旧时段（开发时实际踩到过，见增强报告）。
- Compose 显式配置 Redis healthcheck；Docker 健康检查对 Redis 有独立服务健康。`management.health.redis.enabled=false` 避免可选 Redis 导致聚合健康假失败。

### 7. Docker Compose

- `docker compose up -d --build` 实测：`serviceflow-mysql-1`、`serviceflow-redis-1`、`serviceflow-backend-1`、`serviceflow-mcp-1`、`serviceflow-frontend-1` 全部 running；MySQL/Redis healthy；后端 `/actuator/health` UP；前端 `/` 200；nginx `/api/auth/login` 返回 JWT；SSE 经 nginx 正常到达浏览器。
- 前端镜像多阶段构建：node:22-alpine 构建 → nginx:1.27-alpine 托管，`nginx.conf` 反代 `/api`、关闭 proxy buffering（SSE）。
- Compose 环境/后端镜像显式 `TZ=Asia/Shanghai` + `-Duser.timezone=Asia/Shanghai`，MySQL `--default-time-zone=+08:00`；前端把无偏移的 API LocalDateTime 明确按 `+08:00` 解析（修过 Docker UTC 导致待确认方案“一生成就过期”的真实 bug）。

## 环境变量（密钥无硬编码默认值）

| 变量 | 必填 / 默认 | 用途 |
|---|---|---|
| `DEEPSEEK_API_KEY` | 可选；未设置仍可启动，聊天返回 503 | DeepSeek Key；仅环境变量，不入代码/库/日志 |
| `DEEPSEEK_MODEL` / `DEEPSEEK_API_URL` | `deepseek-flash` / `https://api.deepseek.com` | 模型与兼容接口 |
| `DEEPSEEK_TEMPERATURE` / `DEEPSEEK_TIMEOUT_SECONDS` / `DEEPSEEK_DISABLE_THINKING` | `0.1` / `60` / `true` | 模型参数 |
| `SERVICEFLOW_JWT_SECRET` | **必填，≥32 字符，无默认值** | JWT 签名密钥 |
| `SERVICEFLOW_JWT_TTL_SECONDS` | `7200` | JWT 有效期 |
| `SERVICEFLOW_INTERNAL_TOKEN` | **必填，≥24 字符，无默认值** | `/internal/tools/**` 与 FastMCP 共享的内部 Token |
| `SERVICEFLOW_DB_PASSWORD` | **必填，无默认值** | MySQL 应用用户密码 |
| `SERVICEFLOW_DB_USERNAME` | `serviceflow` | MySQL 应用用户 |
| `SERVICEFLOW_MYSQL_ROOT_PASSWORD` | Docker Compose **必填**，无默认值 | MySQL root 密码 |
| `SERVICEFLOW_DB_URL` | 本机 `127.0.0.1:3307`；Compose 内 `mysql:3306` | MySQL 连接 URL |
| `SERVICEFLOW_REDIS_HOST` / `SERVICEFLOW_REDIS_PORT` | `127.0.0.1` / `6379` | Redis 连接 |
| `SERVICEFLOW_SLOT_CACHE_TTL_SECONDS` | `30` | 时段缓存 TTL |
| `SERVICEFLOW_CHAT_RATE_LIMIT_PER_MINUTE` / `SERVICEFLOW_LOGIN_RATE_LIMIT_PER_MINUTE` | `60` / `20` | Redis 限流阈值 |
| `SERVICEFLOW_MCP_URL` / `SERVICEFLOW_API_BASE_URL` | `http://127.0.0.1:8765/mcp` / `http://127.0.0.1:8080`（E2E 用 18080） | Agent↔MCP / MCP↔后端 |
| `SERVICEFLOW_MCP_HOST` / `SERVICEFLOW_MCP_PORT` | `127.0.0.1` / `8765` | FastMCP 监听（Compose 内为 `mcp:8765`） |
| `SERVICEFLOW_AGENT_MAX_TOOL_ROUNDS` / `SERVICEFLOW_AGENT_HISTORY_LIMIT` | `8` / `30` | Agent 循环与历史 |
| `SERVICEFLOW_TRUSTSTORE` | 本机 JDK8 cacerts（探测存在时） | 本机 JDK25 缺 cacerts 的 HTTPS 绕行 |

本地脚本（`start-local-stack.ps1`、`run-m2-e2e.ps1`、`run-m3-e2e.ps1`、`probe-m1.ps1`）每次运行生成随机的数据库密码、JWT secret 与内部 Token。Docker Compose 使用同目录 `.env`（可由 `.env.example` 复制）中的值；缺少必填变量时 Compose 报错，后端缺 JWT secret 或内部 Token 时拒绝启动。

## 构建、测试与 Docker

```powershell
# 后端测试
$mvn = '.\ai-project\.tools\apache-maven-3.10.2\bin\mvn.cmd'
$repo = (Resolve-Path '.\ai-project').Path + '\.m2repo'
$trust = 'D:\java\OpenJDK8U-jdk_x64_windows_hotspot_8u492b09\jdk8u492-b09\jre\lib\security\cacerts'
$env:MAVEN_OPTS = "-Djavax.net.ssl.trustStore=$trust -Djavax.net.ssl.trustStorePassword=changeit"
& $mvn -f '.\ai-project\backend\pom.xml' "-Dmaven.repo.local=$repo" test
& $mvn -f '.\ai-project\backend\pom.xml' "-Dmaven.repo.local=$repo" -DskipTests package

# 前端
cd ai-project\frontend
npm.cmd test
npm.cmd run build
```

一般开发机可用 `backend\mvnw.cmd`；Docker Compose 启动方式见上。

## CI

- GitHub Actions：[.github/workflows/ci.yml](.github/workflows/ci.yml) 在 push 到 `main` 与 pull request 时运行，包含 `backend-tests`（Maven/JUnit 单元测试）与 `frontend-tests`（`npm ci`、`npm test`、`npm run build`）两个 job。
- CI 只跑不依赖 DeepSeek Key 的单元/构建检查；需要真实 Key 的 M3 E2E 与 dev evaluation 不在 CI 中，避免泄露密钥和不稳定费用。

## 当前限制（诚实边界）

- 认证：演示账号 + JWT（无刷新 token/撤销列表/密码找回/SSO/多租户）；JWT secret 必须显式配置，且没有默认值。
- MCP 适配层没有每用户认证；`X-Actor-User-Id` 依赖受信任 Java host。Compose 已不再把 8765 发布到宿主机，本地脚本只监听 `127.0.0.1`；生产化仍需要每用户 MCP token 或签名上下文。
- SOP 检索是 **BM25 风格词法检索**（中文 bigram + ASCII 词），不是 dense embedding/向量数据库；语料是 7 篇合成 SOP，不代表真实公司政策。
- 业务数据/时段/技术员/SOP 均为合成；仅改约真正执行，取消/退款仍需人工跟进；无真实支付系统。
- 相似工单是词法相似度（无 ML/向量）；自动分派仅对 AFTER_SALES/INQUIRY 且仅按在办数量选坐席，不是完整 WFM 路由。
- 没做负载/并发压测与故障注入；Redis 限流为单机固定窗口，Redis 不可用时退化本地窗口；JWT 不含刷新/黑名单。
- 真实模型评测 10 条手工用例（temperature 0.1），换模型/prompt/工具需重跑；不是大规模 benchmark。
- 没有实时通知、历史消息搜索、移动端专门适配、SSE 工具参数实时展示（SSE 展示工具名与阶段，最终答复为 done 事件一次性返回，不是逐 token 流式）。

## 文档

- [M1 探针](docs/02-M1-技术探针报告.md) · [M2 工单底座](docs/03-M2-工单底座与工具报告.md) · [M3 最小 Agent](docs/04-M3-最小Agent报告.md) · [M3 评测](docs/05-M3评测报告.md) · [前端联调报告](docs/07-前端联调报告.md) · [增强版交付报告](docs/08-增强版交付报告.md) · [视觉收口报告](docs/09-视觉收口报告.md) · [安全加固报告](docs/10-安全加固报告.md) · [过期时段修复](docs/11-过期时段修复.md)
- 业务域、演示账号密码、评测夹具均为合成，不包含任何真实客户数据；`logs/`、`.localmysql/`、`.venv/` 等不纳入公开仓库。
