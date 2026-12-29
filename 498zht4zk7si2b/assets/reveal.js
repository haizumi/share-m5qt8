(function(){
"use strict";
var all = Array.prototype.slice.call(document.querySelectorAll("[data-preview-block]"));
// パネル内の子ブロックは親ブロックごと現れる（節単位まで）。対象は最上位のブロックだけ。
var els = all.filter(function(el){
  var p = el.parentElement;
  while(p){ if(p.hasAttribute && p.hasAttribute("data-preview-block")) return false; p = p.parentElement; }
  return true;
});
if(!els.length || !("IntersectionObserver" in window)) return;
document.documentElement.classList.add("x-reveal-ready");
var vh = window.innerHeight || document.documentElement.clientHeight || 0;
var io = new IntersectionObserver(function(entries){
  entries.forEach(function(en){
    if(en.isIntersecting){ en.target.classList.add("x-revealed"); io.unobserve(en.target); }
  });
}, { threshold: 0.05, rootMargin: "0px 0px -6% 0px" });
els.forEach(function(el){
  var r = el.getBoundingClientRect();
  // 画面上端付近で最初から見えているものは、動きなしでそのまま表示する
  if(vh > 0 && r.top < vh * 0.92 && r.bottom > 0){ el.classList.add("x-revealed"); el.classList.add("x-reveal-static"); return; }
  io.observe(el);
});
})();