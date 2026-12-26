// An actual stdio client for the published, read-only Knolo MCP server.
import {spawn} from 'node:child_process';
import {createInterface} from 'node:readline';
import {once} from 'node:events';

export async function withServer({bin, config, cwd, env}, run){
  const child=spawn(process.execPath,[bin,'--config',config],{cwd,env,stdio:['pipe','pipe','pipe'],windowsHide:true});
  let seq=0,fail='',done=false;
  const requests=new Map(), serverClosed=once(child,'close');
  const write=m=>child.stdin.write(JSON.stringify({jsonrpc:'2.0',...m})+'\n');
  const stop=e=>{for(const {reject} of requests.values())reject(e);requests.clear();};
  child.on('error',stop);
  child.on('close',code=>{done=true;stop(new Error('Knolo MCP exited '+code+' '+fail.slice(-370)))});
  child.stderr.on('data',b=>{fail=(fail+String(b)).slice(-2048)});
  child.stdin.on('error',stop);
  const input=createInterface({input:child.stdout,crlfDelay:Infinity});
  input.on('line',s=>{
    let v;
    try{v=JSON.parse(s)}catch{stop(new Error('Unexpected output on the MCP channel'));return}
    if(!requests.has(v.id))return;
    const entry=requests.get(v.id);requests.delete(v.id);
    if(v.error)entry.reject(new Error(v.error.message));
    else entry.resolve(v.result);
  });
  const request=(method,params)=>new Promise((resolve,reject)=>{
    const id=++seq;
    if(done){reject(new Error('MCP closed '+fail.slice(-240)));return}
    const timer=setTimeout(()=>{requests.delete(id);reject(new Error(method+' timed out'))},20000);
    requests.set(id,{resolve:r=>{clearTimeout(timer);resolve(r)},reject:e=>{clearTimeout(timer);reject(e)}});
    write({id,method,params});
  });
  try{
    await request('initialize',{protocolVersion:'2025-06-18',capabilities:{},clientInfo:{name:'one-more-unit',version:'1.0.0'}});
    write({method:'notifications/initialized',params:{}});
    const call=async(name,args)=>{
      const r=await request('tools/call',{name,arguments:args});
      if(r.isError)throw new Error((r.content?.[0]?.text||'MCP tool failed').slice(0,230));
      return r.structuredContent??JSON.parse(r.content[0].text);
    };
    return await run(call,request);
  }finally{
    child.stdin.end();
    const timer=setTimeout(()=>child.kill(),1500);
    try{await serverClosed}finally{clearTimeout(timer);input.close()}
  }
}
