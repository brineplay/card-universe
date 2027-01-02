// Card Universe 6.6: UI styles bought in the shop (Quests > Shop > UI styles).
// Loaded first in every page's <head>, before any stylesheet, so the equipped style
// is on <html data-ui-style="..."> before the page is drawn. The original design is
// the default: with no style equipped the attribute is absent and ui-styles.css
// changes nothing. Reads the same save the shop writes (cu-economy-v1).
// One style per card design, so STYLES maps each id to its browser bar colour.
(function(){
  var KEY='cu-economy-v1',STYLES={'gold-luxury':'#0b0d10','matte-black':'#050505','classic-casino':'#06130f','neon-cyber':'#05060b','dark-marble':'#0c0e10','rustic-engraving':'#140e09','frosted-silver':'#0b1015','royal-sapphire':'#070c1a','rose-gold':'#13090c','aurora-prism':'#061018','admin-command':'#100308'};
  function current(){
    try{
      var s=JSON.parse(localStorage.getItem(KEY)||'null'),id=s&&s.equip&&s.equip.ui;
      if(!id||!STYLES[id])return '';
      // 7.6: the administrators' style, while this device knows an administrator is signed in (admin-items.js).
      if(id==='admin-command')return localStorage.getItem('cu-admin-v1')?id:'';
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
      meta.setAttribute('content',id?STYLES[id]:meta.getAttribute('data-original'));
    }
  }
  apply();
  window.CUUiStyle={apply:apply,current:current};
  window.addEventListener('cu-economy-change',apply);
  window.addEventListener('cu-cloud-applied',apply);
  window.addEventListener('storage',function(e){if(e.key===KEY)apply()});
  document.addEventListener('DOMContentLoaded',apply);
})();
// 7.14: pages open with a short entrance animation (premium.css), only when the page opens in front of the
// player and animations are on. Set here, before anything is drawn, so nothing flashes.
(function(){try{var r=localStorage.getItem('card-motion-mode')||(window.matchMedia&&matchMedia('(prefers-reduced-motion: reduce)').matches?'reduced':'full');if(document.visibilityState!=='hidden'&&r!=='reduced')document.documentElement.classList.add('pr-anim')}catch(e){}})();
