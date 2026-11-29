# LKLK MCP

通过支持远程 MCP 和 OAuth 的智能体连接 LKLK 账户，查询模型和积分，按报价确认后生成图片、视频和音频。

## 一句话连接 LKLK

把下面这段话发给你的智能体：

> 帮我连接 LKLK。请用当前客户端支持的远程 MCP 配置添加 `lklk`，服务地址是 `https://app.lklk.ai/api/mcp`，传输方式是 Streamable HTTP，授权方式是 OAuth。已有这个连接就复用。需要我在浏览器授权时，请告诉我。授权后调用 LKLK 的 `get_account` 验证连接。如果需要我手动配置，请给出当前客户端的操作步骤。

登录 LKLK 并在浏览器同意授权。连接成功后可以先查可用模型或积分，再提交创作请求。生成前请核对模型、参数、积分和扣款来源。

## 创作 Skills 与插件

MCP 服务提供模型查询、报价、任务提交和结果查询。创作 Skill 帮助智能体按顺序选模型、核对报价、等待确认并查看结果。

如果想在 Codex 中同时安装连接配置和创作 Skill，可以运行：

```sh
codex plugin marketplace add BHNEND/lklkai-mcp
codex plugin add lklk-mcp@lklk
```

[管理 LKLK 连接](https://app.lklk.ai/mcp/connections)
