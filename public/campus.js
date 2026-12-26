(()=>{
 const names=['首页','校园概览','专业与校区','北苑','南苑','入学指南','新生报到','校园卡','教材','军训','空调及用电','发现天津','天津介绍','天津风景','世纪钟','天津之眼','解放桥','北苑食堂','北苑快递站','附近美食与外卖','北苑住宿','宿舍床铺']
 const ids='intro-stage school-story campus-select north-campus south-campus info-hub freshman-page card-page textbook-page training-page dorm-power-page tianjin-stage tianjin-story-page tianjin-explore century-clock tianjin-eye jiefang-bridge north-canteen north-parcel north-food north-dorm dorm-guide'.split(' ')
 const pages=ids.map((id,i)=>({id,name:names[i]}))
 function cite(reply,answer,close){
  const sources=new Set()
  const clean=answer.replace(/〔(\d{1,2})〕/g,(token,num)=>{
   const p=pages[Number(num)-1]
   if(!p)return token
   sources.add(p);return ''
  }).trim().replace(/(?:来源|参考|出处|站内来源|参考资料|站内参考)[：:]?\s*$/,'').trim()
  if(!sources.size||!clean)return
  // A specific guide page takes precedence over generic navigation.
  if(sources.size>1 && !/校史|概览|创办|更名|院校|学院前身|建筑面积|在校生|推免|本科专业|师范学堂/.test(clean))sources.delete(pages[1])
  reply.textContent=clean
  const links=document.createElement('div')
  links.className='sources'
  for(const p of sources){
   const item=document.createElement('button')
   item.type='button';item.textContent='查看'+p.name+' ↗'
   item.onclick=()=>{
    close()
    const a=document.createElement('a')
    a.dataset.uiNav=p.id;a.hidden=true;document.body.append(a);a.click();a.remove()
   }
   links.append(item)
  }
  reply.append(links)
 }
 window.campusGuide={cite}
})()
