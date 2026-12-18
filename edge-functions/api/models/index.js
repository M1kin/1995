// 模型清单转发 + 多上游聚合
// 目录即路由：/api/models
// 能读到 race-models.json 就并发拉各上游 /models 合并（后台终端「本站点通道」一键拉全部靠这个）
// 读不到配置就退回原来的单上游转发，行为不变

export async function onRequest(context) {
  const { request } = context || {};
  const env = readEnv(context);
  const cors = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET,OPTIONS',
    'Access-Control-Allow-Headers': 'Authorization,Content-Type',
    'Access-Control-Expose-Headers': 'X-Zport-Models-Mode',
  };
  if (request && request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });

  const defaultBase = String(env.BASE_URL || '').replace(/\/+$/, '');
  if (!defaultBase) return json({ error: 'BASE_URL 没配' }, 500, cors);

  try {
    const cfg = await loadConfig(request, env);
    const ups = cfg && Array.isArray(cfg.upstreams) ? cfg.upstreams : [];
    if (ups.length < 2) return legacy(defaultBase, env, cors, 'single');

    const jobs = ups.map(async (u) => {
      const keyEnv = String(u.keyEnv || 'API_KEY');
      const key = String(env[keyEnv] ?? '');
      if (!key) return { id: String(u.id || ''), rows: [] };
      const baseEnv = String(u.baseEnv || '');
      let b = baseEnv ? String(env[baseEnv] || '') : '';
      if (!b) b = String(u.base || '');
      if (!b) b = defaultBase;
      b = b.replace(/\/+$/, '');
      try {
        const r = await fetch(b + '/models', { headers: { 'Authorization': 'Bearer ' + key } });
        if (!r.ok) return { id: String(u.id || ''), rows: [] };
        const o = await r.json();
        const arr = Array.isArray(o) ? o : (o && Array.isArray(o.data) ? o.data : []);
        return {
          id: String(u.id || ''),
          rows: arr.map((x) => typeof x === 'string'
            ? { id: x, owned_by: u.id }
            : { ...x, id: String((x && (x.id || x.name)) || ''), owned_by: (x && x.owned_by) || u.id }),
        };
      } catch (e) { return { id: String(u.id || ''), rows: [] }; }
    });
    const res = await Promise.all(jobs);
    const all = [];
    res.forEach((g) => g.rows.forEach((r) => { if (r.id) all.push(r); }));
    const seen = new Set();
    const data = all.filter((r) => { if (seen.has(r.id)) return false; seen.add(r.id); return true; });
    if (!data.length) return new Response(JSON.stringify({ object: 'list', data: [] }), {
      status: 200, headers: { ...cors, 'Content-Type': 'application/json', 'X-Zport-Models-Mode': 'aggregate-empty' },
    });
    return new Response(JSON.stringify({ object: 'list', data }), {
      status: 200, headers: { ...cors, 'Content-Type': 'application/json', 'X-Zport-Models-Mode': 'aggregate' },
    });
  } catch (e) {
    return json({ error: '上游没连上：' + (e.message || '') }, 502, cors);
  }
}

async function legacy(base, env, cors, mode) {
  const r = await fetch(base + '/models', { headers: { 'Authorization': 'Bearer ' + (env.API_KEY || '') } });
  const h = new Headers(r.headers);
  Object.entries(cors).forEach(([k, v]) => h.set(k, v));
  h.set('X-Zport-Models-Mode', mode || 'single');
  return new Response(r.body, { status: r.status, headers: h });
}

async function loadConfig(request, env) {
  let url;
  try { url = String(env.RACE_CONFIG_URL || '') || new URL('/race-models.json', request.url).toString(); }
  catch (e) { return null; }
  try {
    const r = await fetch(url, { headers: { 'Accept': 'application/json' } });
    if (!r.ok) return null;
    const o = await r.json();
    if (!o || !Array.isArray(o.models)) return null;
    return o;
  } catch (e) { return null; }
}

function json(obj, status, cors) {
  return new Response(JSON.stringify(obj), { status, headers: { ...cors, 'Content-Type': 'application/json' } });
}

function readEnv(context) {
  const g = typeof globalThis !== 'undefined' ? globalThis : {};
  const p = typeof process !== 'undefined' && process.env ? process.env : {};
  return Object.assign({}, g.env || {}, (context && context.env) || {}, p);
}
