// 目录即路由：/api/models
export async function onRequest(context) {
  const env = readEnv(context);
  const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'GET,OPTIONS' };
  const base = String(env.BASE_URL || '').replace(/\/+$/, '');
  if (!base) return new Response(JSON.stringify({ error: 'BASE_URL 没配' }), { status: 500, headers: { ...cors, 'Content-Type': 'application/json' } });
  try {
    const r = await fetch(base + '/models', { headers: { 'Authorization': 'Bearer ' + (env.API_KEY || '') } });
    const h = new Headers(r.headers);
    Object.entries(cors).forEach(([k, v]) => h.set(k, v));
    return new Response(r.body, { status: r.status, headers: h });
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
