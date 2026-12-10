#!/usr/bin/env node
import { cp, mkdir, readFile, writeFile, chmod } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const sourceDir = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(sourceDir, '..', '..');
const argValue = (name) => process.argv.find((arg) => arg.startsWith(`--${name}=`))?.slice(name.length + 3);
const endpoint = argValue('url') || 'https://app.lklk.ai/api/mcp';
const wbRootDir = argValue('workbuddy-dir') || path.join(os.homedir(), '.workbuddy');
const shouldLogin = process.argv.includes('--login');
const forceLogin = process.argv.includes('--force');

const parsedUrl = new URL(endpoint);
const isLocal = ['localhost', '127.0.0.1', '[::1]'].includes(parsedUrl.hostname);
if (parsedUrl.username || parsedUrl.password || parsedUrl.search || parsedUrl.hash || parsedUrl.pathname !== '/api/mcp'
  || (parsedUrl.protocol !== 'https:' && !(isLocal && parsedUrl.protocol === 'http:'))) {
  throw new Error(`Invalid LKLK MCP endpoint: ${endpoint}`);
}

const bridgeDir = path.join(wbRootDir, 'lklk-mcp');
const bridgePath = path.join(bridgeDir, 'mcp-bridge.mjs');
const skillTargetDir = path.join(wbRootDir, 'skills', 'lklk-creative-workflow');
const mcpConfigPath = path.join(wbRootDir, 'mcp.json');

await mkdir(bridgeDir, { recursive: true });
await copyFileOrCp(path.join(sourceDir, 'mcp-bridge.mjs'), bridgePath);
await cp(path.join(repoRoot, 'skills', 'lklk-creative-workflow'), skillTargetDir, { recursive: true, force: true });

if (process.platform !== 'win32') {
  await chmod(bridgePath, 0o755);
  await chmod(path.join(skillTargetDir, 'scripts', 'download.sh'), 0o755);
}

let existing = {};
try {
  const raw = await readFile(mcpConfigPath, 'utf8');
  const parsed = JSON.parse(raw);
  if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
    existing = parsed;
  }
} catch {
  existing = {};
}

const existingServers = existing.mcpServers && typeof existing.mcpServers === 'object' && !Array.isArray(existing.mcpServers)
  ? existing.mcpServers
  : {};

const serverEntry = {
  command: process.execPath,
  args: [bridgePath],
};
const serverEnv = {};
if (parsedUrl.href !== 'https://app.lklk.ai/api/mcp') {
  serverEnv.LKLK_MCP_URL = parsedUrl.href;
}
if (argValue('workbuddy-dir')) {
  serverEnv.LKLK_WB_DATA_DIR = bridgeDir;
}
if (Object.keys(serverEnv).length > 0) {
  serverEntry.env = serverEnv;
}

const updatedConfig = {
  ...existing,
  mcpServers: {
    ...existingServers,
    lklk: serverEntry,
  },
};

await writeFile(mcpConfigPath, JSON.stringify(updatedConfig, null, 2) + '\n');

console.log(JSON.stringify({
  installed: true,
  mcpConfigPath,
  bridgePath,
  skillDir: skillTargetDir,
  endpoint: parsedUrl.href,
}, null, 2));

if (shouldLogin) {
  const loginArgs = [bridgePath, '--login'];
  if (forceLogin) loginArgs.push('--force');
  execFileSync(process.execPath, loginArgs, {
    stdio: 'inherit',
    env: {
      ...process.env,
      LKLK_MCP_URL: parsedUrl.href,
      LKLK_WB_DATA_DIR: bridgeDir,
    },
  });
}

async function copyFileOrCp(from, to) {
  await cp(from, to, { force: true });
}
