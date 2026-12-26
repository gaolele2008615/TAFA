import {test} from 'node:test'
import assert from 'node:assert/strict'
import {plan,lookup} from '../lib/tafa-search.js'
const query=(...parts)=>plan(parts.map(content=>({content})))
test('retain the subject and allow public search beyond the school domain',()=>{
 for(const q of ['天津美术学院的邮政编码是多少','天津市美术学院的邮政编码是什么','天美邮编']){
  const [site,web]=query(q)
  assert.match(site,/site:tjarts.edu.cn.*邮编/)
  assert.equal(web,'天津美术学院 邮编')
 }
 assert.match(query('天美图书馆的闭馆时间')[1],/图书馆的闭馆时间/)
 assert.match(query('南苑的邮编是多少','答复','那北苑呢')[1],/邮编.*志成路/)
 assert.deepEqual(query('中央美术学院的邮编'),['中央美术学院的邮编'])
 assert.deepEqual(query('我的私人地址是什么'),[])
})
test('read long summaries, deduplicate and promote relevant results beyond rank three',async()=>{
 const rows=Array.from({length:7},(_,i)=>({url:'https://www.tjarts.edu.cn/'+i,title:'校园资讯',snippet:'学校公告',summary:i===6?'校史馆位置在天纬路校区。':'校园介绍'}))
 const r=await lookup(query('天美校史馆位置'),async()=>({results:rows}),()=>false)
 assert.equal(r.results.length,1)
 assert.match(r.results[0].snippet,/天纬路/)
})
test('handle unavailable search without pretending success',async()=>{
 const r=await lookup(query('天美邮编'),async()=>{throw Error()},()=>false)
 assert.equal(r.state,'搜索失败')
 assert.equal(r.results.length,0)
})
