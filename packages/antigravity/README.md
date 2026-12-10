# LKLK MCP Plugin for Antigravity

Connect your LKLK account (`https://app.lklk.ai/api/mcp`) to Antigravity through OAuth 2.1 + PKCE to query models and point balances, upload local references, and generate images, video, and audio after confirming quotes in chat.

## Install

```sh
node install.mjs
```

Optional flags:

- `--url=https://app.lklk.ai/api/mcp` — override the LKLK MCP endpoint
- `--login` — open the browser immediately after install to authorize your LKLK account

Manage or revoke connections at https://app.lklk.ai/mcp/connections.
