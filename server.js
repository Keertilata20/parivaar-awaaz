// Dependency-free Node server: static prototype + optional OpenAI-compatible rewrite endpoint.
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const root = path.join(__dirname, 'public');
const port = Number(process.env.PORT || 3000);
const { LLM_API_KEY:key, LLM_BASE_URL:base='https://api.openai.com/v1', LLM_MODEL:model } = process.env;
const types = {'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.svg':'image/svg+xml','.png':'image/png','.jpg':'image/jpeg','.jpeg':'image/jpeg','.webp':'image/webp'};
const systemPrompt = 'Rewrite the family message into clear, simple Hindi in Devanagari for an older reader. Replace English words with common Hindi words where natural. Preserve names, numbers, dates, times, intent, emotional tone and every factual detail. Do not add or remove meaning. Use short natural sentences. Return only the rewritten Hindi text.';
const sendJson = (res,status,payload) => { res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'}); res.end(JSON.stringify(payload)); };
async function rewrite(text) {
  if (!key || !model) return {error:'AI rewrite is not configured'};
  try {
    const response=await fetch(base.replace(/\/$/, '')+'/chat/completions',{
      method:'POST',headers:{'Content-Type':'application/json',Authorization:`Bearer ${key}`},
      body:JSON.stringify({model,messages:[{role:'system',content:systemPrompt},{role:'user',content:text}],temperature:0.2}),
      signal:AbortSignal.timeout(5000),
    });
    if(!response.ok) return {error:`Rewrite provider returned ${response.status}`};
    const data=await response.json();
    const result=(data.choices?.[0]?.message?.content||'').trim();
    if(!result || !/[\u0900-\u097F]/.test(result)) return {error:'No usable Hindi rewrite'};
    return {text:result};
  } catch(error) { return {error:'Rewrite service unavailable'}; }
}

http.createServer(async (req,res)=>{
  const url=new URL(req.url,'http://localhost');
  if(url.pathname==='/api/health') return sendJson(res,200,{ok:true,service:'parivaar-awaaz'});
  if(url.pathname==='/api/status') return sendJson(res,200,{llm:Boolean(key&&model)});
  if(url.pathname==='/api/rewrite'&&req.method==='POST') {
    let raw='';
    req.on('data',chunk=>{raw+=chunk;if(raw.length>12000){req.destroy();}});
    req.on('end',async()=>{
      try { const body=JSON.parse(raw||'{}'); const text=String(body.text||'').trim(); if(!text) return sendJson(res,400,{error:'Message is empty'}); return sendJson(res,200,await rewrite(text)); }
      catch(_){ return sendJson(res,400,{error:'Invalid request'}); }
    });
    return;
  }
  let pathname;
  try { pathname=decodeURIComponent(url.pathname); } catch(_) { res.writeHead(400); return res.end('Bad request'); }
  const relative=pathname==='/'?'index.html':pathname.replace(/^\/+/, '');
  const file=path.resolve(root,relative);
  if(!file.startsWith(root+path.sep)&&file!==root){res.writeHead(403);return res.end('Forbidden');}
  fs.readFile(file,(error,data)=>{
    if(error){res.writeHead(404,{'Content-Type':'text/plain; charset=utf-8'});return res.end('Not found');}
    res.writeHead(200,{'Content-Type':types[path.extname(file)]||'application/octet-stream','X-Content-Type-Options':'nosniff'});res.end(data);
  });
}).listen(port,'0.0.0.0',()=>console.log(`Parivaar Awaaz running on port ${port}`));
