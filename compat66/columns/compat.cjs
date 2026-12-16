'use strict';
// Restore the PhoneBox stylesheet's own values on Chromium 66. No widget or data code.
const assert=require('assert');
exports.resize=function(source){
  const anchor="el.style.setProperty('--pb-ch' + depth, rect.height / 100 + 'px');";
  assert(source.includes(anchor));
  return source.replace(anchor,anchor+`
    if(el.classList.contains('q-dial')){
      const side=Math.min(rect.width,rect.height);
      el.style.setProperty('--q-size66',side+'px');
      el.style.setProperty('--q-font66',Math.max(12,side*.21)+'px');
    }
    if(el.classList.contains('q-card')){
      el.style.setProperty('--q-width66',rect.width+'px');
      const raw=el.style.getPropertyValue('--q').trim();
      if(/^#[0-9a-f]{6}$/i.test(raw)){
        const rgb=raw.slice(1).match(/../g).map(x=>parseInt(x,16)).join(',');
        el.style.setProperty('--q-rgb66',rgb);
      }
      const side=Math.min(rect.width,rect.height);
      el.style.setProperty('--q-gap66',Math.min(28,Math.max(6,side*.03))+'px');
      el.style.setProperty('--q-head66',Math.min(21,Math.max(14,9+side*.02))+'px');
      el.style.setProperty('--q-meta66',Math.min(16,Math.max(11,5+side*.018))+'px');
    }`);
};
exports.sheet=function(css,original){
  assert(original.includes('max(12px, calc(min(100cqw, 100cqh) * .21))'));
  assert(original.includes('var(--q) 13%, transparent')&&original.includes('var(--q) 15%, transparent'));
  return css.replace('color-mix(in srgb, var(--q) 13%, transparent)','rgba(var(--q-rgb66,0,0,0),.13)')
    .replace('color-mix(in srgb, var(--q) 15%, transparent)','rgba(var(--q-rgb66,0,0,0),.15)')+`
/* Chromium 66 lacks min/max/clamp, color-mix and flex-gap. */
.w .q-dial>svg {width:var(--q-size66,100%);height:var(--q-size66,100%)}
.q-rings-grid .q-ring {overflow:hidden}
.w .q-dial>.q-pct {font-size:calc(var(--q-font66,24px) * var(--widget-font-scale,1))}
.q-head {font-size:var(--q-head66,15px)}
.q-rings {--q-gap:var(--q-gap66,8px);font-size:var(--q-meta66,11px)}
/* Newly paged cards are drawn before their first ResizeObserver delivery.
   Preserve PhoneBox's two grid rows using the X08C column's initial content width. */
.w .q-rings:not(.q-rings-grid) {
  grid-template-rows:minmax(0,calc((var(--q-width66,382px) - (var(--n,2) - 1) * var(--q-gap,8px)) / var(--n,2))) auto;
}
.w .q-rings:not(.q-rings-grid) .q-dial>.q-pct {font-size:calc(var(--q-font66,38px) * var(--widget-font-scale,1))}
.q-head>span+span:not(.q-upd) {margin-left:8px}
.q-dots>.q-dot+.q-dot {margin-left:5px}
.push-list>.pl-i+.pl-i {margin-top:4px}
.pl-i {font-size:calc(12.5px * var(--widget-font-scale,1))}
.w-push .w-title {font-size:calc(11px * var(--widget-font-scale,1))}
.s-main>small {margin-left:3px}
`;
};
