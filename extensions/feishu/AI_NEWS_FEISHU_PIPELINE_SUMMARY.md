# OpenClaw AI 资讯抓取并推送飞书 链路总结

## 1. 目标

建立并稳定运行以下链路：

1. 定时抓取 AI 资讯源（RSS + 文章详情页）
2. 由 OpenClaw Agent 摘要整理
3. 自动推送到飞书机器人会话（Windows 飞书客户端可见）

---

## 2. 环境与前置条件

- 系统与终端：WSL
- 项目目录：`~/projects/openclaw`
- Profile：`--dev`
- 飞书应用类型：企业自建应用 + 机器人 + 长连接事件订阅
- 运行约束：不要使用会跳过 channels 的脚本（如旧的 `pnpm gateway:dev`）

---

## 3. 实际构建步骤（按落地顺序）

### 3.1 飞书开放平台配置

1. 创建企业自建应用（应用名：AI资讯摘要助手）
2. 开启机器人能力
3. 配置权限（消息收发相关权限）
4. 事件订阅选择“使用长连接接收事件”
5. 添加事件：`im.message.receive_v1`
6. 发布应用

### 3.2 OpenClaw 侧启用与配置

1. 启用 Feishu 插件

```bash
pnpm openclaw --dev plugins enable feishu
```

2. 添加 Feishu 通道

```bash
pnpm openclaw --dev channels add --channel feishu
```

3. 启动 gateway（禁用代理变量，避免上游超时）

```bash
env -u http_proxy -u https_proxy -u all_proxy -u HTTP_PROXY -u HTTPS_PROXY -u ALL_PROXY \
  pnpm openclaw --dev gateway run --force
```

### 3.3 配对与连通性验证

1. 飞书给机器人发消息触发配对
2. 审批配对码（注意是配对码，不是 open_id）

```bash
pnpm openclaw --dev pairing list feishu
pnpm openclaw --dev pairing approve feishu <PAIRING_CODE>
```

3. 检查状态

```bash
pnpm openclaw --dev channels status --probe
pnpm openclaw --dev logs --follow
```

### 3.4 建立资讯定时任务（Cron）

1. 创建 cron job，设置：
   - 调度：`0 9,18 * * *`
   - 时区：`Asia/Shanghai`
   - 目标：`feishu + user:ou_xxx`
2. 先手动触发再观察

```bash
pnpm openclaw --dev cron run <JOB_ID> --timeout 300000
pnpm openclaw --dev cron runs --id <JOB_ID>
```

---

## 4. 关键问题与修复记录

### 问题 A：LLM request timed out

- 现象：`LLM request timed out`
- 根因：代理链路导致上游请求超时（非 OpenClaw 10 分钟本地超时）
- 修复：启动 gateway 时去掉代理变量

### 问题 B：飞书长连接保存失败

- 现象：飞书后台提示未检测到应用连接
- 根因：Feishu 通道在 OpenClaw 侧未正确配置或 gateway 未正确启动 channels
- 修复：确保 `--dev` 配置一致、显式填入 App ID/App Secret、使用 `pnpm openclaw --dev gateway run --force`

### 问题 C：配对审批失败

- 现象：`No pending pairing request found`
- 根因：审批命令传了 `open_id`，而不是 pairing code
- 修复：使用飞书消息里显示的配对码审批

### 问题 D：飞书出现重复消息

- 现象：同一条摘要在飞书里重复出现
- 根因：Feishu 发送链路未使用消息级去重键（uuid），重试时被视为新消息
- 修复：为 Feishu 出站发送接入稳定 uuid（见第 5 节）

### 问题 E：`cron runs` 显示 delivered，但飞书看不到新消息

- 现象：OpenClaw 记录已投递，但客户端没有新增
- 根因：显式目标文本消息此前走 announce 路径，存在“执行成功但用户侧未稳定落地”的情况
- 修复：cron 显式目标改走 direct delivery（见第 5 节）

### 问题 F：时间显示差 8 小时

- 现象：摘要里显示 UTC，与本地相差 8 小时
- 根因：提示词要求输出 UTC
- 修复：提示词改为强制 `Asia/Shanghai` 输出，并禁止 UTC/EST/CST 与括号换算

### 问题 G：`Unite.ai: RSS feed已禁用`

- 含义：站点自身关闭 RSS，并非本地网络问题
- 实测返回正文：`RSS feeds are disabled on this site.`
- 处理：从当前 cron 源中移除 `unite.ai`

### 问题 H：`ERR_PNPM_NO_IMPORTER_MANIFEST_FOUND`

- 根因：在 `~/.openclaw/cron/runs` 这类非项目目录执行 `pnpm`
- 修复：切回项目根目录 `~/projects/openclaw` 或使用 `pnpm --dir`

---

## 5. 本次代码改动清单（已落地）

### 5.1 Feishu 出站去重（解决重复推送）

- `extensions/feishu/src/message-uuid.ts`
  - 新增：Feishu 消息 uuid 生成逻辑
- `extensions/feishu/src/send.ts`
  - 文本/卡片发送接入 uuid
- `extensions/feishu/src/media.ts`
  - 图片/文件发送接入 uuid
- `extensions/feishu/src/streaming-card.ts`
  - Streaming card 初始发送接入 uuid
- `extensions/feishu/src/send.test.ts`
  - 新增对应测试

### 5.2 Cron 显式目标直发（提升可见性与可靠性）

- `src/cron/isolated-agent/delivery-dispatch.ts`
  - 调整：`resolvedDelivery.mode === "explicit"` 时使用 `deliverViaDirect`
- `src/cron/isolated-agent.direct-delivery-forum-topics.test.ts`
  - 测试更新：显式非线程文本目标走 direct delivery
- `src/cron/isolated-agent.skips-delivery-without-whatsapp-recipient-besteffortdeliver-true.test.ts`
  - 测试更新：显式目标走 direct；隐式 last 目标仍覆盖 announce 分支

---

## 6. 当前任务状态（最终）

- Job ID：`3e61bca5-38a7-4bcf-b20c-146d7414931e`
- 名称：`AI News Digest RSS`
- 调度：`0 9,18 * * *`
- 时区：`Asia/Shanghai`
- 推送目标：`feishu -> user:ou_1553773c1ab1b89d025bda855bd159e9`
- 内容约束：
  1. 只输出一份完整简报
  2. 禁止“补充版/今日最后一条/闲聊收尾”
  3. 时间只允许 `Asia/Shanghai`
  4. 当前 RSS 源：
     - `https://techcrunch.com/category/artificial-intelligence/feed/`
     - `https://www.theverge.com/rss/ai-artificial-intelligence/index.xml`
     - `https://venturebeat.com/category/ai/feed/`
     - `https://www.marktechpost.com/feed/`

---

## 7. 常用运维命令

### 启动 gateway（推荐）

```bash
cd ~/projects/openclaw
env -u http_proxy -u https_proxy -u all_proxy -u HTTP_PROXY -u HTTPS_PROXY -u ALL_PROXY \
  pnpm openclaw --dev gateway run --force
```

### 手动触发并查看运行记录

```bash
cd ~/projects/openclaw
JOB_ID="3e61bca5-38a7-4bcf-b20c-146d7414931e"
pnpm openclaw --dev cron run "$JOB_ID" --timeout 300000
pnpm openclaw --dev cron runs --id "$JOB_ID"
```

### 直接查看本地 cron 数据

```bash
sed -n '1,260p' ~/.openclaw/cron/jobs.json
tail -n 1 ~/.openclaw/cron/runs/3e61bca5-38a7-4bcf-b20c-146d7414931e.jsonl
```

---

## 8. 最终结论

链路已成功建立并稳定运行：

`RSS抓取 -> Agent摘要 -> Cron调度 -> Feishu投递 -> Windows飞书客户端可见`

并且已完成关键稳定性修复：

1. 代理超时规避
2. Feishu 消息去重
3. Cron 显式目标直发
4. 输出时区统一为 `Asia/Shanghai`
