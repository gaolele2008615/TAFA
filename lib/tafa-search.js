// Only DeepSeek executes web searches. No URL supplied by a client or model is fetched here.
export function requestOptions(search,deep){
 return {model:'deepseek-flash',stream:false,safety_check:{level:'high'},
  thinking:{type:deep?'enabled':'disabled'},
  ...(deep?{reasoning_effort:'high'}:{}),
  ...(search?{tools:[{type:'deepseek_web_search'}]}:{}),
  max_tokens:deep?5500:2000}
}

export function displayResult(message,search,blocked,pageCount){
 const calls=search?(message.server_tool_calls||[]).flatMap(step=>step.calls||[]):[]
 const successful=calls.filter(c=>c.status==='completed')
 const pool=successful.flatMap(c=>[...(c.sources||[]),...(c.page?[c.page]:[])])
 const sources=[],seen=new Map()
 function add(raw){
  try{
   const u=new URL(raw.url)
   if(!search||u.protocol!=='https:'||u.port||u.username||u.password||
      !/^([a-z0-9-]+\.)+[a-z]{2,}$/.test(u.hostname)||
      /(^|\.)(localhost|internal|local|ilovetafa\.cn|vercel\.app|github\.com)$/.test(u.hostname))return
   u.hash=''
   if(seen.has(u.href))return seen.get(u.href)
   if(sources.length>=30)return
   const title=String(raw.title||'').replace(/<[^>]*>/g,'').replace(/[\u0000-\u001f\u202a-\u202e\u2066-\u2069]/g,' ').trim().slice(0,110)
   const campus=/(^|\.)tjarts\.edu\.cn$/.test(u.hostname)
   // External titles are readable, but only unparameterized campus pages become active links.
   const link=campus&&!u.search&&/^\/[a-z0-9_./-]*$/i.test(u.pathname)?u.href:null
   const id=sources.push({domain:u.hostname,title:!title||blocked(title)?'网页资料':title,link})
   seen.set(u.href,id)
   return id
  }catch{return}
 }
 // Annotation offsets count Unicode code points, not UTF-16 code units.
 const chars=Array.from(message.content||''),marks=new Map()
 if(search)for(const annotation of message.annotations||[]){
  const ref=annotation.url_citation
  if(!ref||!Number.isInteger(ref.end_index)||ref.end_index<1||ref.end_index>chars.length)continue
  const id=add(pool.find(s=>s.url===ref.url)||ref)
  if(!id)continue
  if(!marks.has(ref.end_index))marks.set(ref.end_index,new Set())
  marks.get(ref.end_index).add(id)
 }
 const cited=sources.length
 for(const row of pool)add(row)
 // Keep only provider citations and explicit local guide references.
 let answer=chars.map((c,i)=>c+(marks.has(i+1)?[...marks.get(i+1)].map(n=>'【引'+n+'】').join(''):'')).join('')
 answer=answer.replace(/[〔【\[]\s*(站内|网页|网络)?\s*(\d{1,2})\s*[〕】\]]/g,(_,kind,id)=>{
  if(kind==='站内'&&+id>0&&+id<=pageCount)return '〔'+id+'〕'
  return ''
 }).replace(/【引(\d+)】/g,(_,id)=>+id>0&&+id<=cited?'['+id+']':'').trim()
 const state=!search?'已关闭':sources.length?'已搜索':successful.length?'无可用结果':calls.length?'搜索失败':'本轮未联网'
 return {answer,sources,state,cited,steps:successful.length}
}
