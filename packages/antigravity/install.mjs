#!/usr/bin/env node
import { cp, mkdir, writeFile, chmod } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const sourceDir = path.dirname(fileURLToPath(import.meta.url));
const argValue = (name) => process.argv.find((arg) => arg.startsWith(`--${name}=`))?.slice(name.length + 3);
const endpoint = argValue('url') || 'https://app.lklk.ai/api/mcp';
const targetDir = argValue('target') || path.join(os.homedir(), '.gemini', 'config', 'plugins', 'lklk-mcp');
const shouldLogin = process.argv.includes('--login');

const parsedUrl = new URL(endpoint);
const isLocal = ['localhost', '127.0.0.1', '[::1]'].includes(parsedUrl.hostname);
if (parsedUrl.username || parsedUrl.password || parsedUrl.search || parsedUrl.hash || parsedUrl.pathname !== '/api/mcp'
  || (parsedUrl.protocol !== 'https:' && !(isLocal && parsedUrl.protocol === 'http:'))) {
  throw new Error(`Invalid LKLK MCP endpoint: ${endpoint}`);
}

await mkdir(targetDir, { recursive: true });
for (const entry of ['plugin.json', 'README.md', 'mcp-bridge.mjs', 'assets', 'skills']) {
  await cp(path.join(sourceDir, entry), path.join(targetDir, entry), { recursive: true, force: true });
}

const bridgePath = path.join(targetDir, 'mcp-bridge.mjs');
if (process.platform !== 'win32') {
  await chmod(bridgePath, 0o755);
  await chmod(path.join(targetDir, 'skills/lklk-creative-workflow/scripts/download.sh'), 0o755);
}

const serverConfig = {
  command: process.execPath,
  args: [bridgePath],
};
if (parsedUrl.href !== 'https://app.lklk.ai/api/mcp') {
  serverConfig.env = { LKLK_MCP_URL: parsedUrl.href };
}

await writeFile(
  path.join(targetDir, 'mcp_config.json'),
  JSON.stringify({ mcpServers: { lklk: serverConfig } }, null, 2) + '\n',
);

console.log(JSON.stringify({
  installed: true,
  pluginDir: targetDir,
  endpoint: parsedUrl.href,
  bridgePath,
}, null, 2));

if (shouldLogin) {
  execFileSync(process.execPath, [bridgePath, '--login'], {
    stdio: 'inherit',
    env: { ...process.env, LKLK_MCP_URL: parsedUrl.href },
  });
}
