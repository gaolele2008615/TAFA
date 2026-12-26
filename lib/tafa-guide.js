import fs from 'node:fs'
import path from 'node:path'
const pages={
  "intro-stage": "首页",
  "school-story": "校园概览",
  "campus-select": "专业与校区",
  "north-campus": "北苑",
  "south-campus": "南苑",
  "info-hub": "入学指南",
  "freshman-page": "新生报到",
  "card-page": "校园卡",
  "textbook-page": "教材",
  "training-page": "军训",
  "dorm-power-page": "空调及用电",
  "tianjin-stage": "发现天津",
  "tianjin-story-page": "天津介绍",
  "tianjin-explore": "天津风景",
  "century-clock": "世纪钟",
  "tianjin-eye": "天津之眼",
  "jiefang-bridge": "解放桥",
  "north-canteen": "北苑食堂",
  "north-parcel": "北苑快递站",
  "north-food": "附近美食与外卖",
  "north-dorm": "北苑住宿",
  "dorm-guide": "宿舍床铺"
}
const html=fs.readFileSync(path.join(process.cwd(),'public/index.html'),'utf8')
const majors=side=>JSON.parse(html.match(new RegExp('const '+side+'Majors = (\\[[^\\]]+\\])'))[1]).join('、')
const guide=Object.entries(pages).map(([id,title],i)=>{
 const section=html.split('id="'+id+'"')[1].split('</section>')[0]
 const copy=Array.from(section.matchAll(/<(h2|h3|p|figcaption|b)\b([^>]*)>([\s\S]*?)<\/\1>/g))
 .filter(m=>!/(contact|notice|majorResult|author|credit)/i.test(m[2]))
 .map(m=>m[3].replace(/<[^>]+>/g,'').replace(/\s+/g,' ').trim()).filter(s=>/[一-龥]/.test(s)&&!/@|微信|投稿|邮箱/.test(s))
 if(id==='campus-select')copy.push('专业查询表：北苑 '+majors('north')+'；南苑 '+majors('south'))
 if(id==='north-campus'||id==='south-campus')copy.push('地图查询：'+new URL(section.match(/class="map-link" href="([^"]+)"/)[1].replaceAll('&amp;','&')).searchParams.get('q'))
 return '〔'+(i+1)+'〕'+title+' '+[...new Set(copy)].join(' ')
}).join('\n')
export {guide,pages}
