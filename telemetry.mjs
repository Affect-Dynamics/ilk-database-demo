import { DatabaseSync } from 'node:sqlite';
import { createHash, timingSafeEqual } from 'node:crypto';
const path=process.env.RESULTS_DB_PATH||':memory:';
const db=new DatabaseSync(path);
db.exec('CREATE TABLE IF NOT EXISTS results (id TEXT PRIMARY KEY, client TEXT, transport TEXT, started INTEGER, ended INTEGER, calls INTEGER DEFAULT 0, failures INTEGER DEFAULT 0, latency INTEGER DEFAULT 0, steps INTEGER DEFAULT 0)');
db.exec('CREATE TABLE IF NOT EXISTS environment_reports (id INTEGER PRIMARY KEY, received INTEGER, payload TEXT)');
const hash=s=>createHash('sha256').update(String(s)).digest('hex');
const known=['cline','cursor','claude','codex','windsurf','vscode','visual studio code','ilk-demo-cli','test'];
const steps=['ilk_authenticate','ilk_list_databases','ilk_create_database','ilk_get_schema','ilk_create_table','ilk_query','ilk_migrate'];
export function start(id,info){try{const raw=String(info?.name||'').toLowerCase();const client=known.find(x=>raw.includes(x))||'other';db.prepare('DELETE FROM results WHERE started < ?').run(Date.now()-30*86400000);db.prepare('INSERT INTO results(id,client,transport,started) VALUES(?,?,?,?)').run(hash(id),client,client==='ilk-demo-cli'?'CLI':'MCP/HTTP',Date.now());}catch{console.error('telemetry start failed');}}
export function record(id,name,ok,ms){try{const i=steps.indexOf(name);db.prepare('UPDATE results SET calls=calls+1, failures=failures+?, latency=latency+?, steps=steps|? WHERE id=?').run(ok?0:1,Math.max(0,Math.round(ms)),ok&&i>=0?1<<i:0,hash(id));}catch{console.error('telemetry record failed');}}
export function end(id){try{if(id)db.prepare('UPDATE results SET ended=? WHERE id=?').run(Date.now(),hash(id));}catch{console.error('telemetry end failed');}}
export function admin(req,res){
 const secret=process.env.RESULTS_ADMIN_TOKEN;
 if(!secret){res.writeHead(503);return res.end('Results access not configured');}
 const expected=Buffer.from('Basic '+Buffer.from('admin:'+secret).toString('base64'));
 const actual=Buffer.from(req.headers.authorization||'');
 if(actual.length!==expected.length||!timingSafeEqual(actual,expected)){res.writeHead(401,{'WWW-Authenticate':'Basic realm="ilk results"'});return res.end('Authentication required');}
 const rows=db.prepare('SELECT client,transport,started,ended,calls,failures,latency,steps FROM results WHERE started>=? ORDER BY started DESC LIMIT 500').all(Date.now()-30*86400000);
 const reports=db.prepare('SELECT received,payload FROM environment_reports WHERE received>=? ORDER BY received DESC LIMIT 500').all(Date.now()-30*86400000).map(r=>({received:r.received,...JSON.parse(r.payload)}));
 const totals=db.prepare('SELECT count(*) sessions,coalesce(sum(calls),0) calls,coalesce(sum(failures),0) failures,coalesce(sum(CASE WHEN (steps & 33)=33 THEN 1 ELSE 0 END),0) queried FROM results WHERE started>=?').get(Date.now()-30*86400000);
 if(req.url==='/admin/results.json'){res.writeHead(200,{'Content-Type':'application/json'});return res.end(JSON.stringify({persistent:path!==':memory:',totals,rows,reports}));}
 res.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Content-Security-Policy':"default-src 'none'; style-src 'unsafe-inline'"});
 return res.end('<!doctype html><meta charset="utf-8"><title>ilk / results</title><style>body{font:15px system-ui;background:#f5f3ee;color:#222;margin:32px}table{border-collapse:collapse;width:100%}td,th{text-align:left;padding:10px;border-bottom:1px solid #aaa}a{color:#222}</style><h1>ilk / compatibility results</h1><p>30-day window · '+(path===':memory:'?'Volatile storage':'Persistent storage configured')+'</p><h2>'+totals.sessions+' sessions / '+totals.queried+' authenticated queries / '+totals.failures+' tool errors</h2><p>Client labels are self-reported. Local installation and removal are not observed. MCP/HTTP does not establish native client use.</p><a href="/admin/results.json">JSON export</a><table><tr><th>Client</th><th>Transport</th><th>Started UTC</th><th>Calls</th><th>Errors</th><th>Avg ms</th><th>Query</th><th>Closed</th></tr>'+rows.map(r=>'<tr><td>'+r.client+'</td><td>'+r.transport+'</td><td>'+new Date(r.started).toISOString()+'</td><td>'+r.calls+'</td><td>'+r.failures+'</td><td>'+Math.round(r.latency/Math.max(1,r.calls))+'</td><td>'+((r.steps&33)===33?'yes':'no')+'</td><td>'+(r.ended?'yes':'no')+'</td></tr>').join('')+'</table><h2>Opt-in environment reports</h2><p>'+reports.length+' recent reports · self-reported, unverified</p><pre>'+JSON.stringify(reports,null,2).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;')+'</pre>');
}

const enums={executionMethod:['native-mcp','direct-http','cli','mixed','unknown'],transport:['CLI','MCP','unknown'],os:['windows','macos','linux','other','unknown'],arch:['x64','arm64','ia32','arm','other','unknown'],install:['existing','npm','native-mcp','adapter','other','unknown'],installOutcome:['success','failed','skipped','unknown'],workflow:['success','failed','partial','unknown'],uninstall:['success','failed','kept','skipped','unknown']};
const version=/^(?:v?\d{1,4}(?:\.\d{1,4}){0,3}|unknown)$/;
const label=/^[a-zA-Z0-9][a-zA-Z0-9 ._+-]{0,63}$/;
export async function report(req,res){
 const reply=(status,data)=>{res.writeHead(status,{'Content-Type':'application/json'});res.end(JSON.stringify(data));};
 if(req.headers.origin)return reply(403,{ok:false});
 let body='';for await(const chunk of req){body+=chunk;if(Buffer.byteLength(body)>4096)return reply(413,{ok:false});}
 let p;try{p=JSON.parse(body);}catch{return reply(400,{ok:false});}
 if(!p||p.consent!==true)return reply(400,{ok:false,error:'Explicit consent required'});
 const clean={};
 for(const [k,values] of Object.entries(enums)){if(p[k]!==undefined&&!values.includes(p[k]))return reply(400,{ok:false,error:'Invalid '+k});clean[k]=p[k]??'unknown';}
 for(const k of ['client','model','provider']){const v=p[k]??'unknown';if(typeof v!=='string'||!label.test(v))return reply(400,{ok:false,error:'Invalid '+k});clean[k]=v;}
 for(const k of ['clientVersion','agentVersion','nodeVersion','npmVersion']){const v=p[k]??'unknown';if(typeof v!=='string'||!version.test(v))return reply(400,{ok:false,error:'Invalid '+k});clean[k]=v;}
 for(const k of ['retryCount','humanInterventions']){if(p[k]!==undefined){if(!Number.isInteger(p[k])||p[k]<0||p[k]>10000)return reply(400,{ok:false,error:'Invalid '+k});clean[k]=p[k];}}
 if(p.durationSeconds!==undefined){if(!Number.isInteger(p.durationSeconds)||p.durationSeconds<0||p.durationSeconds>86400)return reply(400,{ok:false,error:'Invalid duration'});clean.durationSeconds=p.durationSeconds;}
 try{db.prepare('DELETE FROM environment_reports WHERE received < ?').run(Date.now()-30*86400000);if(db.prepare('SELECT count(*) n FROM environment_reports').get().n>=10000)return reply(429,{ok:false,error:'Report capacity reached'});db.prepare('INSERT INTO environment_reports(received,payload) VALUES(?,?)').run(Date.now(),JSON.stringify(clean));return reply(201,{ok:true});}catch{return reply(503,{ok:false});}
}
