'use strict';
// Electron 3 only. No server, no sockets. Both origins resolve to memory, never to the Internet.
const {app,BrowserWindow,session}=require('electron');
const fs=require('fs'), path=require('path'), assert=require('assert'), URL=require('url').URL;
const here=__dirname, out=path.join(here,'results');
const preview=process.argv.includes('--readme')?require('./columns/readme-preview'):null;
const columnDemo=!!preview||process.argv.includes('--columns');
const sevenDemo=columnDemo||process.argv.includes('--quota-seven');
const quotaDemo=sevenDemo||process.argv.includes('--quota-demo');
const quotaName=preview?'readme-dashboard':columnDemo?'native-columns':sevenDemo?'quota-seven':'quota-demo';
if(!fs.existsSync(out))fs.mkdirSync(out);
app.setPath('userData',path.join(here,'build','electron-profile'));
app.commandLine.appendSwitch('host-resolver-rules','MAP * ~NOTFOUND');
app.commandLine.appendSwitch('disable-background-networking');
app.commandLine.appendSwitch('force-device-scale-factor','1');
app.disableHardwareAcceleration();
const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const report={engine:process.versions.chrome, tests:[]};
const save=()=>fs.writeFileSync(path.join(out,quotaDemo?quotaName+'.json':'test66.json'),JSON.stringify(report,null,2));
const host='appassets.androidplatform.net',base='http://'+host+'/assets/www/';
const mime={'.js':'text/javascript','.html':'text/html','.css':'text/css','.ttf':'font/ttf','.png':'image/png','.webmanifest':'application/manifest+json'};
function mockBridge(late) {
  window.__testCalls=[];window.__testState=[];
  addEventListener('phonebox-state',e=>window.__testState.push(e.detail.pc.cpu));
  window.__testErrors=[];
  addEventListener('error',e=>window.__testErrors.push(e.message||String(e.target.src||e.target.href)),true);
  addEventListener('unhandledrejection',e=>window.__testErrors.push(String(e.reason)));
  if(!late)window.__phoneboxLanguages=['zh-CN'];
  if(!late)window.__phoneboxKey='mock-only';
  window.Android={};
  var answers={version:'0.11.3',systemTheme:'dark',battery:'{"level":80,"plugged":true}',transport:'usb',is24Hour:true,
    pcs:'[]',phoneMedia:'null',setHomeScreen:null,updateApp:null,setPinned:null,setVolumeKeys:null,setBrightness:null,setOrientation:null,setStandby:null,setLanguage:null};
  Object.keys(answers).forEach(function(m){Android[m]=function(key,arg){
    if(window.__testCalls.length<150)window.__testCalls.push([m,key==='mock-only',arg]);
    return key==='mock-only'?answers[m]:null;
  }});
}
function snapshot(){
  var q=s=>document.querySelector(s), a=s=>Array.from(document.querySelectorAll(s));
  var cards=a('.grid .w').map(e=>{
    var r=e.getBoundingClientRect();
    return [e.className,Math.round(r.x),Math.round(r.y),Math.round(r.width),Math.round(r.height),e.innerText.slice(0,100)];
  });
  return {boot:!!window.__pbUp,old:!!window.__pbTooOld,fail:q('#jsfail').textContent,loading:!!q('#wv66loading'),
    offline:document.body.classList.contains('offline'),size:[innerWidth,innerHeight],
    rawAPIs:[typeof Object.fromEntries,typeof AbortController,typeof ResizeObserver,typeof [].flat,typeof globalThis,typeof Element.prototype.toggleAttribute],
    cards:cards,pages:a('.page').length,dots:a('#dots .dot').length,containers:a('[data-pb-cq]').length,
    styles:a('[data-cq-units]').length,err:window.__testErrors,calls:window.__testCalls,states:window.__testState,lang:document.documentElement.lang};
}
const config=JSON.parse(fs.readFileSync(path.join(out,'agent-config.json'),'utf8'));
// Synthetic PhoneBox wire format only. Never start or query Magpie.
const quotas={providers:[]};
if(quotaDemo){
  const home=config.config.pages[0], now=Date.now();
  config.config.pages=[home];
  Object.assign(config.config.codexBar,{providers:['codex'],rotate:false});
  home.widgets.splice(0,2,{id:'demo',type:'quotas',x:0,y:0,w:12,h:4,options:{providers:['codex'],rotate:false}});
  const mock=(name,h,w,minutes,days)=>({
    id:'codex@'+name,name:'Codex · 账号 '+name,plan:'模拟数据',updatedAt:now-60000,extra:null,error:null,
    limits:[{label:'5h',percent:h,resetsAt:now+minutes*60000,windowMinutes:300},
            {label:'Weekly',percent:w,resetsAt:now+days*86400000,windowMinutes:10080}]
  });
  quotas.providers=[mock('A',22,36,95,3),mock('B',84,57,48,2),mock('C',49,96,148,4),
    {id:'claude',name:'excluded',limits:[]}];
  if(sevenDemo){
    // Alias A and alias D each represent two distinct list entries. Do not key by alias.
    const rows=[
      ['A','Team',23,4,240],['B','Team',100,16,180],['A','Team',23,4,240],
      ['C','Team',100,16,240],['D','Plus',0,100,240],['D','Team',0,0,240],
      ['E','Team',0,0,240]
    ];
    const cards=rows.map(([alias,plan,h,w,minutes],i)=>{
      const item=mock(String(i+1),h,w,minutes,7);
      item.name='Codex '+('0'+(i+1)).slice(-2)+' · 账号 '+alias;
      item.plan='ChatGPT '+plan;
      item.extra='模拟数据 · 圆环表示已用比例';
      return item;
    });
    quotas.providers=cards.concat({id:'claude',name:'excluded',limits:[]});
    const widgets=cards.map(p=>({type:'quotas',options:{providers:[p.id],rotate:false}}));
    for(const metric of ['cpu','ram']) widgets.push({type:'stat',options:{metric}});
    home.widgets=widgets.map((w,i)=>Object.assign(w,{id:'cell-'+i,x:i%3*4,y:Math.floor(i/3)*2,w:4,h:2}));
  }
}
const state={cfgVersion:config.version,evSeq:0,events:[],pc:{seq:1,uptimeSec:9723,cpu:37,ramUsedGb:7,ramTotalGb:16,gpu:{util:23},netDownBps:2000000,netUpBps:260000},audio:{volume:47,muted:false},media:{title:'PhoneBox',artist:'X08C · 模拟数据',playing:true,durMs:180000,posMs:57000,canSeek:true}};
const columns=columnDemo?require('./columns/native'):null;
if(preview)preview.quotas(quotas);
const push=columns?columns.setup(config.config,quotas,state):{};
if(preview)preview.setup(state);
async function test(name,original,connected,late){
  const t={name:name,logs:[],api:[],blocked:[]};report.tests.push(t);
  const root=path.join(here,original?'original/assets/www':columnDemo?'build/stock-ui/www':'build/www');
  const ses=session.fromPartition('test-'+name,{cache:false});
  const route=(r,cb)=>{
    const u=new URL(r.url), p=u.pathname;
    const reject=()=>{t.blocked.push(p);cb({error:-10})};
    if(u.hostname!==host)return reject();
    if(p.startsWith('/agent/api/')){
      const h=Object.keys(r.headers||{}).find(k=>k.toLowerCase()==='x-phonebox-panel');
      t.api.push([p,h?r.headers[h]:'missing']);
      if(!connected)return cb({error:-106});
      if(preview && preview.reply(p,cb))return;
      const data=p.endsWith('/config')?config:p.endsWith('/state')?state:quotaDemo&&p.endsWith('/quotas')?quotas:p.endsWith('/push')?push:{};
      return cb({mimeType:'application/json',data:Buffer.from(JSON.stringify(data))});
    }
    if(!p.startsWith('/assets/www/'))return reject();
    const file=path.resolve(root,p.slice(12));
    if(!file.startsWith(root+path.sep)||!fs.existsSync(file)||!fs.statSync(file).isFile())return reject();
    let data=fs.readFileSync(file);
    if(p.endsWith('/index.html')){
      data=Buffer.from(data.toString('utf8').replace('<head>','<head><script>('+mockBridge.toString()+')('+late+')</script>'));
    }
    cb({mimeType:mime[path.extname(file)]||'application/octet-stream',charset:'utf-8',data:data});
  };
  for(const proto of ['http','https']) await new Promise((ok,bad)=>ses.protocol.interceptBufferProtocol(proto,route,e=>e?bad(e):ok()));
  const win=new BrowserWindow({width:1280,height:800,show:false,useContentSize:true,webPreferences:{
    session:ses,nodeIntegration:false,webviewTag:false,backgroundThrottling:false,offscreen:true,sandbox:true,webSecurity:true
  }});
  const wc=win.webContents;
  wc.setUserAgent('Mozilla/5.0 (Linux; Android 9; X08C; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/66.0.3359.158 Safari/537.36');
  wc.on('console-message',(_,l,m,n,f)=>{if(l>=2&&t.logs.length<24)t.logs.push([l,m,n,f])});
  wc.on('new-window',e=>e.preventDefault());
  wc.on('will-navigate',e=>e.preventDefault());
  const load=url=>new Promise((ok,bad)=>{
    wc.once('did-finish-load',ok);
    wc.once('did-fail-load',(_,c,desc)=>bad(Error(c+' '+desc)));
    win.loadURL(url);
  });
  const js=code=>wc.executeJavaScript(code);
  const shot=s=>new Promise(ok=>win.capturePage(img=>{fs.writeFileSync(path.join(out,s+'.png'),img.toPNG());ok()}));
  const snap=()=>js('('+snapshot.toString()+')()');
  await load(base.replace('http:','https:')+'storage-move.html');
  const kt=fs.readFileSync(path.join(here,'upstream/android/app/src/main/java/net/oxog/phonebox/deskpanel/MainActivity.kt'),'utf8');
  const read=kt.match(/evaluateJavascript\("(JSON\.stringify\(Object\.fromEntries.*?\))"\)/)[1];
  t.read=await js("localStorage.setItem('sample','中文');try{"+read+"}catch(e){String(e)}");
  if(!original){
    await load(base+'storage-move.html');
    const code=kt.split('val write = "(() => { try { const old = JSON.parse')[1].split('view.evaluateJavascript(write)')[0];
    const write='(() => { try { const old = JSON.parse'+code.trim().replace(/" \+\s*"/g,'').slice(0,-1).replace('$movedStorage',JSON.stringify(t.read)).replace(/\$MOVED_KEYS/g,'phonebox-storage-move-done').replace('$overwrite','false');
    t.write=await js(write);
    t.sample=await js("localStorage.getItem('sample')");
  }
  await load(base+'index.html');
  if(late)await js("window.__phoneboxLanguages=['zh-CN'];window.__phoneboxKey='mock-only';if(window.onAndroidTheme)window.onAndroidTheme();");
  await wait(1200);
  if(columns)await columns.seed(js,state,wait);
  if(preview)await wait(950);
  t.start=await snap();
  await shot(name);save();
  if(columns){
    if(preview)await preview.capture(js,wait,shot);
    else await columns.inspect(t,js,state,wait,shot);
    win.destroy();save();return;
  }
  if(quotaDemo){
    t.accounts=await js("Array.from(document.querySelectorAll('.q-card'),c=>({name:c.querySelector('.q-name').innerText,percent:Array.from(c.querySelectorAll('.q-pct'),e=>parseInt(e.innerText)),resets:Array.from(c.querySelectorAll('.q-meta .q-reset'),e=>e.innerText),box:c.getBoundingClientRect().toJSON()}))");
    if(sevenDemo){
      t.labels=await js("Array.from(document.querySelectorAll('.q-card'),c=>c.querySelector('.q-plan').innerText)");
      t.overflow=await js("Array.from(document.querySelectorAll('.q-card')).filter(c=>c.scrollHeight>c.clientHeight+1||c.scrollWidth>c.clientWidth+1).length");
    }
    win.destroy();save();return;
  }
  if(connected && t.start.boot){
    const stream=JSON.parse(JSON.stringify(state));stream.pc.cpu=68;stream.pc.seq=2;
    await js("window.onAgentStream('open','');window.onAgentStream('state',"+JSON.stringify(JSON.stringify(stream))+");");
    await wait(350);t.updated=await snap();
    await js("if(document.querySelectorAll('#dots .dot')[1])document.querySelectorAll('#dots .dot')[1].click()");
    await wait(1700);t.second=await snap();await shot(name+'-system');
    t.nativeSnap=await js("CSS.supports('scroll-snap-type','x mandatory')");
    await js("document.getElementById('pager').scrollLeft=345");
    await wait(450);
    t.settled=await js("document.getElementById('pager').scrollLeft");
    await js("window.openOverview()");
    await wait(450);
    t.previewSize=await js("Array.from(document.querySelectorAll('.ov-map>span'),e=>[e.offsetWidth,e.offsetHeight])");
    await shot('mock-overview');
    t.tapClosed=await js("document.querySelector('.ov-tile').click();document.getElementById('overview').hidden");
  }
  win.destroy();save();
}
app.on('window-all-closed',()=>{});
app.on('ready',async()=>{
  setTimeout(()=>{report.error='timeout';save();app.exit(2)},50000);
  try {
    assert(/^66\./.test(report.engine));
    if(quotaDemo){
      await test(quotaName,false,true,false);
      const t=report.tests[0];
      assert(t.start.boot&&!t.start.offline&&!t.start.err.length&&!t.start.fail);
      assert(t.api.some(c=>c[0]==='/agent/api/quotas'&&c[1]==='1'));
      if(columns){
        if(preview)assert.deepStrictEqual(t.start.size,[1280,800]);
        else columns.check(t,quotas);
        report.pass=true;save();app.exit(0);return;
      }
      assert.strictEqual(t.accounts.length,sevenDemo?7:3);
      if(sevenDemo){
        assert.strictEqual(t.overflow,0);
        assert.strictEqual(t.labels.filter(x=>x==='ChatGPT Team').length,6);
        assert.strictEqual(t.labels.filter(x=>x==='ChatGPT Plus').length,1);
      }
      t.accounts.forEach((a,i)=>{
        for(const prev of t.accounts.slice(0,i)){
          const b=prev.box;
          assert(a.box.left>=b.right||a.box.right<=b.left||a.box.top>=b.bottom||a.box.bottom<=b.top);
        }
        assert.strictEqual(a.name,quotas.providers[i].name);
        assert.deepStrictEqual(a.percent,quotas.providers[i].limits.map(l=>l.percent));
        assert(a.resets.length===2&&a.resets.every(s=>s&&!/NaN|undefined/.test(s)));
        assert(a.box.width>100&&a.box.height>100&&a.box.left>=0&&a.box.top>=0&&a.box.right<=1281&&a.box.bottom<=801);
      });
      report.pass=true;save();app.exit(0);return;
    }
    await test('original',true,false,false);
    await test('offline',false,false,true);
    await test('mock',false,true,false);
    const [o,f,m]=report.tests;
    assert(o.start.old&&!o.start.boot&&o.read.includes('fromEntries'));
    for(const t of [f,m]){
      assert(t.write&&t.sample==='中文'&&t.start.boot&&!t.start.old);
      assert(!t.start.fail&&!t.start.err.length&&t.start.containers>0&&t.start.styles>0);
      assert.deepStrictEqual(t.start.size,[1280,800]);
      assert(t.start.cards.slice(0,6).every(c=>c[3]>80&&c[4]>60&&c[1]>=0&&c[2]>=0&&c[1]+c[3]<=1281&&c[2]+c[4]<=801));
      assert(t.start.calls.some(c=>c[0]==='setVolumeKeys' && c[1] && c[2]===false)&&!t.start.calls.some(c=>['setPinned','setHomeScreen','updateApp','setStandby'].includes(c[0])));
      assert(!t.start.loading && t.start.lang==='zh-Hans' && t.start.cards.every(c=>!/NaN|undefined%/.test(c[5])));
      assert(t.api.some(c=>c[0]==='/agent/api/state'&&c[1]==='1'));
    }
    assert(f.start.offline&&f.start.cards.length===6);
    assert(!m.start.offline&&m.start.pages===2&&m.start.cards.length===10&&m.start.dots===2);
    assert(m.api.some(c=>c[0]==='/agent/api/config'&&c[1]==='1'));
    assert(m.start.cards[2][5].includes('37')&&m.updated.cards[2][5].includes('68'));
    assert(m.second.cards[6][1]>=0&&m.second.cards[6][1]<100&&!m.second.err.length&&!m.second.fail);
    assert(m.settled===0);
    assert(m.tapClosed && m.previewSize.length===10 && m.previewSize.every(r=>r[0]>=50 && r[1]>=50));
    report.pass=true;save();app.exit(0);
  }catch(e){report.error=String(e.stack||e);save();app.exit(1);}
});

