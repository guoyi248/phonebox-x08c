// This loader is part of the APK. Only the original bundled main.js or a locally
// signed replacement for main.js and style.css may execute. No native updater.
const nacl=require('tweetnacl');
const base64=s=>Uint8Array.from(atob(s),ch=>ch.charCodeAt(0));
const key=base64(PANEL_PUBLIC_KEY);
const dbName='pb66-wireless-v1', meta=dbName+'-state';
const maximum=2097152, endpoint='/agent/api/panel66';
function unpack(buffer,expected){
  const data=new Uint8Array(buffer);
  if(data.length>maximum || data.length<111 || data[109]!==10)throw Error('length');
  const read=new TextDecoder('utf-8',{fatal:true});
  const header=read.decode(data.subarray(0,21));
  if(header!=='PB66-1:'+expected+'\n'||!Number.isSafeInteger(expected))throw Error('version');
  const sig=base64(read.decode(data.subarray(21,109)));
  const signed=new Uint8Array(data.length-89);
  signed.set(data.subarray(0,21));
  signed.set(data.subarray(110),21);
  if(sig.length!==64 || !nacl.sign.detached.verify(signed,sig,key))throw Error('signature');
  const code=JSON.parse(read.decode(data.subarray(110)));
  if(code.target!=='net.oxog.phonebox.panelwv66'||code.abi!==1||code.version!==expected)throw Error('target');
  if(code.builtin!==true && (typeof code.js!=='string'||!code.js||typeof code.css!=='string'||!code.css))throw Error('content');
  return code;
}
function store66(id,buffer,keep){
  // One atomic IndexedDB transaction. Never discard the running release to make
  // room for an unconfirmed one. Power loss before commit leaves it untouched.
  return new Promise((resolve,reject)=>{
    let stopped=false,db,result;
    const timer=setTimeout(()=>finish(false),8000);
    function finish(ok){
      clearTimeout(timer);
      if(db)db.close();
      if(stopped)return;
      stopped=true;
      if(ok)resolve(result);else reject(Error('panel storage'));
    }
    const req=indexedDB.open(dbName,1);
    req.onupgradeneeded=()=>req.result.createObjectStore('releases');
    req.onblocked=req.onerror=()=>finish(false);
    req.onsuccess=()=>{
      db=req.result;
      if(stopped){db.close();return;}
      try{
        const tx=db.transaction('releases',buffer?'readwrite':'readonly');
        const os=tx.objectStore('releases');
        tx.oncomplete=()=>finish(true);
        tx.onabort=tx.onerror=()=>finish(false);
        if(buffer){
          os.put(buffer,id);
          const cur=os.openKeyCursor();
          cur.onsuccess=()=>{
            const c=cur.result;
            if(!c)return;
            if(c.key!==id && c.key!==keep)os.delete(c.key);
            c.continue();
          };
        }else{
          const r=os.get(id);
          r.onsuccess=()=>{result=r.result;};
        }
      }catch(_){finish(false);}
    };
  });
}
async function request66(path,file){
  const ctl=new AbortController();
  const limit=file?20000:5000;
  const timer=setTimeout(()=>ctl.abort(),limit);
  try{
    const r=await fetch(endpoint+path,{cache:'no-store',signal:ctl.signal,headers:{
      'X-PhoneBox-Panel':'1','X-PhoneBox-Timeout':String(limit)
    }});
    if(!r.ok)throw Error('network');
    return file?await r.arrayBuffer():await r.json();
  }finally{clearTimeout(timer);}
}
module.exports=function boot66(builtin){
  let current={active:0,floor:0,previous:0,stage:'ready'};
  try{
    const saved=JSON.parse(localStorage.getItem(meta));
    if(saved && ['active','floor','previous'].every(k=>Number.isSafeInteger(saved[k]) && saved[k]>=0) &&
       saved.active<=saved.floor && saved.previous<=saved.floor)current=saved;
  }catch(_){}
  function commit(next){
    localStorage.setItem(meta,JSON.stringify(next));
    current=next;
  }
  let available=false,busy=false,timer=0,attempt=0,info=null;
  function schedule(ms){
    clearTimeout(timer);
    timer=setTimeout(check,ms);
  }
  // Trigger immediately on reconnect. No second state stream and no work in
  // the background. A status query is also the acknowledgement on the PC.
  window.__panel66Connection=(online)=>{
    if(available===online)return;
    available=online;
    if(online)schedule(2500);else clearTimeout(timer);
  };
  document.addEventListener('visibilitychange',()=>{if(!document.hidden && available)schedule(2000);});
  const status=state=>'?active='+current.active+'&attempt='+(attempt||current.floor)+'&state='+state;
  async function check(){
    if(!available || busy)return;
    if(document.hidden || current.stage==='trying' || !window.__pbUp){schedule(15000);return;}
    busy=true;
    try{
      const head=await request66(status(info||current.stage));
      const version=head.version;
      if(!Number.isSafeInteger(version)||version<=current.floor||version<=attempt ||
        !Number.isInteger(head.length)||head.length<111||head.length>maximum)return;
      const bytes=await request66('/file?version='+version,true);
      if(bytes.byteLength!==head.length)return;
      try{unpack(bytes,version);}catch(_){
        attempt=version;info='rejected';
        await request66(status(info));return;
      }
      if(document.hidden || !available)return;
      try{
        await store66(version,bytes,current.active);
        commit({active:version,previous:current.active,floor:version,stage:'pending'});
      }catch(_){
        attempt=version;info='storage';await request66(status(info));return;
      }
      location.reload();
    }catch(_){/* Transfer interrupted. The next poll can resume from the same known-good UI. */}
    finally{busy=false;if(available)schedule(45000);}
  }
  function fallback(){
    const prior=current.stage==='trying'||current.stage==='pending'?current.previous:0;
    try{commit({active:prior,floor:current.floor,previous:0,stage:'fallback'});}
    catch(_){try{localStorage.removeItem(meta);}catch(_){return builtin();}}
    location.reload();
  }
  function notice(){
    const n=document.createElement('div');
    n.style.cssText='position:fixed;z-index:10001;top:22px;left:50%;transform:translateX(-50%);padding:10px 18px;border-radius:14px;background:#142628;color:#adf4df;font-size:16px;pointer-events:none';
    n.textContent='面板已通过 Wi-Fi 更新';
    document.body.append(n);setTimeout(()=>n.remove(),2300);
  }
  async function start(){
    if(current.stage==='trying'){fallback();return;}
    const trial=current.stage==='pending';
    if(trial)commit({...current,stage:'trying'});
    const pkg=unpack(await store66(current.active),current.active);
    if(pkg.builtin)builtin();
    else{
      const style=document.createElement('style');
      style.textContent=pkg.css;
      document.querySelector('link[href="style.css"]').replaceWith(style);
      const script=document.createElement('script');
      script.textContent=pkg.js;
      document.body.appendChild(script);
      script.remove();
    }
    if(!window.__pbUp)throw Error('startup');
    if(trial){
      // Confirm only after the real panel can render its saved or live layout.
      const until=Date.now()+18000;
      const verify=()=>{
        if(document.querySelector('.page .grid .w')){
          try{commit({...current,stage:'ready'});}catch(_){fallback();return;}
          notice();schedule(250);
        }else if(Date.now()>until)fallback();
        else setTimeout(verify,350);
      };
      setTimeout(verify,900);
    }
  }
  if(!current.active){builtin();return;}
  start().catch(fallback);
};
