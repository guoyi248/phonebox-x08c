'use strict';
const assert=require('assert'),fs=require('fs'),path=require('path');
const install=require('./panel');
const style=fs.readFileSync(path.join(__dirname,'panel.css'),'utf8');

exports.setup=(config,quotas,state)=>{
  config.codexBar.providers=['codex','antigravity'];
  config.pages[0].widgets=['codex','antigravity','pc'].map((id,i)=>({
    id,type:i===2?'meters':'quotas',x:4*i,y:0,w:4,h:6,
    options:{providers:i===2?[]:[id],x08cColumn:id}
  }));
  const now=Date.now();
  const codex=quotas.providers.filter(p=>p.id.indexOf('codex@')===0);
  codex.forEach((p,i)=>{
    p.name='账号 '+('0'+(i+1)).slice(-2);
    p.limits.forEach((l,k)=>{l.windowSec=k?604800:18000;delete l.windowMinutes;});
  });
  const bucket=(group,week,percent,minutes)=>({
    label:(week?'Weekly':'5-hour')+' ('+group+')',windowSec:week?604800:18000,
    percent,resetsAt:now+minutes*60000
  });
  quotas.providers.push({id:'antigravity',name:'Antigravity',plan:'Antigravity',updatedAt:now,limits:[
    bucket('Gemini',false,38,125),bucket('Gemini',true,62,3*1440),
    bucket('Claude/GPT',false,84,47),bucket('Claude/GPT',true,29,5*1440)
  ]});
  Object.assign(state.pc,{cpuTemp:54,gpu:{util:23,temp:46},disks:[{name:'C:',usedGb:316,totalGb:512}],
    netDownBps:12300000,netUpBps:860000});
};
exports.inject=(p,data)=>{
  if(p.endsWith('/main.js')){
    const src=data.toString('utf8'),marker='  W.codexbar = W.quotas;';
    if(!src.includes(marker))throw Error('Cannot locate PhoneBox quota widget');
    return Buffer.from(src.replace(marker,()=>'('+install.toString()+')(W,()=>D,()=>hist);\n'+marker));
  }
  if(p.endsWith('/index.html'))return Buffer.from(data.toString('utf8').replace('</head>','<style>'+style+'</style></head>'));
  return data;
};
function send(js,stream){
  return js("window.onAgentStream('state',"+JSON.stringify(JSON.stringify(stream))+");true;");
}
exports.seed=async(js,state,wait)=>{
  await js("window.onAgentStream('open','');true;");
  const stream=JSON.parse(JSON.stringify(state));
  for(let i=1;i<=45;i++){
    stream.pc.seq=i+1;
    stream.pc.cpu=i===45?state.pc.cpu:Math.round(30+12*Math.sin(i*.85)+8*Math.sin(i*2.9)+(i%16===8?39:0));
    stream.pc.gpu.util=i===45?state.pc.gpu.util:Math.round(18+5*Math.sin(i*.71)+8*Math.sin(i*2.1)+(i>19&&i<26?35:0));
    await send(js,stream);
  }
  await wait(300);
};
function readColumns(){
  const all=s=>Array.from(document.querySelectorAll(s));
  const texts=s=>all(s).map(n=>n.innerText);
  return {
    names:texts('.xc-name'),plans:texts('.xc-plan'),usage:texts('.xc-value'),groups:texts('.xc-section-title'),
    rings:texts('.xc-number'),loads:texts('.xc-reading'),meters:texts('.xc-load'),speeds:texts('.xc-rate'),
    trends:all('.xc-trend svg path[stroke-width="2.3"]').length,
    layout:all('.xc').map(n=>n.getBoundingClientRect().toJSON()),
    overflow:all('.xc,.xc-body,.xc-name,.xc-quota,.xc-section,.xc-header,.xc-row,.xc-network').filter(n=>
      n.scrollWidth>n.clientWidth+1||n.scrollHeight>n.clientHeight+1).map(n=>[n.className,n.scrollWidth,n.clientWidth,n.scrollHeight,n.clientHeight]),
    errors:window.__testErrors
  };
}
exports.inspect=async(t,js,state,wait)=>{
  t.preview=await js('('+readColumns.toString()+')()');
  const update=JSON.parse(JSON.stringify(state));update.pc.seq=47;update.pc.cpu=68;
  await send(js,update);await wait(300);
  t.after=await js('('+readColumns.toString()+')()');
};
exports.check=(t,quotas)=>{
  const p=t.preview,rows=quotas.providers.filter(x=>x.id.indexOf('codex@')===0);
  assert.strictEqual(p.layout.length,3);
  p.layout.forEach((r,i)=>{
    assert(r.width>390&&r.height>750&&r.top>=0&&r.bottom<=800&&r.left>=0&&r.right<=1280);
    if(i)assert(r.left>=p.layout[i-1].right);
  });
  assert.deepStrictEqual(p.names,rows.map(x=>x.name));
  assert.deepStrictEqual(p.plans,rows.map(x=>x.plan.replace('ChatGPT ','')));
  assert.deepStrictEqual(p.usage,[].concat(...rows.map(x=>x.limits.map(l=>l.percent+'%'))));
  assert.deepStrictEqual(p.groups,['Gemini','Claude / GPT']);
  assert.deepStrictEqual(p.rings,['38%','62%','84%','29%']);
  assert.deepStrictEqual(p.loads,['37%','23%']);
  assert.deepStrictEqual(p.meters,['44%','62%']);
  assert.deepStrictEqual(p.speeds,['12.30','860']);
  assert.strictEqual(p.trends,2);
  assert.deepStrictEqual(t.after.loads,['68%','23%']);
  assert.deepStrictEqual(t.after.usage,p.usage);assert.deepStrictEqual(t.after.rings,p.rings);
  for(const s of [p,t.after]){assert.deepStrictEqual(s.overflow,[]);assert.deepStrictEqual(s.errors,[]);}
};
