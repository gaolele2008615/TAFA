// Only send a bounded public search phrase. Never send the transcript or a user URL.
const school=/天津市?美术学院|天津美院|天美(?!工作室)|本校|我校|咱们学校|北苑|南苑|天纬路|志成路|咱学校|天津美术大学|\btafa\b/i
const campusTopic=/校区|校园卡|新生报到|校考|食堂|军训|宿舍|招生简章|学费|校历|校史|学校|毕业展/
const otherSchool=/(?:大学|学院|附中|小学|中学|高校|院校)/
const privacy=/隐私|私人|账号|姓名|身份|作者|站长|开发者|个人资料|我家|我住|联系我|我的地址|住址|我在.{0,15}(?:栋|室|号楼)|[a-z0-9]{18}|\d{6,}/i
function clean(q){
 if(privacy.test(q))return ''
 return q.replace(/请帮我|帮我查一下|请问|联网搜索|上网搜一下|告诉我|请查询|请搜索|能不能|帮我|请你|麻烦你/g,' ')
 .replace(/天津市?美术学院|天津美院|天美(?!工作室)|本校|咱们学校|我校|咱学校|\btafa\b/gi,'天津美术学院')
 .replace(/邮政编码|邮递区号/g,'邮编').replace(/北苑/g,'北苑 志成路校区 ').replace(/南苑/g,'南苑 天纬路校区 ')
 .replace(/[^a-zA-Z0-9一-龥 ]/g,' ').replace(/\s+/g,' ').trim()
}
export function plan(messages){
 const q=messages.at(-1).content.trim()
 if(/^(你好|谢谢|你是谁|你叫什么|继续|好的|再见|嗨|hello|hi)[！!？?。 ]*$/i.test(q))return []
 let phrase=clean(q)
 if(!phrase)return []
 const prev=messages.at(-3)?.content||''
 const follow=prev&&q.length<42&&(/^(那|它|这个|那里|还有|具体|他|她|这所|该校|在哪|怎么去|几点|多少钱|什么时候|开放时间)/.test(q)||/呢[?？ ]*$/.test(q))
 const local=school.test(q)||(!otherSchool.test(q)&&(campusTopic.test(q)||(follow&&school.test(prev))||/^(邮编|邮政编码)/.test(q)))
 if(follow){
  let subject=clean(prev)
  if(/北苑|南苑|校区/.test(q))subject=subject.replace(/北苑|南苑|志成路校区|天纬路校区/g,'')
  if(subject&&(!otherSchool.test(q)||school.test(q)))phrase=subject.slice(0,58)+' '+phrase
 }
 if(phrase.length>130)phrase=phrase.slice(0,55)+' '+phrase.slice(-70)
 if(!local)return [phrase]
 const topic=phrase.replace(/天津美术学院/g,' ').replace(/(?:的)?(?:是什么时候|是多少|是什么|有哪些|在哪儿|在哪里|怎么样|多少)|[呢吗呀啊吧]$/g,' ').replace(/\s+/g,' ').trim()
 const base='天津美术学院 '+topic.replace(/(^| )(?:的|那(?=北苑|南苑))/g,' ').trim()
 return ['site:tjarts.edu.cn '+base+(topic.includes('邮编')?' 校区平面图':''),base]
}
function grams(text){
 const parts=text.toLowerCase().replace(/site:tjarts.edu.cn|天津美术学院|天津美院|是多少|是什么|在哪|如何|什么|多少|哪个|哪些|怎么|查询/g,' ').match(/[一-龥]+|[a-z0-9]+/g)||[]
 return [...new Set(parts.flatMap(w=>/^[a-z0-9]/.test(w)?[w]:Array.from({length:w.length-1},(_,i)=>w.slice(i,i+2))))]
}
export async function lookup(queries,post,blocked){
 if(!queries.length)return {state:'未检索',results:[]}
 const terms=grams(queries.at(-1))
 const score=s=>terms.reduce((sum,t)=>sum+Number(s.toLowerCase().includes(t)),0)
 const batches=await Promise.allSettled(queries.map(query=>post('v1/tools/search',{query,count:10},13000)))
 const best=new Map()
 for(const [i,batch] of batches.entries()){
  if(batch.status!=='fulfilled'||!Array.isArray(batch.value?.results))continue
  for(const [rank,row] of batch.value.results.entries()){
   try{
    const u=new URL(row.url)
    if(u.protocol!=='https:'||u.username||u.password||u.port||!/^([a-z0-9-]+\.)+[a-z]{2,}$/i.test(u.hostname)||/ilovetafa|github|vercel\.app/.test(u.hostname))continue
    const official=/(^|\.)tjarts\.edu\.cn$/.test(u.hostname)
    if(queries[i].startsWith('site:')&&!official)continue
    u.hash=''
    const title=String(row.title||'').replace(/<[^>]*>/g,' ').slice(0,100)
    if(!title||blocked(title))continue
    const pieces=[row.summary,row.snippet,typeof row.content==='string'?row.content:'']
      .filter(Boolean).map(s=>String(s).slice(0,5000).replace(/<[^>]*>/g,' ').replace(/邮政编码/g,'邮编'))
      .flatMap(s=>s.split(/[。！？；\n]|(?=电话[：:]|邮箱[：:]|传真[：:]|联系方式[：:])/))
      .map(t=>t.trim()).filter(t=>t&&!blocked(t))
    const lines=[...new Set(pieces)].map((t,n)=>({t,n,weight:score(t)}))
    const selected=lines.sort((a,b)=>b.weight-a.weight).slice(0,7).sort((a,b)=>a.n-b.n)
    const snippet=selected.map(l=>l.t.slice(0,400)).join('。').slice(0,880)
    if(!snippet)continue
    const hits=score(title+' '+snippet)
    const weight=hits*4+score(title)*2+(official?3:0)-rank/10
    if(terms.length&&!hits&&rank>1)continue
    const key=u.href
    if(!best.has(key)||best.get(key).weight<weight)best.set(key,{title,domain:u.hostname,link:official&&!u.search?key:null,snippet,weight,hits})
   }catch{}
  }
 }
 let results=[...best.values()].sort((a,b)=>b.weight-a.weight)
 if(results.some(r=>r.hits))results=results.filter(r=>r.hits)
 // Keep the actual primary source available even if search only found a general page.
 if(queries.length===2&&/邮编|校区平面图/.test(queries[0])&&results.length){
  const link='https://www.tjarts.edu.cn/xxgk1/xqpmt.htm'
  results=results.filter(r=>r.link!==link)
  results.unshift({title:'校区平面图（官网核对资料）',domain:'www.tjarts.edu.cn',link,snippet:'天纬路四号 300141；志成路七号 300402。'})
 }
 results=results.slice(0,8)
 return {state:results.length?'已搜索':batches.some(b=>b.status==='fulfilled')?'无可用结果':'搜索失败',results}
}
