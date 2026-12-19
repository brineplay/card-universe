// Card Universe 6.6: UI styles bought in the shop (Quests > Shop > UI styles).
// Loaded first in every page's <head>, before any stylesheet, so the equipped style
// is on <html data-ui-style="..."> before the page is drawn. The original design is
// the default: with no style equipped the attribute is absent and ui-styles.css
// changes nothing. Reads the same save the shop writes (cu-economy-v1).
(function(){
  var KEY='cu-economy-v1',STYLES={graphite:1,midnight:1,royal:1};
  function current(){
    try{
      var s=JSON.parse(localStorage.getItem(KEY)||'null'),id=s&&s.equip&&s.equip.ui;
      if(!id||!STYLES[id])return '';
      // Paid styles count only when owned (a copied or damaged save cannot switch one on).
      return Array.isArray(s.owned)&&s.owned.indexOf('ui:'+id)>=0?id:'';
    }catch(e){return ''}
  }
  function apply(){
    var id=current(),root=document.documentElement;
    if(id){if(root.getAttribute('data-ui-style')!==id)root.setAttribute('data-ui-style',id)}
    else if(root.hasAttribute('data-ui-style'))root.removeAttribute('data-ui-style');
    var meta=document.querySelector('meta[name="theme-color"]');
    if(meta){
      if(!meta.hasAttribute('data-original'))meta.setAttribute('data-original',meta.getAttribute('content')||'');
      meta.setAttribute('content',id?({graphite:'#0b0d10',midnight:'#080d18',royal:'#120a10'})[id]:meta.getAttribute('data-original'));
    }
  }
  apply();
  window.CUUiStyle={apply:apply,current:current};
  window.addEventListener('cu-economy-change',apply);
  window.addEventListener('cu-cloud-applied',apply);
  window.addEventListener('storage',function(e){if(e.key===KEY)apply()});
  document.addEventListener('DOMContentLoaded',apply);
})();
