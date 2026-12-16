'use strict';
// Target the 0.11.3 panel and the X08C's horizontal, LTR viewport.
const postcss = require('postcss');
const list = postcss.list;

function expand(selector) {
  const m = /:(?:is|where)\(((?:[^()]|\([^()]*\))*)\)/.exec(selector);
  if (!m) return [selector.replace(/:focus-visible\b/g, ':focus')];
  return list.comma(m[1]).flatMap(s => expand(selector.replace(m[0], s)));
}

// No CSS min/max/clamp yet. Use the smaller axis for two cq dimensions,
// bounded mid-sized px values for clamps and fixed safe-area padding.
function sizes(value) {
  const fn = /(?<![\w-])(min|max|clamp)\(((?:[^()]|\((?:[^()]|\([^()]*\))*\))*)\)/g;
  return value.replace(fn, (_, op, args) => {
    const [a,b,c] = list.comma(args).map(sizes);
    if (op === 'clamp') {
      if (a === '10px' && c === '24px') return '24px'; // pager dots
      if (a.endsWith('px') && c.endsWith('px')) return Math.round((parseFloat(a)+parseFloat(c))/2)+'px';
      return b;
    }
    if (op === 'max') return a;
    if (a.includes('--tf')) return 'calc(var(--tf, .6) * 48cqmin)';
    if (/^[.\d]+cq[wh]$/.test(a) && /^[.\d]+cq[wh]$/.test(b)) {
      return Math.min(parseFloat(a),parseFloat(b))+'cqmin';
    }
    if (a === '100%') return b;
    return b.endsWith('px') ? b : a;
  });
}

module.exports = function css66(css, filename) {
  const root = postcss.parse(css, {from:filename});
  root.walkRules(rule => {
    if (/:(?:is\(|where\(|focus-visible)/.test(rule.selector)) rule.selectors = rule.selectors.flatMap(expand);
  });
  root.walkDecls(d => {
    d.value = sizes(d.value.replace(/env\(safe-area-inset-[\w-]+(?:,\s*0px)?\)/g,'0px'));
    const v = d.value;
    const add = (prop,value=v) => d.cloneBefore({prop,value});
    const pair = (start,end) => {
      const [first,second=first] = list.space(v);
      add(start, first); add(end, second);
    };
    if (d.prop === 'inset') {
      const [t,r=t,b=t,l=r] = list.space(v);
      add('top',t); add('right',r); add('bottom',b); add('left',l);
    } else if (d.prop === 'place-items') {
      add('align-items'); add('justify-items');
    } else if (d.prop === 'overflow' && v === 'hidden auto') {
      pair('overflow-x','overflow-y');
    } else if (/^(?:gap|column-gap|row-gap)$/.test(d.prop)) {
      add('grid-'+d.prop);
    } else if (/^(?:margin|padding)-(?:inline|block)$/.test(d.prop)) {
      const [p,axis] = d.prop.split('-');
      if (axis === 'inline') pair(p+'-left',p+'-right');
      else pair(p+'-top',p+'-bottom');
    } else if (/^(margin|padding|border|inset)-(inline|block)-(start|end)/.test(d.prop)) {
      add(d.prop.replace('inline-start','left').replace('inline-end','right')
        .replace('block-start','top').replace('block-end','bottom').replace(/^inset-/,''));
    }
    if (d.prop === 'width' && /^\.analog$/.test(d.parent.selector)) add('height');
    if (d.prop === 'height' && /\.g-dial$/.test(d.parent.selector)) add('width');
  });
  if (filename === 'style.css') root.append(
    '/* Flex gap is absent in Chromium 66. Keep spacing local to common controls. */\n'+
    '.ov-tile{position:relative;display:block;min-height:110px}\n'+
    '.ov-tile>.ov-map{position:absolute;top:8px;right:8px;bottom:34px;left:8px}\n'+
    '.ov-tile>.ov-name{position:absolute;left:8px;right:8px;bottom:7px}\n'+
    '.ov-map>span{justify-self:stretch;align-self:stretch;font-size:16px}\n'+
    '#browserPair .bp-card,.session-panel,.note-card,.cl-card{max-width:100%}\n'+
    '#browserPair form>*+*,#overview>*+*{margin-top:8px}\n'+
    '#offline>*+*,.ov-head button+button,.status>*+*,.m-controls>button+button,.m-app>*+*{margin-left:5px}\n'+
    '.ov-pcs button{margin:3px}.m-top .m-text{margin-left:12px}.m-text>*+*{margin-top:3px}\n'+
    '.wx>*+*{margin-left:8px}.vol>*+*{margin-left:4px}\n'+
    '#dots.pagebar .dot.on,.pgb-b.on,.mq-btn.toggle.on{background:rgba(var(--ambient),.2)}\n'
  );
  return root.toString();
};

// Preserve upstream's gesture and resize lifecycle. Resolve cqmin/cqmax as
// real px in ResizeObserver because CSS custom properties alone don't
// evaluate min() on this engine. Keep the same depth parity as cw and ch.
module.exports.cqJS = function cqJS(js) {
  function patch(a,b) {
    if (!js.includes(a)) throw new Error('unexpected cq-units.js: '+a);
    js=js.replace(a,b);
  }
  patch("--pb-cqmin:min(' + w + ',' + h + ');--pb-cqmax:max(' + w + ',' + h + ')}'",
    "--pb-cqmin:var(--pb-mn' + depth + ');--pb-cqmax:var(--pb-mx' + depth + ')}'");
  const height = "el.style.setProperty('--pb-ch' + depth, rect.height / 100 + 'px');";
  patch(height, height + "\n          el.style.setProperty('--pb-mn' + depth, Math.min(rect.width, rect.height) / 100 + 'px');"+
    "\n          el.style.setProperty('--pb-mx' + depth, Math.max(rect.width, rect.height) / 100 + 'px');");
  const remove = "el.style.removeProperty('--pb-ch' + (1 - depth % 2));";
  patch(remove, remove + "\n      el.style.removeProperty('--pb-mn' + (1 - depth % 2));"+
    "\n      el.style.removeProperty('--pb-mx' + (1 - depth % 2));");
  patch("'--pb-cw0', '--pb-ch0'", "'--pb-mn0','--pb-mn1','--pb-mx0','--pb-mx1','--pb-cw0', '--pb-ch0'");
  return js;
};
