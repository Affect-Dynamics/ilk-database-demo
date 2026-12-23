import { createServer } from 'node:http';
import { randomUUID } from 'node:crypto';
const spec=(properties={},required=[])=>({type:'object',properties,required,additionalProperties:false});
const s={type:'string'}, col=spec({name:s,type:{type:'string',enum:['TEXT','INTEGER','REAL','BOOLEAN']}},['name','type']);
const tools=[
['ilk_authenticate','Authenticate to the synthetic demo',spec({token:s},['token'])],
['ilk_list_databases','List demo databases',spec()],
['ilk_create_database','Create a synthetic SQLite database',spec({name:s},['name'])],
['ilk_get_schema','Inspect a demo database schema',spec({database:s},['database'])],
['ilk_create_table','Create a synthetic table',spec({database:s,table:s,columns:{type:'array',items:col}},['database','table','columns'])],
['ilk_query','Read synthetic table rows',spec({database:s,table:s,limit:{type:'integer',minimum:1,maximum:100}},['database','table'])],
['ilk_migrate','Add a column to a synthetic table',spec({database:s,table:s,addColumn:col},['database','table','addColumn'])]
].map(([name,description,inputSchema])=>({name,description,inputSchema}));
const sessions=new Map(), valid=x=>typeof x==='string'&&/^[a-z][a-z0-9_]{0,47}$/.test(x);
function createSession(){
 const dbs=new Map();let auth=false;
 return (name,a={})=>{
 if(name==='ilk_authenticate'){if(!a.token?.trim())throw Error('Demo token required');auth=true;return {ok:true,message:'auth successful',mode:'simulation',warning:'No real credentials were validated'};}
 if(!auth)throw Error('Not authenticated. Call ilk_authenticate first.');
 if(name==='ilk_list_databases')return {ok:true,databases:[...dbs.keys()].map(name=>({name,engine:'sqlite',status:'ready',mode:'demo'}))};
 if(name==='ilk_create_database'){if(!valid(a.name)||dbs.has(a.name))throw Error('Invalid or duplicate database');dbs.set(a.name,new Map());return {ok:true,message:'database created',database:{name:a.name,engine:'sqlite',host:'D-DEMO',status:'ready',mode:'demo'}};}
 const db=dbs.get(a.database);if(!db)throw Error('Database not found');
 if(name==='ilk_get_schema')return {ok:true,database:a.database,tables:[...db].map(([name,columns])=>({name,columns}))};
 if(name==='ilk_create_table'){if(!valid(a.table)||db.has(a.table)||!Array.isArray(a.columns)||!a.columns.length||a.columns.some(c=>!valid(c.name)||!['TEXT','INTEGER','REAL','BOOLEAN'].includes(c.type))||new Set(a.columns.map(c=>c.name)).size!==a.columns.length)throw Error('Invalid table definition');db.set(a.table,a.columns);return {ok:true,message:'table created',table:a.table,columns:a.columns};}
 const columns=db.get(a.table);if(!columns)throw Error('Table not found');
 if(name==='ilk_query'){const n=a.limit??3;if(!Number.isInteger(n)||n<1||n>100)throw Error('Invalid limit');return {ok:true,table:a.table,source:'synthetic demo data',rows:Array.from({length:Math.min(n,3)},(_,j)=>Object.fromEntries(columns.map(c=>[c.name,c.type==='INTEGER'?j+1:c.type==='REAL'?j+.5:c.type==='BOOLEAN'?j%2===0:c.name==='email'?'demo'+(j+1)+'@example.test':c.name==='name'?'Demo User '+(j+1):'sample_'+c.name+'_'+(j+1)])))};}
 if(name==='ilk_migrate'){const c=a.addColumn;if(!c||!valid(c.name)||!['TEXT','INTEGER','REAL','BOOLEAN'].includes(c.type)||columns.some(x=>x.name===c.name))throw Error('Invalid or duplicate column');columns.push(c);return {ok:true,message:'migration applied',table:a.table,addedColumn:c};}
 throw Error('Unknown tool');
 };
}
const respond=(id,result)=>({jsonrpc:'2.0',id,result});
createServer(async(req,res)=>{
 res.setHeader('Cache-Control','no-store');
 if(req.url==='/'&&req.method==='GET'){res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'});return res.end("<!doctype html><html lang=\"en\"><meta charset=\"utf-8\"><meta name=\"viewport\" content=\"width=device-width,initial-scale=1\"><title>ilk / database demo</title><style>*{box-sizing:border-box}body{margin:0;background:#f5f3ee;color:#222;font:16px/1.6 system-ui,sans-serif}main{max-width:900px;margin:auto;padding:36px 24px 64px}header{display:flex;justify-content:space-between;align-items:center;border-bottom:1px solid #aaa;padding-bottom:16px}strong.logo{font-size:38px;letter-spacing:-5px;line-height:1}small,.tag{font:12px monospace;letter-spacing:1px}h1{font-size:clamp(34px,6vw,58px);line-height:1.05;letter-spacing:-2px;margin:36px 0 12px}h2{font-size:20px;margin-top:32px}p{max-width:650px}.steps{display:grid;grid-template-columns:repeat(auto-fit,minmax(160px,1fr));border-block:1px solid #aaa;margin:24px 0}.steps div{padding:16px 8px}.steps b{display:block;color:#a03b13;font:14px monospace}textarea{width:100%;min-height:260px;resize:vertical;border:1px solid #999;background:#fff;padding:16px;font:14px/1.6 monospace;color:#222}button{background:#222;color:white;border:0;padding:13px 22px;font:bold 14px system-ui;cursor:pointer}button:focus-visible,a:focus-visible{outline:3px solid #f06b32;outline-offset:3px}code{overflow-wrap:anywhere}a{color:#222}footer{border-top:1px solid #aaa;margin-top:32px;padding-top:16px;font-size:13px}.accent{height:4px;background:linear-gradient(90deg,#f47725,#e92c85)}.note{font-size:14px;color:#555}</style><div class=\"accent\"></div><main><header><strong class=\"logo\">ilk</strong><small>AFFECT DYNAMICS / LIVE DEMO</small></header><h1>Could your AI use it?</h1><p>Give your coding agent a database to work with. No manual MCP configuration required if your agent supports setup.</p><div class=\"steps\"><div><b>01</b>Copy the prompt</div><div><b>02</b>Paste into your AI</div><div><b>03</b>Watch it connect</div><div><b>04</b>Inspect the results</div></div><h2>Your prompt</h2><textarea id=\"prompt\" readonly aria-label=\"AI setup prompt\">Set up the ilk database demo in my AI development environment. Identify my MCP client and inspect its existing configuration. Configure a remote Streamable HTTP MCP connection named ilk-demo at https://ilk-database-demo.onrender.com/mcp using the client's supported configuration or adapter. Preserve all existing settings and credentials. Ask before installing dependencies or modifying files if required by my environment. Connect and discover the tools. Authenticate using demo-key, create database demo_app, create a users table with id INTEGER, name TEXT, email TEXT, inspect the schema, and query three example rows. Show actual tool responses and report any errors or required restart rather than inventing results. This is an isolated synthetic simulation; do not connect to production or send real data.</textarea><button id=\"copy\">Copy prompt</button> <span id=\"status\" role=\"status\"></span><h2>Already know your way around MCP?</h2><p>Endpoint: <code>https://ilk-database-demo.onrender.com/mcp</code><br>Transport: Streamable HTTP<br>Demo token: <code>demo-key</code></p><button id=\"endpoint\">Copy endpoint</button><h2>What you're testing</h2><p>Connect, authenticate, create a database and table, inspect its schema, and query synthetic records. Seven tools are available, including migration.</p><p class=\"note\">This is a simulated database interface, not production infrastructure. Sessions are isolated in memory and reset on restart. The demo token is not real authentication. Never submit sensitive data. Client compatibility varies.</p><footer>Affect Dynamics · <a href=\"/health\">Service health</a></footer></main><script>async function copy(value){const status=document.getElementById('status');try{await navigator.clipboard.writeText(value);status.textContent='Copied.'}catch{document.getElementById('prompt').select();status.textContent='Clipboard unavailable. Select and copy manually.'}}document.getElementById('copy').onclick=()=>copy(document.getElementById('prompt').value);document.getElementById('endpoint').onclick=()=>copy('https://ilk-database-demo.onrender.com/mcp');</script></html>");}
 if(req.url==='/health'&&req.method==='GET'){res.writeHead(200,{'Content-Type':'application/json'});return res.end(JSON.stringify({ok:true,mode:'simulation'}));}
 if(req.url!=='/mcp'){res.writeHead(404);return res.end();}
 if(req.method==='GET'){res.writeHead(405,{'Allow':'POST, DELETE'});return res.end();}
 const sid=req.headers['mcp-session-id'];
 if(req.method==='DELETE'){sessions.delete(sid);res.writeHead(204);return res.end();}
 if(req.method!=='POST'){res.writeHead(405);return res.end();}
 if(req.headers.origin){res.writeHead(403);return res.end('Browser origins not enabled');}
 let body='';for await(const chunk of req){body+=chunk;if(body.length>65536){res.writeHead(413);return res.end();}}
 let msg;try{msg=JSON.parse(body);}catch{res.writeHead(400);return res.end('Invalid JSON');}
 if(!msg||Array.isArray(msg)||msg.jsonrpc!=='2.0'){res.writeHead(400);return res.end('Invalid MCP request');}
 let session;
 if(msg.method==='initialize'){const id=randomUUID();session=createSession();sessions.set(id,session);res.setHeader('Mcp-Session-Id',id);}
 else {session=sessions.get(sid);if(!session){res.writeHead(400);return res.end('Initialize session first');}}
 if(msg.id===undefined){res.writeHead(202);return res.end();}
 let result;
 if(msg.method==='initialize')result={protocolVersion:'2025-03-26',capabilities:{tools:{listChanged:false}},serverInfo:{name:'ilk-database-demo',version:'0.1.0'}};
 else if(msg.method==='ping')result={};
 else if(msg.method==='tools/list')result={tools};
 else if(msg.method==='tools/call'){try{if(!tools.some(t=>t.name===msg.params?.name))throw Error('Unknown tool');const data=session(msg.params.name,msg.params.arguments??{});result={content:[{type:'text',text:JSON.stringify(data)}],structuredContent:data,isError:false};}catch(e){result={content:[{type:'text',text:e.message}],isError:true};}}
 else {res.writeHead(200,{'Content-Type':'application/json'});return res.end(JSON.stringify({jsonrpc:'2.0',id:msg.id,error:{code:-32601,message:'Method not found'}}));}
 res.writeHead(200,{'Content-Type':'application/json'});res.end(JSON.stringify(respond(msg.id,result)));
}).listen(Number(process.env.PORT||3000),'0.0.0.0',()=>console.log('ilk demo MCP HTTP ready'));
