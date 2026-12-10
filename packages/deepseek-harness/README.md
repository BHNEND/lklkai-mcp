# LKLK MCP for DeepSeek Harness 0.3.4

Server: https://app.lklk.ai/api/mcp

Install: open the DeepSeek Harness plugins page and add this package (the .tgz file, or the unpacked folder by absolute path), or run:

    dsh plugin add <absolute path to the unpacked folder or .tgz>

Restart DeepSeek Harness if it asks. Then say "连接 LKLK" (connect LKLK) in a chat: the assistant calls lklk_connect, which opens the LKLK authorization page in your browser. After you approve, the LKLK tools (lklk_*) use your account. Say "断开 LKLK" to disconnect.

The access grant is stored in the DeepSeek Harness credential store, not in this package. No API key, password or client secret is included. Manage or revoke connections at https://app.lklk.ai/mcp/connections.
