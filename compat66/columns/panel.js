// Optional 1280 x 800 layout. Hook into PhoneBox widgets, keeping its data and event system.
// The preview injects this module into the in-memory bundle, not the installed APK.
module.exports = function installColumns(W,getData,getHistory) {
  const el=(tag,style,text)=>{
    const n=document.createElement(tag);
    n.className=style;
    if(text!=null)n.textContent=String(text);
    return n;
  };
  const block=(cls,text)=>el('div','xc-'+cls,text);
  const svg=(vb)=>{
    const n=document.createElementNS('http://www.w3.org/2000/svg','svg');
    n.setAttribute('viewBox',vb);n.setAttribute('aria-hidden','true');return n;
  };
  const draw=(parent,tag,attrs)=>{
    const n=document.createElementNS(parent.namespaceURI,tag);
    Object.keys(attrs).forEach(k=>n.setAttribute(k,attrs[k]));parent.appendChild(n);return n;
  };
  const paths={
    codex:'M4 5h24v22H4z M9 11l5 5-5 5 M18 21h5',
    antigravity:'M3 25C10 25 9 6 16 6s6 19 13 19 M10 24c3-1 4-7 6-7s3 6 6 7',
    pc:'M2 5h28v18H2z M16 23v5m-6 0h12 M6 15h4l3-5 5 9 3-5h5'
  };
  const valid=Number.isFinite;
  const amount=x=>valid(x)?Math.max(0,Math.min(100,x)):null;
  const pct=x=>valid(x)?Math.round(x)+'%':'—';
  const warn=v=>v>=95?'#ff756e':v>=80?'#ffbd67':'var(--ink)';
  const duration=mins=>{
    const d=Math.floor(mins/1440),h=Math.floor(mins/60)%24,m=mins%60;
    return d?d+' 天'+(h?' '+h+' 小时':''):h?h+' 小时'+(m?' '+m+' 分':''):m+' 分钟';
  };
  const reset=l=>{
    if(!l||!valid(l.resetsAt))return '重置时间未知';
    const left=Math.ceil((l.resetsAt-Date.now())/60000);
    return left<=0?'等待更新':duration(left)+'后重置';
  };
  const bar=(v,color)=>{
    const track=block('track'),fill=block('fill');
    fill.style.width=(v||0)+'%';fill.style.background=color||warn(v);
    track.appendChild(fill);return track;
  };
  const windowName=l=>{
    if(l.windowSec===18000||/^5[ -]?h/i.test(l.label))return '5 小时';
    if(l.windowSec===604800||/weekly|^7[ -]?d/i.test(l.label))return '每周';
    return l.label||'用量';
  };
  function codex(body,providers,info){
    const list=providers.filter(p=>p.id.split('@')[0]==='codex');
    info.textContent=list.length+' 个账号';
    for(const p of list){
      const item=block('account'),head=block('row');
      head.append(block('name',p.name.replace(/^Codex\s*·\s*/i,'')),block('plan',p.plan.replace(/^ChatGPT /i,'')));
      const pair=block('pair');
      for(const label of ['5 小时','每周']){
        const l=p.limits.find(x=>windowName(x)===label),v=amount(l&&l.percent);
        const part=block('quota'),caption=block('row'),num=block('value',pct(v));
        if(v>=80)num.style.color=warn(v);
        caption.append(block('caption',label),num);
        part.append(caption,bar(v),block('remaining',reset(l)));pair.appendChild(part);
      }
      item.append(head,pair);body.appendChild(item);
    }
    if(!list.length)body.appendChild(block('none','暂无 Codex 额度'));
  }
  function antigravity(body,providers,info){
    info.textContent='反重力';
    const p=providers.find(x=>x.id==='antigravity');
    if(!p||!p.limits.length){body.appendChild(block('none','暂无反重力额度'));return;}
    const groups=new Map();
    for(const l of p.limits){
      const match=/\((.+?)\)$/.exec(l.label),name=match?match[1]:'模型额度';
      if(!groups.has(name))groups.set(name,[]);
      groups.get(name).push(l);
    }
    groups.forEach((limits,key)=>{
      const section=block('section'),title=block('section-title',key.replace('Claude/GPT','Claude / GPT'));
      section.appendChild(title);
      const pair=block('rings');
      for(const l of limits){
        const v=amount(l.percent),part=block('part'),dial=block('dial'),ring=svg('0 0 120 120');
        draw(ring,'circle',{cx:60,cy:60,r:52,fill:'none',stroke:'#273344','stroke-width':9});
        if(v>0)draw(ring,'circle',{cx:60,cy:60,r:52,fill:'none',stroke:warn(v),
          'stroke-width':9,'stroke-linecap':'round','stroke-dasharray':[v*1.04*Math.PI,104*Math.PI].join(' '),transform:'rotate(-90 60 60)'});
        dial.append(ring,block('number',pct(v)));
        part.append(dial,block('period',windowName(l)),block('deadline',reset(l)));
        pair.appendChild(part);
      }
      section.appendChild(pair);body.appendChild(section);
    });
  }
  function graph(values,color){
    const s=svg('0 0 350 66');
    s.setAttribute('preserveAspectRatio','none');
    [15,38,61].forEach(y=>draw(s,'path',{d:'M0 '+y+'h350',stroke:'#273342','stroke-width':1}));
    const data=values.slice(-45);
    if(data.length<2)return s;
    const path=data.map((v,i)=>(i?'L':'M')+i*350/(data.length-1)+' '+(62-amount(v)*0.58)).join(' ');
    draw(s,'path',{d:path+'L350 66H0Z',fill:color,opacity:0.095});
    draw(s,'path',{d:path,stroke:color,'stroke-width':2.3,'stroke-linejoin':'round',fill:'none'});return s;
  }
  function pcView(body,pc,info){
    if(!pc){body.appendChild(block('none','等待电脑数据'));return;}
    info.textContent=valid(pc.uptimeSec)?'运行 '+duration(Math.floor(pc.uptimeSec/60)):'';
    const gpu=pc.gpu||{},hist=getHistory();
    function trend(name,util,temp,values,color){
      const area=block('trend'),row=block('row'),num=block('reading',pct(util));
      num.style.color=color;
      row.append(block('metric',name),block('temp',valid(temp)?Math.round(temp)+' °C':''),num);
      area.append(row,graph(values,color));body.appendChild(area);
    }
    trend('CPU',pc.cpu,pc.cpuTemp,hist.cpu,'#61dbcf');
    trend('GPU',gpu.util,gpu.temp,hist.gpu,'#8facff');
    function memory(name,used,total,color){
      const area=block('storage'),row=block('row'),ok=valid(used)&&total>0;
      const v=ok?amount(100*used/total):null;
      row.append(block('metric',name),block('capacity',ok?Number(used.toFixed(1))+' / '+Math.round(total)+' GB':''),
        block('load',pct(v)));
      area.append(row,bar(v,color));body.appendChild(area);
    }
    memory('内存',pc.ramUsedGb,pc.ramTotalGb,'#bb9bff');
    for(const d of (pc.disks||[]))memory('磁盘 '+d.name,d.usedGb,d.totalGb,'#88bef4');
    const network=block('network');
    for(const [label,value] of [['↓ 下载',pc.netDownBps],['↑ 上传',pc.netUpBps]]){
      const col=block('speed'),mb=value>=1000000;
      col.append(block('direction',label),block('rate',valid(value)?(value/(mb?1e6:1e3)).toFixed(mb?2:0):'—'),
        block('unit',mb?'MB/s':'KB/s'));network.appendChild(col);
    }
    body.appendChild(network);
  }
  for(const type of ['quotas','meters']){
    const original=W[type].create;
    W[type].create=function(box,ctx){
      const key=ctx.o.x08cColumn;
      if(!Object.prototype.hasOwnProperty.call(paths,key))return original.call(this,box,ctx);
      box.classList.add('xc','xc-'+key);
      const header=block('header'),body=block('body'),info=block('info'),logo=svg('0 0 32 32');
      draw(logo,'path',{d:paths[key],fill:'none',stroke:'currentColor','stroke-width':2.4,'stroke-linejoin':'round','stroke-linecap':'round'});
      header.append(logo,block('title',{codex:'Codex',antigravity:'Antigravity',pc:'电脑运行'}[key]),info);
      box.append(header,body);
      const footer=block('footer',key==='pc'?'模拟预览  ·  Windows':'已用额度');
      box.appendChild(footer);
      let minute=-1,previous=null;
      return {update(){
        const data=getData(),now=Math.floor(Date.now()/60000);
        if(key!=='pc'&&previous===data.quotas&&minute===now)return;
        const old=body.scrollTop;
        body.replaceChildren();
        if(key==='pc')pcView(body,data.state&&data.state.pc,info);
        else{
          const providers=(data.quotas&&data.quotas.providers)||[];
          (key==='codex'?codex:antigravity)(body,providers,info);
          previous=data.quotas;minute=now;
        }
        body.scrollTop=old;
      }};
    };
  }
};
