/**
 * The « + Muninn » bookmarklet: a `javascript:` link kept in the bookmarks bar.
 *
 * Clicked on a page, it runs inside that page — in the visitor's own browser,
 * which is the whole point: it reads what the server cannot (a shop behind
 * Cloudflare, a page behind a login) and opens Muninn's /capture window with
 * the result in the URL fragment (see lib/capture-incoming.ts for why there).
 *
 * What it reads:
 *   - the address: the page's canonical link when it is on the same site, else
 *     the address bar (a canonical pointing elsewhere is often the home page);
 *   - the title and description: Open Graph first, then <title> / meta;
 *   - images, best first: og:image (and its secure_url), twitter:image,
 *     <link rel="image_src">, then the page's images by size — the largest
 *     candidate of their srcset, and for images not loaded yet (lazy-loading)
 *     their data-src / data-lazy-src / data-original / data-srcset. Small ones
 *     (icons, trackers) and data: URLs are left out; at most 40;
 *   - videos, with their poster: og:video (secure_url, url) when its declared
 *     type is video/* or its address ends in a video extension, then each
 *     <video> as the browser plays it (currentSrc, else src or its first
 *     <source>). blob: and data: addresses (a player feeding the element from
 *     script: YouTube and most streaming sites), HLS/DASH playlists
 *     (.m3u8, .mpd) and tiny players are left out: there is no file to hand
 *     over. At most 10. The server copies the one kept, by its address.
 *
 * Written as a literal, not built from a function's toString(): a minifier is
 * free to reshape anything it can reach, and this is text people keep in their
 * browser for years. No `#` (the fragment is written \x23) and no `%` in it:
 * either can be mangled when a link is dragged to a bookmarks bar.
 */
const SOURCE = [
  "(function(){",
  "var O='%ORIGIN%',d=document,L=location,seen={},out=[];",
  "function abs(u){if(!u)return '';try{u=new URL(String(u).trim(),L.href)}catch(e){return ''}",
  "return /^https?:$/.test(u.protocol)&&u.href.length<2048?u.href:''}",
  "function add(u){u=abs(u);if(u&&!seen[u]&&out.length<40){seen[u]=1;out.push(u)}}",
  "function meta(s){var e=d.querySelector(s);return e?(e.getAttribute('content')||e.getAttribute('href')||''):''}",
  "function best(set){var b='',bw=-1;String(set||'').split(/,\\s+/).forEach(function(p){",
  "var t=p.trim().split(/\\s+/),w=parseFloat(t[1])||1;if(t[0]&&w>bw){bw=w;b=t[0]}});return b}",
  "['meta[property=\"og:image:secure_url\"]','meta[property=\"og:image\"]','meta[name=\"og:image\"]',",
  "'meta[name=\"twitter:image\"]','meta[name=\"twitter:image:src\"]','link[rel=\"image_src\"]'].forEach(function(s){add(meta(s))});",
  "[].slice.call(d.images).map(function(i){",
  "var r=i.getBoundingClientRect(),",
  "w=Math.max(i.naturalWidth||0,r.width,+i.getAttribute('width')||0),",
  "h=Math.max(i.naturalHeight||0,r.height,+i.getAttribute('height')||0),",
  "lazy=i.getAttribute('data-src')||i.getAttribute('data-lazy-src')||i.getAttribute('data-original')||best(i.getAttribute('data-srcset')),",
  "src=i.getAttribute('src')||'',",
  "u=(!src||/^data:/.test(src)||(!i.naturalWidth&&lazy))?(lazy||best(i.getAttribute('srcset'))):(best(i.getAttribute('srcset'))||i.currentSrc||src);",
  "return {u:u,a:(w>=120&&h>=120)?w*h:((!w||!h)&&lazy?1:0)}",
  "}).filter(function(x){return x.u&&x.a>0&&!/^data:/.test(x.u)})",
  ".sort(function(a,b){return b.a-a.a}).forEach(function(x){add(x.u)});",
  "var vids=[],vs={};",
  "function addV(u,p){u=abs(u);if(!u||vs[u]||vids.length>=10||/\\.(m3u8|mpd)(\\?|$)/i.test(u))return;vs[u]=1;vids.push({url:u,poster:abs(p)||null})}",
  "var ogt=meta('meta[property=\"og:video:type\"]'),ogi=meta('meta[property=\"og:image\"]');",
  "if(!ogt||(/^video\\//i.test(ogt)&&!/mpegurl|dash/i.test(ogt))){",
  "['meta[property=\"og:video:secure_url\"]','meta[property=\"og:video:url\"]','meta[property=\"og:video\"]'].forEach(function(s){",
  "var u=meta(s);if(u&&(ogt||/\\.(mp4|m4v|webm|mov|3gp)(\\?|$)/i.test(u)))addV(u,ogi)})}",
  "[].slice.call(d.querySelectorAll('video')).forEach(function(v){",
  "var r=v.getBoundingClientRect();if(r.width&&r.width<120)return;",
  "var s=v.currentSrc||v.getAttribute('src')||'';",
  "if(!s||/^blob:/.test(s)){var o=v.querySelector('source[src]');s=o?o.getAttribute('src'):''}",
  "if(s&&!/^(blob|data):/.test(s))addV(s,v.getAttribute('poster'))});",
  "var c=abs(meta('link[rel=\"canonical\"]')),url=L.href;",
  "try{if(c&&new URL(c).hostname===L.hostname)url=c}catch(e){}",
  "var data={url:url,",
  "title:meta('meta[property=\"og:title\"]')||d.title||'',",
  "description:meta('meta[property=\"og:description\"]')||meta('meta[name=\"description\"]')||'',",
  "images:out,videos:vids};",
  "var w=window.open(O+'/capture\\x23d='+encodeURIComponent(JSON.stringify(data)),'muninn_capture','popup,width=460,height=760');",
  "if(!w)alert('Muninn : autorise les fenêtres surgissantes pour ce site, puis réessaie.')",
  "})()",
].join("")

/** The bookmarklet for a Muninn served at `origin` (e.g. https://muninn.example.org). */
export function bookmarklet(origin: string): string {
  return `javascript:${SOURCE.replace("%ORIGIN%", origin.replace(/\/+$/, ""))}`
}
