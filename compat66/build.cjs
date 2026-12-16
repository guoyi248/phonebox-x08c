'use strict';
const fs=require('node:fs'), path=require('node:path'), assert=require('node:assert/strict');
const es=require('esbuild'), acorn=require('acorn');
process.chdir(__dirname);
const release66=process.argv.includes('--wireless-release');
const buildRoot=release66?'build/wifi-release':process.argv.includes('--stock-ui')?'build/stock-ui':'build';
const src=path.resolve('original/assets/www'), dst=path.resolve(buildRoot,'www');
const css=require('./css66.cjs');
const stock=buildRoot==='build'?null:require('./columns/compat.cjs');
const custom=f=>fs.readFileSync(path.join('columns',f),'utf8');
const read=f=>fs.readFileSync(path.join(src,f),'utf8');
const write=(f,v)=>fs.writeFileSync(path.join(dst,f),v);
const names=fs.readdirSync(src,{recursive:true}).map(f=>f.split(path.sep).join('/'));
const js=names.filter(f=>f.endsWith('.js'));
const stats={inputJS:js.length, moduleGraph:[], classic:[], inline:0, css:[], baselineUnparseable:[]};
const options={target:'chrome66', charset:'utf8', legalComments:'inline', logLevel:'error'};
const parse=(code,name)=>{
  try { acorn.parse(code,{ecmaVersion:2018,sourceType:'script'}); }
  catch(e){ throw Error(name+': '+e.message); }
};
function replace(txt,a,b){
  const next=txt.replace(a,b);
  assert.notEqual(next,txt,String(a));return next;
}
function output(name,code){parse(code,name);write(name,code)}
async function run(){
  fs.mkdirSync(dst,{recursive:true});
  for(const f of js){
    try{acorn.parse(read(f),{ecmaVersion:2018,sourceType:'module'})}
    catch(e){stats.baselineUnparseable.push(f)}
  }
  for(const f of names){
    const p=path.join(src,f);
    if(!fs.statSync(p).isFile() || /\.(html|js)$/.test(f)) continue;
    fs.mkdirSync(path.dirname(path.join(dst,f)),{recursive:true});
    if(f.endsWith('.css')){
      stats.css.push(f);
      let compiled=css(read(f),f);
      if(stock && f==='style.css'){
        compiled=stock.sheet(compiled,read(f))+'\n'+custom('three.css')+'\n'+custom('music66.css');
        if(release66){
          // Android's cq-units.js already supplies these dimensions via its data-cq-units stylesheet.
          const root=require('postcss').parse(compiled);
          root.walkAtRules('supports',r=>{
            if(/^not\b/i.test(r.params) && /\dcq(w|h|i|b|min|max)\b/i.test(r.params))r.remove();
          });
          compiled=root.toString();
        }
      }
      write(f,compiled);
    }
    else fs.copyFileSync(p,path.join(dst,f));
  }
  const shims=await es.build({...options,entryPoints:['shims.js'],bundle:true,format:'iife',write:false});
  output('wv66.js',shims.outputFiles[0].text);
  fs.copyFileSync('node_modules/core-js/LICENSE',dst+'/core-js-LICENSE.txt');
  let html=read('index.html');
  // The 69 upstream dictionaries are pure data with merge helpers. Evaluate them at build
  // time from the pinned APK, in the original order. Keep every locale in one JSON parse.
  const vm=require('node:vm'), locales=vm.createContext({window:{}},{codeGeneration:{strings:false,wasm:false}});
  stats.shippedClassic=[];
  for (const m of html.matchAll(/<script src="([^"]+)"><\/script>/g)){
    const name=m[1];
    stats.classic.push(name);
    if(name.startsWith('locale-')){
      vm.runInContext(read(name),locales,{filename:name,timeout:3000});
      continue;
    }
    stats.shippedClassic.push(name);
    let raw=name==='cq-units.js'?css.cqJS(read(name)):read(name);
    if(stock&&name==='cq-units.js')raw=stock.resize(raw);
    if(name==='i18n.js'){
      raw=replace(raw,'点击跳转 · 音量键翻页 · 长按页面返回此处','点按页面跳转 · 长按空白处查看所有页面');
      raw=replace(raw,/'panel.offlineHelp': 'PhoneBox 代理是否正在运行？[^']+'/, "'panel.offlineHelp': '请用 USB 数据线连接音箱和电脑，并在电脑上运行配套的 WV66 版 PhoneBox Agent。'");
    }
    if(stock&&name==='i18n.js')raw=replace(raw,'请用 USB 数据线连接音箱和电脑，并在电脑上运行配套的 WV66 版 PhoneBox Agent。','请确认音箱和电脑在同一局域网，并在电脑上启动 PhoneBox 无线版。');
    output(name,es.transformSync(raw,{...options,sourcefile:name}).code);
  }
  const data=locales.window.PhoneBoxLocaleData;
  assert.deepEqual(Object.keys(locales.window),['PhoneBoxLocaleData']);
  stats.languages=Object.keys(data);
  assert.equal(stats.languages.length,25);
  stats.shippedClassic.push('translations66.js');
  output('translations66.js','window.PhoneBoxLocaleData=JSON.parse('+JSON.stringify(JSON.stringify(data)).replace(/\u2028/g,'\\u2028').replace(/\u2029/g,'\\u2029')+');');
  html=replace(html,/(?:<script src="locale-[^"]+"><\/script>\s*)+/, '<script src="translations66.js"></script>\n');
  assert(!html.includes('src="locale-'));
  const panel=await es.build({...options, entryPoints:[src+'/main.js'],bundle:true,format:'iife',banner:{js:'"use strict";'},metafile:true,write:false,plugins:[{
    name:'x08c',setup(build){
      if(stock){
        build.onLoad({filter:/[\\/]widgets[\\/]basic\.js$/},({path:file})=>{
          let code=fs.readFileSync(file,'utf8');
          // Preserve "used" values from the source for pace and over-limit checks.
          code=replace(code,'dial.innerHTML = ringSvg(l.percent, pace?.elapsed);',
            "const isCodex = p.id.split('@')[0] === 'codex'; const shownPct=isCodex ? Math.max(0,100-l.percent) : l.percent; dial.innerHTML = ringSvg(shownPct);");
          code=replace(code,"String(Math.round(l.percent)), h('small', null, '%')","String(Math.round(shownPct)), h('small', null, '%')");
          code=replace(code,"'q-label', quotaText(l.label)","'q-label', quotaText(l.label)+(isCodex?' · 剩余':'')");
          code=replace(code,"fmtDur(Date.now() - p.updatedAt) + ' ago'","ago(p.updatedAt)");
          code=replace(code,"pace ? h('div', 'q-pace ' + pace.cls, pace.text) : null",
            "pace ? h('div','q-pace ' + (isCodex && shownPct<=20 ? 'over' : pace.cls),isCodex && shownPct<=20 ? (shownPct<=0 ? '本周期已用完' : '剩余额度较低') : pace.text) : null");
          code=replace(code,"const cols = box.clientWidth > 460 ? 2 : 1;","const cols = box.clientWidth > 760 ? 2 : 1;");
          code=replace(code,"grid.appendChild(e); // keeps the order","if (grid.children[nextRow] !== e) grid.insertBefore(e,grid.children[nextRow] || null); nextRow++;");
          code=replace(code,"for (const g of list) {\n        const e = rowEl(g);","let nextRow=0;\n      for (const g of list) {\n        const e = rowEl(g);");
          code=replace(code,"needs: ['procs', 'state'],","needs: ['procs'],");
          return {contents:code+'\n'+custom('accounts66.js')+'\n'+custom('music66.js'),loader:'js'};
        });
      }
      build.onLoad({filter:/[\\/]appearance\.js$/},({path:file})=>{
        let code=fs.readFileSync(file,'utf8');
        code=replace(code,'grid.style.gap =','grid.style.gridGap =');
        code=replace(code,/const padding = \(edge, min = 0\) => [^;]+;/,
          "const padding = (edge, min = 0) => Math.max(appearance.pagePadding, min) + 'px';");
        return {contents:code,loader:'js'};
      });
      build.onLoad({filter:/[\\/]main\.js$/},({path:file})=>{
        let code=fs.readFileSync(file,'utf8');
        if(stock){
          // Keep PhoneBox's sort buttons and explicit links. Start with the largest working sets.
          code=replace(code,"let procsSort = 'cpu';","let procsSort = 'mem';");
          code=replace(code,"gotoProcesses(sortTarget = 'cpu')","gotoProcesses(sortTarget = 'mem')");
          // A signed UI update must work with previously paired Agents whose pages have no idleSec yet.
          code=replace(code,"const idleLimit = () => pages[curPage]?.idleSec ?? dsp().idleReturnSec ?? 90;",
            "const idleLimit = () => pages[curPage]?.id === 'music' ? 0 : (pages[curPage]?.idleSec ?? dsp().idleReturnSec ?? 90);");
          code=replace(code,"if (changed) emit('state');\n}\n\nexport function applyState",`if (changed) emit('state');
            if(changed)window.__panel66Connection?.(on);
          }

          export function applyState`);
          // Preserve the upstream stream and polling fallback. Bring a sleeping
          // retry forward on network recovery or coming back from Mi Home.
          code=replace(code,'let pollFails = 0;',`let pollFails=0,retry66=0;
            function resume66(){
              if(!retry66 || idle() || streaming())return;
              clearTimeout(retry66);pollFails=0;
              retry66=setTimeout(poll,220);
            }
            window.addEventListener('online',resume66);
            window.addEventListener('pageshow',resume66);`);
          code=replace(code,'function wokeUp() {','function wokeUp() { resume66();');
          code=replace(code,'export async function poll() {','export async function poll() { retry66=0;');
          code=replace(code,'setTimeout(poll, 2000);','retry66=setTimeout(poll, 2000);');
          code=replace(code,'setTimeout(poll, pollWait(pollFails));','retry66=setTimeout(poll, pollWait(pollFails));');
          code=replace(code,"else if (e.kind === 'refresh') {",`else if (e.kind === 'quotas') {
            clearTimeout(quotaTimer66);
            quotaTimer66=setTimeout(()=>{
              if(!idle() && anyNeeds('quotas')) loadQuotas();
            },80);
          } else if (e.kind === 'refresh') {`);
          // A poll can race a stream notification. Serialize, allow one trailing
          // read, and skip identical snapshots. Keep the stock reconnect path.
          code=replace(code,/export async function loadQuotas\(\) \{[^]*?\n\}/,`
            let quotaTimer66, quotaBusy66=false, quotaAgain66=false, quotaKey66='';
            export async function loadQuotas(){
              if(quotaBusy66){quotaAgain66=true;return;}
              quotaBusy66=true;
              try{
                const next=await api('/quotas');
                const key=JSON.stringify(next.providers);
                if(!D.quotas || key!==quotaKey66){
                  quotaKey66=key; D.quotas=next; emit('quotas');
                }
              }catch(_){}finally{
                quotaBusy66=false;
                if(quotaAgain66){quotaAgain66=false;loadQuotas();}
              }
            }`);
        }
        // Keep this test panel out of Android's Home chooser, lock task mode and installer.
        // X08C reports present:false, level:100. It has no battery or charge guard.
        code=replace(code,"'battery', ","");
        code=replace(code,'if (!bridge) return \'\';\n  try { const b = JSON.parse(bridge.battery());', 'if (!bridge?.battery) return \'\';\n  try { const b = JSON.parse(bridge.battery());');
        code=replace(code,'window.__pbUp = true;', "document.getElementById('wv66loading')?.remove(); window.__pbUp = true;");
        for (const m of ['setPinned','setHomeScreen','updateApp','setStandby']) code=replace(code,"'"+m+"', ","");
        // On WebView 66 the key can arrive after the first render. MainActivity follows giveKey()
        // with onAndroidTheme() on page finish, so repeat display setup then, exactly once.
        code=replace(code,'window.onAndroidTheme = systemThemeChanged;',`
          let receivedNativeKey = !!window.__phoneboxKey;
          window.onAndroidTheme = function(){
            if(bridge && window.__phoneboxKey && !receivedNativeKey) {
              receivedNativeKey=true;
              applyDisplay();
              tick();
            }
            systemThemeChanged();
          };`);
        // Volume keys remain available to the stock speaker OS.
        code=replace(code,'bridge.setVolumeKeys(d.volumeKeys !== false)','bridge.setVolumeKeys(false)');
        const hook="pager.addEventListener('scroll', onScroll, { passive: true });";
        code=replace(code,hook,hook+`
          if (!CSS.supports('scroll-snap-type', 'x mandatory')) {
            let held=false, settle;
            function align66() {
              clearTimeout(settle);
              if (!held) settle=setTimeout(() => {
                const w=pageWidth(), i=Math.round(pager.scrollLeft/w);
                if(!held && pages.length>1 && Math.abs(pager.scrollLeft-i*w)>1) goPage(i,true);
              },200);
            }
            pager.addEventListener('touchstart',()=>{held=true;clearTimeout(settle);},{passive:true});
            for(const ev of ['touchend','touchcancel']) pager.addEventListener(ev,e=>{
              held=!!(e.touches && e.touches.length); align66();
            },{passive:true});
            pager.addEventListener('scroll',align66,{passive:true});
          }`);
        return {contents:code,loader:'js'};
      });
    }
  }]});
  stats.moduleGraph=Object.keys(panel.metafile.inputs).map(f=>f.split('assets/www/').pop());
  assert.deepEqual([...stats.moduleGraph,...stats.classic].sort(),js.sort());
  const app=panel.outputFiles[0].text;
  if(stock && !release66){
    const key=require('./columns/release66.cjs').initialize();
    const loader=await es.build({...options,entryPoints:['columns/wireless66.js'],bundle:true,
      platform:'browser',format:'iife',globalName:'PB66Boot',minify:true,target:['es2018','chrome66'],
      define:{PANEL_PUBLIC_KEY:JSON.stringify(key)},write:false});
    output('main.js',loader.outputFiles[0].text+'\nPB66Boot(function(){\n'+app+'\n});');
  }else output('main.js',release66?custom('release-styles66.js')+'\n'+app:app);
  html=replace(html,'<script type="module" src="main.js">','<script defer src="main.js">');
  html=replace(html,'<title>PhoneBox</title>','<title>PB WV66</title><script src="wv66.js"></script>');
  html=replace(html,/\/\/ A WebView older than Chromium 80[\s\S]*?if \(!runs\) \{/,
    "var runs = window.__wv66Ready && typeof fetch === 'function' && typeof ResizeObserver === 'function' && typeof AbortController === 'function';\n    if (!runs) {");
  html=replace(html,/text\.textContent = 'This Android System WebView'[\s\S]*?again\.';/,
    "text.textContent = 'PB WV66 · 兼容脚本或 Web API 不可用 · Chrome ' + (ver ? ver[1] : '?');");
  // Retain error reporting. On successful boot the generic scaling warning is superseded by the compat layout.
  html=replace(html,'if (window.__phoneboxIOS) return;', 'if (window.__phoneboxIOS || window.__wv66Ready) return;');
  // A slow cold load on X08C can take longer than the stock eight seconds.
  // Give immediate feedback but retain the error watchdog and actual exception details.
  html=replace(html,'<body>','<body><div id="wv66loading" style="position:fixed;top:46%;left:0;width:100%;text-align:center;color:#c9d1db;font:20px sans-serif">正在加载 PhoneBox…</div>');
  html=replace(html,'in 8s\\nUA:', 'in 30s\\nUA:');
  html=replace(html,'}, 8000);','}, 30000);');
  html=html.replace(/<script>([\s\S]*?)<\/script>/g,(_,raw)=>{
    const code=es.transformSync(raw,{...options}).code;
    parse(code,'inline');stats.inline++;return '<script>'+code+'</script>';
  });
  assert.equal(stats.inline,2);
  write('index.html',html);
  write('storage-move.html',replace(read('storage-move.html'),'</head>','<script src="wv66.js"></script></head>'));
  fs.writeFileSync(buildRoot+'/analysis.json',JSON.stringify(stats,null,2));
  console.log({source:js.length,es2018Rejected:stats.baselineUnparseable.length,classic:stats.classic.length,bundled:stats.moduleGraph.length,css:stats.css.length,inline:stats.inline});
}
run().catch(e=>{console.error(e);process.exitCode=1});
