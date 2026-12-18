// 同源代理 + 多模型赛跑
// 网页「接口地址」填 /api 即可；控制台配 BASE_URL / API_KEY / MODEL
// 赛跑配置读站点根目录的 race-models.json（可用 RACE_CONFIG_URL 覆盖）
// 没有配置 / 配置关闭 / 只剩一个可用候选 → 自动退回原来的单模型转发，不破坏现有聊天
// 目录即路由：/api/chat/completions

export async function onRequest(context) {
  const { request } = context || {};
  const env = readEnv(context);
  const cors = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET,POST,OPTIONS',
    'Access-Control-Allow-Headers': 'Authorization,Content-Type',
    'Access-Control-Expose-Headers': 'X-Zport-Race,X-Zport-Race-Upstream,X-Zport-Race-Mode',
  };
  if (request && request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });

  const defaultBase = String(env.BASE_URL || '').replace(/\/+$/, '');
  if (!defaultBase) return json({ error: 'BASE_URL 没配' }, 500, cors);

  let body = await request.text();
  try {
    const cfg = await loadConfig(request, env);
    const candidates = cfg ? buildCandidates(cfg, env, defaultBase) : [];
    const raceOn = cfg && cfg.race !== false && candidates.length >= 2;

    if (!raceOn) return legacy(body, env, defaultBase, cors, cfg ? 'single' : 'no-config');

    // 并发探测：谁先完整吐出第一个字，谁生成正文
    const ms = Math.max(1000, Number(env.TIMEOUT_MS) || 8000);
    const maxTok = Math.max(1, Number(cfg.probeMaxTokens || 1));
    const probeBodyFor = (m) => makeProbe(body, m, maxTok);
    const acs = [];
    const tasks = candidates.map((c) => {
      const ac = new AbortController(); acs.push(ac);
      return runProbe(c, probeBodyFor(c.model), ms, ac);
    });
    let winner = null;
    try { winner = await firstFulfilled(tasks); } catch (e) { /* 全挂了就降级 */ }
    acs.forEach((a) => a.abort());

    if (!winner) return legacy(body, env, defaultBase, cors, 'race-fallback');

    const finalBody = rewriteModel(body, winner.model);
    const r = await fetch(winner.base + '/chat/completions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + winner.key },
      body: finalBody,
    });
    const h = new Headers(r.headers);
    Object.entries(cors).forEach(([k, v]) => h.set(k, v));
    h.set('X-Zport-Race', winner.model);
    h.set('X-Zport-Race-Upstream', winner.upstream);
    h.set('X-Zport-Race-Mode', 'race');
    return new Response(r.body, { status: r.status, headers: h }); // SSE 原样流式回传
  } catch (e) {
    return json({ error: '上游没连上：' + (e.message || '') }, 502, cors);
  }
}

/* ---------- 原来的单模型转发，原样保留做降级 ---------- */
async function legacy(body, env, base, cors, mode) {
  let b = body;
  if (env.MODEL) {
    try { const o = JSON.parse(b); if (!o.model || o.model === 'auto') { o.model = env.MODEL; b = JSON.stringify(o); } } catch (e) {}
  }
  const r = await fetch(base + '/chat/completions', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + (env.API_KEY || '') },
    body: b,
  });
  const h = new Headers(r.headers);
  Object.entries(cors).forEach(([k, v]) => h.set(k, v));
  h.set('X-Zport-Race-Mode', mode || 'single');
  return new Response(r.body, { status: r.status, headers: h });
}

/* ---------- 读配置：同源静态文件，拉不到就当没配置 ---------- */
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

/* ---------- 参赛名单：模型 × 上游 × 控制台变量 ---------- */
function buildCandidates(cfg, env, defaultBase) {
  const ups = Array.isArray(cfg.upstreams) ? cfg.upstreams : [];
  const out = [];
  (cfg.models || []).forEach((m) => {
    if (!m || m.enabled === false) return;
    const id = String(m.id || '').trim(); if (!id) return;
    const u = ups.find((x) => x.id === m.upstream) || ups[0] || {};
    const keyEnv = String(u.keyEnv || 'API_KEY');
    const key = String(env[keyEnv] ?? '');
    if (!key) return;                       // 这个上游没在控制台配钥匙，不参赛
    const baseEnv = String(u.baseEnv || '');
    let b = baseEnv ? String(env[baseEnv] || '') : '';
    if (!b) b = String(u.base || '');
    if (!b) b = defaultBase;
    b = b.replace(/\/+$/, '');
    if (!b) return;
    out.push({ model: id, base: b, key, upstream: String(u.id || m.upstream || '') });
  });
  return out.filter((c, i, a) => a.findIndex((x) => x.model === c.model) === i);
}

/* ---------- 探测：极短非流式请求，谁先有效返回谁赢 ---------- */
async function runProbe(c, body, ms, ac) {
  const timer = setTimeout(() => ac.abort(), ms);
  try {
    const r = await fetch(c.base + '/chat/completions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + c.key },
      body, signal: ac.signal,
    });
    if (!r.ok) throw new Error('probe ' + r.status);
    const t = await r.text();
    let o = null; try { o = JSON.parse(t); } catch (e) {}
    if (!o || o.error) throw new Error('probe bad body');
    return c;
  } finally { clearTimeout(timer); }
}

/* 不依赖运行时是否支持 Promise.any */
function firstFulfilled(list) {
  return new Promise((resolve, reject) => {
    if (!list.length) return reject(new Error('no candidates'));
    let left = list.length;
    list.forEach((p) => p.then(
      (v) => resolve(v),
      () => { if (--left === 0) reject(new Error('all probes failed')); }
    ));
  });
}

function makeProbe(body, model, maxTok) {
  let o = {};
  try { o = JSON.parse(body) || {}; } catch (e) { o = { messages: [{ role: 'user', content: 'hi' }] }; }
  o.model = model;
  o.max_tokens = maxTok;
  o.stream = false;
  delete o.stop;
  return JSON.stringify(o);
}

function rewriteModel(body, model) {
  try { const o = JSON.parse(body) || {}; o.model = model; return JSON.stringify(o); }
  catch (e) { return JSON.stringify({ model, messages: [{ role: 'user', content: 'hi' }], stream: true }); }
}

function json(obj, status, cors) {
  return new Response(JSON.stringify(obj), { status, headers: { ...cors, 'Content-Type': 'application/json' } });
}

/* 不同版本把变量放在 context.env / 全局 env / process.env，三处都兜一下 */
function readEnv(context) {
  const g = typeof globalThis !== 'undefined' ? globalThis : {};
  const p = typeof process !== 'undefined' && process.env ? process.env : {};
  return Object.assign({}, g.env || {}, (context && context.env) || {}, p);
}
