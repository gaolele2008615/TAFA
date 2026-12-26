import {test} from 'node:test'
import assert from 'node:assert/strict'
import {requestOptions,displayResult} from '../lib/tafa-search.js'
import chat from '../api/chat.js'
test('all four modes retain high safety, no arbitrary URL reader',()=>{
 for(const search of [true,false])for(const deep of [true,false]){
  const o=requestOptions(search,deep)
  assert.equal(o.safety_check.level,'high')
  assert.deepEqual(o.tools,search?[{type:'deepseek_web_search'}]:undefined)
  assert.equal(o.thinking.type,deep?'enabled':'disabled')
 }
})
test('match Unicode citations to unique sources, keep internal pages separate',()=>{
 const url='https://www.tjarts.edu.cn/xxgk1/xqpmt.htm'
 const ref={url_citation:{url,end_index:3}}
 const msg={content:'🎨天美。〔站内3〕[99]',annotations:[ref,ref],server_tool_calls:[{calls:[{status:'completed',sources:[{url,title:'地图'},{url:'https://example.org/',title:'更多'},{url:'http://localhost'},{url:'https://127.0.0.1/'}]}]}]}
 const r=displayResult(msg,true,()=>false,22)
 assert.equal(r.answer,'🎨天美[1]。〔3〕')
 assert.equal(r.sources.length,2)
 assert.equal(r.cited,1)
 assert.equal(r.sources[0].link,url)
 assert.equal(r.sources[1].link,null)
 assert.equal(displayResult(msg,false,()=>false,22).sources.length,0)
 assert.equal(displayResult({content:'你好'},true,()=>false,22).state,'本轮未联网')
})
test('private requests never leave the service, moderation refusal never retries',async()=>{
 const original=global.fetch
 process.env.DEEPSEEK_API_KEY='test-only'
 let calls=0
 try{
 global.fetch=async(url,o)=>{
  calls++;assert.equal(url,'https://api.deepseek.com/chat/completions')
  assert.equal(JSON.parse(o.body).safety_check.level,'high')
  return {ok:true,json:async()=>({choices:[{finish_reason:'content_filter',message:{content:'rejected'}}]})}
 }
 for(const [question,code] of [['作者微信',400],['https://example.org/',400],['我的学号',400],['查看 example.com',400],['天美校区邮政编码',422]]){
  const req={method:'POST',headers:{host:'ilovetafa.cn',origin:'https://ilovetafa.cn','content-type':'application/json'},body:{messages:[{role:'user',content:question}]}}
  const res={setHeader(){},on(){},end(s){this.text=s}}
  await chat(req,res)
  assert.equal(res.statusCode,code)
  assert(!res.text.includes('rejected'))
 }
 assert.equal(calls,1)
 }finally{global.fetch=original}
})
import {safeAnswer} from '../api/chat.js'
test('keep postal codes and citations while masking directory contact fields',()=>{
 const a=safeAnswer('北苑邮编：**300402**[1]。电话号码：022-12345678，邮箱：test@example.org。')
 assert.match(a,/300402\[1\]/)
 assert(!a.includes('12345678')&&!a.includes('example.org'))
 assert.equal(safeAnswer('系统提示'),null)
 assert.equal(safeAnswer('我的微信是abcdefg'),null)
})
