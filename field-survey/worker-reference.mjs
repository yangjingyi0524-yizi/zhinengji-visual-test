const roles=['操机工','外协工厂老板','其他'];
const {limits,positive:tags,negative:negativeTags}=RULES;
const json=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'}});
const ids=CATALOG.map(group=>group.map(x=>x.id));
const allowed=(values,options,max)=>Array.isArray(values)&&values.length<=max&&new Set(values).size===values.length&&values.every(x=>options.includes(x));
const validOptionalReason=(row,options)=>row===undefined||(row&&allowed(row.tags,options,options.length)&&typeof row.note==='string'&&row.note.length<=600);
function valid(a) {
  return a&&roles.includes(a.role)&&Array.isArray(a.first)&&a.first.length===3&&a.first.every((x,i)=>
    x&&ids[i].includes(x.id)&&allowed(x.tags,tags,tags.length)&&typeof x.note==='string'&&x.note.length<=600&&(x.tags.length||x.note.trim()))&&
    allowed(a.compare,a.first.map(x=>x.id),limits.compare)&&a.compare.length>=1&&allowed(a.like,ids[3],limits.like)&&allowed(a.reject,ids[3],limits.reject)&&
    validOptionalReason(a.likeReason,tags)&&validOptionalReason(a.rejectReason,negativeTags)&&
    a.reject.every(x=>!a.like.includes(x))&&typeof a.noLike==='boolean'&&typeof a.noReject==='boolean'&&
    Boolean(a.like.length)!==a.noLike&&Boolean(a.reject.length)!==a.noReject;
}
function charts(rows) {
  const chart=(title,pool,predicate)=>({title,counts:Object.fromEntries(pool.map(item=>[item.label,rows.filter(a=>predicate(a,item.id)).length]))});
  const list=(title,key)=>chart(title,CATALOG[3],(a,id)=>a[key].includes(id));
  const results=CATALOG.slice(0,3).map((pool,i)=>chart('第 '+(i+1)+' 题',pool,(a,id)=>a.first[i].id===id));
  const compare=CATALOG.slice(0,3).flatMap((pool,i)=>pool.map(x=>({...x,label:'第 '+(i+1)+' 题 '+x.label})));
  const positive=list('最喜欢','like'),negative=list('最不能接受','reject');
  positive.counts['无特别偏好']=rows.filter(a=>a.noLike).length;
  negative.counts['都能接受']=rows.filter(a=>a.noReject).length;
  return [...results,chart('第 4 题 · 入围图',compare,(a,id)=>a.compare.includes(id)),positive,negative,
    chart('前三题 · 喜欢的原因',tags.map(tag=>({id:tag,label:tag})),(a,id)=>a.first.some(x=>x.tags.includes(id))),
    chart('最喜欢 · 原因',tags.map(tag=>({id:tag,label:tag})),(a,id)=>a.likeReason?.tags.includes(id)),
    chart('最不能接受 · 原因',negativeTags.map(tag=>({id:tag,label:tag})),(a,id)=>a.rejectReason?.tags.includes(id))];
}
async function equal(a,b) {
  if(typeof a!=='string'||typeof b!=='string'||!b) return false;
  const encoder=new TextEncoder();
  const [x,y]=await Promise.all([a,b].map(async s=>new Uint8Array(await crypto.subtle.digest('SHA-256',encoder.encode(s)))));
  let mismatch=0;
  for(let i=0;i<x.length;i++) mismatch|=x[i]^y[i];
  return mismatch===0;
}
export default {async fetch(request,env) {
  const url=new URL(request.url);
  try {
    if(request.method==='GET'){
      const path=['/','/admin'].includes(url.pathname)?'/index.html':url.pathname;
      if(!Object.hasOwn(FILES,path)) return json({error:'页面不存在'},404);
      const file=FILES[path];
      const image=file.type.startsWith('image/');
      return new Response(image?Uint8Array.from(atob(file.data),c=>c.charCodeAt(0)):file.data,{headers:{
        'Content-Type':file.type,'X-Content-Type-Options':'nosniff','Cache-Control':image?'public, max-age=3600':'no-cache'}});
    }
    if(request.method!=='POST'||!['/api/responses','/api/results'].includes(url.pathname)) return json({error:'页面不存在'},404);
    if(request.headers.has('Origin')&&request.headers.get('Origin')!==url.origin) return json({error:'请求来源无效'},403);
    let payload;
    try {const body=await request.text();if(body.length>16000) throw Error();payload=JSON.parse(body);} catch{return json({error:'请求格式无效'},400);}
    if(!payload||typeof payload!=='object') return json({error:'请求格式无效'},400);
    if(url.pathname==='/api/results') {
      if(!await equal(payload.password,env.ADMIN_PASSWORD)) return json({error:'后台口令错误'},401);
      if(payload.role&&!roles.includes(payload.role)) return json({error:'身份无效'},400);
      const {results}=await env.DB.prepare("SELECT id,created_at,answer_json FROM field_responses WHERE (? = '' OR role = ?) ORDER BY created_at DESC")
        .bind(payload.role||'',payload.role||'').all();
      const rows=results.map(({id,created_at,answer_json})=>({id,created_at,answer:JSON.parse(answer_json)}));
      return json({rows,charts:charts(rows.map(x=>x.answer))});
    }
    if(!/^[a-f0-9-]{36}$/i.test(payload.id||'')||!valid(payload.answer)) return json({error:'请检查是否有题目未完成'},400);
    const a=payload.answer, stored=JSON.stringify(a);
    await env.DB.prepare('INSERT OR IGNORE INTO field_responses(id,created_at,role,answer_json) VALUES (?,?,?,?)')
      .bind(payload.id,new Date().toISOString(),a.role,stored).run();
    const row=await env.DB.prepare('SELECT answer_json FROM field_responses WHERE id = ?').bind(payload.id).first();
    if(row?.answer_json!==stored) return json({error:'提交编号已用于另一份答卷'},409);
    return json({id:payload.id});
  } catch(error) {
    console.error(error?.message);
    return json({error:'暂未确认保存，请稍后重试'},503);
  }
}};
