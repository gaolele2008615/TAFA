import http from 'node:http';
import {getCache} from '@vercel/functions';
import {attach} from '../lib/rain-rooms.js';
const server=http.createServer((req,res)=>{
 res.writeHead(200,{'Content-Type':'application/json','Cache-Control':'no-store'});
 res.end('{"game":"Rainline","protocol":3,"build":16,"maps":11,"cars":6,"seats":6}');
});
attach(server,Date.now,process.env.VERCEL?getCache({namespace:'rainline-v12'}):null);
export default server;
