#!/usr/bin/env node
import { readFile, writeFile, mkdir, unlink } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';
const endpoint='https://ilk-database-demo.onrender.com/mcp';
const dir=join(homedir(),'.ilk-demo'), file=join(dir,'session.json');
const [cmd,sub,...args]=process.argv.slice(2);
let sid;
async function rpc(method,params={}){
 const r=await fetch(endpoint,{method:'POST',headers:{'Content-Type':'application/json',Accept:'application/json, text/event-stream',...(sid?{'Mcp-Session-Id':sid,'MCP-Protocol-Version':'2025-03-26'}:{})},body:JSON.stringify({jsonrpc:'2.0',id:1,method,params}),signal:AbortSignal.timeout(30000)});
 if(!r.ok)throw Error('HTTP '+r.status+' '+await r.text());
 sid=r.headers.get('mcp-session-id')||sid;
 const j=await r.json();if(j.error)throw Error(j.error.message);return j.result;
}
async function call(name,arguments_={}){const r=await rpc('tools/call',{name,arguments:arguments_});if(r.isError)throw Error(r.content?.[0]?.text||'Tool failed');return r.structuredContent;}
async function load(){try{sid=JSON.parse(await readFile(file,'utf8')).sid;}catch(e){if(e.code!=='ENOENT')throw e;}}
async function close(){if(sid){const r=await fetch(endpoint,{method:'DELETE',headers:{'Mcp-Session-Id':sid},signal:AbortSignal.timeout(30000)});if(!r.ok&&r.status!==404)throw Error('Session close failed: '+r.status);}await unlink(file).catch(e=>{if(e.code!=='ENOENT')throw e;});sid=undefined;return {ok:true,message:'Local session removed'};}
function columns(values){return values.map(v=>{const [name,type,...extra]=v.split(':');if(!name||!type||extra.length)throw Error('Use name:TYPE');return {name,type:type.toUpperCase()};});}
async function main(){
 if(!cmd||cmd==='--help'||cmd==='help')return {commands:['auth','db list','db create NAME','schema DB','table create DB TABLE id:INTEGER name:TEXT email:TEXT','query DB TABLE --limit 3','migrate DB TABLE name:TYPE','logout'],mode:'simulation'};
 if(cmd==='--version')return {version:'0.2.0'};
 await load();
 if(cmd==='logout')return close();
 if(cmd==='auth'){
 if(sid){try{return await call('ilk_authenticate',{token:'demo-key'});}catch(e){if(!/^HTTP (400|404) /.test(e.message))throw e;sid=undefined;}}
 await rpc('initialize',{protocolVersion:'2025-03-26',capabilities:{},clientInfo:{name:'ilk-demo-cli',version:'0.2.0'}});
 const result=await call('ilk_authenticate',{token:'demo-key'});await mkdir(dir,{recursive:true,mode:0o700});await writeFile(file,JSON.stringify({sid}),{mode:0o600});return result;
 }
 if(!sid)throw Error('Run ilk-demo auth first');
 if(cmd==='db'&&sub==='list'&&!args.length)return call('ilk_list_databases');
 if(cmd==='db'&&sub==='create'&&args.length===1)return call('ilk_create_database',{name:args[0]});
 if(cmd==='schema'&&sub&&!args.length)return call('ilk_get_schema',{database:sub});
 if(cmd==='table'&&sub==='create'&&args.length>=3)return call('ilk_create_table',{database:args[0],table:args[1],columns:columns(args.slice(2))});
 if(cmd==='query'&&sub&&args[0]&&(args.length===1||(args.length===3&&args[1]==='--limit')))return call('ilk_query',{database:sub,table:args[0],limit:args.length===3?Number(args[2]):3});
 if(cmd==='migrate'&&sub&&args.length===2)return call('ilk_migrate',{database:sub,table:args[0],addColumn:columns([args[1]])[0]});
 throw Error('Invalid command; run ilk-demo --help');
}
try{console.log(JSON.stringify(await main(),null,2));}catch(e){console.error(JSON.stringify({ok:false,error:e.message}));process.exitCode=1;}
