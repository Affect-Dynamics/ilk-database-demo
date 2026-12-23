import { DatabaseSync } from 'node:sqlite';
import { createHash, timingSafeEqual } from 'node:crypto';
const path=process.env.RESULTS_DB_PATH||':memory:';
const db=new DatabaseSync(path);
db.exec('CREATE TABLE IF NOT EXISTS results (id TEXT PRIMARY KEY, client TEXT, transport TEXT, started INTEGER, ended INTEGER, calls INTEGER DEFAULT 0, failures INTEGER DEFAULT 0, latency INTEGER DEFAULT 0, steps INTEGER DEFAULT 0)');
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
 const totals=db.prepare('SELECT count(*) sessions,coalesce(sum(calls),0) calls,coalesce(sum(failures),0) failures,coalesce(sum(CASE WHEN (steps & 33)=33 THEN 1 ELSE 0 END),0) queried FROM results WHERE started>=?').get(Date.now()-30*86400000);
 if(req.url==='/admin/results.json'){res.writeHead(200,{'Content-Type':'application/json'});return res.end(JSON.stringify({persistent:path!==':memory:',totals,rows}));}
 res.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Content-Security-Policy':"default-src 'none'; style-src 'unsafe-inline'"});
 return res.end('<!doctype html><meta charset="utf-8"><title>ilk / results</title><style>body{font:15px system-ui;background:#f5f3ee;color:#222;margin:32px}table{border-collapse:collapse;width:100%}td,th{text-align:left;padding:10px;border-bottom:1px solid #aaa}a{color:#222}</style><h1>ilk / compatibility results</h1><p>30-day window · '+(path===':memory:'?'Volatile storage':'Persistent storage configured')+'</p><h2>'+totals.sessions+' sessions / '+totals.queried+' authenticated queries / '+totals.failures+' tool errors</h2><p>Client labels are self-reported. Local installation and removal are not observed. MCP/HTTP does not establish native client use.</p><a href="/admin/results.json">JSON export</a><table><tr><th>Client</th><th>Transport</th><th>Started UTC</th><th>Calls</th><th>Errors</th><th>Avg ms</th><th>Query</th><th>Closed</th></tr>'+rows.map(r=>'<tr><td>'+r.client+'</td><td>'+r.transport+'</td><td>'+new Date(r.started).toISOString()+'</td><td>'+r.calls+'</td><td>'+r.failures+'</td><td>'+Math.round(r.latency/Math.max(1,r.calls))+'</td><td>'+((r.steps&33)===33?'yes':'no')+'</td><td>'+(r.ended?'yes':'no')+'</td></tr>').join('')+'</table>');
}
