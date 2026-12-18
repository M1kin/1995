// 同源代理：前端把「接口地址」填成 /api 即可，不再被浏览器跨域挡。
// 控制台项目设置里配三个环境变量：BASE_URL / API_KEY / MODEL
// 目录即路由：/api/chat/completions
export async function onRequest(context) {
  const { request } = context || {};
  const env = readEnv(context);
  const cors = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET,POST,OPTIONS',
    'Access-Control-Allow-Headers': 'Authorization,Content-Type',
  };
  if (request && request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
  const base = String(env.BASE_URL || '').replace(/\/+$/, '');
  if (!base) return new Response(JSON.stringify({ error: 'BASE_URL 没配' }), { status: 500, headers: { ...cors, 'Content-Type': 'application/json' } });
  try {
    let body = await request.text();
    /* 控制台的 MODEL 作默认；网页 ③ 填了模型名就以网页为准 */
    if (env.MODEL) {
      try { const o = JSON.parse(body); if (!o.model || o.model === 'auto') { o.model = env.MODEL || 'auto'; body = JSON.stringify(o); } } catch (e) {}
    }
    const r = await fetch(base + '/chat/completions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + (env.API_KEY || '') },
      body,
    });
    const h = new Headers(r.headers);
    Object.entries(cors).forEach(([k, v]) => h.set(k, v));
    return new Response(r.body, { status: r.status, headers: h }); // 保留 SSE 流式
  } catch (e) {
    return new Response(JSON.stringify({ error: '上游没连上：' + (e.message || '') }), { status: 502, headers: { ...cors, 'Content-Type': 'application/json' } });
  }
}

/* 不同版本把变量放在 context.env / 全局 env / process.env，三处都兜一下 */
function readEnv(context) {
  const g = typeof globalThis !== 'undefined' ? globalThis : {};
  const p = typeof process !== 'undefined' && process.env ? process.env : {};
  return Object.assign({}, g.env || {}, (context && context.env) || {}, p);
}
