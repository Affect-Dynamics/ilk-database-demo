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
