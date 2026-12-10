# LKLK MCP for WorkBuddy

Uses a local zero-dependency `stdio` OAuth 2.1 + PKCE bridge so WorkBuddy can connect to `https://app.lklk.ai/api/mcp` without requiring the WorkBuddy Connector Marketplace.

## Install

```sh
node packages/workbuddy/install.mjs --login
```

This command:
1. Installs `mcp-bridge.mjs` to `~/.workbuddy/lklk-mcp/`.
2. Merges the `lklk` stdio server into `~/.workbuddy/mcp.json` (preserving existing servers).
3. Installs `lklk-creative-workflow` to `~/.workbuddy/skills/`.
4. Opens the LKLK OAuth page in your browser to authorize your account.

After installation, open WorkBuddy's Connector / MCP list and enable/trust `lklk`, then verify with `get_account`.
