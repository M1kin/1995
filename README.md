# Zport Lite

一个**普通的 LLM 网页工具**：纯前端、零依赖、单文件，自己填 API 就能聊。从 Zport AI Agent 精简而来，砍掉了 Agent 循环、工具调用、链路可视化、资料库、备份等复杂功能，**但保留原版视觉风格**：二次元开屏主视觉、等比舞台与樱花粒子、青紫渐变配色、发光边框、Canvas 氛围网格。

**PC 与安卓通用**——同一个网页，电脑浏览器直接开，手机浏览器「添加到主屏」即可像 App 一样使用（带 PWA manifest 与图标）。

在线使用：<https://m1kin.github.io/1995/>

## 特性

- 兼容 OpenAI Chat Completions 格式：OpenAI、DeepSeek、Moonshot 月之暗面、智谱 GLM、Ollama 本地、自建代理均可
- 内置供应商预设，`GET /models` 一键拉取并点选模型
- SSE 流式输出 / 非流式，随时停止生成
- 多会话管理、上下文携带（最近 20 条）、Markdown 与代码块渲染、一键复制回答
- 深色 / 浅色跟随系统，可手动切换
- 响应式布局：PC 左侧会话栏，移动端抽屉 + 固定输入栏 + 安全区适配
- 设置、API Key、对话记录只存本机 `localStorage`

## 使用

1. 打开网页，点右上角 ⚙
2. 选供应商预设（或自定义），填接口地址、请求路径、API Key、模型名
3. 保存，回到聊天页发消息

也可用 `python3 -m http.server 8080` 本地起静态服务后打开 `index.html`。

### 添加到主屏（安卓 / iOS）

浏览器菜单 →「添加到主屏 / 安装应用」。`manifest.webmanifest` 会让页面以独立窗口打开。

## 隐私与限制

- 请求由**你的浏览器直连你填的接口**，不经过本站服务器；API Key 与对话明文存本机 localStorage，不上传。
- 第三方接口需允许浏览器跨域（CORS）才能直连；Ollama 等本地 `http://` 地址在 HTTPS 页面下可能被浏览器混合内容策略拦截。
- 面板里的「清空全部本机数据」可一键抹掉设置与会话。
- 本项目不提供、不托管、不审核任何模型服务，使用第三方 API 的费用与条款由该服务商决定。

## 文件

| 文件 | 说明 |
| --- | --- |
| `index.html` | 工具本体（HTML + CSS + JS 单文件） |
| `manifest.webmanifest` | PWA 配置 |
| `icon.svg` | 应用图标 |
| `assets/zport-logo.png` | 原版二次元 Logo |
| `assets/zport-splash.png` | 原版 9:16 开屏主视觉 |
| `store.html` | GitHub 镜像商店（查 Release、自动测速加速下载） |

## 开源

代码托管于 <https://github.com/M1kin/1995>，采用 **MIT** 协议，欢迎 Star、Issue 与 PR。

> 本项目是公开网页工具，请勿把任何密钥、令牌或私有资料提交到仓库。
