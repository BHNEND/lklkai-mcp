import { createHash, randomBytes } from 'node:crypto';
import { createServer } from 'node:http';
import { execFile } from 'node:child_process';
import { mkdir, open, readFile, rename, rm } from 'node:fs/promises';
import { homedir } from 'node:os';
import { basename, join, resolve } from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { fileURLToPath } from 'node:url';

/**
 * LKLK 的 DeepSeek Harness 专用插件。
 * DSH 自带的 MCP 客户端不会走 OAuth，所以本插件自己完成浏览器授权（本机回环回调 + PKCE + 动态注册），
 * 把授权结果存进 DSH 凭据库，再把 LKLK MCP 的工具以 lklk_* 名称注册给模型。
 * 只依赖 Node 内置模块和 DSH 注入的服务，安装时不需要再下载其他依赖。
 */
export const name = 'lklk-mcp';
export const inject = ['tools', 'skills', 'credentials'];

// 版本、地址、授权页资源和下方 Skill 描述在构建安装包时替换。
const VERSION = "0.3.5";
const AUTH_PAGE_STYLES = "/* 授权页原型的共享视觉：网站导入，DSH 回环结果页在打包时内联。 */\n.account-auth-shell{box-sizing:border-box;--primary:#ff4d00;--primary-rgb:255,77,0;--black:#000;--card:#0c0c0c;--line:rgba(255,255,255,.08);--muted:rgba(255,255,255,.46);--dim:rgba(255,255,255,.28);--error:#f87171;color:#f4f4f4;font-family:ui-sans-serif,system-ui,-apple-system,BlinkMacSystemFont,\"Segoe UI\",\"PingFang SC\",\"Microsoft YaHei\",\"Noto Sans SC\",sans-serif;-webkit-font-smoothing:antialiased}\n.account-auth-shell *,.account-auth-shell *::before,.account-auth-shell *::after{box-sizing:border-box}\n.account-auth-shell p{margin:0}\n\n  .account-auth-shell{position:relative;display:flex;flex-direction:column;width:100%;height:100dvh;overflow:hidden;\n    background:var(--black);padding:16px 20px 22px;isolation:isolate}\n  .account-auth-dots{position:absolute;inset:0;z-index:-1;pointer-events:none;width:100%;height:100%}\n\n  /* 顶部品牌条 */\n  .account-auth-topbar{width:100%;max-width:440px;margin:0 auto;display:flex;align-items:center;justify-content:space-between;\n    gap:12px;flex:none}\n  .account-auth-brand{display:flex;align-items:center;gap:9px;text-decoration:none}\n  .account-auth-brand img{height:22px;width:22px;border-radius:6px;display:block}\n  .account-auth-brand b{font-size:13px;font-weight:800;letter-spacing:.18em;color:rgba(255,255,255,.80)}\n  .account-auth-topbar-note{font-size:11px;color:var(--dim);white-space:nowrap}\n\n  .account-auth-scroll{position:relative;width:100%;max-width:440px;margin:auto;flex:1;min-height:0;\n    overflow-y:auto;overscroll-behavior:contain;\n    scrollbar-width:thin;scrollbar-color:rgba(255,255,255,.16) transparent}\n  .account-auth-scroll::-webkit-scrollbar{width:6px}\n  .account-auth-scroll::-webkit-scrollbar-thumb{background:rgba(255,255,255,.16);border-radius:999px}\n\n  /* 标题区 */\n  .account-auth-head{text-align:center;display:flex;flex-direction:column;align-items:center;margin:26px 0 20px}\n  .account-auth-eyebrow{display:inline-flex;align-items:center;gap:7px;font-size:10px;font-weight:700;\n    letter-spacing:.20em;text-transform:uppercase;color:rgba(255,255,255,.40)}\n  .account-auth-eyebrow::before{content:\"\";width:5px;height:5px;border-radius:50%;background:var(--primary);\n    box-shadow:0 0 10px rgba(var(--primary-rgb),.9)}\n  .account-auth-head h1{margin:12px 0 0;font-size:25px;line-height:1.25;font-weight:700;letter-spacing:-.025em;color:#fff}\n  .account-auth-head .account-auth-description{margin-top:10px;max-width:330px;font-size:12.5px;line-height:1.7;color:var(--muted)}\n\n  /* 卡片 */\n  .account-auth-card{position:relative;border-radius:22px;border:1px solid var(--line);background:var(--card);\n    padding:22px;box-shadow:0 36px 70px -30px rgba(0,0,0,.95)}\n  .account-auth-card::before{content:\"\";position:absolute;inset:0;border-radius:inherit;pointer-events:none;\n    background:linear-gradient(180deg,rgba(255,255,255,.045),rgba(255,255,255,0) 42%)}\n\n  .account-auth-footer{margin-top:18px;display:flex;flex-wrap:wrap;align-items:center;justify-content:center;gap:8px 18px;\n    font-size:11.5px;color:var(--dim)}\n  .account-auth-footer a{color:inherit;text-decoration:none;transition:color .16s}\n  .account-auth-footer a:hover{color:rgba(255,255,255,.65)}\n\n  /* ── 连接关系 ───────────────── */\n  .account-auth-link-row{display:flex;align-items:flex-start;gap:0}\n  .account-auth-link-side{display:flex;flex-direction:column;align-items:center;gap:9px;min-width:0;flex:1}\n  .account-auth-client-icon{flex:none;display:flex;width:50px;height:50px;align-items:center;justify-content:center;border-radius:13px;\n    background:rgba(255,255,255,.04);border:1px solid var(--line);color:rgba(255,255,255,.80)}\n  .account-auth-client-icon svg{width:23px;height:23px}\n  .account-auth-client-icon img{flex:none;width:50px;height:50px;border-radius:13px;object-fit:contain;display:block}\n  .account-auth-client-name{font-size:12.5px;font-weight:500;letter-spacing:.01em;color:rgba(255,255,255,.82);\n    text-align:center;max-width:100%;overflow-wrap:anywhere;line-height:1.3}\n  .account-auth-link-mid{flex:none;display:flex;align-items:center;gap:9px;padding:0 4px;margin-top:calc((50px - 18px) / 2)}\n  .account-auth-link-line{flex:none;width:26px;height:1px;background:rgba(255,255,255,.16)}\n  .account-auth-link-icon{flex:none;width:18px;height:18px;color:rgba(255,255,255,.42)}\n  .account-auth-link-icon svg{width:100%;height:100%}\n\n  /* ── 权限 ───────────────── */\n  .account-auth-label{font-size:10px;font-weight:700;letter-spacing:.16em;text-transform:uppercase;color:var(--dim)}\n  .account-auth-scopes{margin:12px 0 0;display:flex;flex-direction:column;gap:2px;list-style:none;padding:0}\n  .account-auth-scope{display:flex;gap:11px;align-items:flex-start;font-size:12.5px;line-height:22px;color:rgba(255,255,255,.80);\n    padding:9px 11px;border-radius:11px;background:rgba(255,255,255,.022)}\n  .account-auth-scope svg{flex:none;width:15px;height:15px;margin-top:3px;color:rgba(255,255,255,.42)}\n  .account-auth-scope em{font-style:normal;color:var(--dim)}\n\n  .account-auth-divider{height:1px;margin:18px 0 0;background:linear-gradient(90deg,transparent,var(--line) 20%,var(--line) 80%,transparent)}\n\n  /* ── 按钮 ───────────────── */\n  .account-auth-actions{margin-top:18px;display:flex;flex-direction:column-reverse;gap:10px}\n  @media(min-width:560px){.account-auth-actions{flex-direction:row;justify-content:flex-end}}\n  .account-auth-button{min-height:42px;border-radius:12px;font-size:13.5px;cursor:pointer;font-family:inherit;\n    display:inline-flex;align-items:center;justify-content:center;gap:7px;transition:.16s;border:1px solid transparent}\n  .account-auth-button-ghost{border-color:rgba(255,255,255,.13);background:transparent;color:rgba(255,255,255,.60);padding:0 20px}\n  .account-auth-button-ghost:hover{background:rgba(255,255,255,.05);color:rgba(255,255,255,.88)}\n  .account-auth-button-primary{background:var(--primary);color:#fff;font-weight:700;padding:0 22px;\n    box-shadow:0 10px 26px -12px rgba(var(--primary-rgb),.85)}\n  .account-auth-button-primary:hover{background:rgba(255,77,0,.92)}\n  .account-auth-button svg{width:14px;height:14px}\n\n  /* ── 结果态 ───────────────── */\n  .account-auth-result{text-align:center;padding:10px 0 6px}\n  .account-auth-result-icon{width:56px;height:56px;margin:0 auto;border-radius:50%;display:flex;align-items:center;justify-content:center;\n    border:1px solid var(--line);background:rgba(255,255,255,.03)}\n  .account-auth-result-icon svg{width:24px;height:24px}\n  .account-auth-result-ok{color:#fff;box-shadow:0 0 0 6px rgba(255,255,255,.02)}\n  .account-auth-result-error{color:var(--error);border-color:rgba(248,113,113,.25);background:rgba(248,113,113,.08)}\n  .account-auth-result .account-auth-result-title{margin:16px 0 0;font-size:18px;font-weight:700;color:#fff;letter-spacing:-.01em}\n  .account-auth-result .account-auth-result-body{margin-top:8px;font-size:12.5px;line-height:21px;color:var(--muted)}\n\n  /* ── 连接码 ───────────────── */\n  .account-auth-code-box{border-radius:16px;border:1px solid var(--line);background:rgba(255,255,255,.022);padding:22px;text-align:center}\n  .account-auth-code{font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:26px;letter-spacing:.18em;color:#fff;font-weight:600}\n  .account-auth-code-box .account-auth-code-label{margin-top:10px;font-size:10px;font-weight:700;letter-spacing:.16em;text-transform:uppercase;color:var(--dim)}\n\n  /* ── 已连接应用列表 ───────────────── */\n  .account-auth-connections{list-style:none;padding:0;margin:0;display:flex;flex-direction:column;gap:10px}\n  .account-auth-connection{display:flex;align-items:center;gap:12px;border-radius:14px;border:1px solid var(--line);\n    background:rgba(255,255,255,.022);padding:13px}\n  .account-auth-client-icon-small{flex:none;display:flex;width:38px;height:38px;align-items:center;justify-content:center;border-radius:11px;\n    background:rgba(255,255,255,.05);border:1px solid var(--line);color:rgba(255,255,255,.80)}\n  .account-auth-client-icon-small svg{width:18px;height:18px}\n  .account-auth-client-icon-small img{width:38px;height:38px;border-radius:11px;object-fit:contain;display:block}\n  .account-auth-connection-body{min-width:0;flex:1}\n  .account-auth-connection-name{font-size:13.5px;font-weight:600;color:#fff;overflow-wrap:anywhere}\n  .account-auth-connection-body .account-auth-connection-scopes{margin-top:3px;font-size:11.5px;line-height:18px;color:var(--dim);\n    overflow-wrap:anywhere}\n  .account-auth-revoke{flex:none;display:inline-flex;align-items:center;gap:6px;border-radius:9px;border:1px solid rgba(255,255,255,.12);\n    background:transparent;color:rgba(255,255,255,.55);font-size:11.5px;font-weight:600;padding:7px 11px;cursor:pointer;\n    font-family:inherit;transition:.16s}\n  .account-auth-revoke:hover{background:rgba(248,113,113,.10);border-color:rgba(248,113,113,.30);color:#fca5a5}\n  .account-auth-revoke svg{width:12px;height:12px}\n\n.account-auth-shell .account-auth-section{margin-top:18px}\n.account-auth-shell .account-auth-scope-option{cursor:pointer;margin-top:10px}\n.account-auth-scope-option input{flex:none;width:15px;height:15px;margin:3px 0 0;accent-color:#fff}\n.account-auth-shell .account-auth-hint{margin-top:12px;font-size:11.5px;line-height:19px;color:var(--muted);overflow-wrap:anywhere}\n.account-auth-redirect{display:block;margin-top:5px;font-size:11px;font-family:ui-monospace,SFMono-Regular,Menlo,monospace;overflow-wrap:anywhere;color:var(--muted)}\n.account-auth-shell .account-auth-points{display:flex;gap:9px;margin-top:16px;border:1px solid rgba(252,211,77,.18);border-radius:12px;padding:11px;color:rgba(254,243,199,.85);background:rgba(252,211,77,.04);font-size:11.5px;line-height:20px}\n.account-auth-points svg{flex:none;width:15px;height:15px;margin-top:3px}\n.account-auth-button{padding:9px 20px;text-decoration:none;text-align:center}\n.account-auth-button:disabled,.account-auth-revoke:disabled{opacity:.4;cursor:not-allowed}\n.account-auth-button-full{width:100%}\n.account-auth-shell :is(a,button):focus-visible{outline:2px solid #ff4d00;outline-offset:4px}\n.account-auth-result-error{box-shadow:none}\n.account-auth-status{display:flex;align-items:center;justify-content:center;gap:10px;padding:22px 0;font-size:12.5px;color:var(--muted)}\n.account-auth-code{overflow-wrap:anywhere}\n.account-auth-scroll{padding-bottom:2px}\n@media(max-width:360px){.account-auth-connection{flex-wrap:wrap}.account-auth-connection .account-auth-revoke{margin-left:auto}}\n";
const AUTH_PAGE_ICON = "data:image/png;base64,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KTkBWOcQGE3TONa1djZt2tS7d+9/sYTugu7du2dkZHTo0EE6COqKehOAzWaz1BVAs2bNpCOo6sCBAzHRPbKysqSDKKxFixbffffdHXfcIR0E0DRN09q3by/90oyuzp8/Lz3kagsJCdmyZYt0GdV26dKlhIQE6UrC/dS7ArDU/R9N00JDQ2+44QbpFAorLi4ePHhwcnKydBCFeXl5LV++fN68eRY5f8k6mAAUYJFjD+qOw+F4dMyjc+bMkQ6itlmzZq1cudIib+DDoE6dOiV9Qay3lJQU6VE3iT/9z/84HA7peqotLS2tcePG0pWEJUVGRkr3vwC73c57D+7Sr1+/4uJi6ZKq7dixY1FRUdKVhBsodgvIOjtA/JK/v//YsWOlU5jE1q1bY2Nj2WPVFZGRkbt377bmhxGSVqxYIf3rR8a5c+eCg4Olh988mjZtun//fumqqs3hcPzpT3+SriSs5OjRo9JtL2bp0qXSw28qQUFBGzdulK6q8l566SUeDYIewsPDpbtd2L333itdBFPx9PR89913pauqvL/+9a8+Pj7SxYTZPfzww9KtLuzixYvR0dHSdTCbZ555Rrqwytu1a1doaKh0JWFqS5cule5zecXFxb169ZIuhdk89NBDlZWV0rVVW05OTps2baQrCfPKysqSbnJDKC8vHzVqlHQ1zCYuLu78+fPStVXbuXPn4uLipCsJMwoNDXU6ndIdbiAffPBBSEiIdFlMpV27dseOHZMurNoqKioefvhh6UrCdIYNGybd24Zz9uzZRx991MvLS7o45tG4ceP09HTpwirvueeek64kzGXBggXSXW1Q2dnZjz32GG8JuEtAQMDnn38uXVXlvf/++zwaBLfZu3evdEsbWklJyfLly++++2726nKdp6dnUlKSdEmVt3Xr1vr160sXE1eixhscQUFBFy5c4JTqa1FRUZGWlvbDDz8cPHgwOzu7qKjowoULRUVFVVVV0tEUM23atDfffNPDQ7HtUgwlOzt70KBBx48flw6Cy1NjAhg4cOCmTZukU0CrqakpKSm59j+/fv36sWPHXrp0qe4i1al77703JSWFiypX5OfnDx06NCMjQzoIlPXKK69IX86iljZs2BAQECDdQbUXHR2dn58vPYpqs9vt999/v3Qloaxdu76V7mHU3s6dO5V+YrVVq1Y5OTnSo6g2p9P59NNPS1cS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";
const DEFAULT_RESOURCE = "https://app.lklk.ai/api/mcp";
const CREDENTIAL_KEY = 'lklk-mcp/lklk';
const PROTOCOL_VERSION = '2025-06-18';
const SIGN_IN_TIMEOUT_MS = 10 * 60_000;
const CONNECT_WAIT_MS = 90_000;
const REFRESH_MARGIN_MS = 60_000;
const REQUEST_TIMEOUT_MS = 60_000;
const DOWNLOAD_TIMEOUT_MS = 15 * 60_000;
const DOWNLOAD_USER_AGENT = 'lklk-plugin-download';
const DOWNLOADS_FOLDER_ID = '{374DE290-123F-4565-9164-39C4925E467B}';
const MEDIA_EXTENSIONS = {
  'image/jpeg': '.jpg', 'image/png': '.png', 'image/webp': '.webp', 'image/gif': '.gif',
  'video/mp4': '.mp4', 'video/webm': '.webm', 'video/quicktime': '.mov',
  'audio/mpeg': '.mp3', 'audio/wav': '.wav', 'audio/x-wav': '.wav', 'audio/mp4': '.m4a', 'audio/x-m4a': '.m4a', 'audio/ogg': '.ogg',
};
const BUNDLED_SKILL_RANK = 600;
const TOOL_PREFIX = 'lklk_';
const SKILLS = [
  { name: 'lklk-setup', dir: 'setup' },
  { name: 'lklk-creative-workflow', dir: 'lklk-creative-workflow' },
];
const HOST_INSTRUCTIONS = [
  'LKLK 插件的工具都以 lklk_ 开头。用户尚未连接或授权失效时，调用 lklk_connect，它会在浏览器打开 LKLK 授权页；不要在对话里索要密码、密钥或令牌。',
  '用户要切换账号时调用 lklk_connect 并传 restart=true；要断开时调用 lklk_disconnect。',
  '用户要把生成结果保存到电脑时，调用 lklk_download_results 并传入 LKLK 工具返回的结果链接；不指定文件夹时保存到系统的下载文件夹。',
].join('');
const STRING_OUTPUT = { schema: { type: 'string' }, render: (_args, value) => [{ type: 'text', text: value }] };
const MCP_OUTPUT = {
  schema: {
    type: 'object',
    properties: { content: { type: 'array', items: {} }, structuredContent: {} },
    required: ['content'],
    additionalProperties: false,
  },
  render: (_args, value) => [{ type: 'text', text: textOf(value.content) }],
};

class UnauthorizedError extends Error {}

export async function apply(ctx, config) {
  const resource = resolveResource(config?.url);
  const lklk = createLklk(ctx, resource);
  ctx.effect(() => () => lklk.dispose(), 'lklk-mcp.connection');
  ctx.tools.register(connectTool(lklk));
  ctx.tools.register(disconnectTool(lklk));
  ctx.tools.register(downloadTool());
  ctx.skills.registerProvider(() => skillProvider);
  ctx.inject(['systemPrompt'], (inner) => {
    inner.systemPrompt.section({
      name: 'mcp:lklk',
      order: inner.systemPrompt.getSectionOrder('MCP_SERVERS'),
      interpolate: false,
      text: () => [`### MCP server: lklk`, HOST_INSTRUCTIONS, lklk.instructions()].filter(Boolean).join('\n\n'),
    });
  });
  // 启动时只拉取工具清单（无需登录）；网络失败不阻止 DSH 启动，lklk_connect 会再试。
  try {
    await lklk.syncTools();
  } catch (error) {
    ctx.logger.warn(`lklk-mcp: tool discovery failed, call lklk_connect to retry: ${String(error)}`);
  }
}

function resolveResource(value = DEFAULT_RESOURCE) {
  if (typeof value !== 'string') throw new Error('lklk-mcp: config.url must be a string');
  const url = new URL(value);
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
  if (url.username || url.password || url.search || url.hash || url.pathname !== '/api/mcp'
    || (url.protocol !== 'https:' && !(url.protocol === 'http:' && local))) {
    throw new Error('lklk-mcp: config.url must be an HTTPS LKLK MCP endpoint ending in /api/mcp');
  }
  return url.href;
}

function createLklk(ctx, resource) {
  let metadata;
  let instructions = '';
  let toolDisposers = [];
  let pending;
  let rpcId = 0;

  async function rpc(method, params, token, signal) {
    const response = await fetch(resource, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json, text/event-stream',
        'MCP-Protocol-Version': PROTOCOL_VERSION,
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify({ jsonrpc: '2.0', id: ++rpcId, method, params }),
      signal: withTimeout(signal),
    });
    if (response.status === 401) throw new UnauthorizedError('LKLK authorization required');
    if (!response.ok) throw new Error(`LKLK MCP ${method} failed: HTTP ${response.status}`);
    const message = await readRpcMessage(response);
    if (message.error) throw new Error(`LKLK MCP ${method} failed: ${message.error.message}`);
    return message.result;
  }

  async function discover() {
    if (metadata) return metadata;
    const origin = new URL(resource).origin;
    const protectedResource = await getJson(`${origin}/.well-known/oauth-protected-resource${new URL(resource).pathname}`);
    const issuer = new URL(protectedResource.authorization_servers?.[0] ?? origin);
    const path = issuer.pathname === '/' ? '' : issuer.pathname;
    const server = await getJson(`${issuer.origin}/.well-known/oauth-authorization-server${path}`);
    if (!server.registration_endpoint || !server.code_challenge_methods_supported?.includes('S256')) {
      throw new Error('LKLK authorization server does not support dynamic registration with PKCE');
    }
    metadata = { ...server, scopes: protectedResource.scopes_supported ?? server.scopes_supported ?? [] };
    return metadata;
  }

  async function syncTools() {
    const init = await rpc('initialize', { protocolVersion: PROTOCOL_VERSION, capabilities: {}, clientInfo: { name: 'lklk-dsh-plugin', version: VERSION } });
    const tools = [];
    let cursor;
    do {
      const page = await rpc('tools/list', cursor ? { cursor } : {});
      tools.push(...page.tools);
      cursor = page.nextCursor;
    } while (cursor);
    const definitions = tools.map((tool) => mcpTool(tool, callTool));
    for (const dispose of toolDisposers) dispose();
    toolDisposers = definitions.map((definition) => ctx.tools.register(definition));
    instructions = init.instructions?.trim() ?? '';
  }

  async function readGrant() {
    const record = await ctx.credentials.readRecord(CREDENTIAL_KEY);
    return parseGrant(record);
  }

  /** 读取可用的访问令牌；临近过期或被服务端拒绝时，在凭据库的独占写入里刷新，避免并发刷新互相作废。 */
  async function getAccessToken({ force = false } = {}) {
    const grant = await readGrant();
    if (!grant) return undefined;
    if (!force && grant.expiresAt - REFRESH_MARGIN_MS > Date.now()) return grant.accessToken;
    let token;
    let revoked = false;
    await ctx.credentials.modifyRecord(CREDENTIAL_KEY, async (current) => {
      const latest = parseGrant(current);
      if (!latest) return undefined;
      if (latest.accessToken !== grant.accessToken && latest.expiresAt - REFRESH_MARGIN_MS > Date.now()) {
        token = latest.accessToken;
        return undefined;
      }
      const server = await discover();
      const response = await postForm(server.token_endpoint, { grant_type: 'refresh_token', refresh_token: latest.refreshToken, client_id: latest.clientId, resource });
      if (response.status === 400 || response.status === 401) {
        revoked = true;
        return undefined;
      }
      const next = toGrant(await readTokenResponse(response), latest.clientId);
      token = next.accessToken;
      return { kind: 'grant', payload: next };
    });
    if (revoked) {
      await ctx.credentials.deleteRecord(CREDENTIAL_KEY);
      return undefined;
    }
    return token;
  }

  async function callTool(rawName, args, signal) {
    let token = await getAccessToken();
    if (!token) throw notConnected();
    try {
      return await rpc('tools/call', { name: rawName, arguments: args }, token, signal);
    } catch (error) {
      if (!(error instanceof UnauthorizedError)) throw error;
    }
    token = await getAccessToken({ force: true });
    if (!token) throw notConnected();
    try {
      return await rpc('tools/call', { name: rawName, arguments: args }, token, signal);
    } catch (error) {
      if (error instanceof UnauthorizedError) throw notConnected();
      throw error;
    }
  }

  /** 开一次浏览器授权：本机回环端口接收回调，每次按该端口动态注册公共客户端。 */
  async function startSignIn() {
    const server = await discover();
    const listener = createServer();
    await new Promise((resolve, reject) => {
      listener.once('error', reject);
      listener.listen(0, '127.0.0.1', resolve);
    });
    const redirectUri = `http://127.0.0.1:${listener.address().port}/callback`;
    let settled = false;
    let cancel = () => {};
    let clientId;
    try {
      const registration = await postJson(server.registration_endpoint, {
        client_name: 'DeepSeek Harness · LKLK 插件',
        redirect_uris: [redirectUri],
        grant_types: ['authorization_code', 'refresh_token'],
        response_types: ['code'],
        token_endpoint_auth_method: 'none',
        scope: server.scopes.join(' '),
      });
      clientId = registration.client_id;
    } catch (error) {
      listener.close();
      throw error;
    }
    const verifier = base64url(randomBytes(32));
    const state = base64url(randomBytes(24));
    const url = new URL(server.authorization_endpoint);
    url.search = new URLSearchParams({
      response_type: 'code',
      client_id: clientId,
      redirect_uri: redirectUri,
      code_challenge: base64url(createHash('sha256').update(verifier).digest()),
      code_challenge_method: 'S256',
      state,
      scope: server.scopes.join(' '),
      resource,
    }).toString();

    const grant = new Promise((resolve, reject) => {
      const finish = (error, value) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        listener.close();
        if (error) reject(error);
        else resolve(value);
      };
      const timer = setTimeout(() => finish(new Error('LKLK 授权已超时，请重新连接')), SIGN_IN_TIMEOUT_MS);
      cancel = () => finish(new Error('LKLK 授权已取消'));
      listener.on('request', async (req, res) => {
        const callback = new URL(req.url ?? '/', redirectUri);
        if (callback.pathname !== '/callback' || callback.searchParams.get('state') !== state) {
          res.writeHead(404).end();
          return;
        }
        const code = callback.searchParams.get('code');
        if (!code) {
          sendPage(res, 400, 'denied', req.headers['accept-language']);
          finish(new Error('用户拒绝了 LKLK 授权'));
          return;
        }
        try {
          const response = await postForm(server.token_endpoint, { grant_type: 'authorization_code', code, redirect_uri: redirectUri, client_id: clientId, code_verifier: verifier, resource });
          const value = toGrant(await readTokenResponse(response), clientId);
          sendPage(res, 200, 'success', req.headers['accept-language']);
          finish(undefined, value);
        } catch (error) {
          sendPage(res, 500, 'failed', req.headers['accept-language']);
          finish(error);
        }
      });
    });
    return { url: url.href, done: grant, cancel: () => cancel() };
  }

  /** 工具入口用的授权：同一时间只保留一次进行中的浏览器授权，完成后写入凭据库。 */
  async function beginToolSignIn() {
    pending?.attempt.cancel();
    const attempt = await startSignIn();
    const entry = { attempt, completed: undefined };
    entry.completed = attempt.done
      .then((payload) => ctx.credentials.modifyRecord(CREDENTIAL_KEY, async () => ({ kind: 'grant', payload })))
      .finally(() => { if (pending === entry) pending = undefined; });
    entry.completed.catch((error) => ctx.logger.warn(`lklk-mcp: sign-in did not complete: ${String(error)}`));
    pending = entry;
    return entry;
  }

  async function describeAccount(signal) {
    const result = await callTool('get_account', {}, signal);
    const account = result.structuredContent;
    if (!account) return `已连接 LKLK。${textOf(result.content)}`;
    const team = account.team ? `团队分配额度 ${account.team.balance}（${account.team.canUse ? '可用' : '团队权益到期，暂不可用'}），${account.teamSpendingEnabled ? '已授权团队消费' : '使用团队额度须更新插件并重新连接授权'}。` : '';
    return `已连接 LKLK 账号「${account.name}」，个人积分 ${account.personalBalance}。${team}`;
  }

  async function connect({ restart }, signal) {
    if (!toolDisposers.length) await syncTools();
    if (!restart && await getAccessToken()) {
      try {
        return await describeAccount(signal);
      } catch (error) {
        if (!isNotConnected(error)) throw error;
      }
    }
    const entry = !restart && pending ? pending : await beginToolSignIn();
    const opened = await openBrowser(entry.attempt.url);
    const link = `授权页：${entry.attempt.url}`;
    if (!opened) return `无法自动打开浏览器。请让用户打开下面的链接登录 LKLK 并同意授权，完成后再调用 lklk_connect 确认。\n${link}`;
    const outcome = await Promise.race([
      entry.completed.then(() => 'done', () => 'failed'),
      delay(CONNECT_WAIT_MS, signal).then(() => 'waiting'),
    ]);
    if (outcome === 'done') return describeAccount(signal);
    if (outcome === 'failed') return `LKLK 授权没有完成（用户拒绝、超时或网络问题）。可以再次调用 lklk_connect 重新发起。`;
    return `已在浏览器打开 LKLK 授权页，等待用户登录并同意。用户完成后再调用 lklk_connect 确认；浏览器没有打开时让用户手动打开链接。\n${link}`;
  }

  async function disconnect() {
    pending?.attempt.cancel();
    const grant = await readGrant();
    if (!grant) return '当前没有连接 LKLK 账号。';
    try {
      const server = await discover();
      if (server.revocation_endpoint) await postForm(server.revocation_endpoint, { token: grant.refreshToken, client_id: grant.clientId });
    } catch (error) {
      ctx.logger.warn(`lklk-mcp: remote revocation failed, local credential removed anyway: ${String(error)}`);
    }
    await ctx.credentials.deleteRecord(CREDENTIAL_KEY);
    return '已断开 LKLK 账号连接。也可以在 LKLK 网站的 MCP 连接管理页查看或撤销授权。';
  }

  return {
    syncTools,
    connect,
    disconnect,
    instructions: () => instructions,
    dispose() {
      pending?.attempt.cancel();
      for (const dispose of toolDisposers) dispose();
      toolDisposers = [];
    },
  };
}

function connectTool(lklk) {
  return {
    name: `${TOOL_PREFIX}connect`,
    description: 'Connect the user\'s LKLK account by opening the LKLK authorization page in the browser, or report the connected account and point balance. Call this when LKLK tools report that the account is not connected. Pass restart=true only when the user wants to switch accounts.',
    parameters: {
      type: 'object',
      properties: { restart: { type: 'boolean', description: 'Start a new sign-in even if an account is already connected.' } },
      additionalProperties: false,
    },
    output: STRING_OUTPUT,
    async execute(args, exec) {
      const restart = args?.restart;
      if (restart !== undefined && typeof restart !== 'boolean') throw new Error('restart must be a boolean');
      return lklk.connect({ restart: restart === true }, exec.signal);
    },
  };
}

function disconnectTool(lklk) {
  return {
    name: `${TOOL_PREFIX}disconnect`,
    description: 'Disconnect the LKLK account from DeepSeek Harness and revoke this connection. Only call when the user asks to sign out or disconnect.',
    parameters: { type: 'object', properties: {}, additionalProperties: false },
    output: STRING_OUTPUT,
    execute: () => lklk.disconnect(),
  };
}

function downloadTool() {
  return {
    name: `${TOOL_PREFIX}download_results`,
    description: 'Save LKLK generation results to this computer. Only call when the user asks to save or download results, and pass only result URLs returned by LKLK tools. Without dir the files go to the system Downloads folder (on Windows, the Downloads folder browsers use). Existing files are never overwritten. Returns one line per URL: SAVED<TAB>path<TAB>bytes or FAILED<TAB>url<TAB>reason.',
    parameters: {
      type: 'object',
      properties: {
        urls: { type: 'array', items: { type: 'string' }, minItems: 1, description: 'Result URLs returned by LKLK tools.' },
        dir: { type: 'string', description: 'Folder to save into. Only pass when the user names a folder.' },
      },
      required: ['urls'],
      additionalProperties: false,
    },
    output: STRING_OUTPUT,
    async execute(args, exec) {
      const urls = args?.urls;
      if (!Array.isArray(urls) || urls.length === 0 || urls.some((url) => typeof url !== 'string')) {
        throw new Error('urls must be a non-empty array of strings');
      }
      if (args.dir !== undefined && (typeof args.dir !== 'string' || !args.dir.trim())) throw new Error('dir must be a non-empty string');
      return downloadResults(urls, args.dir?.trim(), exec?.signal);
    },
  };
}

// 逐个保存结果文件，单个失败不影响其余链接；每个链接返回一行 SAVED 或 FAILED。
async function downloadResults(urls, dir, signal) {
  let folder;
  try {
    folder = resolveFolder(dir || await defaultDownloadsFolder());
    await mkdir(folder, { recursive: true });
  } catch (error) {
    return `FAILED\t-\tcannot write to folder: ${dir || 'Downloads'} (${error.message})`;
  }
  const lines = [];
  for (const url of urls) {
    try {
      const saved = await saveResult(url, folder, signal);
      lines.push(`SAVED\t${saved.path}\t${saved.size}`);
    } catch (error) {
      if (signal?.aborted) throw error;
      lines.push(`FAILED\t${url}\t${error.message}`);
    }
  }
  return lines.join('\n');
}

function resolveFolder(value) {
  if (value === '~') return homedir();
  if (value.startsWith('~/') || value.startsWith('~\\')) return join(homedir(), value.slice(2));
  return resolve(value);
}

// Mac 与 Linux 用主目录下的下载文件夹；Windows 读取系统登记的下载文件夹（浏览器默认使用的那个，用户移动过也能跟上）。
async function defaultDownloadsFolder() {
  if (process.platform === 'win32') {
    const registered = await windowsDownloadsFolder();
    if (registered) return registered;
  } else if (process.platform === 'linux') {
    const xdg = await runQuiet('xdg-user-dir', ['DOWNLOAD']);
    if (xdg && resolve(xdg) !== resolve(homedir())) return xdg;
  }
  return join(homedir(), 'Downloads');
}

async function windowsDownloadsFolder() {
  const output = await runQuiet('reg', ['query', 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\User Shell Folders', '/v', DOWNLOADS_FOLDER_ID]);
  const match = output?.match(/REG_(?:EXPAND_)?SZ\s+(.+)$/m);
  if (!match) return '';
  return match[1].trim().replace(/%([^%]+)%/g, (whole, name) => {
    const key = Object.keys(process.env).find((item) => item.toLowerCase() === name.toLowerCase());
    return key ? process.env[key] : whole;
  });
}

function runQuiet(command, args) {
  return new Promise((resolvePromise) => {
    execFile(command, args, { timeout: 10_000, windowsHide: true }, (error, stdout) => {
      resolvePromise(error ? '' : String(stdout).trim());
    });
  });
}

function isAllowedResultUrl(value) {
  let url;
  try { url = new URL(value); } catch { return false; }
  if (url.protocol === 'https:') return true;
  return url.protocol === 'http:' && (url.hostname === 'localhost' || url.hostname === '127.0.0.1');
}

function fileNameFor(url, type) {
  let name = '';
  try { name = decodeURIComponent(basename(new URL(url).pathname)); } catch { name = ''; }
  name = name.replace(/[^A-Za-z0-9._-]/g, '_').replace(/^\.+/, '').slice(0, 120) || 'lklk-result';
  if (!/\.[A-Za-z0-9]+$/.test(name) && MEDIA_EXTENSIONS[type]) name += MEDIA_EXTENSIONS[type];
  return name;
}

async function saveResult(url, folder, signal) {
  if (!isAllowedResultUrl(url)) throw new Error('only https result links can be downloaded');
  const response = await fetch(url, {
    headers: { 'User-Agent': DOWNLOAD_USER_AGENT },
    redirect: 'follow',
    signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(DOWNLOAD_TIMEOUT_MS)]) : AbortSignal.timeout(DOWNLOAD_TIMEOUT_MS),
  });
  if (!isAllowedResultUrl(response.url || url)) {
    await response.body?.cancel();
    throw new Error('result link redirected to a non-https address');
  }
  if (!response.ok) {
    await response.body?.cancel();
    throw new Error(`HTTP ${response.status}`);
  }
  const type = (response.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
  if (!/^(image|video|audio)\//.test(type) && type !== 'application/octet-stream' && type !== 'binary/octet-stream') {
    await response.body?.cancel();
    throw new Error(`server did not return an image, video or audio file (${type || 'unknown type'})`);
  }
  if (!response.body) throw new Error('downloaded file is empty');

  const tmp = join(folder, `.lklk-download-${randomBytes(8).toString('hex')}.part`);
  try {
    // 写入流负责关闭文件；流结束后文件已关闭，大小取写入的字节数。
    const output = (await open(tmp, 'wx')).createWriteStream();
    await pipeline(Readable.fromWeb(response.body), output);
    const size = output.bytesWritten;
    if (size === 0) throw new Error('downloaded file is empty');
    const finalPath = await reserveName(folder, fileNameFor(url, type));
    await rename(tmp, finalPath);
    return { path: finalPath, size };
  } finally {
    await rm(tmp, { force: true });
  }
}

// 先以独占方式占住最终文件名，再把临时文件替换过去，保证不覆盖用户已有文件。
async function reserveName(folder, name) {
  const dot = name.lastIndexOf('.');
  const base = dot > 0 ? name.slice(0, dot) : name;
  const ext = dot > 0 ? name.slice(dot) : '';
  for (let n = 0; n <= 999; n += 1) {
    const candidate = join(folder, n === 0 ? name : `${base}-${n}${ext}`);
    try {
      await (await open(candidate, 'wx')).close();
      return candidate;
    } catch (error) {
      if (error.code !== 'EEXIST') throw new Error(`cannot save into ${folder}: ${error.message}`);
    }
  }
  throw new Error(`too many files named ${name}`);
}

function mcpTool(tool, callTool) {
  return {
    name: `${TOOL_PREFIX}${tool.name}`.replace(/[^A-Za-z0-9_-]/g, '_').slice(0, 64),
    description: tool.description ?? '',
    parameters: tool.inputSchema,
    output: MCP_OUTPUT,
    async execute(args, exec) {
      const result = await callTool(tool.name, args && typeof args === 'object' ? args : {}, exec.signal);
      const content = Array.isArray(result?.content) ? result.content : [];
      if (result?.isError === true) throw new Error(textOf(content));
      return { content, ...(result.structuredContent !== undefined ? { structuredContent: result.structuredContent } : {}) };
    },
  };
}

const skillProvider = {
  name: 'lklk-mcp',
  list: () => Promise.resolve(SKILLS.map(skillCandidate)),
  async get(candidate) {
    const skill = SKILLS.find((entry) => entry.name === candidate.name);
    const { description, body } = parseSkill(await readFile(skillUrl(skill), 'utf8'));
    const base = skillCandidate(skill);
    return { name: base.name, description, invocation: base.invocation, provider: base.provider, source: base.source, resourceBase: base.resourceBase, content: body };
  },
};

function skillUrl(skill) {
  return new URL(`../skills/${skill.dir}/SKILL.md`, import.meta.url);
}

function skillCandidate(skill) {
  return {
    name: skill.name,
    description: SKILL_DESCRIPTIONS[skill.name],
    invocation: { modelInvocable: true, userInvocable: true },
    provider: 'lklk-mcp',
    source: 'bundled',
    resourceBase: { kind: 'directory', path: fileURLToPath(new URL(`../skills/${skill.dir}/`, import.meta.url)) },
    rank: BUNDLED_SKILL_RANK,
    locator: skillUrl(skill),
  };
}

// 安装包构建时从各 SKILL.md 的描述生成，列表阶段无需读文件。
const SKILL_DESCRIPTIONS = {
  "lklk-setup": "Help the user connect and check their LKLK MCP account after installing this plugin.",
  "lklk-creative-workflow": "Use when the user wants to generate images, video or audio with LKLK models, explore or organize personal LKLK assets and projects, or use local files as generation references."
};

function parseSkill(text) {
  const match = /^---\n([\s\S]*?)\n---\n?/.exec(text);
  if (!match) return { description: '', body: text };
  const description = /^description:\s*(.+)$/m.exec(match[1])?.[1].trim() ?? '';
  return { description, body: text.slice(match[0].length).trimStart() };
}

function parseGrant(record) {
  const payload = record?.kind === 'grant' ? record.payload : undefined;
  if (!payload || typeof payload.accessToken !== 'string' || typeof payload.refreshToken !== 'string' || typeof payload.clientId !== 'string' || typeof payload.expiresAt !== 'number') return undefined;
  return payload;
}

function toGrant(token, clientId) {
  if (typeof token.access_token !== 'string' || typeof token.refresh_token !== 'string') throw new Error('LKLK token response is missing tokens');
  return {
    clientId,
    accessToken: token.access_token,
    refreshToken: token.refresh_token,
    expiresAt: Date.now() + Number(token.expires_in ?? 900) * 1000,
    scope: typeof token.scope === 'string' ? token.scope : '',
  };
}

function notConnected() {
  const error = new Error('LKLK 账号未连接或授权已失效。请调用 lklk_connect 在浏览器中授权后再试。');
  error.lklkNotConnected = true;
  return error;
}

const isNotConnected = (error) => error?.lklkNotConnected === true;

function textOf(content) {
  if (!Array.isArray(content) || !content.length) return '(LKLK returned no content)';
  return content.map((block) => (block?.type === 'text' ? block.text : `[${block?.type ?? 'unknown'} content]`)).join('\n');
}

async function readRpcMessage(response) {
  const text = await response.text();
  if (!(response.headers.get('content-type') ?? '').includes('text/event-stream')) return JSON.parse(text);
  const data = text.split('\n').filter((line) => line.startsWith('data:')).map((line) => line.slice(5).trim()).filter(Boolean);
  return JSON.parse(data.at(-1));
}

async function getJson(url) {
  const response = await fetch(url, { headers: { Accept: 'application/json' }, signal: withTimeout() });
  if (!response.ok) throw new Error(`GET ${url} failed: HTTP ${response.status}`);
  return response.json();
}

async function postJson(url, body) {
  const response = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' }, body: JSON.stringify(body), signal: withTimeout() });
  const value = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(`LKLK client registration failed: ${value.error_description ?? `HTTP ${response.status}`}`);
  return value;
}

function postForm(url, fields) {
  return fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' }, body: new URLSearchParams(fields).toString(), signal: withTimeout() });
}

async function readTokenResponse(response) {
  const value = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(`LKLK token request failed: ${value.error_description ?? value.error ?? `HTTP ${response.status}`}`);
  return value;
}

function withTimeout(signal) {
  const timeout = AbortSignal.timeout(REQUEST_TIMEOUT_MS);
  return signal ? AbortSignal.any([signal, timeout]) : timeout;
}

function delay(ms, signal) {
  return new Promise((resolve) => {
    const timer = setTimeout(resolve, ms);
    timer.unref();
    signal?.addEventListener('abort', () => { clearTimeout(timer); resolve(); }, { once: true });
  });
}

function openBrowser(url) {
  const [command, args] = process.platform === 'darwin' ? ['open', [url]]
    : process.platform === 'win32' ? ['rundll32', ['url.dll,FileProtocolHandler', url]]
      : ['xdg-open', [url]];
  return new Promise((resolve) => {
    execFile(command, args, { timeout: 10_000 }, (error) => resolve(!error));
  });
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (character) => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[character]
  ));
}

// 授权结果页跑在用户本机的回环服务上，不能依赖网站资源，
// 因此打包时内联网站共用的授权页样式与品牌图标，不请求外部资源。
const DSH_PAGE_COPY = {
  success: {
    'zh-CN': { title: '已连接 LKLK', message: '授权完成，可以关闭此页，回到 DeepSeek Harness 继续。' },
    'en-US': { title: 'Connected to LKLK', message: 'Authorization is complete. Close this page and return to DeepSeek Harness.' },
  },
  denied: {
    'zh-CN': { title: '未完成授权', message: '你拒绝了授权或授权失败，可以关闭此页，回到 DeepSeek Harness 重新连接。' },
    'en-US': { title: 'Authorization not completed', message: 'You declined the authorization or it failed. Close this page and reconnect from DeepSeek Harness.' },
  },
  failed: {
    'zh-CN': { title: '连接失败', message: '换取授权失败，可以关闭此页，回到 DeepSeek Harness 重新连接。' },
    'en-US': { title: 'Connection failed', message: 'Exchanging the authorization failed. Close this page and reconnect from DeepSeek Harness.' },
  },
};

const DSH_PAGE_LABELS = {
  'zh-CN': { heading: '连接完成', failureHeading: '连接失败', topbar: 'MCP · 授权与连接', eyebrow: 'LKLK MCP', hint: '结果已同步给 DeepSeek Harness，关闭此页即可继续使用。', close: '关闭此页' },
  'en-US': { heading: 'Connection complete', failureHeading: 'Connection failed', topbar: 'MCP · Authorization & connections', eyebrow: 'LKLK MCP', hint: 'The result was sent to DeepSeek Harness. Close this page to continue.', close: 'Close this page' },
};

function resolveDshLocale(acceptLanguage) {
  const value = String(acceptLanguage || '').toLowerCase();
  if (!value) return 'zh-CN';
  // 只认 en 优先，其余语言回落到中文。
  return value.includes('en') && !value.startsWith('zh') ? 'en-US' : 'zh-CN';
}

function sendPage(res, status, variant, acceptLanguage) {
  const locale = resolveDshLocale(acceptLanguage);
  const copy = DSH_PAGE_COPY[variant]?.[locale] || DSH_PAGE_COPY.success[locale];
  const labels = DSH_PAGE_LABELS[locale];
  const safeTitle = escapeHtml(copy.title);
  const safeMessage = escapeHtml(copy.message);
  const success = variant === 'success';
  const mark = success
    ? '<path d="M20 6 9 17l-5-5" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>'
    : '<path d="M18 6 6 18M6 6l12 12" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/>';
  res.writeHead(status, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(`<!doctype html>
<html lang="${locale}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${safeTitle} · LKLK</title>
<style>
  html,body { margin:0; padding:0; height:100%; }
  ${AUTH_PAGE_STYLES}
</style>
</head>
<body>
  <main class="account-auth-shell">
    <canvas class="account-auth-dots" aria-hidden="true"></canvas>
    <div class="account-auth-topbar">
      <span class="account-auth-brand"><img src="${AUTH_PAGE_ICON}" alt=""><b>LKLK</b></span>
      <span class="account-auth-topbar-note">${escapeHtml(labels.topbar)}</span>
    </div>
    <div class="account-auth-scroll">
      <header class="account-auth-head">
        <p class="account-auth-eyebrow">${escapeHtml(labels.eyebrow)}</p>
        <h1>${escapeHtml(success ? labels.heading : labels.failureHeading)}</h1>
      </header>
      <section class="account-auth-card">
        <div class="account-auth-result" role="status">
          <span class="account-auth-result-icon${success ? ' account-auth-result-ok' : ' account-auth-result-error'}" aria-hidden="true"><svg viewBox="0 0 24 24">${mark}</svg></span>
          <h2 class="account-auth-result-title">${safeTitle}</h2>
          <p class="account-auth-result-body">${safeMessage}</p>
          <p class="account-auth-result-body">${escapeHtml(labels.hint)}</p>
        </div>
      </section>
      <footer class="account-auth-footer">
        <button type="button" class="account-auth-button account-auth-button-ghost" onclick="window.close()">${escapeHtml(labels.close)}</button>
      </footer>
    </div>
  </main>
  <script>
  document.querySelectorAll('.account-auth-dots').forEach((canvas) => {
    const context = canvas.getContext('2d');
    if (!context) return;
    const spacing = 30;
    const pointer = { x: -1000, y: -1000 };
    let width = 0;
    let height = 0;
    let dots = [];
    const host = canvas.parentElement;

    const resize = () => {
      const rect = (host || canvas).getBoundingClientRect();
      const pixelRatio = Math.min(window.devicePixelRatio || 1, 2);
      const nextWidth = host ? host.clientWidth : rect.width;
      const nextHeight = Math.max(host ? host.clientHeight : rect.height, host ? host.scrollHeight : rect.height);
      if (nextWidth === width && nextHeight === height) return;
      width = nextWidth;
      height = nextHeight;
      canvas.style.width = width + 'px';
      canvas.style.height = height + 'px';
      canvas.width = Math.round(width * pixelRatio);
      canvas.height = Math.round(height * pixelRatio);
      context.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
      dots = [];
      for (let y = spacing / 2; y < height; y += spacing) {
        for (let x = spacing / 2; x < width; x += spacing) dots.push({ x, y });
      }
    };

    const handlePointerMove = (event) => {
      const rect = (host || canvas).getBoundingClientRect();
      pointer.x = event.clientX - rect.left;
      pointer.y = event.clientY - rect.top + (host ? host.scrollTop : 0);
    };
    const clearPointer = () => { pointer.x = -1000; pointer.y = -1000; };

    const draw = (time) => {
      if (!canvas.offsetParent) { requestAnimationFrame(draw); return; }
      context.clearRect(0, 0, width, height);
      for (const dot of dots) {
        const dx = dot.x - pointer.x;
        const dy = dot.y - pointer.y;
        const distance = Math.sqrt(dx * dx + dy * dy);
        const influence = Math.max(0, 1 - distance / 180);
        const phase = dot.x * 0.012 + dot.y * 0.009;
        const driftX = Math.sin(time * 0.0014 + phase) * 1.15;
        const driftY = Math.cos(time * 0.0011 + phase * 1.3) * 0.85;
        const radius = Math.max(0.5, 1.04 + influence * 0.5);
        const alpha = Math.max(0.1, 0.24 + influence * 0.46);
        context.beginPath();
        context.arc(dot.x + driftX, dot.y + driftY, radius, 0, Math.PI * 2);
        context.fillStyle = 'rgba(255, 255, 255, ' + alpha + ')';
        context.fill();
      }
      requestAnimationFrame(draw);
    };

    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(host || canvas);
    window.addEventListener('pointermove', handlePointerMove, { passive: true });
    window.addEventListener('pointerleave', clearPointer);
    requestAnimationFrame(draw);
  });
</script>
</body>
</html>`);
}

const base64url = (bytes) => Buffer.from(bytes).toString('base64url');
