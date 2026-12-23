import http from 'node:http';
import {attach} from '../lib/rain-rooms.js';
const server=http.createServer((req,res)=>{
 res.writeHead(200,{'Content-Type':'application/json','Cache-Control':'no-store'});
 res.end('{"game":"Rainline","protocol":1}');
});
attach(server);
export default server;
