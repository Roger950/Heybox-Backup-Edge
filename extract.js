// 只从当前页面的链接、卡片和可见内容读取数据。
function collectCards(scroll){
 if(location.hostname!=='www.xiaoheihe.cn')return {error:'请从小黑盒网页版的收藏夹重新打开扩展。'};
 const hits=new Map(), rows=[];
 const add=(id,node)=>{
   id=String(id||'');
   if(!/^[a-zA-Z0-9_-]{3,50}$/.test(id))return;
   const name=(node.querySelector('[class*="title"]')?.innerText||node.innerText||node.title||'').trim().split('\n')[0].slice(0,120);
   if(!hits.has(id)||!hits.get(id))hits.set(id,name);
   rows.push(node);
 };
 const zone=document.querySelector('.collection-list,.collect-list,.favorite-list,.favourite-list,[class*="collection__list"],[class*="favorite__list"]')||document;
 for(const el of zone.querySelectorAll('a[href],[data-link-id],[data-linkid],[data-href],[data-url],[class*="collect"][class*="item"],[class*="favorite"][class*="item"],.link-item,.bbs-home__content-item,[class*="link-card"]')){
   if(!el.getClientRects().length||el.closest('aside,nav,[class*="related-recommend"]'))continue;
   const raw=el.getAttribute('href')||el.dataset.href||el.dataset.url||'';
   let id=el.dataset.linkId||el.dataset.linkid;
   try{
     const u=new URL(raw||'about:blank',location.href);
     if(/(^|\.)xiaoheihe\.cn$/.test(u.hostname))id=id||u.pathname.match(/\/bbs\/(?:app\/)?link\/([\w-]+)/)?.[1]||u.searchParams.get('link_id');
     if(/^heybox:/.test(raw))id=id||decodeURIComponent(raw).match(/["']?link_?id["']?\s*[:=]\s*["']?([\w-]+)/i)?.[1];
   }catch{}
   if(!id)try{
     const vm=el.__vue__||el.__vueParentComponent?.props;
     for(const obj of [vm?.item,vm?.link,vm?.post,vm?.info,vm?.data,vm?.linkInfo,vm?.item?.link,vm?.item?.link_info]){
       id=obj?.link_id||obj?.linkid;if(id)break;
     }
   }catch{}
   if(id)add(id,el);
 }
 const out={items:[...hits],mark:''};
 if(scroll&&rows.length){
   let box=rows.at(-1).parentElement;
   while(box&&box!==document.body&&!(box.scrollHeight>box.clientHeight+5&&/(auto|scroll)/.test(getComputedStyle(box).overflowY)))box=box.parentElement;
   if(!box||box===document.body)box=document.scrollingElement;
   box.scrollTop+=Math.max(250,box.clientHeight*.85);
   out.mark=[box.scrollTop,box.scrollHeight,rows.length].join('/');
 }
 return out;
}
function readPage(action,withComments){
 const visible=e=>e&&e.getClientRects().length&&getComputedStyle(e).visibility!=='hidden';
 const one=(s,r=document)=>Array.from(r.querySelectorAll(s)).find(visible);
 const pageText=document.body?.innerText||'';
 if(one('iframe[src*="captcha"],[class*="captcha-dialog"],.geetest_panel,.login-dialog,[class*="login-modal"]')||
 /访问过于频繁|请求过于频繁|请完成安全验证|请先完成验证|请先登录|登录后(?:才能|方可|才可|再)?查看|请进行人机验证|^Too Many Requests/i.test(pageText.slice(0,900)))
   return {blocked:true};
 const scope=one('#page-bbs-link,.hb-bbs-link')||document;
 const content=one('.post__content,.image-text__content,.image-text_content,.hb-article,.bbs-content__content,#post-static,.bbs-video__content-wrapper,article[itemprop="articleBody"]',scope);
 // A deleted post can replace the entire article. Don't match a phrase in a
 // paragraph, an empty comment list, a recommendation or a hidden template.
 const emptyLabel=value=>{
   const s=(value||'').replace(/[\s\u200B-\u200D\uFEFF]/g,'').replace(/[。！!~～…\.]+$/,'');
   return /^(?:暂无(?:相关)?内容|(?:抱歉[，,]?)?(?:该|此|这篇|本)?(?:帖子|贴子|原帖|文章|内容|动态|作品|链接|页面)(?:已(?:经)?(?:被)?(?:删除|屏蔽|下架|移除|失效)|已?不存在(?:或已(?:被)?删除)?|不可见|暂不可见))$/.test(s)?s:'';
 };
 const bodyText=content?.innerText?.trim()||'';
 const article=content&&(content.closest('.hb-bbs-image-text,.hb-bbs-post,.image-text,.post,article')||content.closest('.image-text__container,.post__container')||content);
 const inline=emptyLabel(bodyText);
 if(inline||!content||(!bodyText&&!article.querySelector('img,.swiper-slide,video'))){
   const busy='[aria-busy="true"],.skeleton,.loading-mask';
   if(document.readyState==='loading')return {waiting:true};
   if(inline)return content.closest(busy)||one(busy,content)?{waiting:true}:{unavailable:inline};
   const area=scope===document?(one('main,[role="main"]')||document.body):scope;
   if(area){
     const excluded='aside,nav,footer,header,button,[hidden],[aria-hidden="true"],[class*="comment"],[class*="reply"],[class*="recommend"],[class*="sidebar"],[class*="related"],[class*="suggest"],[class*="hot-list"]';
     for(const node of [area,...area.querySelectorAll('div,span,p,h1,h2,h3,strong,section,article,[role="status"],[class*="empty"],[class*="error"]')]){
       if(!emptyLabel(node.textContent)||node.closest(excluded+','+busy)||node.querySelector(excluded+','+busy)||!visible(node))continue;
       const label=emptyLabel(node.innerText);
       if(label)return {unavailable:label};
     }
   }
   return {waiting:true};
 }
 const comments=one('.link-comment,.comment-list',scope);
 const label=s=>(one(s,scope)?.innerText||'').trim().split('\n')[0];
 const title=label('.bbs-content__title,.image-text__title,.image-text_title,.post__title,.link-title,h1')||document.title.replace(/\s*[-_|]\s*小黑盒.*/,'').trim()||'小黑盒帖子';
 if(action==='ready')return {title};
 // Reading .src on an empty attribute yields the post URL. Only accept an
 // actual image candidate, including lazy attributes and selected srcsets.
 function imageSource(im){
   const attr=k=>im.getAttribute(k)?.trim();
   const page=new URL(location.href);
   const sources=['data-original','data-src','data-url','data-lazy-src','data-original-src'].map(attr);
   sources.push(im.currentSrc,attr('src'),attr('data-srcset')?.split(',')[0].trim().split(/\s/)[0],
     attr('srcset')?.split(',')[0].trim().split(/\s/)[0]);
   for(const value of sources){
     if(!value||/^[?#]/.test(value))continue;
     try{
       const u=new URL(value,location.href);
       if(!/^https?:$/.test(u.protocol)||u.username||u.password||u.port)continue;
       if(u.origin===page.origin&&u.pathname===page.pathname)continue;
       if(/\/(?:placeholder|loading|blank|transparent|8852ab726f691652841cc27df2f864e6)\.(?:png|gif|webp|jpe?g)$/i.test(u.pathname))continue;
       u.hash='';return u.href;
     }catch{}
   }
   return '';
 }
 if(action==='hydrate'){
   const candidates=[...article.querySelectorAll('img')];
   if(withComments&&comments)candidates.push(...comments.querySelectorAll('.comment-item__content img,.comment-content img,.reply-content img,.children-item__comment-content img'));
   const imgs=candidates.filter(im=>!im.closest('[class*="avatar"],[class*="icon"],[class*="recommend"],[hidden]'));
   const pending=imgs.filter(im=>!imageSource(im));
   // The site's first three images may be the only ones with URLs. Walk
   // each remaining position, including in a nested scrolling container.
   for(const im of pending){
     im.loading='eager';
     im.scrollIntoView({block:'center',behavior:'instant'});
     if(typeof window.dispatchEvent==='function'&&typeof Event==='function')window.dispatchEvent(new Event('scroll'));
   }
   return {total:imgs.length,pending:pending.length};
 }
 const controls=(root,re)=>{
   if(!root)return [];
   return [...root.querySelectorAll('button,span,a,div,[role="button"]')].filter(e=>e.children.length<=1&&e.textContent.length<24&&visible(e)&&!e.closest('a[href],form,textarea,[contenteditable=true],pre,code')&&re.test(e.innerText.replace(/\s/g,''))&&
     (e.matches('button,[role="button"]')||/expand|more|unfold|open-all|load-all|show-all|read-all/.test(e.className)||getComputedStyle(e).cursor==='pointer'));
 };
 if(action==='expand'){
   const b=controls(article,/^(展开全文|查看全文|阅读全文|展开全部|展开更多|展开)$/).at(-1);
   if(b)b.click();
   const imgs=article.querySelectorAll('img');
   for(const i of imgs)i.loading='eager';
   article.scrollIntoView({block:'end'});
   return {clicked:!!b};
 }
 if(action==='more'){
   if(!comments)return {mark:'none'};
   const items=comments.querySelectorAll('.link-comment__comment-item,.comment-item__content,[data-comment-id]');
   const btn=controls(comments,/^(加载更多评论|查看更多评论|展开更多评论|加载更多|查看更多|查看更多回复|展开全部回复|查看全部\d*条?回复|展开\d+条回复)$/).at(-1);
   (btn||items[items.length-1]||comments).scrollIntoView({block:'end'});
   if(btn)btn.click();
   return {mark:String(items.length)+'/'+comments.innerText.length};
 }
 // 生成简化的文档树，不复制网站脚本、样式或事件。
 const seen=new Set();let missingCount=0;
 function tree(node){
   if(node.nodeType===3)return node.nodeValue;
   if(node.nodeType!==1||node.matches('script,style,iframe,button,form,textarea,input,noscript,svg,video,audio,object,embed,template,[hidden],.link-comment,.post__actions,.link-user,.image-text__title,.post__title,[class*="avatar"],[class*="toolbar"],[class*="recommend"],[contenteditable=true]'))return null;
   if(node.tagName==='IMG'){
     const src=imageSource(node);
     if(!src){missingCount++;return '〔图片未加载〕'}
     // Deduplicate downloads in savePost, not inline placements.
     if(!content.contains(node)&&!comments?.contains(node)&&seen.has(src))return null;
     seen.add(src);return {tag:'img',src};
   }
   const tag=node.tagName.toLowerCase();
   if(tag==='br')return {tag};
   const children=Array.from(node.childNodes,tree).filter(Boolean);
   if(!children.length)return null;
   return {tag,children,href:tag==='a'?node.href:''};
 }
 let body=tree(content);
 const gallery=[];
 if(article!==content)for(const im of article.querySelectorAll('img')){
   if(!content.contains(im)&&!im.closest('[class*="avatar"],[class*="icon"],.link-comment,[class*="user"],[class*="recommend"]')&&(im.naturalWidth>100||im.width>100||im.closest('[class*="gallery"],[class*="image-list"],[class*="swiper"]')))gallery.push(tree(im));
 }
 if(article!==content)for(const box of article.querySelectorAll('.swiper-slide,.header-image__container [style*="background"],[class*="gallery"] [style*="background"]')){
   const url=getComputedStyle(box).backgroundImage.match(/^url\(["']?(https?:\/\/[^"')]+)["']?\)$/)?.[1];
   if(url&&!seen.has(url)){seen.add(url);gallery.push({tag:'img',src:url})}
 }
 const replies=[];
 if(comments&&withComments){
   const cs='.comment-item__content,.children-item__comment-content,.comment-children-item__content,.comment-content,.reply-content';
   for(const el of comments.querySelectorAll(cs)){
     if(!visible(el)||el.parentElement.closest(cs))continue;
     const row=el.closest('.comment-children-item,.comment-children__item,.link-comment__comment-item,.comment-item,.comment-item__content-container,[data-comment-id]')||el.parentElement;
     const author=one('.comment-item__username,.children-item__comment-creator,.comment-item__name,[class*="nickname"],[class*="user-name"],[class*="username"]',row);
     const data=tree(el);
     const marked=el.closest('[data-comment-id],[data-commentid],[data-reply-id]')||row;
     const commentId=marked.getAttribute('data-comment-id')||marked.getAttribute('data-commentid')||marked.getAttribute('data-reply-id')||'';
     if(data)replies.push({name:author?.innerText?.trim().split('\n')[0]||'',data,commentId,
       plain:commentId?(el.innerText||'').trim().slice(0,16000):''});
   }
 }
 return {title,author:label('.link-user__username,.image-text__author,.post-author,.author-name'),
 date:label('.image-text__time,.post-time,.publish-time,time'),body:[body,...gallery].filter(Boolean),replies,
 video:!!article.querySelector('video,iframe'),missing:missingCount>0,missingCount,
 folded:controls(article,/^(展开全文|查看全文|阅读全文|展开全部)$/).length>0};
}
