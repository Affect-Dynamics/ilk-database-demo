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
 const reports=db.prepare('SELECT received,payload FROM environment_reports WHERE received>=? ORDER BY received DESC ').all(Date.now()-30*86400000).map(r=>({received:r.received,...JSON.parse(r.payload)}));
 const totals=db.prepare('SELECT count(*) sessions,coalesce(sum(calls),0) calls,coalesce(sum(failures),0) failures,coalesce(sum(CASE WHEN (steps & 33)=33 THEN 1 ELSE 0 END),0) queried FROM results WHERE started>=?').get(Date.now()-30*86400000);
 if(req.url==='/admin/results.json'){res.writeHead(200,{'Content-Type':'application/json'});return res.end(JSON.stringify({persistent:path!==':memory:',totals,rows,reports}));}
 res.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Content-Security-Policy':"default-src 'none'; style-src 'unsafe-inline'"});
 return res.end(renderDashboard(totals,rows,reports));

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

function renderDashboard(totals,rows,reports){
 const esc=v=>String(v??'Unknown').replace(/[&<>"']/g,x=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[x]));
 const date=v=>Number.isFinite(v)?new Date(v).toISOString().replace('T',' ').slice(0,19)+' UTC':'Unknown';
 const avg=k=>{const v=reports.map(r=>r[k]).filter(Number.isFinite);return v.length?(v.reduce((a,b)=>a+b,0)/v.length).toFixed(1)+' ('+v.length+' reported)':'Unknown';};
 const known=reports.filter(r=>['success','failed','partial'].includes(r.workflow));
 const successes=known.filter(r=>r.workflow==='success').length;
 const metric=(label,value,detail='')=>'<div class="metric"><small>'+esc(label)+'</small><strong>'+esc(value)+'</strong><span>'+esc(detail)+'</span></div>';
 const table=(headers,body)=>'<div class="scroll"><table><thead><tr>'+headers.map(h=>'<th>'+esc(h)+'</th>').join('')+'</tr></thead><tbody>'+body.map(r=>'<tr>'+r.map(v=>'<td>'+esc(v)+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>';
 const breakdown=(title,key)=>{const counts=new Map();for(const r of reports){const k=r[key]??'unknown';counts.set(k,(counts.get(k)||0)+1);}return '<section><h3>'+esc(title)+'</h3>'+([...counts].sort((a,b)=>b[1]-a[1]).map(([k,n])=>'<div class="barlabel"><span>'+esc(k)+'</span><b>'+n+'</b></div><div class="track"><div style="width:'+100*n/Math.max(1,reports.length)+'%"></div></div>').join('')||'<p>No reports</p>')+'</section>';};
 return '<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>ilk / benchmark results</title><style>*{box-sizing:border-box}body{margin:0;background:#f5f3ee;color:#222;font:14px/1.5 system-ui}main{max-width:1500px;margin:auto;padding:28px}header{display:flex;justify-content:space-between;align-items:center;border-bottom:1px solid #aaa;padding-bottom:16px;gap:12px;flex-wrap:wrap}h1{font-size:30px;margin:0}h2{font-size:20px;margin:32px 0 8px}h3{font-size:14px;margin:0 0 12px}p{color:#555}a{color:#222}small{font:12px monospace;text-transform:uppercase}.accent{height:4px;background:linear-gradient(90deg,#f47725,#e92c85)}.metrics,.breakdowns{display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:16px;margin:16px 0}.metric,section{border-top:1px solid #999;padding:12px 0}.metric strong{display:block;font-size:28px;font-weight:600}.metric span{color:#555;font-size:12px}.scroll{overflow-x:auto;border-top:1px solid #aaa}table{border-collapse:collapse;width:100%;white-space:nowrap;font-variant-numeric:tabular-nums}td,th{text-align:left;padding:10px 12px;border-bottom:1px solid #ccc}th{font:12px monospace;background:#e8e5df}tbody tr:nth-child(even){background:#eeebe5}.barlabel{display:flex;justify-content:space-between;gap:8px;margin-top:10px}.track{height:7px;background:#dedad3}.track div{height:100%;background:#b64e27}footer{margin-top:32px;border-top:1px solid #aaa;padding-top:12px;color:#555}</style><div class="accent"></div><main><header><div><small>AFFECT DYNAMICS / ilk</small><h1>Benchmark results</h1></div><a href="/admin/results.json">JSON export</a></header><p>Rolling 30-day window · '+(path===':memory:'?'Volatile storage':'Persistent storage configured')+'</p><h2>Agent-reported outcomes</h2><p>Opt-in, self-reported and unverified. Reports are submissions, not unique users. Missing values are not treated as zero.</p><div class="metrics">'+metric('Reports',reports.length)+metric('Workflow success',known.length?Math.round(100*successes/known.length)+'%':'Unknown',successes+' / '+known.length+' known outcomes')+metric('Mean duration (s)',avg('durationSeconds'))+metric('Mean retries',avg('retryCount'))+metric('Mean interventions',avg('humanInterventions'))+'</div><div class="breakdowns">'+breakdown('Execution method','executionMethod')+breakdown('AI client','client')+breakdown('Operating system','os')+breakdown('Workflow outcome','workflow')+'</div><h2>Environment reports</h2>'+table(['Received UTC','AI client','Client version','Agent version','Model','Provider','OS','Arch','Transport','Execution','Node','npm','Install method','Install outcome','Workflow','Uninstall','Retries','Interventions','Duration (s)'],reports.map(r=>[date(r.received),r.client,r.clientVersion,r.agentVersion,r.model,r.provider,r.os,r.arch,r.transport,r.executionMethod,r.nodeVersion,r.npmVersion,r.install,r.installOutcome,r.workflow,r.uninstall,r.retryCount,r.humanInterventions,r.durationSeconds]))+'<h2>Server-observed activity</h2><p>Independent session telemetry. Not joined to environment reports. MCP/HTTP does not prove native MCP execution.</p><div class="metrics">'+metric('Sessions',totals.sessions)+metric('Authenticated queries',totals.queried)+metric('Tool calls',totals.calls)+metric('Tool errors',totals.failures)+'</div>'+table(['Client','Transport','Started UTC','Calls','Errors','Avg ms','Query','Closed'],rows.map(r=>[r.client,r.transport,date(r.started),r.calls,r.failures,r.calls?Math.round(r.latency/r.calls):null,(r.steps&33)===33?'yes':'no',r.ended?'yes':'no']))+'<footer>Showing up to 500 recent server sessions; environment summaries cover all retained reports in the window.</footer></main></html>';
}
