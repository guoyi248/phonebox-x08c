// Reuse the stock cards and dials. Both Codex views read ONE quota snapshot.
// The agent reports usage for both providers. All six dials display remaining quota.
const text66 = (el,v) => {
  const next = String(v ?? '');
  if(el.textContent===next)return;
  el.textContent=next;
};
const reduced66=window.matchMedia('(prefers-reduced-motion: reduce)');
// The X08C GPU falls behind when several compositor layers animate at the
// panel refresh rate. All numeric changes share one short, time-based loop.
// Wait between paints, skip late frames, and never queue a frame per widget.
const motions66=new Map();
let timer66=0;
function frame66() {
  timer66=0;
  const now=performance.now();
  motions66.forEach(({start,draw},el)=>{
    const t=document.hidden || !el.isConnected ? 1 : Math.min(1,(now-start)/340);
    draw(1-(1-t)*(1-t));
    if(t>=1)motions66.delete(el);
  });
  if(motions66.size)timer66=setTimeout(()=>requestAnimationFrame(frame66),44);
}
function move66(el,enabled,draw){
  motions66.delete(el);
  if(!enabled || reduced66.matches || document.hidden || !el.isConnected){draw(1);return;}
  motions66.set(el,{start:performance.now(),draw});
  if(!timer66)timer66=setTimeout(()=>requestAnimationFrame(frame66),44);
}
function change66(el,v) {
  if(el.textContent===v)return;
  const had=!!el.textContent;
  text66(el,v);
  if(had){
    el.style.opacity='.65';
    move66(el,true,k=>{ el.style.opacity=k<1 ? String(.65+.35*k) : ''; });
  }
}
const accounts66=()=>quotaProviders().filter(p=>p.source==='magpie' && /^codex@\d+$/.test(p.id));
const window66=(p,sec)=>p?.limits?.find(l=>l.windowSec===sec);
function pct66(l) {
  return Number.isFinite(l?.percent) ? Math.max(0,Math.min(100,Math.round(100-l.percent))) : null;
}
function makeDial66(rings,codex) {
  const dial=h('div','q-dial'), num=h('span'), unit=h('small',null,'%');
  dial.innerHTML=ringSvg(0);
  const fg=dial.querySelector('.fg');
  dial.appendChild(h('div','q-pct',num,unit));
  const label=h('div','q-label'), reset=h('div','q-reset'), pace=h('div','q-pace');
  const node=h('div','q-ring',dial,h('div','q-meta',label,reset,pace));
  rings.appendChild(node);
  let last, limit;
  function clock(){
    text66(reset,limit ? fmtReset(limit.resetsAt)||quotaText(limit.resetDescription)||'' : '暂无读数');
    if(!codex)return;
    const info=limit && paceInfo(limit);
    const low=last!=null && last<=20;
    const cls='q-pace '+(low?'over':info?.cls||'');
    if(pace.className!==cls)pace.className=cls;
    text66(pace,low?(last===0?'本周期已用完':'剩余额度较低'):info?.text);
  }
  return {node,clock,update(l,i) {
    limit=l;
    const pct=pct66(l);
    if(last!==pct){
      const color=l?.percent>=95||l?.severity==='critical'?'var(--err)':
                  l?.percent>=80||l?.severity==='warning'?'var(--warn)':'';
      if(color)dial.style.setProperty('--qc',color);else dial.style.removeProperty('--qc');
      const from=last||0,to=pct||0;
      move66(fg,last!=null && pct!=null,k=>{
        const n=k===1?to:from+(to-from)*k;
        fg.setAttribute('stroke-dashoffset',(2*Math.PI*42*(1-n/100)).toFixed(2));
        fg.style.visibility=n?'':'hidden';
      });
      unit.hidden=pct==null;
      change66(num,pct==null?'—':String(pct));
      last=pct;
    }
    text66(label,codex ? (i===0?'5 小时 · 剩余':'每周 · 剩余') : quotaText(l.label)+' · 剩余');
    clock();
  }};
}
const stockQuotas66=W.quotas.create;
W.quotas.create=function(box,ctx) {
  const codex=ctx.o.currentOnly===true;
  if(!codex && !ctx.o.stableLimits)return stockQuotas66.call(this,box,ctx);
  const st=Q_STYLE[codex?'codex':'antigravity'];
  const name=h('span','q-name'), plan=h('span','q-plan'), age=h('span','q-upd');
  const head=h('div','q-head',h('span','q-logo',st.logo),name,plan,age);
  const rings=h('div','q-rings'), foot=h('span'), err=h('span','q-err');
  const empty=h('div','empty',codex?'正在读取 Magpie…':'正在读取反重力…');
  const card=h('div','q-card',head,rings,h('div','q-foot',foot,err));
  card.style.flex='1';
  const grid=h('div','q-grid',empty);
  box.append(grid);
  const dials=[];
  let at=0, minute=-1;
  function theme(){
    card.style.setProperty('--q',document.body.dataset.theme==='white'?st.light||'var(--muted)':st.color);
  }
  theme();
  return {theme,needs:['quotas','tick'],update(kind){
    if(kind==='tick'){
      const now=Math.floor(Date.now()/30000);
      if(now===minute)return;
      minute=now;
      if(at)text66(age,ago(at));
      dials.forEach(d=>d.clock());
      return;
    }
    if(!D.quotas)return;
    const active=codex ? accounts66().filter(p=>p.extra==='当前登录') : null;
    const p=codex ? (active.length===1?active[0]:null) : quotaProviders().find(p=>p.id==='antigravity');
    if(!p || (!codex && !p.limits?.length)){
      if(grid.firstChild!==empty)grid.replaceChildren(empty);
      text66(empty,codex?'暂未识别当前 Codex 账号':p?.error||'反重力暂无数据');
      return;
    }
    if(grid.firstChild!==card)grid.replaceChildren(card);
    change66(name,p.name);
    text66(plan,p.plan); plan.hidden=!p.plan;
    at=p.updatedAt;
    text66(age,at?ago(at):'');
    text66(foot,codex?'当前登录':p.extra);
    text66(err,p.error);
    const limits=codex?[window66(p,18000),window66(p,604800)]:p.limits;
    if(limits.length!==dials.length){
      const compact=limits.length>=4;
      card.classList.toggle('q-card-compact',compact);
      rings.classList.toggle('q-rings-grid',compact);
      rings.style.setProperty('--n',String(limits.length));
      while(dials.length>limits.length)dials.pop().node.remove();
      while(dials.length<limits.length)dials.push(makeDial66(rings,codex));
    }
    limits.forEach((l,i)=>dials[i].update(l,i));
  }};
};
function meter66(cls) {
  const bar=h('i'), value=h('b');
  const node=h('span','acct-meter '+cls,h('span','acct-track',bar),value);
  let last;
  return {node,update(l){
    const pct=pct66(l);
    if(last===pct)return;
    node.classList.toggle('low',pct!=null && pct<=10);
    const from=last||0,to=pct||0;
    move66(bar,last!=null && pct!=null,k=>{
      const n=k===1?to:from+(to-from)*k;
      bar.style.transform='scaleX('+(n/100)+')';
    });
    change66(value,pct==null?'—':pct+'%');
    last=pct;
  }};
}
function row66(list){
  const pin=h('i','acct-pin'), name=h('span'), five=meter66('five'), week=meter66('week');
  const node=h('div','acct-row',h('span','pl-l',pin,name),five.node,week.node);
  list.appendChild(node);
  return {node,update(p){
    pin.classList.toggle('active',p.extra==='当前登录');
    text66(name,p.id.slice(6)+' · '+p.plan+(p.error==='刷新失败，显示上次读数'?' 旧':''));
    five.update(window66(p,18000));
    week.update(window66(p,604800));
  }};
}
const ordinaryPush=W.push.create;
W.push.create=function(box,ctx) {
  const key=ctx.o.key;
  if(key==='deepseek-balance'||key==='deepseek-today'){
    box.classList.add('ds66','ps-big');
    if(key==='deepseek-today')box.classList.add('spend66');
    const age=h('span','push-age w-sub'), value=h('div','pv'), sub=h('div','ps');
    box.append(h('div','w-title',ctx.o.title,age),h('div','push-big',value,sub));
    let last;
    return {needs:['push','tick'],update(){
      const item=D.push[key]||null;
      if(item)text66(age,ago(item.at));else text66(age,'');
      if(item===last)return;
      last=item;
      const v=item?pushView(item):{value:ctx.o.initialValue};
      const color=v.color||LEVEL_COLOR[levelOf(v)]||'';
      if(color)box.style.setProperty('--c',color);else box.style.removeProperty('--c');
      const str=String(v.value??'—');
      value.style.fontSize=(str.length>9?23:str.length>7?29:36)+'px';
      change66(value,str);
      text66(sub,v.sub);
    }};
  }
  if(key!=='codex-accounts')return ordinaryPush.call(this,box,ctx);
  box.classList.add('acct66');
  const list=h('div','acct-list'), empty=h('div','empty','正在读取 Magpie…');
  box.append(h('div','acct-head',h('span',null,'Codex 账号'),h('span',null,'5 小时剩余'),h('span',null,'每周剩余')),list);
  const rows=[];
  return {needs:['quotas'],update(){
    const accounts=accounts66();
    while(rows.length>accounts.length)rows.pop().node.remove();
    if(!accounts.length){
      if(!empty.parentNode)list.appendChild(empty);
      if(D.quotas)text66(empty,'暂无可读取的账号');
      return;
    }
    if(empty.parentNode)empty.remove();
    while(rows.length<accounts.length)rows.push(row66(list));
    accounts.forEach((p,i)=>rows[i].update(p));
  }};
};
