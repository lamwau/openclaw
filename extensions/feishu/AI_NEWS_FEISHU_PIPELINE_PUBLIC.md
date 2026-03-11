# OpenClaw + 飞书 AI 资讯自动推送（对外分享版）

## 1. 目标

实现一条可复用自动化链路：

1. 定时抓取 AI 资讯源（RSS + 文章详情）
2. 使用 OpenClaw 模型生成摘要
3. 自动推送到飞书机器人会话

---

## 2. 前置条件

- 已安装并可运行 OpenClaw（建议使用 `--dev` profile）
- 有可用模型配置（如 `minimax-cn`）
- 有飞书企业自建应用权限
- 本地可长期运行 gateway 进程（用于接收事件与执行任务）

---

## 3. 飞书开放平台配置

1. 创建企业自建应用
2. 开启“机器人”能力
3. 配置权限（消息收发相关）
4. 事件订阅选择“使用长连接接收事件”
5. 添加事件：`im.message.receive_v1`
6. 发布应用
7. 记录 `App ID` 和 `App Secret`

---

## 4. OpenClaw 侧配置

在项目根目录执行：

```bash
cd ~/projects/openclaw
pnpm openclaw --dev plugins enable feishu
pnpm openclaw --dev channels add --channel feishu
```

按提示填写：

- `App ID`
- `App Secret`

---

## 5. 启动 gateway

推荐（禁用代理变量，避免链路波动）：

```bash
env -u http_proxy -u https_proxy -u all_proxy -u HTTP_PROXY -u HTTPS_PROXY -u ALL_PROXY \
  pnpm openclaw --dev gateway run --force
```

说明：该进程需持续运行，定时任务才会按时执行。

---

## 6. 飞书配对（首次）

1. 在飞书里给机器人发一条消息
2. 在终端查看并审批配对：

```bash
pnpm openclaw --dev pairing list feishu
pnpm openclaw --dev pairing approve feishu <PAIRING_CODE>
```

3. 检查通道状态：

```bash
pnpm openclaw --dev channels status --probe
```

---

## 7. 创建 AI 资讯定时任务（模板）

```bash
cd ~/projects/openclaw

TARGET="user:ou_xxx"  # 改成你的飞书目标

MESSAGE=$(cat <<'PROMPT'
你是一个基于 RSS 的 AI 资讯简报助手。

必须遵守：
1. 先抓取下面给出的 RSS/Atom feed，禁止从频道首页开始。
2. 只把 feed 中发布时间在最近 72 小时内的条目作为候选。
3. 对每个 feed 最多选择 3 条候选，再访问文章详情页提取正文。
4. 文章详情抓取失败则写入“抓取失败的来源”。
5. 每条更新必须有：标题、发布时间、文章链接、基于正文的摘要。
6. 链接必须是文章详情页链接。
7. 若有效条目少于 2 条，明确写“今日有效抓取不足”。
8. 去重，最多输出 6 条。
9. 输出中文、正式、简洁 Markdown。
10. 所有时间统一输出为 `YYYY-MM-DD HH:mm:ss Asia/Shanghai`。

输出格式：
# AI 资讯简报

## 今日重点
- 最多 3 条

## 更新列表
### 1. 标题
- 来源：
- 发布时间：
- 摘要：
- 链接：

## 抓取失败的来源
- 来源名：失败原因

生成时间：YYYY-MM-DD HH:mm:ss Asia/Shanghai

RSS/Atom feed：
- https://techcrunch.com/category/artificial-intelligence/feed/
- https://www.theverge.com/rss/ai-artificial-intelligence/index.xml
- https://venturebeat.com/category/ai/feed/
- https://www.marktechpost.com/feed/
PROMPT
)

pnpm openclaw --dev cron add \
  --name "AI News Digest RSS" \
  --cron "0 9,18 * * *" \
  --tz "Asia/Shanghai" \
  --session isolated \
  --agent dev \
  --message "$MESSAGE" \
  --timeout-seconds 300 \
  --announce \
  --channel feishu \
  --to "$TARGET"
```

---

## 8. 验证与联调

1. 查看任务列表：

```bash
pnpm openclaw --dev cron list
```

2. 手动触发一次：

```bash
pnpm openclaw --dev cron run <JOB_ID> --timeout 300000
```

3. 查看运行记录：

```bash
pnpm openclaw --dev cron runs --id <JOB_ID>
```

4. 观察实时日志：

```bash
pnpm openclaw --dev logs --follow
```

---

## 9. 运维建议

1. gateway 进程建议常驻（systemd/tmux/nohup 任一）
2. RSS 源建议先少量稳定源，再逐步扩展
3. 保持 prompt 约束明确，避免口语化/补充版输出
4. 定期手动 `cron run` 抽检推送质量

---

## 10. 最终链路

`RSS -> OpenClaw 抓取 -> 模型摘要 -> cron 调度 -> Feishu 推送`

该流程可复制到其他机器人或其他资讯主题（只需替换 feed 列表与摘要提示词）。
