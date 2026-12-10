# LKLK MCP

通过一句话将 LKLK AI 创作能力接入你的 AI 客户端（支持图片、视频、音频生成，查余额与模型、上传本地参考素材、对话内报价确认与结果查询）。

- 远程 MCP 地址：`https://app.lklk.ai/api/mcp`（Streamable HTTP · OAuth 2.1 + PKCE）
- 网页引导页：https://app.lklk.ai/mcp
- 管理或撤销授权：https://app.lklk.ai/mcp/connections

## 通用一句话连接

支持远程 MCP（Streamable HTTP + OAuth）的客户端（Claude Code、Codex、OpenClaw、OpenCode、WorkBuddy 等），直接把下面这段话发给你的智能体：

> 帮我连接 LKLK MCP。请用当前客户端支持的远程 MCP 方式添加 `lklk`，服务地址 `https://app.lklk.ai/api/mcp`，传输方式 Streamable HTTP，授权方式 OAuth，并参考 https://github.com/BHNEND/lklkai-mcp 里的创作 Skill。已有连接就复用；需要我在浏览器登录授权时告诉我；授权后调用 `get_account` 验证连接。如果无法自动配置，请给我当前客户端的操作步骤。

## 按客户端安装

### Codex

```sh
codex plugin marketplace add BHNEND/lklkai-mcp
codex plugin add lklk-mcp@lklk
```

### Claude Code

```sh
claude plugin marketplace add BHNEND/lklkai-mcp
claude plugin install lklk-mcp@lklk
```

然后运行 `/mcp` 为 `lklk` 完成 OAuth 登录授权。

### Antigravity

```sh
git clone --depth 1 https://github.com/BHNEND/lklkai-mcp.git /tmp/lklkai-mcp
node /tmp/lklkai-mcp/packages/antigravity/install.mjs --login
```

安装完成后插件位于 `~/.gemini/config/plugins/lklk-mcp`，包含 OAuth 桥接与创作 Skills，在下一轮对话中自动生效。

### DeepSeek Harness

```sh
git clone --depth 1 https://github.com/BHNEND/lklkai-mcp.git /tmp/lklkai-mcp
dsh plugin add /tmp/lklkai-mcp/packages/deepseek-harness/lklk-mcp-dsh.tgz
```

安装后在对话里发送「连接 LKLK」，按浏览器提示授权，并调用 `lklk_get_account` 验证。

### OpenClaw

```sh
openclaw mcp add lklk --url https://app.lklk.ai/api/mcp --transport streamable-http --auth oauth
openclaw mcp login lklk
```

### OpenCode

在 `~/.config/opencode/opencode.json` 添加远程 MCP `lklk`（`type: "remote"`, `url: "https://app.lklk.ai/api/mcp"`, `oauth: {}`），然后执行：

```sh
opencode mcp auth lklk
```

### WorkBuddy

```sh
git clone --depth 1 https://github.com/BHNEND/lklkai-mcp.git /tmp/lklkai-mcp
node /tmp/lklkai-mcp/packages/workbuddy/install.mjs --login
```

自动将本地 `stdio` OAuth 桥接合并写入 `~/.workbuddy/mcp.json`，安装创作 Skill 到 `~/.workbuddy/skills/lklk-creative-workflow`，并弹出浏览器完成 LKLK 授权。

## 仓库目录

- `.agents/plugins/marketplace.json` & `.claude-plugin/marketplace.json`：Codex / Claude Code 插件市场清单
- `plugins/lklk-mcp/`：Codex 与 Claude Code 共享插件包（远程 MCP 配置 + 创作 Skills）
- `packages/antigravity/`：Antigravity 插件、OAuth 桥接脚本与跨平台安装脚本
- `packages/workbuddy/`：WorkBuddy 本地 `stdio` OAuth 桥接与跨平台安装脚本
- `packages/deepseek-harness/`：DeepSeek Harness 零依赖插件目录与预打包 `.tgz`
- `skills/`：客户端无关的通用 LKLK 创作与连接 Skills
