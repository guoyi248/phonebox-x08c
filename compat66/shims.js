import 'core-js/modules/es.global-this.js';
import 'core-js/modules/es.object.from-entries.js';
import 'core-js/modules/es.array.flat.js';
import 'core-js/modules/es.array.flat-map.js';
import 'core-js/modules/es.string.match-all.js';
import 'core-js/modules/es.promise.all-settled.js';
// The upstream compat.js handles replaceChildren, .at() and replaceAll before the panel loads.
if (!Element.prototype.toggleAttribute) {
  Object.defineProperty(Element.prototype,'toggleAttribute',{configurable:true,writable:true,value:function(name,force){
    const value=arguments.length>1 ? !!force : !this.hasAttribute(name);
    if(value){ if(!this.hasAttribute(name))this.setAttribute(name,''); }
    else this.removeAttribute(name);
    return value;
  }});
}
window.__wv66Ready = typeof Object.fromEntries==='function' && typeof [].flat==='function'
  && typeof [].flatMap==='function' && typeof globalThis!=='undefined' && !!Element.prototype.toggleAttribute;
