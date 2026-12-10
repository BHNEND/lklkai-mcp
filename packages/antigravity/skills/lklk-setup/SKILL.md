---
name: lklk-setup
description: Help the user connect and check their LKLK MCP account after installing this plugin.
---

Explain that the plugin connects to the LKLK account the user authorizes. When authentication is required, trigger LKLK OAuth sign-in via the bundled `mcp-bridge.mjs` (calling any LKLK tool or running `node <plugin-dir>/mcp-bridge.mjs --login`), which opens the LKLK authorization page in the browser. Do not collect passwords, API keys or tokens in chat or package files.

After authorization, use the advertised get_account tool to verify access. Report the account and point balance returned by that tool and offer to list available models. Do not generate media, upload files, or spend points as an installation test. A package import alone does not demonstrate a working connection. If the endpoint is local and the current host cannot reach it, state the limitation and ask for a working endpoint; do not rewrite it yourself.
