'use strict';
// Private publisher and public verification key are intentionally separate from APK signing.
const fs=require('fs'),crypto=require('crypto'),path=require('path');
const priv='private/update66.pem',pub='columns/update66.pub';
function initialize(){
  if(!fs.existsSync(priv)&&!fs.existsSync(pub)){
    fs.mkdirSync('private',{recursive:true});
    const pair=crypto.generateKeyPairSync('ed25519');
    fs.writeFileSync(priv,pair.privateKey.export({type:'pkcs8',format:'pem'}),{flag:'wx',mode:0o600});
    const raw=Buffer.from(pair.publicKey.export({format:'jwk'}).x,'base64url');
    fs.writeFileSync(pub,raw.toString('base64')+'\n',{flag:'wx'});
  }
  const key=fs.readFileSync(pub,'utf8').trim();
  if(Buffer.from(key,'base64').length!==32)throw Error('Invalid panel public key');
  return key;
}
function sign(version,data) {
  const rawKey=initialize();
  const key=crypto.createPrivateKey(fs.readFileSync(priv));
  if(Buffer.from(crypto.createPublicKey(key).export({format:'jwk'}).x,'base64url').toString('base64')!==rawKey)
    throw Error('Signing key does not match APK');
  if(!/^\d{13}$/.test(String(version)))throw Error('Invalid revision');
  const text=JSON.stringify({target:'net.oxog.phonebox.panelwv66',abi:1,version,...data});
  const prefix='PB66-1:'+version+'\n';
  const sig=crypto.sign(null,Buffer.from(prefix+text),key).toString('base64');
  const result=Buffer.from(prefix+sig+'\n'+text);
  if(result.length>2097152)throw Error('Update exceeds 2 MiB');
  return result;
}
function verify(data,key){
  const h=data.subarray(0,21).toString('ascii'),body=data.subarray(110);
  if(!/^PB66-1:\d{13}\n$/.test(h)||data[109]!==10||!crypto.verify(null,Buffer.concat([data.subarray(0,21),body]),
    crypto.createPublicKey({key:{kty:'OKP',crv:'Ed25519',x:Buffer.from(key,'base64').toString('base64url')},format:'jwk'}),
    Buffer.from(data.subarray(21,109).toString(),'base64')))throw Error('Bad panel signature');
  const content=JSON.parse(body.toString());
  if(content.target!=='net.oxog.phonebox.panelwv66'||content.abi!==1||content.version!==Number(h.slice(7)))throw Error('Wrong update target');
  return content;
}
function publish(){
  process.chdir(path.resolve(__dirname,'..'));
  if(process.argv.slice(2).some(f=>!['--builtin','--previous'].includes(f))||process.argv.length>3)throw Error('Choose a release, --builtin or --previous');
  const key=initialize(),target='private/X08C-Magpie/panel66.release';
  const previous=fs.existsSync(target)?verify(fs.readFileSync(target),key):null;
  const next=Math.max(Date.now(),previous?previous.version+1:0);
  let payload;
  if(process.argv.includes('--builtin'))payload={builtin:true};
  else if(process.argv.includes('--previous')){
    const old=verify(fs.readFileSync(target+'.prev'),key);
    payload=old.builtin?{builtin:true}:{js:old.js,css:old.css};
  }else{
    const {execFileSync}=require('child_process');
    execFileSync(process.execPath,['build.cjs','--stock-ui','--wireless-release'],{stdio:'inherit',windowsHide:true});
    const read=f=>fs.readFileSync('build/wifi-release/www/'+f,'utf8');
    payload={js:read('main.js'),css:read('style.css')};
    if(!payload.js.includes('__pbUp')||!payload.css.includes('.q-card'))throw Error('Incomplete panel');
  }
  const wire=sign(next,payload);
  verify(wire,key);
  if(previous)fs.copyFileSync(target,target+'.prev');
  const tmp=target+'.'+crypto.randomUUID()+'.tmp';
  fs.writeFileSync(tmp,wire,{flag:'wx'});
  fs.renameSync(tmp,target);
  console.log('Published',next,wire.length,'bytes',payload.builtin?'built-in':'signed UI');
}
module.exports={initialize,sign,verify};
if(require.main===module)publish();
