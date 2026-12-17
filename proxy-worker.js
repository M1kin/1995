// Zport Lite 配套 CORS 代理 · Cloudflare Workers（免费额度足够个人用）
// 作用：官方 LLM API 不允许浏览器直连，这个 Worker 补上 CORS 头并原样转发。
//
// 部署：
//   1. dash.cloudflare.com → Workers 和 Pages → 创建 → 新建 Worker
//   2. 把本文件内容粘进编辑器，部署，得到 https://xxx.workers.dev
//   3. 在 Zport Lite 设置里，「接口地址」填 https://xxx.workers.dev
//      「请求路径」/chat/completions，「模型列表路径」/models，模型名手动填或从列表点选
//
// 换上游：改下面 UPSTREAM 即可
//   OpenAI      https://api.openai.com/v1
//   DeepSeek    https://api.deepseek.com/v1     （DeepSeek 也兼容 /v1 前缀）
//   Moonshot    https://api.moonshot.cn/v1
//   智谱 GLM    https://open.bigmodel.cn/api/paas/v4
//   Ollama      http://你的内网地址:11434/v1    （需 Worker 能访问到，公网部署通常不行）

const UPSTREAM = 'https://api.openai.com/v1';

// 可选：把 Key 只放在 Worker 里，前端就不用填 API Key，避免密钥出现在浏览器。
// 取消下一行注释并填入你的 Key；留空则透传前端传来的 Authorization。
// const INJECT_KEY = 'sk-xxxxxxxx';
const INJECT_KEY = '';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization',
  'Access-Control-Max-Age': '86400'
};

addEventListener('fetch', event => event.respondWith(handle(event.request)));

async function handle(req) {
  // 预检必须在鉴权之前直接放行，否则浏览器根本不会发正式请求
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });

  const u = new URL(req.url);
  const target = UPSTREAM.replace(/\/+$/, '') + u.pathname + u.search;
  const h = new Headers(req.headers);
  h.delete('Host');
  h.delete('Origin');
  h.delete('Referer');
  if (INJECT_KEY) h.set('Authorization', 'Bearer ' + INJECT_KEY);

  try {
    const upstream = await fetch(target, {
      method: req.method,
      headers: h,
      body: (req.method === 'GET' || req.method === 'HEAD') ? undefined : req.body
    });
    // 直接用 upstream.body 透传，不读完整响应 → SSE 流式不会被缓冲
    const headers = new Headers(upstream.headers);
    for (const [k, v] of Object.entries(CORS)) headers.set(k, v);
    headers.set('Vary', 'Origin');
    return new Response(upstream.body, {
      status: upstream.status,
      statusText: upstream.statusText,
      headers
    });
  } catch (err) {
    return new Response(JSON.stringify({ error: { message: '代理转发失败：' + err.message } }), {
      status: 502,
      headers: { ...CORS, 'Content-Type': 'application/json' }
    });
  }
}
