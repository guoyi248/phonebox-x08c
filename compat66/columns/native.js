'use strict';
// Simulated Agent responses only. No tile renderer, stylesheet or HTML override.
const assert=require('assert');
const page=require('./page.json');
const extraPages=require('./three.json').pages;
const balance='¥123.45'; // Fixed fixture. No API key or external requests.
let codex,gravity;

exports.setup=(config,quotas,state)=>{
  // Simulate a cached configuration from before the page override was added.
  assert.strictEqual(extraPages.find(p=>p.id==='music').idleSec,0);
  config.pages=[page,...extraPages.map(p=>{const q={...p};delete q.idleSec;return q;})];
  config.display={...config.display,pageBar:'bar',pageBarSide:'bottom',rotationEnabled:false,
    homePage:'monitor',idleReturnSec:90,switchCountdownSec:0};
  config.shortcuts=require('./three.json').shortcuts.map(({id,label,icon,color})=>({id,label,icon,color}));
  config.codexBar.providers=['codex','antigravity'];
  const now=Date.now();
  codex=quotas.providers.filter(p=>p.id.indexOf('codex@')===0);
  const rows=codex.map((p,i)=>{
    const id=('0'+(i+1)).slice(-2),name='账号 '+id;
    p.id='codex@'+id;
    p.name='Codex · '+name;
    p.plan=p.plan.replace('ChatGPT ','');
    p.source='magpie';
    p.extra=i===1?'当前登录':null;
    p.limits.forEach((l,k)=>{
      l.windowSec=k?604800:18000;
      l.label=k?'Weekly':'5-hour session';
      delete l.windowMinutes;
    });
    const [a,b]=p.limits.map(l=>l.percent);
    return {label:name+' · '+p.plan,num:id,plan:p.plan,active:i===1,left5h:100-a,left7d:100-b};
  });
  function limit(group,weekly,percent,minutes){
    return {label:(weekly?'Weekly':'5-hour')+' ('+group+')',windowSec:weekly?604800:18000,
      percent,resetsAt:now+minutes*60000};
  }
  gravity={id:'antigravity',name:'Antigravity',plan:'反重力',updatedAt:now-60000,limits:[
    limit('Gemini',false,38,125),limit('Gemini',true,62,3*1440),
    limit('Claude/GPT',false,84,47),limit('Claude/GPT',true,29,5*1440)
  ]};
  quotas.providers.push(gravity);
  Object.assign(state.media,{app:'QQ 音乐',playing:false});
  Object.assign(state.pc,{cpuTemp:54,gpu:{util:23,temp:46,vramUsed:3.5,vramTotal:8,name:'GPU'},disks:[{name:'C:',usedGb:316,totalGb:512}],
    netDownBps:12300000,netUpBps:860000});
  return {version:1,items:{
    // Kept at the initial revision on purpose. Both views must read /quotas.
    'codex-accounts':{at:now,data:rows},
    'deepseek-balance':{at:now,data:{value:balance,sub:'充 ¥123.45 · 赠 ¥0.00'}},
    'deepseek-today':{at:now,data:{value:'¥2.34',sub:'估算 · 06:20 起'}}
  }};
};
function send(js,stream){
  return js("window.onAgentStream('state',"+JSON.stringify(JSON.stringify(stream))+");true;");
}
exports.seed=async(js,state,wait)=>{
  await js("window.onAgentStream('open','');true;");
  const stream=JSON.parse(JSON.stringify(state));
  for(let i=1;i<=90;i++){
    stream.pc.seq=i+1;
    stream.pc.cpu=Math.round(30+12*Math.sin(i*.85)+8*Math.sin(i*2.9)+(i%16===8?39:0));
    stream.pc.gpu.util=Math.round(18+5*Math.sin(i*.71)+8*Math.sin(i*2.1)+(i>19&&i<26?35:0));
    stream.pc.netDownBps=Math.round((7+2*Math.sin(i*.41)+Math.sin(i*2.8)+(i>20&&i<30?6:0))*1e6);
    stream.pc.netUpBps=Math.round((.7+.2*Math.sin(i*.6)+(i>34&&i<41?1.8:0))*1e6);
    await send(js,stream);
  }
  await send(js,{...state,pc:{...state.pc,seq:92}});
  await wait(450);
};
function readStock(){
  const grid=document.querySelector('.page .grid');
  const all=s=>Array.from(grid.querySelectorAll(s));
  const text=s=>all(s).map(n=>n.innerText);
  const pv=grid.querySelector('.push-big .pv');
  const stable=all('.q-card,.q-ring,.q-dial svg,.q-dial .fg,.acct-row,.acct-track i,.push-big .pv,.w-chart canvas');
  if(!window.__quotaNodes)window.__quotaNodes=stable;
  const range=document.createRange();
  range.selectNodeContents(pv);
  const amount={box:pv.getBoundingClientRect().toJSON(),text:range.getBoundingClientRect().toJSON(),
    lines:range.getClientRects().length,scrollHeight:pv.scrollHeight,clientHeight:pv.clientHeight};
  return {
    custom:all('.xc,[class^="xc-"]').length,
    rowLayout:all('.acct-row').map(r=>{
      const [a,b,c]=Array.from(r.children).map(n=>n.getBoundingClientRect());
      const rr=r.getBoundingClientRect();
      return a.right<=b.left+1 && b.right<=c.left+1 && Math.abs(b.top-c.top)<2 && Math.abs(a.top-b.top)<4 &&
        c.right<=rr.right+1 && c.bottom<=rr.bottom+1 && c.height>10 && b.width>100 && c.width>100;
    }),
    accounts:text('.acct-row .pl-l').map(s=>s.trim()),values:text('.acct-meter b'),
    bars:all('.acct-track i').map(i=>{
      const m=/^scaleX\(([\d.]+)\)$/.exec(i.style.transform);
      return m?Math.round(100*Number(m[1]))+'%':i.style.transform;
    }),
    titles:text('.q-name'),dots:all('.stack-dot,.q-dot,.q-dots').length,
    markers:all('.q-dial line,.q-dial .pace,.q-dial .pace-outline').length,
    clickable:all('.acct-row[role=button],.acct-row[tabindex],button.acct-row').length,
    arcs:all('.q-ring .fg').length,
    stableNodes:stable.length===window.__quotaNodes.length&&stable.every((n,i)=>n===window.__quotaNodes[i]),
    sizes:all('.q-dial').slice(0,2).map(d=>{
      const r=d.getBoundingClientRect(),m=d.closest('.q-ring').querySelector('.q-meta').getBoundingClientRect();
      return [r.width,r.height,m.top-r.bottom];
    }),
    balance:text('.push-big .pv'),balanceTitle:text('.w-push.ps-big .w-title'),amount,
    rings:text('.q-pct').map(v=>parseInt(v)),loads:text('.s-main'),meters:text('.m-row'),
    fonts:all('.q-pct').map(n=>getComputedStyle(n).fontSize),
    clipped:all('.q-dial svg,.q-pct,.q-label,.q-reset,.q-pace,.pl-l,.pl-v,.push-big .pv').filter(n=>{
      const parent=n.closest('.q-rings-grid .q-ring,.q-card,.push-list,.push-big');
      if(!parent||!n.offsetWidth&&n.nodeName!=='svg')return false;
      const r=n.getBoundingClientRect(),b=parent.getBoundingClientRect();
      return r.right>b.right+1||r.left<b.left-1||r.top<b.top-1||r.bottom>b.bottom+1;
    }).map(n=>n.nodeName),
    charts:all('.w-chart canvas').map(n=>[n.width,n.height]),
    boxes:all('.grid > .w').map(n=>n.getBoundingClientRect().toJSON()),
    overflow:all('.q-card,.push-list,.pl-l,.pl-i,.q-head,.w-chart,.meters,.w-meters,.push-big,.pv').filter(n=>{
      // Chromium 66 includes font leading in scrollHeight. Inspect painted
      // glyphs below for this single line, keeping horizontal clipping strict.
      if(n===pv)return n.scrollWidth>n.clientWidth||amount.lines!==1||
        amount.text.left<amount.box.left-0.5||amount.text.right>amount.box.right+0.5;
      return n.scrollWidth>n.clientWidth+1||n.scrollHeight>n.clientHeight+1;
    }).map(n=>[n.className,n.scrollWidth,n.clientWidth,n.scrollHeight,n.clientHeight]),
    errors:window.__testErrors
  };
}
// Inspect the actual offscreen PNG captured by test66.js at device scale 1.
// This fixture renders light text on a dark card. Require clear space at
// both clipping edges, and enough painted width to include the full amount.
function amountInk(name,amount){
  const file=require('path').join(__dirname,'..','results',name+'.png');
  const image=require('electron').nativeImage.createFromPath(file);
  const {width,height}=image.getSize();
  assert(width===1280&&height===800);
  const data=image.toBitmap(),r=amount.box;
  let top=height,bottom=-1,left=width,right=-1;
  for(let y=Math.ceil(r.top);y<Math.floor(r.bottom);y++){
    for(let x=Math.ceil(r.left);x<Math.floor(r.right);x++){
      const k=4*(y*width+x);
      if(Math.min(data[k],data[k+1],data[k+2])<128)continue;
      top=Math.min(top,y);bottom=Math.max(bottom,y);
      left=Math.min(left,x);right=Math.max(right,x);
    }
  }
  return {topGap:top-r.top,bottomGap:r.bottom-bottom-1,width:right-left+1,height:bottom-top+1};
}
// Provide synthetic lyric responses to the test page, never to a real agent.
function mockLyrics(track){
  const fetchOriginal=window.fetch;
  window.__lyricCalls=[];
  window.fetch=function(url,opts){
    const p=new URL(url,document.baseURI);
    if(p.pathname!=='/agent/api/lyrics')return fetchOriginal.call(window,url,opts);
    window.__lyricCalls.push([p.searchParams.get('qq'),p.searchParams.get('widget')]);
    return Promise.resolve(new Response(JSON.stringify(window.__windowTrack || {
      title:track.title,artist:track.artist,source:'session',lyricStatus:'lrclib',rev:'test-rev',
      lrc:'[offset:100]\n[00:00.00]测试开头\n[00:55.00][01:35.00]测试重复行\n[01:05.00]测试下一行\n'+
        '[01:08.00]测试第 4 行\n[01:11.00]测试第 5 行\n[01:14.00]测试第 6 行\n[01:20.00]测试第 7 行'
    }),{headers:{'Content-Type':'application/json'}}));
  };
}
function readMusic(){
  const root=document.querySelector('.qq66');
  const current=root.querySelector('.qq66-line.current');
  return {
    title:root.querySelector('.qq66-title').textContent,
    note:root.querySelector('.qq66-lyrics-note').textContent,
    row:current&&current.textContent,ms:current&&current.dataset.ms,
    rows:root.querySelectorAll('.qq66-line').length,
      cues:root.querySelectorAll('.qq66-cue').length,transport:!root.querySelector('.m-controls').hidden,
    calls:window.__lyricCalls,errors:window.__testErrors
  };
}
exports.inspect=async(t,js,state,wait,shot)=>{
  const snap=()=>js('('+readStock.toString()+')()');
  const reload=async()=>{
    const first=t.api.length;
    const event={seq:++state.evSeq,kind:'quotas'};
    await js("window.onAgentStream('event',"+JSON.stringify(JSON.stringify(event))+");true;");
    await wait(650);
    const view=await snap();
    view.requests=t.api.slice(first).map(x=>x[0]);
    return view;
  };
  t.preview=await snap();
  t.amountInk=[amountInk('native-columns',t.preview.amount)];
  await js("document.querySelector('.acct-row').click();true;");
  await wait(400);
  t.afterClick=await snap();
  // 02 is active initially despite 01 being first. The push summary stays stale.
  codex[1].extra=null;
  codex[0].extra='当前登录';
  t.switched=await reload();
  await shot('native-columns-02');
  t.amountInk.push(amountInk('native-columns-02',t.switched.amount));
  // Change readings independently of the active account and push an identical copy.
  const first=codex[0].limits,ag=gravity.limits[0];
  const saved=[first[0].percent,first[1].percent,ag.percent];
  [first[0].percent,first[1].percent,ag.percent]=[44,19,22];
  await js(`(function(){
    const arc=document.querySelector('.q-dial .fg'), bar=document.querySelector('.acct-track i');
    const samples=window.__arcSamples=[];
    const start=performance.now();
    function sample(){
      samples.push([parseFloat(getComputedStyle(arc).strokeDashoffset),getComputedStyle(bar).transform]);
      if(performance.now()-start<580)requestAnimationFrame(sample);
    }
    sample();
  })();true;`);
  t.changed=await reload();
  t.transition=await js('[0,1].map(i=>new Set(window.__arcSamples.map(row=>row[i])).size)');
  t.repeated=await reload();
  [first[0].percent,first[1].percent,ag.percent]=saved;
  codex[0].extra=null;
  codex[1].extra='当前登录';
  t.restored=await reload();
  await send(js,{...state,pc:{...state.pc,seq:93,cpu:68}});
  await wait(300);
  t.after=await snap();
  await js("document.querySelectorAll('#dots .dot')[1].click();true;");
  await wait(850);
  t.procs66=await js(`(function(){
    const keys=Array.from(document.querySelectorAll('.w-shortcuts .deck-grid .key'));
    return {sort:document.querySelector('.w-processes .seg .on').textContent,
      labels:keys.map(k=>k.querySelector('.k-label').textContent),
      fits:keys.every(k=>{const r=k.getBoundingClientRect();return r.width>160&&r.height>75&&r.left>=630&&r.right<=1280&&r.top>=0&&r.bottom<=750;})};
  })()`);
  await shot('native-columns-procs');

  // Use the actual page switch and the widget's request path, with no music service.
  await js('('+mockLyrics.toString()+')('+JSON.stringify(state.media)+');true;');
  await js("document.querySelectorAll('#dots .dot')[2].click();true;");
  await wait(1000);
  const music=()=>js('('+readMusic.toString()+')()');
  t.music=await music();
  await shot('native-columns-lyrics');
  // The paused fake session seeks to the next timestamp and then a repeated line.
  for(const posMs of [64950,96000]){
    state.media.posMs=posMs;
    await send(js,state);
    await wait(220);
    t['music'+posMs]=await music();
  }
  // No QQ session: never use a browser's timeline or send playback commands to it.
  const pcSong={...state.media};
  const start=t.api.length;
  const windowTrack={title:'A long title in the window without a session',artist:'X08C',source:'window',
    signal:true,lyricStatus:'local',rev:'window1',lrc:'[00:00]第一行\n[00:15]对时\n[00:15.55]跟随\n[00:38]第四行'};
  await js('window.__windowTrack='+JSON.stringify(windowTrack)+';true;');
  state.media={...state.media,app:'Edge',title:'Browser',posMs:39000};
  await send(js,state);
  await wait(800);
  t.sheet=await music();
  await js("document.querySelectorAll('.qq66-cue')[1].click();true;");
  t.align=await music();
  await wait(1250);
  await js("document.querySelector('.qq66-clock').click();true;");
  t.pause=await music();
  await js("document.querySelector('.qq66-browse').click();true;");
  t.browse=await music();
  t.controlDuringFallback=t.api.slice(start).some(x=>x[0].indexOf('/api/media/')!==-1);
  const view=()=>js(`(function(){
    const r=document.querySelector('.qq66-rotor');
    return {page:Array.from(document.querySelectorAll('#dots .dot')).findIndex(d=>d.classList.contains('on')),
      turn:r.classList.contains('turning'),angle:parseFloat(r.style.transform.slice(7))||0,errors:window.__testErrors};
  })()`);
  await js('window.__windowTrack=null;true;');
  state.media={...pcSong,playing:true};
  await send(js,state);
  await wait(700);
  t.spin=await view();
  await wait(500);
  t.spin2=await view();
  state.media.playing=false;
  await send(js,state);
  await wait(330);
  t.freeze=await view();
  // Fast-forward the idle clock, leaving the independent animation clock untouched.
  await js('window.__realNow=Date.now;Date.now=()=>window.__realNow()+120000;true;');
  await wait(1800);
  t.musicAfterIdle=await view();
  state.media.playing=true;
  await send(js,state);
  await wait(650);
  t.resume=await view();
  await js("window.onAppPause(true);true;");
  await wait(400);
  t.background=await view();
  await js("window.onAppPause(false);window.onAndroidKey('prev');true;");
  await wait(650);
  t.manualExit=await view();
  await js('Date.now=()=>window.__realNow()+240000;true;');
  await wait(1900);
  t.processAfterIdle=await view();
  await js('Date.now=window.__realNow;true;');
};
exports.check=(t,quotas)=>{
  const p=t.preview,rows=quotas.providers.filter(x=>x.id.indexOf('codex@')===0);
  assert.strictEqual(p.custom,0);
  assert.strictEqual(p.boxes.length,9);
  assert.strictEqual(p.boxes.length,page.widgets.length);
  p.boxes.forEach((r,i)=>{
    assert(r.width>(page.widgets[i].w===2?190:390)&&r.height>100&&r.top>=0&&r.bottom<=800&&r.left>=0&&r.right<=1280);
    for(const b of p.boxes.slice(0,i))assert(r.left>=b.right||r.right<=b.left||r.top>=b.bottom||r.bottom<=b.top);
  });
  const box=id=>p.boxes[page.widgets.findIndex(w=>w.id===id)];
  const ag=box('antigravity'),ds=box('deepseek');
  const today=box('today');
  assert(ag.left===ds.left&&ag.right===today.right&&ds.right<today.left&&ag.bottom<ds.top&&today.top===ds.top);
  assert(ds.top===box('accounts').top&&ds.bottom===box('accounts').bottom);
  assert.strictEqual(rows.length,7);
  assert.deepStrictEqual(p.accounts,rows.map(r=>r.name.slice(-2)+' · '+r.plan));
  const left=[].concat(...rows.map(r=>r.limits.map(l=>(100-l.percent)+'%')));
  assert.deepStrictEqual(p.values,left);
  assert.deepStrictEqual(p.bars,left);
  assert(p.rowLayout.length===7 && p.rowLayout.every(Boolean),'5h and weekly meters must be on the same row as the account');
  assert.deepStrictEqual(p.balance,[balance,'¥2.34']);
  assert(/DeepSeek/i.test(p.balanceTitle[0]));
  assert.deepStrictEqual(t.after.amount.box,p.amount.box);
  assert.deepStrictEqual(t.after.amount.text,p.amount.text);
  for(const ink of t.amountInk){
    assert(ink.topGap>=1&&ink.bottomGap>=1,'balance touches a vertical clipping edge');
    assert(ink.width>=p.amount.text.width*0.9&&ink.height>=p.amount.box.height*0.4,
      'balance not fully painted');
  }
  assert.strictEqual(t.start.pages,3);
  assert.strictEqual(t.start.dots,3,'page navigation must survive removal of account dots');
  const changed=['56%','81%'].concat(left.slice(2));
  function checkFrame(s,active,rings,values){
    assert.strictEqual(s.dots,0);
    assert.strictEqual(s.markers,0);
    assert.strictEqual(s.clickable,0);
    assert.strictEqual(s.arcs,6);
    assert(s.sizes.length===2&&s.sizes.every(([width,height,below])=>width>165&&height>165&&below>=-1));
    assert.deepStrictEqual(s.titles,[rows[active].name,'Antigravity']);
    assert.deepStrictEqual(s.rings,rings);
    assert.deepStrictEqual(s.values,values);
    assert.deepStrictEqual(s.bars,values);
    assert(s.stableNodes,'refresh replaced quota, account, chart or balance nodes');
    assert.deepStrictEqual(s.overflow,[]);
    assert.deepStrictEqual(s.clipped,[]);
    assert.deepStrictEqual(s.errors,[]);
    if(s.requests){
      assert(s.requests.includes('/agent/api/quotas'),'did not fetch the new snapshot');
      assert(!s.requests.some(p=>/\/(config|work|calendar|weather|llamaswap)$/.test(p)), 'unexpected full refresh');
    }
  }
  for(const s of [p,t.afterClick,t.restored,t.after])checkFrame(s,1,[0,84,62,38,16,71],left);
  checkFrame(t.switched,0,[77,96,62,38,16,71],left);
  assert(t.transition.every(n=>n>=3),'expected intermediate frames for both SVG and account meter');
  for(const s of [t.changed,t.repeated])checkFrame(s,0,[56,81,78,38,16,71],changed);
  assert.strictEqual(t.procs66.sort,'RAM');
  assert.deepStrictEqual(t.procs66.labels,require('./three.json').shortcuts.map(s=>s.label));
  assert(t.procs66.fits);
  assert(t.sheet.cues===4 && t.sheet.rows===0 && !t.sheet.transport);
  assert(t.align.row==='对时' && t.pause.row==='跟随' && t.pause.note.includes('已暂停'));
  assert(t.browse.cues===4 && !t.controlDuringFallback);
  assert.deepStrictEqual(t.browse.errors,[]);
  assert(t.spin.turn && t.spin2.angle>t.spin.angle && t.spin2.angle-t.spin.angle<8,'playing disc');
  assert(!t.freeze.turn && t.freeze.angle===t.musicAfterIdle.angle && t.musicAfterIdle.page===2,'paused music must stay');
  assert(t.resume.turn && t.resume.angle>t.freeze.angle,'resume from held angle');
  assert(!t.background.turn && !t.manualExit.turn && t.manualExit.page===1,'no rotation off page');
  assert(!t.processAfterIdle.turn && t.processAfterIdle.page===0,'process page retains timed return');
  assert.deepStrictEqual(t.processAfterIdle.errors,[]);
  assert.deepStrictEqual(t.after.balance,p.balance);
  assert.strictEqual(p.charts.length,3);
  assert(p.fonts.every(x=>parseFloat(x)>30));
  assert(p.charts.every(([w,h])=>w>0&&h>0));
  assert(p.loads[0].includes('37')&&t.after.loads[0].includes('68'));
  for(const [song,text,ms] of [[t.music,'测试重复行','54900'],[t.music64950,'测试下一行','64900'],[t.music96000,'测试重复行','94900']]){
    assert.strictEqual(song.title,'PhoneBox');
    assert.strictEqual(song.row,text);
    assert.strictEqual(song.ms,ms);
    assert(song.rows>0&&song.rows<=6,'too many lyric nodes retained');
    assert(song.note.includes('LRCLIB'));
    assert.deepStrictEqual(song.calls,[['1','music/qq']]);
    assert.deepStrictEqual(song.errors,[]);
  }
};
