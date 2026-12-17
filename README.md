# Zport Lite

一个**普通的 LLM 网页工具**：纯前端、零依赖、单文件，自己填 API 就能聊。从 Zport AI Agent 精简而来，砍掉了 Agent 循环、工具调用、链路可视化、资料库、备份等复杂功能，**但保留原版视觉风格**：二次元开屏主视觉、等比舞台与樱花粒子、青紫渐变配色、发光边框、Canvas 氛围网格。

**PC 与安卓通用**——同一个网页，电脑浏览器直接开，手机浏览器「添加到主屏」即可像 App 一样使用（带 PWA manifest 与图标）。

在线使用：<https://m1kin.github.io/1995/>

## 怎么用：浏览器 + GitHub 网页，不需要任何服务器

官方 LLM API（OpenAI / DeepSeek / 月之暗面 / 智谱）**故意不给浏览器发 CORS 头**，带 `Content-Type: application/json` 和 `Authorization` 的请求会先触发 OPTIONS 预检并被拦下。表现是「获取模型」失败、消息发不出去、curl 正常但浏览器不行。这是纯前端工具的固有边界，不是页面故障，也不是 Key 填错。[citation:7][citation:10]

而 `api.github.com` 自带 `Access-Control-Allow-Origin: *`，允许 GET/PUT/DELETE。所以**把 GitHub 仓库当异步后端**就能绕开这个问题，全程只在浏览器和 GitHub 网页上操作：

```
浏览器 → PUT api.github.com/repos/.../contents/requests/<id>.json
       → push 触发 GitHub Actions
       → Actions 用 Secret 里的 Key 调官方 API
       → 写 responses/<id>.json
浏览器 ← 轮询读 responses/<id>.json（用完即删）
```

### 在 GitHub 网页上做两件事

**① 加 Secret**：仓库 → Settings → Secrets and variables → Actions → New repository secret

| Name | Value |
| --- | --- |
| `LLM_KEY` | 必填，你的模型 API Key |
| `LLM_BASE` | 可选，默认 `https://api.openai.com/v1`；DeepSeek 用 `https://api.deepseek.com/v1`，月之暗面 `https://api.moonshot.cn/v1`，智谱 `https://open.bigmodel.cn/api/paas/v4` |
| `LLM_MODEL` | 可选，默认模型名 |
| `LLM_PATH` | 可选，默认 `/chat/completions` |

**② 新建 workflow**：仓库 → Add file → Create new file，文件名填
`.github/workflows/llm-bridge.yml`，内容复制仓库里的 [`llm-bridge.workflow.yml`](./llm-bridge.workflow.yml)（或下方），提交即可。

```yaml
name: LLM Bridge
on:
  push:
    paths: ['requests/**.json']
  workflow_dispatch:
permissions:
  contents: write
concurrency:
  group: llm-bridge
  cancel-in-progress: false
jobs:
  bridge:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: '22'
      - name: 处理请求
        env:
          LLM_BASE: ${{ secrets.LLM_BASE }}
          LLM_KEY: ${{ secrets.LLM_KEY }}
          LLM_MODEL: ${{ secrets.LLM_MODEL }}
          LLM_PATH: ${{ secrets.LLM_PATH }}
        run: node scripts/bridge.js
      - name: 写回结果
        run: |
          git config user.name "llm-bridge[bot]"
          git config user.email "llm-bridge[bot]@users.noreply.github.com"
          git add -A requests responses
          if git diff --staged --quiet; then echo "无需提交"; else
            git commit -m "bridge: 写回 LLM 响应"
            git push
          fi
```

处理脚本 `scripts/bridge.js` 已在仓库中，无需额外依赖。

### 回到浏览器

打开 <https://m1kin.github.io/1995/> → ⚙ 设置：
- 运行方式选 **GitHub 桥接（不用部署，推荐）**
- 填 **GitHub 访问令牌**：建议新建一个**细粒度 PAT**，只授权 `M1kin/1995` 的 **Contents 读写**
- 仓库填 `M1kin/1995`，模型名手动填（如 `gpt-4o-mini` / `deepseek-chat`）
- 保存 → 发消息。首次回复约 **10–60 秒**（等 Actions 排队），设置里有「测试连接」可检查令牌、workflow、模型名三项

模型 API Key 只放在 GitHub Secrets，不进浏览器；对话和设置只存本机 `localStorage`。

### 另一种：直连模式

设置里把运行方式切到「直连接口」即可用原来的方式：填一个允许 CORS 的地址（自建反代 / 支持跨域的中转），支持 SSE 流式输出与「获取模型」。仓库里的 `proxy-worker.js` 是 Cloudflare Workers 版代理，只在不方便用 GitHub 桥接时作为备选。

## 特性

- 兼容 OpenAI Chat Completions 格式
- GitHub 桥接 / 直连两种运行方式，直连支持 SSE 流式与随时停止
- 多会话管理、上下文携带（最近 20 条）、Markdown 与代码块渲染、一键复制回答
- 深色 / 浅色跟随系统，可手动切换
- 响应式布局：PC 左侧会话栏，移动端抽屉 + 固定输入栏 + 安全区适配
- PWA manifest 与图标，手机「添加到主屏」独立窗口打开

## 隐私与限制

- 桥接模式的模型 Key 在 GitHub Secrets；直连模式的 Key 与所有对话、设置只存本机 `localStorage`。
- 桥接模式为异步轮询，无法逐字流式输出，回复会一次性出现；Actions 有免费额度与排队延迟。
- 本项目不提供、不托管、不审核任何模型服务，使用第三方 API 的费用与条款由该服务商决定。
- 面板里「清空全部本机数据」可一键抹掉设置与会话。

## 文件

| 文件 | 说明 |
| --- | --- |
| `index.html` | 工具本体（HTML + CSS + JS 单文件） |
| `manifest.webmanifest` / `icon.svg` | PWA 配置与图标 |
| `assets/zport-logo.png` / `assets/zport-splash.png` | 原版二次元 Logo 与 9:16 开屏主视觉 |
| `scripts/bridge.js` | GitHub Actions 里跑的桥接处理脚本 |
| `llm-bridge.workflow.yml` | 可直接复制的 workflow 模板 |
| `proxy-worker.js` | 备选：Cloudflare Workers CORS 代理 |
| `store.html` | GitHub 镜像商店（查 Release、自动测速加速下载） |

## 开源

代码托管于 <https://github.com/M1kin/1995>，采用 **MIT** 协议，欢迎 Star、Issue 与 PR。

> 本项目是公开网页工具，请勿把任何密钥、令牌或私有资料提交到仓库。
