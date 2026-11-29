# LKLK MCP for Codex

通过 Codex 连接 LKLK 账户，查询模型和积分，按报价确认后生成图片、视频和音频。

## 一句话安装

把下面这段话发给 Codex：

> 帮我安装 LKLK MCP 插件并连接我的 LKLK 账户。请运行 `codex plugin marketplace add BHNEND/lklkai-mcp` 和 `codex plugin add lklk-mcp@lklk`。如需登录，发起 LKLK 授权并等我确认。授权完成后调用 `get_account` 验证连接。

也可以在终端安装：

```sh
codex plugin marketplace add BHNEND/lklkai-mcp
codex plugin add lklk-mcp@lklk
```

在 Codex 中连接 LKLK，并在浏览器中登录和批准授权。插件连接到 `https://app.lklk.ai/api/mcp`。授权后，可以请 Codex 查询当前账户和可用模型，验证连接是否成功。

[管理 LKLK 连接](https://app.lklk.ai/mcp/connections)
