# LKLK MCP

通过一句话将 LKLK AI 创作与个人资产管理能力接入你的 AI 客户端（支持图片/视频/音频生成、个人资产库项目整理与回收站管理、余额与模型查询、本地参考素材上传、对话内报价确认与结果查询）。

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

## 支持的工具与能力

- **账号与模型**：`get_account`（余额与团队分配额度）、`list_models`、`get_model`
- **个人资产库与空间管理**（仅个人空间，**不开放**清空回收站、删除项目等永久删除操作）：
  - `get_asset_workspace`：查看项目列表、文件夹目录树、资产计数、配额/已用/剩余空间、画布占用明细、回收站汇总与自动清理策略
  - `list_project_assets` / `list_assets` / `get_asset`：按范围（全部/上传/生成/未归档/回收站/项目/文件夹）浏览和筛选资产，返回用于整理的 `identity` 与可直接传给生图的 `reference`（注意 `scope="project"` 仅查项目根目录，文件夹内请传 `scope="folder"` 与 `folderId`）
  - `create_asset_project` / `update_asset_project`、`create_asset_folder` / `update_asset_folder`：新建与调整项目及多级文件夹（归档进项目即受持久化保护，免于超容/过期淘汰）
  - `move_assets` / `unassign_assets` / `rename_asset`：批量归档到项目或文件夹、移出项目到未归档、重命名
  - `trash_assets` / `restore_assets`：批量移入 72 小时可恢复回收站（立即释放空间配额）或从回收站恢复
- **本地上传与生成**：`create_upload`、`complete_upload`、`prepare_generation`、`submit_generation`、`get_generation_task`、`get_generation_tasks`

## 仓库目录

- `.agents/plugins/marketplace.json` & `.claude-plugin/marketplace.json`：Codex / Claude Code 插件市场清单
- `plugins/lklk-mcp/`：Codex 与 Claude Code 共享插件包（远程 MCP 配置 + 创作 Skills）
- `packages/antigravity/`：Antigravity 插件、OAuth 桥接脚本与跨平台安装脚本
- `packages/workbuddy/`：WorkBuddy 本地 `stdio` OAuth 桥接与跨平台安装脚本
- `packages/deepseek-harness/`：DeepSeek Harness 零依赖插件目录与预打包 `.tgz`
- `skills/`：客户端无关的通用 LKLK 创作与连接 Skills
