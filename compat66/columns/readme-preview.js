'use strict';
// Offline demo data for test66.js --readme. No real processes, artwork, lyrics or user profile.
const assert=require('assert');
const groups=[
  ['Chrome',1264,7.4,12],['Visual Studio Code',960,4.8,6],['QQ 音乐',593,2.3,4],
  ['微信',544,1.2,5],['Windows 资源管理器',456,1.6,2],['Microsoft Edge',417,2.6,5],
  ['Windows Terminal',361,0.7,2],['PhoneBox Agent',273,1.3,1],['Node.js',241,2.5,3],
  ['桌面窗口管理器',206,2.1,1],['OneDrive',156,0.4,2],['PowerShell',113,0.2,2],
  ['Windows 搜索',107,0.5,2],['文件历史记录',84,0.3,1],['计算器',63,0.0,1],
  ['记事本',48,0.1,1],['任务管理器',39,0.2,1],['Windows 音频',34,0.1,1]
].map(([title,memMb,cpu,count],i)=>({name:'demo'+i,title,memMb,cpu,count,hasIcon:false}));
const media={app:'QQ 音乐',title:'海岸慢车',artist:'晴岛乐队',album:'夏日来信',playing:true,
  durMs:214000,posMs:82000,artId:'demo-seaside',canSeek:true};
const words={title:media.title,artist:media.artist,source:'session',lyricStatus:'local',rev:'seaside-1',
  lrc:'[00:00.00]小站藏在榕树下\n[01:05.00]单车靠着旧围墙\n[01:12.00]汽笛越过蓝色的屋顶\n'+
      '[01:20.00]海风把夏天吹进车厢\n[01:28.00]你把窗户推开一半\n[01:36.00]留一半给远方\n[01:44.00]沿着海岸慢慢走\n[01:52.00]去看橘色的月亮'};
// Original mock cover served by the same in-memory art endpoint used by the player.
const art=`<svg xmlns="http://www.w3.org/2000/svg" width="448" height="448" viewBox="0 0 448 448">
<defs>
  <linearGradient id="sky" x2="0" y2="1"><stop stop-color="#204578"/><stop offset=".62" stop-color="#FF9370"/><stop offset="1" stop-color="#FFCD8F"/></linearGradient>
  <linearGradient id="sea" x2=".1" y2=".9"><stop stop-color="#399FB5"/><stop offset="1" stop-color="#093261"/></linearGradient>
</defs>
<path fill="url(#sky)" d="M0 0h448v258H0z"/>
<circle cx="287" cy="184" r="63" fill="#fff1c0"/>
<path fill="#fff3ca" opacity=".65" d="M0 149h210l-116-5-97 1zM176 95h264l-135-3zM302 169h160l-67-4z"/>
<path fill="#986279" d="M0 241l146-31 30 6 33-7 28 7 32-4 90 21 89-15v30H0z"/>
<path fill="#474971" d="M448 145l-68 28-22 20-14 5-13 13-57 23-30 7h204z"/>
<path fill="url(#sea)" d="M0 237h448v211H0z"/>
<path fill="#ffd4a0" d="M226 238h109l-86 5 60 3-42 4 65 4-96 2 64 6-21 5-60 4 58-1 36 6-42 2 21 4-30 10 44-5-12-6 39-6-42-8 30-7-40-6 73-1-33-8z"/>
<path fill="#12305a" d="M0 113l75 60 51 20 35 31 63 30-108 11 58 21-60 16 87 16 68 63 179 36v32H0z"/>
<path fill="#0b2240" d="M0 163l116 85 38 57 105 64 189 45v34H0z"/>
<g fill="none" stroke-linecap="round"><path stroke="#dfecde" opacity=".75" stroke-width="2" d="M189 277h48m-9 8h27m-47 4h11m110 20h62m-72-22h14m-24 30h38m51-58h45m-185 70h18m65 12h30"/>
<path stroke="#223354" stroke-width="4" d="M135 126q11 1 17 9 5-10 14-13m9 34q8 0 12 6 3-6 10-9m-74 7q6 1 8 4 3-5 7-6"/></g>
<path fill="#fff4bc" d="M116 221l6-47h10l6 47z"/><path fill="#cf413b" d="M113 172l14-12 14 12zM117 193h19v9h-19z"/><path fill="#ffe68a" d="M121 173h12v8h-12z"/>
</svg>`;
exports.quotas=quotas=>{
  const usage=[[32,19],[28,47],[84,65],[11,27],[55,68],[1,13],[45,5]];
  usage.forEach((pair,i)=>pair.forEach((v,k)=>{quotas.providers[i].limits[k].percent=v;}));
};
exports.setup=state=>Object.assign(state.media,media);
exports.reply=(p,cb)=>{
  if(p==='/agent/api/art'){
    cb({mimeType:'image/svg+xml',data:Buffer.from(art)});
    return true;
  }
  const data=p==='/agent/api/procs'?{groups,groupCount:groups.length,total:groups.reduce((n,g)=>n+g.count,0)}
      :p==='/agent/api/lyrics'?words:null;
  if(!data)return false;
  cb({mimeType:'application/json',data:Buffer.from(JSON.stringify(data))});
  return true;
};
exports.capture=async(js,wait,shot)=>{
  for(const [index,name,selector] of [[1,'readme-processes','.w-processes .p-t'],[2,'readme-music','.qq66-line.current']]){
    await js("document.querySelectorAll('#dots .dot')["+index+"].click();true;");
    await wait(2350);
    await shot(name);
    assert(await js('document.querySelectorAll('+JSON.stringify(selector)+').length>0'),name+' content');
    if(index===2)assert(await js("document.querySelector('.qq66-cover').naturalWidth>0"),'cover loaded');
    assert.strictEqual(await js('window.__testErrors.length'),0,name+' unexpected error');
  }
};
