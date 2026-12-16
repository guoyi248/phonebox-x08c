'use strict';
// Offline Electron 3 integration. Use a throwaway key in memory, never the production private key.
const fs=require('fs'),assert=require('assert'),path=require('path'),nacl=require('tweetnacl');
const {app,BrowserWindow,session}=require('electron');
const host='appassets.androidplatform.net';
const key=nacl.sign.keyPair();
const pub=Buffer.from(key.publicKey).toString('base64');
const embedded=fs.readFileSync('columns/update66.pub','utf8').trim();
const code=fs.readFileSync('build/stock-ui/www/main.js','utf8').split('\nPB66Boot(function(){')[0];
assert(code.includes(embedded));
const loader=code.replace(embedded,pub);
const wait=t=>new Promise(r=>setTimeout(r,t));
app.setPath('userData',path.resolve('build/electron-wireless-tests'));
app.commandLine.appendSwitch('host-resolver-rules','MAP * ~NOTFOUND');
app.disableHardwareAcceleration();
const result={pass:false,engine:process.versions.chrome,checks:[]};
const file='results/wireless/offline.json';
const done=()=>{fs.writeFileSync(file,JSON.stringify(result,null,2));app.exit(result.pass?0:1);};
app.on('ready',async()=>{
  const timeout=setTimeout(()=>{result.error='timeout';done();},60000);
  try{
    let version=0,bundle=null,connected=true,acks=[],downloads=0;
    const ses=session.fromPartition('signed-test',{cache:false});
    const builtin="window.kind='base';window.__pbUp=true;window.__panel66Connection(true);";
    const panel=fs.readFileSync('columns/release-styles66.js','utf8')+"\nwindow.kind='wifi';window.__pbUp=true;window.__panel66Connection(true);";
    function offer(id,payload){
      version=id;
      const prefix='PB66-1:'+id+'\n';
      const body=JSON.stringify({target:'net.oxog.phonebox.panelwv66',abi:1,version,...payload});
      const sig=Buffer.from(nacl.sign.detached(Buffer.from(prefix+body),key.secretKey)).toString('base64');
      bundle=Buffer.from(prefix+sig+'\n'+body);
    }
    function route(req,cb){
      const u=new (require('url').URL)(req.url);
      if(u.hostname!==host)return cb({error:-10});
      let data,mimeType='text/html';
      if(u.pathname==='/index.html')data='<html><head><link rel="stylesheet" href="style.css"><style data-cq-copy="style.css">body{color:red}</style><style data-cq-units>body{--keep:yes}</style></head><body><div class="page"><div class="grid"><div class="w">a</div></div></div><script src="loader.js"></script></body></html>';
      else if(u.pathname==='/loader.js'){mimeType='text/javascript';data=loader+'\nPB66Boot(function(){'+builtin+'});';}
      else if(u.pathname==='/style.css'){mimeType='text/css';data='body{color:black}';}
      else if(!connected)return cb({error:-106});
      else if(u.pathname==='/agent/api/panel66'){
        if(!Object.keys(req.headers).some(x=>x.toLowerCase()==='x-phonebox-panel'))return cb({error:-10});
        acks.push({active:Number(u.searchParams.get('active')),state:u.searchParams.get('state')});
        mimeType='application/json';data=JSON.stringify({version,length:bundle?bundle.length:0});
      }else if(u.pathname==='/agent/api/panel66/file'){
        downloads++;data=bundle;mimeType='application/octet-stream';
      }else return cb({error:-10});
      cb({mimeType,data:Buffer.from(data)});
    }
    await new Promise(resolve=>ses.protocol.interceptBufferProtocol('http',route,resolve));
    const win=new BrowserWindow({show:false,webPreferences:{session:ses,nodeIntegration:false,sandbox:true,webSecurity:true,backgroundThrottling:false,offscreen:true}});
    const wc=win.webContents;
    const read=js=>wc.executeJavaScript(js);
    const load=async()=>{await new Promise(resolve=>{wc.once('did-finish-load',resolve); win.loadURL('http://'+host+'/index.html');});};
    async function until(test,what){
      for(let i=0;i<140;i++){
        try{if(await test()){result.checks.push(what);return;}}catch(_){}
        await wait(80);
      }
      throw Error(what);
    }
    const good=1797411281000;
    offer(good,{js:panel,css:'body{color:rgb(1,2,3)}'});
    await load();
    await until(()=>read('window.kind==="base"'),'starts from built-in assets');
    await until(()=>acks.some(r=>r.active===good && r.state==='ready'),'verified download committed after reload');
    assert(await read("window.kind==='wifi'&&getComputedStyle(document.body).color==='rgb(1, 2, 3)'"));
    result.checks.push('signed JS and CSS running');
    assert(await read("!document.querySelector('[data-cq-copy]') && !!document.querySelector('[data-cq-units]')"));
    result.checks.push('old Android base CSS removed, container dimensions kept');
    connected=false;
    await load();
    await until(()=>read("window.kind==='wifi'"),'offline boot from cached signed release');
    connected=true;
    offer(good+1,{js:panel,css:'body{color:red}'});
    bundle[bundle.length-4]^=1;
    await until(()=>acks.some(r=>r.state==='rejected'),'tampered release rejected');
    assert(await read("window.kind==='wifi'"));
    offer(good+2,{js:'window.bad=true',css:'body{color:red}'});
    await load();
    await until(()=>acks.some(r=>r.active===good && r.state==='fallback'),'failed trial rolled back');
    const n=downloads;
    offer(good-5,{js:panel,css:'body{color:red}'});
    await load();await wait(3300);
    assert.strictEqual(downloads,n);
    result.checks.push('older revision ignored');
    offer(good+3,{builtin:true});
    await load();
    await until(()=>acks.some(r=>r.active===good+3 && r.state==='ready'),'signed revert to original assets');
    assert(await read("window.kind==='base'"));
    win.destroy();result.pass=true;
  }catch(e){result.error=String(e.stack||e);}
  clearTimeout(timeout);done();
});
