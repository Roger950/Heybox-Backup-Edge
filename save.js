const wait=ms=>new Promise(r=>setTimeout(r,ms));
const postURL=id=>'https://www.xiaoheihe.cn/app/bbs/link/'+id;
const valid=id=>/^[a-z0-9_-]{3,50}$/i.test(id||'');
function parseURLs(text){
 const found=new Set();
 for(const link of text.match(/https?:\/\/[^\s<>"'，。；]+/gi)||[]){
   try{
     const u=new URL(link);
     if(!/(^|\.)xiaoheihe\.cn$/i.test(u.hostname))continue;
     const id=u.pathname.match(/\/bbs\/(?:app\/)?link\/([\w-]+)/)?.[1]||u.searchParams.get('link_id')?.match(/^[\w-]+/)?.[0];
     if(valid(id))found.add(id);
   }catch{}
 }
 return [...found].map(id=>[id,'']);
}
const fileName=s=>Array.from(s.replace(/[\u0000-\u001f<>:"/\\|?*\u202a-\u202e\u2066-\u2069]/g,' ').replace(/\s+/g,' ').trim()).slice(0,52).join('').replace(/[ .]+$/,'')||'未命名';
const esc=s=>String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
const mdText=s=>esc(s).replace(/([\\\[\]*_~'`'#|])/g,'\\$1').replace(/\r?\n/g,'  \n');
function safeURL(s){
 try{const u=new URL(s);if(/^https?:$/.test(u.protocol)&&!u.username&&!u.password)return u.href.replace(/\(/g,'%28').replace(/\)/g,'%29')}catch{}
 return '';
}
function render(t,files,html){
 if(!t)return '';
 if(typeof t==='string')return html?esc(t):mdText(t);
 if(Array.isArray(t))return t.map(x=>render(x,files,html)).join('');
 const tag=t.tag;
 if(tag==='img'){
   const name=files.get(t.src);
   if(name)return html?'<img loading="lazy" alt="帖子配图" src="'+esc(name)+'">':'\n\n![帖子配图]('+name+')\n\n';
   const url=safeURL(t.src);
   if(!url)return '〔未保存图片〕';
   return html?'<a href="'+esc(url)+'">〔图片未保存，查看原图〕</a>':'[图片未保存，查看原图]('+url+')';
 }
 if(tag==='br')return html?'<br>':'  \n';
 const s=render(t.children,files,html);
 if(tag==='a'&&safeURL(t.href))return html?'<a rel="noreferrer" href="'+esc(safeURL(t.href))+'">'+s+'</a>':'['+s+']('+safeURL(t.href)+')';
 if(html)return ['p','div','span','b','strong','em','i','small','code','pre','ul','ol','li','blockquote','h1','h2','h3','h4','h5','h6','table','tr','td','th','figure','figcaption','s','del','sup','sub'].includes(tag)?'<'+tag+'>'+s+'</'+tag+'>':s;
 if(tag==='pre'||tag==='code'){
   const raw=n=>typeof n==='string'?n:n?.tag==='br'?'\n':(n?.children||[]).map(raw).join('');
   const content=raw(t),fence='`'.repeat(Math.max(tag==='code'?1:3,...(content.match(/`+/g)||[]).map(x=>x.length+1)));
   return tag==='code'?fence+' '+content+' '+fence:'\n\n'+fence+'\n'+content+'\n'+fence+'\n\n';
 }
 if(/^h[1-6]$/.test(tag))return '\n\n'+'#'.repeat(Math.min(6,+tag[1]+1))+' '+s.trim()+'\n\n';
 if(['strong','b'].includes(tag))return '**'+s+'**';
 if(tag==='li')return '\n- '+s.trim()+'\n';
 if(tag==='blockquote')return '\n> '+s.trim().replace(/\n/g,'\n> ')+'\n\n';
 if(['p','div','section','article','figure','tr','ul','ol'].includes(tag))return '\n\n'+s.trim()+'\n\n';
 if(tag==='td'||tag==='th')return s+'  ';
 return s;
}
function collectImages(t,set){
 if(Array.isArray(t))for(const n of t)collectImages(n,set);
 else if(t?.tag==='img')set.add(t.src);
 else if(t?.children)collectImages(t.children,set);
}
async function imageFile(src){
 const u=new URL(src);
 if(!/(^|\.)(max-c\.com|xiaoheihe\.cn|heybox\.cn)$/i.test(u.hostname)||u.username||u.password||u.port||!/^https?:$/.test(u.protocol))throw Error('外部图床');
 u.protocol='https:';
 const r=await fetch(u.href,{credentials:'omit',redirect:'error',referrerPolicy:'no-referrer',signal:AbortSignal.timeout(16000)});
 if(r.status===429)throw Error('限流，请稍后继续');
 if(!r.ok||+r.headers.get('content-length')>33554432)throw Error('图片读取失败');
 const blob=await r.blob();
 if(!blob.size||blob.size>33554432)throw Error('图片大小异常');
 const b=new Uint8Array(await blob.slice(0,16).arrayBuffer());
 const s=String.fromCharCode(...b);
 const ext=b[0]===255&&b[1]===216&&b[2]===255?'jpg':s.startsWith('\x89PNG\r\n\x1a\n')?'png':s.startsWith('GIF8')?'gif':s.slice(8,12)==='WEBP'?'webp':/^ftypavi[fs]/.test(s.slice(4))?'avif':null;
 if(!ext)throw Error('格式不支持');
 return {blob,ext};
}
async function put(dir,name,data){
 const file=await dir.getFileHandle(name,{create:true});
 const w=await file.createWritable();
 try{await w.write(data);await w.close()}catch(e){try{await w.abort()}catch{}throw e}
}
async function freshDir(root,name){
 for(let n=1;n<=999;n++){
   const next=name+(n>1?' ('+n+')':'');
   try{await root.getDirectoryHandle(next)}
   catch(e){if(e.name==='NotFoundError')return root.getDirectoryHandle(next,{create:true});if(e.name!=='TypeMismatchError')throw e}
 }
 throw Error('重名文件过多');
}
async function savePost(root,id,p,mode,update){
 const set=new Set(),files=new Map(),warnings=[];
 collectImages(p.body,set);for(const r of p.replies)collectImages(r.data,set);
 if(!render(p.body,files,false).trim())throw Error('正文为空，请人工查看');
 const dir=await freshDir(root,'['+id+'] '+fileName(p.title));
 const imgs=set.size?await dir.getDirectoryHandle('images',{create:true}):null;
 let i=0;
 for(const src of set){
   update('下载图片 '+(++i)+' / '+set.size);
   let data;
   for(let attempt=0;attempt<3;attempt++){
     try{data=await imageFile(src);break}catch(e){
       if(e.message.includes('限流'))throw e;
       if(attempt===2||/外部图床|格式不支持|图片大小异常/.test(e.message))break;
       await wait(600*(attempt+1));
     }
   }
   if(!data)continue;
   const name=String(i).padStart(3,'0')+'.'+data.ext;
   await put(imgs,name,data.blob);files.set(src,'images/'+name);
 }
 if(files.size<set.size)warnings.push((set.size-files.size)+' 张图片未保存');
 if(p.missing)warnings.push((p.missingCount||1)+' 张图片未加载');
 if(p.folded)warnings.push('正文可能折叠');
 if(p.video)warnings.push('视频或嵌入内容请看原帖');
 if(+mode&&!p.replies.length)warnings.push('未识别到评论');
 const url=postURL(id),date=new Date().toLocaleString('zh-CN',{hour12:false});
 const expected=set.size+(p.missingCount||0);
 const info=[p.author,p.date,'存档于 '+date,'图片 '+files.size+'/'+expected,+mode?'已显示的评论及回复 '+p.replies.length+' 条':'未选评论'].filter(Boolean).join(' · ');
 let md='# '+mdText(p.title)+'\n\n[小黑盒原帖]('+url+')　'+mdText(info)+'\n\n';
 let html='<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="referrer" content="no-referrer"><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; img-src \'self\' file:; style-src \'unsafe-inline\'"><title>'+esc(p.title)+'</title><style>body{max-width:780px;margin:36px auto;padding:0 6%;font:17px/1.85 system-ui;color:#192f3d;overflow-wrap:anywhere}img{display:block;max-width:100%;height:auto;margin:16px auto}a{color:#006d61}small{color:#536875}pre,blockquote,section{padding:1em;background:#f4f6f8;white-space:pre-wrap;margin:1em 0}h1{line-height:1.35;font-size:1.7em}td,th{border:1px solid #bbb;padding:6px}@media print{img{max-height:90vh;break-inside:avoid}body{font-size:11pt;margin:0;padding:0}}</style><body><h1>'+esc(p.title)+'</h1><small><a href="'+url+'">小黑盒原帖</a>　'+esc(info)+'</small>';
 if(p.cy?.length){
   md+='## 我的 CY 插眼\n\n[全部插眼](../CY记录.md)\n\n';
   html+='<section><a href="../打开索引.html">返回全部插眼</a><h2>我的 CY 插眼</h2>';
   let missing=0;
   for(const r of p.cy){
     const time=r.created?new Date(r.created).toLocaleString('zh-CN',{hour12:false}):'时间未知';
     const meta=time+' · '+r.kind+(r.replyTo?' · 回复 '+r.replyTo:'');
     const note=r.text||'（没有附言）';
     md+='**'+mdText(meta)+'**\n\n'+mdText(note)+'\n\n';
     html+='<p><small>'+esc(meta)+'</small><br>'+esc(note)+'</p>';
     if(r.quote){
       md+='> '+mdText(r.quote).replaceAll('\n','\n> ')+'\n\n';
       html+='<blockquote>'+esc(r.quote)+'</blockquote>';
     }else if(r.kind==='回复'||r.replyTo)missing++;
   }
   if(missing)warnings.push(missing+' 条插眼未取得被回复的原评论');
   html+='</section>';md+='## 帖子正文\n\n';
 }
 if(warnings.length){md+='> '+warnings.join('，')+'\n\n';html+='<p>'+esc(warnings.join('，'))+'</p>'}
 md+=render(p.body,files,false);html+='<main>'+render(p.body,files,true)+'</main>';
 if(p.replies.length){
   md+='\n\n## 已加载的评论与回复\n\n';html+='<h2>已加载的评论与回复</h2>';
   for(const [j,r] of p.replies.entries()){
     const who=(j+1)+'　'+r.name;
     md+='\n\n### '+mdText(who)+'\n\n'+render(r.data,files,false);
     html+='<section><b>'+esc(who)+'</b><div>'+render(r.data,files,true)+'</div></section>';
   }
 }
 await put(dir,'正文.md',md.trim()+'\n');
 await put(dir,'阅读.html',html+'</body></html>');
 return {folder:dir.name,note:[info,...warnings].join(' · '),status:warnings.length?'核对':'完成'};
}
