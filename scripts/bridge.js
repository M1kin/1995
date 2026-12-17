// LLM Bridge · 在 GitHub Actions 里运行
// 读取 requests/*.json → 调 LLM API（Key 只在 Secrets 里）→ 写 responses/*.json → 清理请求文件
// 浏览器端只通过 api.github.com（自带 CORS）读写这些文件，全程不碰 Cloudflare / 服务器。
import fs from 'node:fs';
import path from 'node:path';

const REQ = 'requests', RES = 'responses';
fs.mkdirSync(REQ, { recursive: true });
fs.mkdirSync(RES, { recursive: true });

const base = (process.env.LLM_BASE || 'https://api.openai.com/v1').replace(/\/+$/, '');
const key = process.env.LLM_KEY || '';
const defModel = process.env.LLM_MODEL || '';
const pathChat = process.env.LLM_PATH || '/chat/completions';

const files = fs.readdirSync(REQ).filter(f => f.endsWith('.json'));
if (!files.length) { console.log('没有待处理请求'); process.exit(0); }
if (!key) {
  for (const f of files) {
    const req = JSON.parse(fs.readFileSync(path.join(REQ, f), 'utf8'));
    fs.writeFileSync(path.join(RES, f), JSON.stringify({ done: true, error: '未配置仓库 Secret：LLM_KEY' }));
  }
  process.exit(0);
}

for (const f of files) {
  let req;
  try { req = JSON.parse(fs.readFileSync(path.join(REQ, f), 'utf8')); }
  catch { console.log('跳过损坏文件', f); continue; }
  console.log('处理', f, 'model=', req.model || defModel);
  let out = { done: true };
  try {
    const res = await fetch(base + (pathChat.startsWith('/') ? pathChat : '/' + pathChat), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + key },
      body: JSON.stringify({
        model: req.model || defModel,
        messages: req.messages || [],
        temperature: req.temperature ?? 0.7,
        max_tokens: req.max_tokens || 2048,
        stream: false
      })
    });
    const txt = await res.text();
    let j = {}; try { j = JSON.parse(txt); } catch {}
    if (!res.ok) out.error = 'HTTP ' + res.status + ' · ' + (j?.error?.message || txt.slice(0, 240));
    else out.content = j?.choices?.[0]?.message?.content ?? j?.content ?? '';
    if (!out.content && !out.error) out.error = '接口没有返回内容';
  } catch (e) { out.error = '代理转发失败：' + e.message; }
  fs.writeFileSync(path.join(RES, f), JSON.stringify(out));
  fs.unlinkSync(path.join(REQ, f));   // 处理完即删除，避免重复触发
  console.log('完成', f, out.error ? ('错误 ' + out.error) : ('内容 ' + out.content.length + ' 字'));
}
