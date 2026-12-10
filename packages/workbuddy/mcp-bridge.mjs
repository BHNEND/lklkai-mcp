#!/usr/bin/env node
import http from 'node:http';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import readline from 'node:readline';
import { execFile } from 'node:child_process';

function resolveEndpoint(raw) {
  const url = new URL(raw || 'https://app.lklk.ai/api/mcp');
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
  if (url.username || url.password || url.search || url.hash || url.pathname !== '/api/mcp'
    || (url.protocol !== 'https:' && !(local && url.protocol === 'http:'))) {
    throw new Error(`Invalid LKLK MCP endpoint: ${raw}`);
  }
  return url;
}

const ENDPOINT_URL = resolveEndpoint(process.env.LKLK_MCP_URL);
const MCP_ENDPOINT = ENDPOINT_URL.href;
const ORIGIN = ENDPOINT_URL.origin;
const SCOPES = [
  'account:read',
  'models:read',
  'assets:read',
  'assets:write',
  'generation:read',
  'generation:write',
  'generation:team',
].join(' ');

const DATA_DIR = process.env.LKLK_WB_DATA_DIR || path.join(os.homedir(), '.workbuddy', 'lklk-mcp');
const TOKEN_PATH = path.join(DATA_DIR, 'oauth-token.json');

function loadStoredAuth() {
  try {
    const parsed = JSON.parse(fs.readFileSync(TOKEN_PATH, 'utf8'));
    if (parsed?.resource && parsed.resource !== MCP_ENDPOINT) return null;
    return parsed;
  } catch {
    return null;
  }
}

function saveStoredAuth(data) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.writeFileSync(TOKEN_PATH, JSON.stringify({ ...data, resource: MCP_ENDPOINT }, null, 2), { mode: 0o600 });
}

function base64Url(buf) {
  return buf.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function openBrowser(url) {
  const cmd = process.platform === 'darwin' ? 'open' : process.platform === 'win32' ? 'cmd' : 'xdg-open';
  const args = process.platform === 'win32' ? ['/c', 'start', '', url] : [url];
  execFile(cmd, args, () => {});
}

async function discoverOAuthMetadata() {
  try {
    const res = await fetch(`${ORIGIN}/.well-known/oauth-authorization-server`, {
      headers: { Accept: 'application/json' },
    });
    if (res.ok) {
      const meta = await res.json();
      if (meta.registration_endpoint && meta.authorization_endpoint && meta.token_endpoint) {
        return {
          registerUrl: meta.registration_endpoint,
          authorizeUrl: meta.authorization_endpoint,
          tokenUrl: meta.token_endpoint,
        };
      }
    }
  } catch {
    // Fall back to standard LKLK OAuth paths on the same origin.
  }
  return {
    registerUrl: `${ORIGIN}/api/mcp/oauth/register`,
    authorizeUrl: `${ORIGIN}/api/mcp/oauth/authorize`,
    tokenUrl: `${ORIGIN}/api/mcp/oauth/token`,
  };
}

let activeAuthPromise = null;

async function refreshAccessToken(stored) {
  if (!stored?.refresh_token || !stored?.client_id) return null;
  const { tokenUrl } = await discoverOAuthMetadata();
  const body = new URLSearchParams({
    grant_type: 'refresh_token',
    client_id: stored.client_id,
    refresh_token: stored.refresh_token,
    resource: MCP_ENDPOINT,
  });
  const res = await fetch(tokenUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body,
  });
  if (!res.ok) return null;
  const token = await res.json();
  const updated = {
    ...stored,
    ...token,
    obtained_at: Date.now(),
  };
  saveStoredAuth(updated);
  return updated;
}

async function interactiveLogin() {
  const { registerUrl, authorizeUrl, tokenUrl } = await discoverOAuthMetadata();
  const codeVerifier = base64Url(crypto.randomBytes(32));
  const codeChallenge = base64Url(crypto.createHash('sha256').update(codeVerifier).digest());
  const state = base64Url(crypto.randomBytes(16));

  const server = http.createServer();
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const redirectUri = `http://127.0.0.1:${port}/callback`;

  try {
    const regRes = await fetch(registerUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        client_name: 'WorkBuddy',
        redirect_uris: [redirectUri],
        token_endpoint_auth_method: 'none',
        grant_types: ['authorization_code', 'refresh_token'],
        response_types: ['code'],
      }),
    });
    if (!regRes.ok) {
      throw new Error(`OAuth client registration failed: ${await regRes.text()}`);
    }
    const { client_id: clientId } = await regRes.json();

    const authUrl = new URL(authorizeUrl);
    authUrl.searchParams.set('client_id', clientId);
    authUrl.searchParams.set('response_type', 'code');
    authUrl.searchParams.set('redirect_uri', redirectUri);
    authUrl.searchParams.set('code_challenge', codeChallenge);
    authUrl.searchParams.set('code_challenge_method', 'S256');
    authUrl.searchParams.set('state', state);
    authUrl.searchParams.set('resource', MCP_ENDPOINT);
    authUrl.searchParams.set('scope', SCOPES);

    const codePromise = new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        reject(new Error('LKLK 浏览器授权超时（180秒），请重试'));
      }, 180_000);

      server.on('request', (req, res) => {
        const reqUrl = new URL(req.url, redirectUri);
        if (reqUrl.pathname !== '/callback') {
          res.writeHead(404).end();
          return;
        }
        clearTimeout(timer);
        const err = reqUrl.searchParams.get('error');
        const errDesc = reqUrl.searchParams.get('error_description');
        const code = reqUrl.searchParams.get('code');
        const retState = reqUrl.searchParams.get('state');
        if (err) {
          res.writeHead(400, { 'Content-Type': 'text/html; charset=utf-8' });
          res.end(`<!doctype html><html><body style="font-family:sans-serif;text-align:center;padding:48px;background:#0a0a0a;color:#f5f5f5"><h2>LKLK 授权未完成</h2><p>${errDesc || err}</p></body></html>`);
          reject(new Error(`OAuth error: ${errDesc || err}`));
          return;
        }
        if (!code || retState !== state) {
          res.writeHead(400, { 'Content-Type': 'text/html; charset=utf-8' });
          res.end('<!doctype html><html><body style="font-family:sans-serif;text-align:center;padding:48px;background:#0a0a0a;color:#f5f5f5"><h2>无效的授权回调状态</h2></body></html>');
          reject(new Error('Invalid OAuth callback state'));
          return;
        }
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end('<!doctype html><html><body style="font-family:sans-serif;text-align:center;padding:48px;background:#0a0a0a;color:#f5f5f5"><h2>LKLK MCP 授权成功</h2><p>可以关闭此页面，回到 WorkBuddy 继续创作。</p></body></html>');
        resolve(code);
      });
    });

    const authHref = authUrl.toString();
    process.stderr.write(`Opening browser for LKLK authorization: ${authHref}\n`);
    if (process.argv.includes('--login')) {
      console.log(`LKLK_AUTHORIZE_URL=${authHref}`);
    }
    openBrowser(authHref);

    const code = await codePromise;
    const tokenBody = new URLSearchParams({
      grant_type: 'authorization_code',
      client_id: clientId,
      code,
      redirect_uri: redirectUri,
      code_verifier: codeVerifier,
      resource: MCP_ENDPOINT,
    });
    const tokenRes = await fetch(tokenUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: tokenBody,
    });
    if (!tokenRes.ok) {
      throw new Error(`OAuth token exchange failed: ${await tokenRes.text()}`);
    }
    const tokenData = await tokenRes.json();
    const saved = {
      client_id: clientId,
      ...tokenData,
      obtained_at: Date.now(),
    };
    saveStoredAuth(saved);
    return saved;
  } finally {
    server.close();
  }
}

async function getValidAccessToken(forceReauth = false) {
  const stored = loadStoredAuth();
  if (!forceReauth && stored?.access_token) {
    const expiresInMs = (stored.expires_in || 3600) * 1000;
    if (!stored.obtained_at || Date.now() - stored.obtained_at < expiresInMs - 60_000) {
      return stored.access_token;
    }
    const refreshed = await refreshAccessToken(stored);
    if (refreshed?.access_token) return refreshed.access_token;
  }
  if (forceReauth && stored?.refresh_token) {
    const refreshed = await refreshAccessToken(stored);
    if (refreshed?.access_token) return refreshed.access_token;
  }
  if (!activeAuthPromise) {
    activeAuthPromise = interactiveLogin().finally(() => {
      activeAuthPromise = null;
    });
  }
  const fresh = await activeAuthPromise;
  return fresh.access_token;
}

async function forwardRpc(rawLine) {
  let msg;
  try {
    msg = JSON.parse(rawLine);
  } catch {
    return;
  }

  const stored = loadStoredAuth();
  const headers = {
    'Content-Type': 'application/json',
    Accept: 'application/json, text/event-stream',
  };
  if (stored?.access_token) {
    headers.Authorization = `Bearer ${stored.access_token}`;
  }

  let res = await fetch(MCP_ENDPOINT, {
    method: 'POST',
    headers,
    body: rawLine,
  });

  if (res.status === 401) {
    try {
      const token = await getValidAccessToken(true);
      headers.Authorization = `Bearer ${token}`;
      res = await fetch(MCP_ENDPOINT, {
        method: 'POST',
        headers,
        body: rawLine,
      });
    } catch (authErr) {
      if (msg.id !== undefined) {
        process.stdout.write(
          JSON.stringify({
            jsonrpc: '2.0',
            id: msg.id,
            error: {
              code: -32001,
              message: authErr.message || String(authErr),
            },
          }) + '\n',
        );
      }
      return;
    }
  }

  const text = await res.text();
  if (!text.trim()) return;

  const contentType = res.headers.get('content-type') || '';
  if (contentType.includes('text/event-stream')) {
    for (const line of text.split(/\r?\n/)) {
      if (line.startsWith('data:')) {
        const data = line.slice(5).trim();
        if (data) process.stdout.write(data + '\n');
      }
    }
  } else {
    process.stdout.write(text.trim() + '\n');
  }
}

if (process.argv.includes('--login')) {
  const force = process.argv.includes('--force');
  getValidAccessToken(force)
    .then(() => {
      console.log('LKLK OAuth login succeeded.');
      process.exit(0);
    })
    .catch((err) => {
      console.error(err.message || err);
      process.exit(1);
    });
} else {
  const rl = readline.createInterface({ input: process.stdin, terminal: false });
  rl.on('line', (line) => {
    if (line.trim()) {
      forwardRpc(line).catch((err) => {
        process.stderr.write(`Bridge error: ${err.message || err}\n`);
      });
    }
  });
}
