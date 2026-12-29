(function(){
"use strict";
function qsa(root, sel){ return Array.prototype.slice.call(root.querySelectorAll(sel)); }
function fmt(sec){ if(!isFinite(sec)||sec<0) sec=0; var m=Math.floor(sec/60), s=Math.floor(sec%60); return m+":"+(s<10?"0":"")+s; }
function copyText(text, done){
  function fallback(){
    try{
      var ta=document.createElement("textarea");
      ta.value=text; ta.style.position="fixed"; ta.style.opacity="0";
      document.body.appendChild(ta); ta.select();
      var ok=false;
      try{ ok=document.execCommand("copy"); }catch(e){}
      document.body.removeChild(ta);
      done(ok);
    }catch(e){ done(false); }
  }
  if(navigator.clipboard && navigator.clipboard.writeText){ navigator.clipboard.writeText(text).then(function(){ done(true); }, fallback); }
  else fallback();
}
// メディアストアの解決（第14段）：本体側の x-media:<token> 参照を、ストアに
// 1回だけ保持した data URI へ読み替える。ストアに無い参照（埋め込みに失敗した
// メディアはそもそもトークン参照化されずアプリ内URLのまま残る）はそのまま返す。
var XMS = window.__X_MEDIA_STORE__ || {};
function xmResolve(ref){
  if(typeof ref === "string" && ref.indexOf("x-media:") === 0){
    var uri = XMS[ref.slice(8)];
    if(uri) return uri;
  }
  return ref;
}
// 画像とリンクは読み込み直後に一括で実データへ差し替える（リスト／グリッドの
// 両DOMに同じ画像があっても、飛ばす先はストアの1件だけ）。
qsa(document, "img").forEach(function(img){
  var s = img.getAttribute("src") || "";
  if(s.indexOf("x-media:") === 0){ var u = xmResolve(s); if(u !== s) img.setAttribute("src", u); }
});
qsa(document, "a").forEach(function(a){
  var h = a.getAttribute("href") || "";
  if(h.indexOf("x-media:") === 0){ var u = xmResolve(h); if(u !== h) a.setAttribute("href", u); }
});
qsa(document, "[data-x-mail]").forEach(function(btn){
  var addr=btn.getAttribute("data-x-mail")||"";
  var orig=btn.textContent;
  btn.addEventListener("click", function(){
    copyText(addr, function(ok){
      if(!ok) return;
      btn.textContent="コピーしました";
      window.setTimeout(function(){ btn.textContent=orig; }, 2000);
    });
  });
});
var audios=[];
qsa(document, "[data-x-audio]").forEach(function(wrap){
  var el=wrap.querySelector("audio");
  var custom=wrap.querySelector("[data-x-custom]");
  var toggle=wrap.querySelector("[data-x-play]");
  var seek=wrap.querySelector("[data-x-seek]");
  var vol=wrap.querySelector("[data-x-vol]");
  var time=wrap.querySelector("[data-x-time]");
  var err=wrap.querySelector("[data-x-err]");
  if(!el||!toggle||!custom) return;
  el.removeAttribute("controls");
  custom.hidden=false;
  // src が x-media: 参照ならメディアストアの data URI へ解決し、要素にも
  // 戻しておく（preload="metadata" の時間表示を従来どおり先に成立させるため）。
  var src=xmResolve(el.getAttribute("src")||"");
  if(src && el.getAttribute("src")!==src) el.setAttribute("src", src);
  var title=wrap.getAttribute("data-x-title")||"音源";
  var started=false, usingBlob=false, blobTried=false;
  audios.push(el);
  function setIcon(){ toggle.textContent=el.paused?"▶":"❚❚"; toggle.setAttribute("aria-label", (el.paused?"再生：":"一時停止：")+title); }
  function showErr(){ if(err) err.style.display="block"; }
  el.addEventListener("loadedmetadata", function(){ if(seek) seek.max=el.duration||0; if(time) time.textContent=fmt(el.currentTime)+" / "+fmt(el.duration||0); });
  el.addEventListener("timeupdate", function(){ if(seek && document.activeElement!==seek) seek.value=el.currentTime; if(time) time.textContent=fmt(el.currentTime)+" / "+fmt(el.duration||0); });
  el.addEventListener("play", function(){ audios.forEach(function(o){ if(o!==el && !o.paused){ try{ o.pause(); }catch(e){} } }); setIcon(); });
  el.addEventListener("pause", setIcon);
  el.addEventListener("ended", setIcon);
  el.addEventListener("error", function(){ if(usingBlob){ usingBlob=false; el.src=src; return; } if(started) showErr(); });
  if(seek) seek.addEventListener("input", function(){ var v=Number(seek.value); try{ el.currentTime=v; }catch(e){} if(time) time.textContent=fmt(v)+" / "+fmt(el.duration||0); });
  if(vol) vol.addEventListener("input", function(){ el.volume=Number(vol.value); });
  toggle.addEventListener("click", function(){
    if(!el.paused){ el.pause(); return; }
    audios.forEach(function(o){ if(o!==el && !o.paused){ try{ o.pause(); }catch(e){} } });
    started=true;
    function playDirect(){
      el.play().then(function(){}, function(){
        if(usingBlob){ usingBlob=false; el.src=src; window.setTimeout(function(){ el.play().then(function(){}, showErr); }, 60); }
        else showErr();
      });
    }
    if(!blobTried && src){
      blobTried=true;
      fetch(src).then(function(r){ if(!r.ok) throw new Error("fetch failed"); return r.blob(); }).then(function(bl){
        var typed=(bl.type && bl.type.indexOf("audio/")===0) ? bl : new Blob([bl], { type: "audio/mpeg" });
        usingBlob=true;
        el.src=URL.createObjectURL(typed);
        playDirect();
      }).catch(function(){ playDirect(); });
    } else playDirect();
  });
  setIcon();
});
var videoOverlay=null, videoEl=null, videoNote=null, videoTitle=null, videoExtLink=null, videoObjUrl="";
function ensureVideoOverlay(){
  if(videoOverlay) return;
  videoOverlay=document.createElement("div");
  videoOverlay.setAttribute("role", "dialog");
  videoOverlay.setAttribute("aria-modal", "true");
  videoOverlay.style.cssText="position:fixed;inset:0;z-index:90;background:rgba(10,10,12,.9);display:none;flex-direction:column;align-items:center;justify-content:center;padding:18px;gap:12px;";
  videoEl=document.createElement("video");
  videoEl.setAttribute("controls", "");
  videoEl.setAttribute("playsinline", "");
  videoEl.style.cssText="width:100%;max-width:880px;max-height:76vh;border-radius:10px;background:#000;";
  videoNote=document.createElement("p");
  videoNote.style.cssText="color:#d1d5db;font-size:13.5px;text-align:center;margin:0;max-width:720px;display:none;";
  videoTitle=document.createElement("p");
  videoTitle.style.cssText="color:#f3f4f6;font-size:15px;font-weight:700;text-align:center;margin:0;max-width:720px;display:none;";
  videoExtLink=document.createElement("a");
  videoExtLink.target="_blank";
  videoExtLink.rel="noreferrer";
  videoExtLink.style.cssText="color:#d1d5db;font-size:13.5px;text-decoration:underline;display:none;";
  var closeBtn=document.createElement("button");
  closeBtn.type="button";
  closeBtn.textContent="閉じる";
  closeBtn.setAttribute("aria-label", "動画の再生を閉じる");
  closeBtn.style.cssText="background:#fff;color:#111;border:none;border-radius:999px;padding:10px 22px;font-weight:800;font-size:15px;cursor:pointer;";
  closeBtn.addEventListener("click", closeVideoOverlay);
  videoOverlay.appendChild(videoEl);
  videoOverlay.appendChild(videoNote);
  videoOverlay.appendChild(videoTitle);
  videoOverlay.appendChild(videoExtLink);
  videoOverlay.appendChild(closeBtn);
  videoOverlay.addEventListener("click", function(e){ if(e.target===videoOverlay) closeVideoOverlay(); });
  document.body.appendChild(videoOverlay);
}
function closeVideoOverlay(){
  if(!videoOverlay) return;
  try{ videoEl.pause(); }catch(e){}
  videoOverlay.style.display="none";
  if(videoObjUrl){ try{ URL.revokeObjectURL(videoObjUrl); }catch(e){} videoObjUrl=""; }
}
function openVideoOverlay(src, label, direct){
  ensureVideoOverlay();
  videoOverlay.setAttribute("aria-label", label||"動画");
  videoEl.setAttribute("aria-label", label||"動画");
  videoEl.style.display="";
  videoNote.style.display="none";
  videoTitle.style.display="none";
  videoExtLink.style.display="none";
  videoOverlay.style.display="flex";
  if(direct){ videoEl.src=src; videoEl.play().then(function(){}, function(){}); return; }
  // 埋め込み済み動画（data URI）はページ内プレイヤーで再生する。以前は fetch 後に
  // window.open で別タブを開いていたが、非同期の window.open はブラウザに止められ、
  // 開いたタブが about:blank のままになるため、この形に変えた。
  fetch(src).then(function(r){ if(!r.ok) throw new Error("fetch failed"); return r.blob(); }).then(function(bl){
    videoObjUrl=URL.createObjectURL(bl);
    videoEl.src=videoObjUrl;
    videoEl.play().then(function(){}, function(){});
  }).catch(function(){
    videoEl.src=src;
    videoEl.play().then(function(){}, function(){});
  });
}
// リンク動画（Vimeo等のページURL）はオーバーレイを経由せず、クリックの
// その場で元のサービスを別タブで開く（プレビュー側と同じ振り分け）。クリック
// ハンドラ内の同期的な window.open なので、ポップアップ制御で about:blank に
// なることもない。オーバーレイで再生するのは、埋め込み済み動画（data URI）と
// 動画ファイルのURL、そして下の YouTube 埋め込み（data-x-yt）だけ。
function routeVideo(src, label){
  if(!src) return;
  if(src.indexOf("data:")===0){ openVideoOverlay(src, label, false); return; }
  if(/.(mp4|webm|mov|m4v)([?#]|$)/i.test(src)){ openVideoOverlay(src, label, true); return; }
  window.open(src, "_blank", "noopener");
}
qsa(document, "[data-x-video]").forEach(function(btn){
  btn.addEventListener("click", function(){
    // data-x-video が x-media: 参照ならクリック時にメディアストアから解決する
    routeVideo(xmResolve(btn.getAttribute("data-x-video")||""), btn.getAttribute("aria-label")||"動画");
  });
});
// YouTube動画（data-x-yt 属性を持つサムネイル／ボタン）は、ページ内でオーバーレイを
// 開いて youtube-nocookie の埋め込みプレイヤーで再生する。書き出したページは通常の
// Webサイト（GitHub Pages 等）で開かれるため、埋め込み再生が成立するのが前提。
// 要素の href 自体は YouTube のページのままにしてあり、JSが効かない環境では従来
// どおり別タブで YouTube が開く。オーバーレイ内にも「YouTubeで見る」リンクを置き、
// iframe が読み込めない環境でも行き止まりにしない。閉じる手段は閉じるボタン／
// 背景クリック／Esc キーの3つ。
var ytOverlay=null, ytFrame=null, ytTitleEl=null, ytLinkEl=null;
function ensureYtOverlay(){
  if(ytOverlay) return;
  ytOverlay=document.createElement("div");
  ytOverlay.setAttribute("role", "dialog");
  ytOverlay.setAttribute("aria-modal", "true");
  ytOverlay.style.cssText="position:fixed;inset:0;z-index:95;background:rgba(10,10,12,.92);display:none;flex-direction:column;align-items:center;justify-content:center;padding:18px;gap:12px;";
  var frameWrap=document.createElement("div");
  frameWrap.style.cssText="width:100%;max-width:880px;aspect-ratio:16/9;background:#000;border-radius:10px;overflow:hidden;";
  ytFrame=document.createElement("iframe");
  ytFrame.style.cssText="width:100%;height:100%;border:0;display:block;";
  ytFrame.setAttribute("allow", "accelerometer; autoplay; encrypted-media; picture-in-picture");
  ytFrame.setAttribute("allowfullscreen", "");
  ytFrame.setAttribute("title", "YouTube動画プレイヤー");
  frameWrap.appendChild(ytFrame);
  ytTitleEl=document.createElement("p");
  ytTitleEl.style.cssText="color:#f3f4f6;font-size:15px;font-weight:700;text-align:center;margin:0;max-width:720px;display:none;";
  var row=document.createElement("div");
  row.style.cssText="display:flex;gap:10px;flex-wrap:wrap;justify-content:center;align-items:center;";
  ytLinkEl=document.createElement("a");
  ytLinkEl.target="_blank";
  ytLinkEl.rel="noreferrer";
  ytLinkEl.textContent="YouTubeで見る";
  ytLinkEl.style.cssText="background:rgba(255,255,255,.14);color:#fff;border:1px solid rgba(255,255,255,.4);border-radius:999px;padding:10px 18px;font-weight:800;font-size:15px;text-decoration:none;";
  var closeBtn=document.createElement("button");
  closeBtn.type="button";
  closeBtn.textContent="閉じる";
  closeBtn.setAttribute("aria-label", "動画の再生を閉じる");
  closeBtn.style.cssText="background:#fff;color:#111;border:none;border-radius:999px;padding:10px 22px;font-weight:800;font-size:15px;cursor:pointer;";
  closeBtn.addEventListener("click", closeYtOverlay);
  row.appendChild(ytLinkEl);
  row.appendChild(closeBtn);
  ytOverlay.appendChild(frameWrap);
  ytOverlay.appendChild(ytTitleEl);
  ytOverlay.appendChild(row);
  ytOverlay.addEventListener("click", function(e){ if(e.target===ytOverlay) closeYtOverlay(); });
  document.body.appendChild(ytOverlay);
}
function closeYtOverlay(){
  if(!ytOverlay) return;
  ytOverlay.style.display="none";
  ytFrame.src="";
}
function openYtOverlay(id, page, title){
  if(!id) return;
  ensureYtOverlay();
  ytOverlay.setAttribute("aria-label", title||"YouTube動画");
  ytFrame.src="https://www.youtube-nocookie.com/embed/"+id+"?autoplay=1&rel=0";
  ytLinkEl.href=page||("https://www.youtube.com/watch?v="+id);
  if(title){ ytTitleEl.textContent=title; ytTitleEl.style.display=""; } else { ytTitleEl.style.display="none"; }
  ytOverlay.style.display="flex";
}
qsa(document, "[data-x-yt]").forEach(function(el){
  el.addEventListener("click", function(e){
    e.preventDefault();
    openYtOverlay(el.getAttribute("data-x-yt")||"", el.getAttribute("data-x-yt-page")||"", el.getAttribute("data-x-yt-title")||"");
  });
});
// bilibili動画（data-x-bili 属性を持つサムネイル／ボタン）は、YouTube版と同型の
// オーバーレイで bilibili 公式埋め込みプレイヤー（player.bilibili.com）を開く。
// 要素の href 自体は bilibili のページのままにしてあり、JSが効かない環境では
// 従来どおり別タブで bilibili が開く。bilibili 側の制限で埋め込みが拒否される
// 動画がありうるため、オーバーレイ内にも「bilibiliで見る」リンクを必ず置く。
// 閉じる手段は閉じるボタン／背景クリック／Esc キーの3つ（YouTube版と同じ）。
var biliOverlay=null, biliFrame=null, biliTitleEl=null, biliLinkEl=null;
function ensureBiliOverlay(){
  if(biliOverlay) return;
  biliOverlay=document.createElement("div");
  biliOverlay.setAttribute("role", "dialog");
  biliOverlay.setAttribute("aria-modal", "true");
  biliOverlay.style.cssText="position:fixed;inset:0;z-index:95;background:rgba(10,10,12,.92);display:none;flex-direction:column;align-items:center;justify-content:center;padding:18px;gap:12px;";
  var frameWrap=document.createElement("div");
  frameWrap.style.cssText="width:100%;max-width:880px;aspect-ratio:16/9;background:#000;border-radius:10px;overflow:hidden;";
  biliFrame=document.createElement("iframe");
  biliFrame.style.cssText="width:100%;height:100%;border:0;display:block;";
  biliFrame.setAttribute("allow", "autoplay; fullscreen; picture-in-picture");
  biliFrame.setAttribute("allowfullscreen", "");
  biliFrame.setAttribute("title", "bilibili動画プレイヤー");
  frameWrap.appendChild(biliFrame);
  biliTitleEl=document.createElement("p");
  biliTitleEl.style.cssText="color:#f3f4f6;font-size:15px;font-weight:700;text-align:center;margin:0;max-width:720px;display:none;";
  var row=document.createElement("div");
  row.style.cssText="display:flex;gap:10px;flex-wrap:wrap;justify-content:center;align-items:center;";
  biliLinkEl=document.createElement("a");
  biliLinkEl.target="_blank";
  biliLinkEl.rel="noreferrer";
  biliLinkEl.textContent="bilibiliで見る";
  biliLinkEl.style.cssText="background:rgba(255,255,255,.14);color:#fff;border:1px solid rgba(255,255,255,.4);border-radius:999px;padding:10px 18px;font-weight:800;font-size:15px;text-decoration:none;";
  var closeBtn=document.createElement("button");
  closeBtn.type="button";
  closeBtn.textContent="閉じる";
  closeBtn.setAttribute("aria-label", "動画の再生を閉じる");
  closeBtn.style.cssText="background:#fff;color:#111;border:none;border-radius:999px;padding:10px 22px;font-weight:800;font-size:15px;cursor:pointer;";
  closeBtn.addEventListener("click", closeBiliOverlay);
  row.appendChild(biliLinkEl);
  row.appendChild(closeBtn);
  biliOverlay.appendChild(frameWrap);
  biliOverlay.appendChild(biliTitleEl);
  biliOverlay.appendChild(row);
  biliOverlay.addEventListener("click", function(e){ if(e.target===biliOverlay) closeBiliOverlay(); });
  document.body.appendChild(biliOverlay);
}
function closeBiliOverlay(){
  if(!biliOverlay) return;
  biliOverlay.style.display="none";
  biliFrame.src="";
}
function openBiliOverlay(bvid, page, title){
  if(!bvid) return;
  ensureBiliOverlay();
  biliOverlay.setAttribute("aria-label", title||"bilibili動画");
  biliFrame.src="https://player.bilibili.com/player.html?bvid="+bvid+"&autoplay=1";
  biliLinkEl.href=page||("https://www.bilibili.com/video/"+bvid+"/");
  if(title){ biliTitleEl.textContent=title; biliTitleEl.style.display=""; } else { biliTitleEl.style.display="none"; }
  biliOverlay.style.display="flex";
}
qsa(document, "[data-x-bili]").forEach(function(el){
  el.addEventListener("click", function(e){
    e.preventDefault();
    openBiliOverlay(el.getAttribute("data-x-bili")||"", el.getAttribute("data-x-bili-page")||"", el.getAttribute("data-x-bili-title")||"");
  });
});
// 画像の拡大表示（data-x-zoom）：プレビューの Lightbox と同じ見た目・操作で開く。
// 要素自体は画像へのリンクにしてあるため、JSが効かない環境では画像そのものが
// 開き、行き止まりにならない。表示する画像はクリック時点で内側の img から取る：
// 分離パッケージでは media/... へ、単体HTMLでは x-media: 解決後の data URI へ
// 差し替わっているため、別属性に元の参照を持つと書き換えから漏れて壊れる。
// 前へ／次への対象は同じブロック内で表示中の拡大対象だけに限る（ポートフォリオの
// リスト形／グリッド形の二重DOMや、タブ・ページ送りで隠れた項目を数えない）。
var zoomOverlay=null, zoomImg=null, zoomCaption=null, zoomPrevBtn=null, zoomNextBtn=null, zoomCount=null, zoomCloseBtn=null;
var zoomItems=[], zoomIdx=0, zoomReturnFocus=null, zoomPrevOverflow="";
function zoomVisible(el){
  if(!el) return false;
  var s=window.getComputedStyle ? window.getComputedStyle(el) : null;
  if(s && (s.display==="none" || s.visibility==="hidden")) return false;
  var r=el.getBoundingClientRect();
  return r.width>0 && r.height>0;
}
function zoomItemOf(el){
  var img=el.querySelector ? el.querySelector("img") : null;
  var src=img ? (img.getAttribute("src")||"") : (el.getAttribute("href")||"");
  return { el:el, src:xmResolve(src), caption:el.getAttribute("data-x-zoom-caption")||"", alt:img ? (img.getAttribute("alt")||"") : "" };
}
function ensureZoomOverlay(){
  if(zoomOverlay) return;
  zoomOverlay=document.createElement("div");
  zoomOverlay.setAttribute("role", "dialog");
  zoomOverlay.setAttribute("aria-modal", "true");
  zoomOverlay.setAttribute("aria-label", "画像の拡大表示");
  zoomOverlay.style.cssText="position:fixed;inset:0;z-index:96;background:rgba(10,10,12,.88);display:none;flex-direction:column;align-items:center;justify-content:center;padding:18px;gap:12px;";
  zoomImg=document.createElement("img");
  zoomImg.style.cssText="max-width:100%;max-height:74vh;object-fit:contain;border-radius:10px;background:#111;";
  zoomCaption=document.createElement("p");
  zoomCaption.setAttribute("aria-live", "polite");
  zoomCaption.style.cssText="color:#f3f4f6;font-size:15px;line-height:1.7;white-space:pre-wrap;text-align:center;margin:0;max-width:720px;display:none;";
  var row=document.createElement("div");
  row.style.cssText="display:flex;gap:10px;flex-wrap:wrap;justify-content:center;align-items:center;";
  var btnCss="background:rgba(255,255,255,.14);color:#fff;border:1px solid rgba(255,255,255,.4);border-radius:999px;padding:10px 18px;font-weight:800;font-size:15px;cursor:pointer;";
  zoomPrevBtn=document.createElement("button");
  zoomPrevBtn.type="button";
  zoomPrevBtn.textContent="← 前へ";
  zoomPrevBtn.setAttribute("aria-label", "前の画像を見る");
  zoomPrevBtn.style.cssText=btnCss;
  zoomPrevBtn.addEventListener("click", function(){ navZoom(-1); });
  zoomCount=document.createElement("span");
  zoomCount.style.cssText="color:#d1d5db;font-size:14px;font-weight:700;";
  zoomNextBtn=document.createElement("button");
  zoomNextBtn.type="button";
  zoomNextBtn.textContent="次へ →";
  zoomNextBtn.setAttribute("aria-label", "次の画像を見る");
  zoomNextBtn.style.cssText=btnCss;
  zoomNextBtn.addEventListener("click", function(){ navZoom(1); });
  zoomCloseBtn=document.createElement("button");
  zoomCloseBtn.type="button";
  zoomCloseBtn.textContent="閉じる";
  zoomCloseBtn.setAttribute("aria-label", "拡大表示を閉じる");
  zoomCloseBtn.style.cssText="background:#fff;color:#111;border:1px solid #fff;border-radius:999px;padding:10px 18px;font-weight:800;font-size:15px;cursor:pointer;";
  zoomCloseBtn.addEventListener("click", closeZoomOverlay);
  row.appendChild(zoomPrevBtn);
  row.appendChild(zoomCount);
  row.appendChild(zoomNextBtn);
  row.appendChild(zoomCloseBtn);
  zoomOverlay.appendChild(zoomImg);
  zoomOverlay.appendChild(zoomCaption);
  zoomOverlay.appendChild(row);
  zoomOverlay.addEventListener("click", function(e){ if(e.target===zoomOverlay) closeZoomOverlay(); });
  document.body.appendChild(zoomOverlay);
}
function renderZoom(){
  var cur=zoomItems[zoomIdx];
  if(!cur) return;
  zoomImg.src=cur.src;
  zoomImg.alt=cur.alt||"";
  if(cur.caption){ zoomCaption.textContent=cur.caption; zoomCaption.style.display=""; }
  else { zoomCaption.textContent=""; zoomCaption.style.display="none"; }
  var multi=zoomItems.length>1;
  zoomPrevBtn.style.display=multi ? "" : "none";
  zoomNextBtn.style.display=multi ? "" : "none";
  zoomCount.style.display=multi ? "" : "none";
  zoomCount.textContent=multi ? (zoomIdx+1)+" / "+zoomItems.length : "";
}
function navZoom(delta){
  if(zoomItems.length<2) return;
  zoomIdx=((zoomIdx+delta)%zoomItems.length+zoomItems.length)%zoomItems.length;
  renderZoom();
}
function closeZoomOverlay(){
  if(!zoomOverlay || zoomOverlay.style.display==="none") return;
  zoomOverlay.style.display="none";
  zoomImg.removeAttribute("src");
  if(document.body) document.body.style.overflow=zoomPrevOverflow;
  if(zoomReturnFocus && document.contains(zoomReturnFocus) && zoomReturnFocus.focus) zoomReturnFocus.focus();
  zoomReturnFocus=null;
}
function openZoomOverlay(el){
  ensureZoomOverlay();
  var root=el.closest ? el.closest("[data-preview-block]") : null;
  var candidates=root ? qsa(root, "[data-x-zoom]") : [el];
  var group=el.getAttribute("data-x-zoom-group")||"";
  var items=[], seen={};
  candidates.forEach(function(cand){
    if(group && (cand.getAttribute("data-x-zoom-group")||"")!==group) return;
    if(cand!==el && !zoomVisible(cand)) return;
    var item=zoomItemOf(cand);
    if(!item.src) return;
    var key=item.src+"\n"+item.caption;
    if(seen[key]) return;
    seen[key]=1;
    items.push(item);
  });
  zoomIdx=-1;
  for(var i=0;i<items.length;i++){ if(items[i].el===el){ zoomIdx=i; break; } }
  if(zoomIdx<0){ items=[zoomItemOf(el)]; zoomIdx=0; }
  if(!items[0] || !items[0].src) return;
  zoomItems=items;
  zoomReturnFocus=document.activeElement;
  zoomPrevOverflow=document.body ? document.body.style.overflow : "";
  if(document.body) document.body.style.overflow="hidden";
  renderZoom();
  zoomOverlay.style.display="flex";
  zoomCloseBtn.focus();
}
qsa(document, "[data-x-zoom]").forEach(function(el){
  el.addEventListener("click", function(e){
    e.preventDefault();
    openZoomOverlay(el);
  });
});
// チェックリスト（data-x-check）：チェック状態はこの表示だけのもので保存しない。
// プレビューと同じく、付けた項目の文字へ打ち消し線と色を反映する。
qsa(document, "[data-x-check]").forEach(function(input){
  function applyCheck(){
    var label=input.parentElement ? input.parentElement.querySelector("[data-x-check-label]") : null;
    if(!label) return;
    label.style.textDecoration=input.checked ? "line-through" : "";
    label.style.color=input.checked ? "#888" : "";
  }
  input.addEventListener("change", applyCheck);
  applyCheck();
});
document.addEventListener("keydown", function(e){
  var zoomOpen=zoomOverlay && zoomOverlay.style.display!=="none";
  if(zoomOpen && e.key==="Tab"){
    var focusables=[zoomPrevBtn, zoomNextBtn, zoomCloseBtn].filter(function(b){ return b && b.style.display!=="none"; });
    if(focusables.length){
      var first=focusables[0], last=focusables[focusables.length-1];
      if(e.shiftKey && document.activeElement===first){ e.preventDefault(); last.focus(); }
      else if(!e.shiftKey && document.activeElement===last){ e.preventDefault(); first.focus(); }
    }
    return;
  }
  if(zoomOpen && e.key==="ArrowRight"){ e.preventDefault(); navZoom(1); return; }
  if(zoomOpen && e.key==="ArrowLeft"){ e.preventDefault(); navZoom(-1); return; }
  if(e.key==="Escape"){ closeZoomOverlay(); closeYtOverlay(); closeBiliOverlay(); closeVideoOverlay(); }
});
// ポートフォリオのサムネイルのうち YouTube／bilibili 以外のリンク（data-x-video-link）は
// 通常リンク（target=_blank）のままクリックさせ、元のサービスを直接開く。
// YouTube のサムネイルは data-x-yt 属性、bilibili は data-x-bili 属性で
// それぞれのオーバーレイに振り分ける。
qsa(document, "[data-x-block]").forEach(function(root){
  var kind=root.getAttribute("data-x-block")||"";
  var label=root.getAttribute("data-x-label")||"一覧";
  var accent=root.getAttribute("data-x-accent")||"#2563eb";
  var onAcc=root.getAttribute("data-x-onaccent")||"#ffffff";
  var state={ tab:"", page:0, perPage:6, layout:root.getAttribute("data-x-layout")||"list", cols:Number(root.getAttribute("data-x-cols")||3) };
  var items=qsa(root, "[data-x-item]");
  var groups=qsa(root, "[data-x-group]");
  var pager=root.querySelector("[data-x-pager]");
  var lists=qsa(root, "[data-x-items]");
  groups.forEach(function(g){ g.setAttribute("data-x-disp", g.style.display||""); });
  qsa(root, "[data-x-controls]").forEach(function(c){ c.hidden=false; });
  qsa(root, "[data-x-head]").forEach(function(h){ h.style.display="none"; });
  function chipStyle(btn, on){ btn.style.background=on?accent:"#fff"; btn.style.color=on?onAcc:"#1c1c1e"; btn.setAttribute("aria-selected", on?"true":"false"); }
  function barBtnStyle(btn, on){ btn.style.background=on?accent:"#fff"; btn.style.color=on?onAcc:"#1c1c1e"; btn.setAttribute("aria-pressed", on?"true":"false"); }
  function filtered(){
    return items.filter(function(it){
      if(!state.tab) return true;
      if(kind==="portfolio-genre") return (it.getAttribute("data-x-genre")||"")===state.tab;
      if(kind==="portfolio-tags"||kind==="embedGallery") return (it.getAttribute("data-x-tags")||"").split(",").indexOf(state.tab)>=0;
      if(kind==="audioList") return (it.getAttribute("data-x-cat")||"")===state.tab;
      return true;
    });
  }
  function applyLayout(){
    root.setAttribute("data-x-layout", state.layout);
    lists.forEach(function(l){ l.style.gridTemplateColumns=state.layout==="grid" ? "repeat("+state.cols+",1fr)" : ""; if(state.layout==="grid") l.setAttribute("data-cols", state.cols); else l.removeAttribute("data-cols"); });
    qsa(root, "[data-x-layout-btn]").forEach(function(b){ barBtnStyle(b, b.getAttribute("data-x-layout-btn")===state.layout); });
    qsa(root, "[data-x-cols-btn]").forEach(function(b){ barBtnStyle(b, Number(b.getAttribute("data-x-cols-btn"))===state.cols); });
    qsa(root, "[data-x-cols-group]").forEach(function(g){ g.style.display=state.layout==="grid" ? "flex" : "none"; });
  }
  function renderPager(total, totalPages, shownCount){
    if(!pager) return;
    if(totalPages<=1){ pager.hidden=true; pager.innerHTML=""; return; }
    pager.hidden=false;
    var cur=state.page;
    var nums=[];
    if(totalPages<=7){ for(var i=0;i<totalPages;i++) nums.push(i); }
    else{
      var keep={}, prev=-2;
      [0, totalPages-1, cur-1, cur, cur+1].forEach(function(p){ if(p>=0 && p<totalPages) keep[p]=1; });
      Object.keys(keep).map(Number).sort(function(a,b){ return a-b; }).forEach(function(p){ if(p-prev>1) nums.push(-1); nums.push(p); prev=p; });
    }
    var base="border-radius:999px;font-weight:700;font-size:14.5px;border:1px solid "+accent+";cursor:pointer;";
    var html='<div style="display:flex;flex-direction:column;align-items:center;gap:8px">';
    html+='<div style="display:flex;align-items:center;justify-content:center;gap:8px;flex-wrap:wrap">';
    html+='<button type="button" data-x-page="'+(cur-1)+'" '+(cur<=0?"disabled":"")+' aria-label="'+label+'の前のページ" style="'+base+'padding:7px 18px;background:#fff;color:#1c1c1e;opacity:'+(cur<=0?0.4:1)+'">← 前へ</button>';
    nums.forEach(function(p){
      if(p<0) html+='<span aria-hidden="true" style="font-size:14px;color:#888;padding:0 2px">…</span>';
      else html+='<button type="button" data-x-page="'+p+'" aria-label="'+label+'の'+(p+1)+'ページ目へ" '+(p===cur?'aria-current="page"':"")+' style="'+base+'min-width:38px;padding:7px 10px;background:'+(p===cur?accent:"#fff")+';color:'+(p===cur?onAcc:"#1c1c1e")+'">'+(p+1)+'</button>';
    });
    html+='<button type="button" data-x-page="'+(cur+1)+'" '+(cur>=totalPages-1?"disabled":"")+' aria-label="'+label+'の次のページ" style="'+base+'padding:7px 18px;background:#fff;color:#1c1c1e;opacity:'+(cur>=totalPages-1?0.4:1)+'">次へ →</button>';
    html+='</div>';
    var range=state.perPage>0 && total>0 ? "・"+(cur*state.perPage+1)+"〜"+(cur*state.perPage+shownCount)+"件目" : "";
    html+='<span style="font-size:13.5px;font-weight:600;color:#666;text-align:center">'+(cur+1)+' / '+totalPages+' ページ（全'+total+'件'+range+'）</span>';
    html+='</div>';
    pager.innerHTML=html;
    qsa(pager, "[data-x-page]").forEach(function(b){
      b.addEventListener("click", function(){
        var p=Number(b.getAttribute("data-x-page"));
        if(p<0 || p>=totalPages) return;
        state.page=p; apply();
        var t=root.querySelector("[data-x-items]");
        if(t && t.scrollIntoView) t.scrollIntoView();
      });
    });
  }
  function apply(){
    var f=filtered();
    var totalPages=state.perPage>0 ? Math.max(1, Math.ceil(f.length/state.perPage)) : 1;
    if(state.page>totalPages-1) state.page=totalPages-1;
    if(state.page<0) state.page=0;
    var start=state.perPage>0 ? state.page*state.perPage : 0;
    var end=state.perPage>0 ? start+state.perPage : f.length;
    var visible=f.slice(start, end);
    items.forEach(function(it){ it.style.display=visible.indexOf(it)>=0 ? "" : "none"; });
    groups.forEach(function(g){
      var any=qsa(g, "[data-x-item]").some(function(it){ return visible.indexOf(it)>=0; });
      g.style.display=any ? (g.getAttribute("data-x-disp")||"") : "none";
    });
    renderPager(f.length, totalPages, visible.length);
  }
  qsa(root, "[data-x-tab]").forEach(function(b){
    b.addEventListener("click", function(){
      state.tab=b.getAttribute("data-x-tab")||""; state.page=0;
      qsa(root, "[data-x-tab]").forEach(function(x){ chipStyle(x, x===b); });
      apply();
    });
  });
  qsa(root, "[data-x-layout-btn]").forEach(function(b){ b.addEventListener("click", function(){ state.layout=b.getAttribute("data-x-layout-btn")||"list"; state.page=0; applyLayout(); apply(); }); });
  qsa(root, "[data-x-cols-btn]").forEach(function(b){ b.addEventListener("click", function(){ state.cols=Number(b.getAttribute("data-x-cols-btn"))||3; applyLayout(); }); });
  qsa(root, "[data-x-perpage]").forEach(function(sel){ sel.addEventListener("change", function(){ state.perPage=Number(sel.value); state.page=0; apply(); }); });
  applyLayout();
  apply();
});
// カウントダウン（新規ブロック）：目標日時までの残りを1秒ごとに数え直し、
// 終了後は設定した文（data-x-cd-after）へ切り替える。静的描画の時点の残りが
// 土台にあるため、JSが無くても内容は読める。
// 目標日時の解釈はアプリ側の parseCountdownTarget と同じ規則：オフセットつきは
// 絶対時刻、オフセットなしの既存値は Asia/Tokyo の壁時計として解釈する。
// 解釈できない値のときは静的描画（「日時が正しくありません」）のまま触らない。
function xParseCountdownTarget(raw){
  var s = String(raw||"").replace(/^\s+|\s+$/g, "");
  if(!s) return null;
  var m = s.match(/^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2})(?::(\d{2})(?:\.\d+)?)?\s*(Z|[+-]\d{2}:?\d{2})?)?$/i);
  if(!m) return null;
  var y=+m[1], mo=+m[2], d=+m[3];
  var hh=m[4]===undefined?0:+m[4], mi=m[5]===undefined?0:+m[5], ss=m[6]===undefined?0:+m[6];
  if(mo<1||mo>12||hh>23||mi>59||ss>59) return null;
  var dim=new Date(Date.UTC(y, mo, 0)).getUTCDate();
  if(d<1||d>dim) return null;
  if(m[7]){ var t=new Date(s.replace(" ", "T")).getTime(); return isNaN(t)?null:t; }
  return Date.UTC(y, mo-1, d, hh, mi, ss) - 9*3600*1000;
}
qsa(document, "[data-x-countdown]").forEach(function(root){
  var targetMs = xParseCountdownTarget(root.getAttribute("data-x-target")||"");
  var live = root.querySelector("[data-x-cd-live]");
  var after = root.querySelector("[data-x-cd-after]");
  if(!live || targetMs === null) return;
  function pad(n){ return (n<10?"0":"")+n; }
  function set(unit, v){ var el = root.querySelector('[data-x-cd="'+unit+'"]'); if(el) el.textContent = v; }
  function tick(){
    var diff = targetMs - Date.now();
    if(diff <= 0){
      if(after){ live.style.display="none"; after.style.display=""; }
      return false;
    }
    var s = Math.floor(diff/1000);
    set("d", String(Math.floor(s/86400)));
    set("h", pad(Math.floor(s%86400/3600)));
    set("m", pad(Math.floor(s%3600/60)));
    set("s", pad(s%60));
    return true;
  }
  if(tick()){ var iv = window.setInterval(function(){ if(!tick()) window.clearInterval(iv); }, 1000); }
});
// カウントアップ数字（新規ブロック）：画面に出たときに0から数え上げる。
// 動きを減らす設定（prefers-reduced-motion／書き出しの「動き：なし」＝
// html の data-x-motion="none"）では、最初から出ている最終値のままにする。
var xNoMotion = document.documentElement.getAttribute("data-x-motion")==="none" || (window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches);
function xFmtCount(v, dec){
  var parts = v.toFixed(dec).split(".");
  parts[0] = parts[0].replace(/B(?=(d{3})+(?!d))/g, ",");
  return parts.join(".");
}
qsa(document, "[data-x-countup]").forEach(function(el){
  if(xNoMotion || !("IntersectionObserver" in window)) return;
  var to = parseFloat(el.getAttribute("data-x-to")||"0");
  if(!isFinite(to)) return;
  var dec = parseInt(el.getAttribute("data-x-decimals")||"0", 10) || 0;
  var pre = el.getAttribute("data-x-prefix")||"", unt = el.getAttribute("data-x-unit")||"", suf = el.getAttribute("data-x-suffix")||"";
  var done = false;
  var io = new IntersectionObserver(function(entries){
    entries.forEach(function(en){
      if(!en.isIntersecting || done) return;
      done = true; io.disconnect();
      var t0 = null;
      function step(ts){
        if(!t0) t0 = ts;
        var p = Math.min(1, (ts - t0)/1200);
        var eased = 1 - Math.pow(1 - p, 3);
        el.textContent = pre + xFmtCount(to * eased, dec) + unt + suf;
        if(p < 1) window.requestAnimationFrame(step);
        else el.textContent = pre + xFmtCount(to, dec) + unt + suf;
      }
      window.requestAnimationFrame(step);
    });
  }, { threshold: 0.3 });
  io.observe(el);
});
// カルーセル（新規ブロック）：全画像が縦に並んだ静的描画を土台に、操作部品
// （hidden で出してある）を有効化して1枚ずつ送る表示へ切り替える。
// JSが無い環境では全画像が並んだまま全部見える。
qsa(document, "[data-x-carousel]").forEach(function(root){
  var slides = qsa(root, "[data-x-slide]");
  if(slides.length === 0) return;
  var controls = root.querySelector("[data-x-controls]");
  var dotsBox = root.querySelector("[data-x-dots]");
  var prev = root.querySelector("[data-x-prev]");
  var next = root.querySelector("[data-x-next]");
  var accent = root.getAttribute("data-x-accent")||"#2563eb";
  var idx = 0, timer = null;
  var auto = root.getAttribute("data-x-auto")==="1";
  var interval = parseInt(root.getAttribute("data-x-interval")||"5000", 10) || 5000;
  var dots = [];
  function show(i){
    idx = ((i % slides.length) + slides.length) % slides.length;
    slides.forEach(function(sl, j){ sl.style.display = j===idx ? "" : "none"; });
    dots.forEach(function(d, j){ d.style.background = j===idx ? accent : "#fff"; d.setAttribute("aria-current", j===idx ? "true" : "false"); });
  }
  function restart(){
    if(timer) window.clearInterval(timer);
    if(auto && slides.length > 1) timer = window.setInterval(function(){ show(idx+1); }, interval);
  }
  if(slides.length > 1){
    if(controls) controls.hidden = false;
    if(dotsBox){
      slides.forEach(function(_, j){
        var d = document.createElement("button");
        d.type = "button";
        d.setAttribute("aria-label", "カルーセルの"+(j+1)+"枚目へ");
        d.style.cssText = "width:12px;height:12px;border-radius:999px;border:1px solid "+accent+";cursor:pointer;padding:0;background:#fff;";
        d.addEventListener("click", function(){ show(j); restart(); });
        dotsBox.appendChild(d); dots.push(d);
      });
    }
    if(prev) prev.addEventListener("click", function(){ show(idx-1); restart(); });
    if(next) next.addEventListener("click", function(){ show(idx+1); restart(); });
    show(0);
    restart();
  }
});
})();