const {strict:assert}=require('node:assert');
const vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
const domino=require('@mixmark-io/domino');
const base=process.argv[2]||__dirname;
const read=f=>fs.readFileSync(path.join(base,f),'utf8');
const manifest=JSON.parse(read('manifest.json'));
assert.deepEqual(manifest.permissions,['scripting','storage']);assert.equal(manifest.version,'1.1.2');
let nTests=0;
const pass=s=>console.log(++nTests,s);
const win=domino.createWindow(read('index.html'),'https://test.invalid/index.html?source=7');
const doc=win.document,$=id=>doc.getElementById(id);
const element=win.Element.prototype;
if(!('dataset' in doc.body))Object.defineProperty(element,'dataset',{get(){return {src:this.getAttribute('data-src')}}});
for(const collection of [doc.querySelectorAll('p'),doc.getElementsByTagName('p'),doc.body.childNodes]){
 const proto=Object.getPrototypeOf(collection);
 if(!proto[Symbol.iterator])proto[Symbol.iterator]=Array.prototype[Symbol.iterator];
}
if(!element.replaceChildren)element.replaceChildren=function(...nodes){while(this.firstChild)this.removeChild(this.firstChild);for(const child of nodes)this.appendChild(child)};
if(!element.append)element.append=function(...nodes){for(const c of nodes)this.appendChild(c)};
if(!element.getClientRects)element.getClientRects=()=>[{}];
if(!element.scrollIntoView)element.scrollIntoView=()=>{};
if(!Object.getOwnPropertyDescriptor(win.HTMLElement.prototype,'innerText'))Object.defineProperty(win.HTMLElement.prototype,'innerText',{get(){return this.textContent}});
const nf=()=>Object.assign(new Error('not found'),{name:'NotFoundError'});
class Dir{
 constructor(name){this.name=name;this.files=new Map;this.dirs=new Map}
 async getDirectoryHandle(name,o={}){
   assert(!/[\\/:]/.test(name)&&name!=='.'&&name!=='..');
   if(!this.dirs.has(name)){if(!o.create)throw nf();this.dirs.set(name,new Dir(name))}
   return this.dirs.get(name);
 }
 async getFileHandle(name,o={}){
   if(!this.files.has(name)&&!o.create)throw nf();
   return {getFile:async()=>new Blob([this.files.get(name)]),createWritable:async()=>{
      let saved;
      return {write:async x=>saved=x,close:async()=>this.files.set(name,saved),abort:async()=>{}}
   }};
 }
 async *keys(){yield* this.files.keys();yield* this.dirs.keys()}
}
const origin='https://www.xiaoheihe.cn',folder=new Dir('个人资料'),tabs=new Map([[7,{id:7,url:origin+'/app',title:'小黑盒'}]]);
let tc=7,identity='881122',requests=[],api,posts=0,imageCount=0,changed=false,caseType='ok',ordinary={queue:[{id:'333',title:'普通收藏',status:'待存'}],mode:'1'};
const timer=(fn,ms)=>setTimeout(fn,ms===20000?20000:0);
const globals={console,URL,URLSearchParams,AbortController,AbortSignal,DOMException,Blob,TextEncoder,TextDecoder,crypto,setTimeout:timer,clearTimeout,structuredClone};
const iso=vm.createContext({...globals,window:{setTimeout:timer,clearTimeout},location:{origin},fetch:async(url,opts)=>{
 const u=new URL(url);assert.equal(u.origin,'https://api.xiaoheihe.cn');assert.equal(u.pathname,'/bbs/app/profile/bbs/comment/list');
 assert.equal(opts.method,'GET');assert.equal(opts.credentials,'include');assert.equal(opts.redirect,'error');
 const params=u.searchParams;assert.equal(params.get('only_cy'),'1');assert.equal(params.get('userid'),identity);
 const offset=Number(params.get('offset'));requests.push(offset);return api(offset);
}});
const main=vm.createContext({...globals,location:{origin},window:{cookieStore:{get:async name=>name==='heybox_id'?{value:identity}:null}}});
let pageFixture=null;
function postWorld(tab){
 let content=caseType==='blocked'?'<div class="login-dialog">请先完成验证</div>':caseType==='gone'?'<div class="post__content">帖子已删除</div>':
 '<article><h1>离线文档 '+tab.id+'</h1><div class="post__content"><p>讨论正文</p><img src="https://img.max-c.com/p.png"></div></article><div class="link-comment"><div class="comment-item"><span class="comment-item__username">一位读者</span><div class="comment-item__content">可见回复</div></div></div>';
 if(pageFixture)content=pageFixture(tab)??content;
 const w=domino.createWindow(content,tab.url);
 w.document.close();
 return vm.createContext({...globals,window:w,document:w.document,location:{origin,href:tab.url},getComputedStyle:()=>({visibility:'visible',backgroundImage:'none'})});
}
const chrome={
 runtime:{onMessage:{addListener:()=>{}}},
 tabs:{get:async id=>tabs.get(id),create:async ({url})=>{posts++;const t={id:++tc,url};tabs.set(t.id,t);return t},remove:async id=>{assert.notEqual(id,7);tabs.delete(id)}},
 storage:{local:{get:async()=>structuredClone(ordinary),set:async d=>{changed=true}}},
 scripting:{executeScript:async({target,world,files,func,args=[]})=>{
    const context=target.tabId!==7?postWorld(tabs.get(target.tabId)):world==='MAIN'?main:iso;
    if(files){for(const f of files)vm.runInContext(read(f),context,{filename:f});return [{}]}
    const f=vm.runInContext('('+func.toString()+')',context);const result=await f(...structuredClone(args));
    return [{result:structuredClone(result)}];
 }}
};
const panel=vm.createContext({...globals,chrome,document:doc,location:win.location,
 window:{showDirectoryPicker:async()=>folder},navigator:{locks:{request:async(name,opt,fn)=>fn({name})}},
 fetch:async (url,options)=>{assert.equal(url,'https://img.max-c.com/p.png');assert.equal(options.credentials,'omit');imageCount++;return {ok:true,status:200,headers:{get:()=>null},blob:async()=>new Blob([Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aVf8AAAAASUVORK5CYII=','base64')])}}
});
const run=s=>vm.runInContext(s,panel);
const reply=(result,opt={})=>({ok:true,status:200,json:async()=>({status:'ok',result,...opt})});
const a={comment_id:1,text:'备忘 <script>alert("test")</script>',link:{linkid:123456,id:123,title:'标题 A'},create_at:1740000000};
const b={id:2,text:'另一条',link:{id:123456},create_at:1740009000,comment_type:1,reply_id:1239,reply:{text:'引用的文字'}};
const c={commentid:3,text:'另一个网页',link:{id:'Abc_789',title:'标题 B'}};
const lost={id:4,text:'原帖已经找不到'};
const many=offset=>offset===0?reply({links:[a,b],has_next:'1'}):reply({comment_list:[b,c,lost],has_next:'0'});
const press=async id=>{await $(id).onclick();return $('cyMessage').textContent};
(async()=>{
 for(const s of doc.querySelectorAll('script[src]')){let f=s.getAttribute('src');vm.runInContext(read(f),panel,{filename:f})}
 await new Promise(resolve=>setTimeout(resolve,1));
 assert($('queue').textContent.includes('普通收藏'));assert($('cyGo').onclick);
 pass('panel, classic queue and MV3 dependencies');
 const cy=panel.CY,arch=run('archiveCY');
 const uid=await run('ownerTag("881122")');const db=()=>JSON.parse(backup.files.get('CY记录.json'));
 let backup;
 api=many;let msg=await press('cyList');console.log('List:',msg);assert(msg.includes('已写入'),msg);
 backup=folder.dirs.get('小黑盒-CY-'+uid);
 assert.deepEqual(requests,[0,20]);assert.equal(posts,0);assert.equal(db().rows.length,4);assert.equal(db().posts.length,2);
 assert.equal(db().rows[1].replyTo,'1239');assert.equal(db().rows[1].quote,'引用的文字');
 assert.equal(db().rows[0].postId,'123456');assert(!backup.files.get('打开索引.html').includes('<script>'));
 assert(backup.files.get('CY记录.md').includes('原帖已经找不到'));assert(!backup.files.get('CY记录.json').includes(identity));
 pass('read-only paging, same post with multiple CY, overlap, deleted post, HTML escaping, no ID stored');
 msg=await press('cyGo');console.log('Full:',msg,db().posts.map(p=>p.note));assert.equal(posts,2);assert.equal(imageCount,2);
 assert(db().posts.every(p=>p.status==='完成'));assert.equal(tabs.size,1);
 for(const p of db().posts){
   const sub=backup.dirs.get(p.folder);
   assert(sub.files.get('正文.md').includes('讨论正文'));assert(sub.files.get('正文.md').includes('可见回复'));
   assert(sub.files.get('阅读.html').includes('images/001.png'));assert(sub.dirs.get('images').files.has('001.png'));
 }
 const links=[...domino.createWindow(backup.files.get('打开索引.html')).document.querySelectorAll('a')];
 for(const link of links){const href=link.getAttribute('href');if(href.startsWith('./')){
   const [,dir,file]=href.split('/').map(decodeURIComponent);assert(backup.dirs.get(dir)?.files.has(file));
 }}
 assert.equal(links.length,9);assert(!changed);
 pass('full one-click panel flow, real DOM extraction, images and links, separate ordinary queue');
 const offline=backup.dirs.get(db().posts[0].folder);
 assert(offline.files.get('正文.md').includes('引用的文字'));
 assert(offline.files.get('阅读.html').includes('另一条'));assert(!offline.files.get('阅读.html').includes('<script>'));
 const rr=cy.normalize({id:9,reply_id:987,comment_type:1,link:{id:832}});
 cy.joinComments([rr],[{commentId:'986',plain:'无关回复'},{commentId:'987',plain:'目标回复'}]);
 assert.equal(rr.quote,'目标回复');
 pass('per-post CY notes and exact parent ID matching');
 await press('cyGo');assert.equal(posts,2);assert.equal(db().rows.length,4);
 const old=db().posts[0].folder;backup.dirs.get(old).files.delete('正文.md');await press('cyGo');
 assert.equal(posts,3);assert.notEqual(db().posts[0].folder,old);assert(backup.dirs.get(old).files.has('阅读.html'));
 pass('resume, verify local copy and repair only missing posts without overwriting');
 api=()=>reply([a],{no_more:true});await press('cyGo');assert.equal(db().rows.length,4);assert.equal(posts,3);
 pass('legacy response and local history preservation');
 const saved=backup.files.get('CY记录.json');identity='';msg=await press('cyGo');assert(msg.includes('登录账号'),msg);identity='881122';assert.equal(backup.files.get('CY记录.json'),saved);
 pass('logged out, no writes');
 requests=[];api=()=>({ok:false,status:429});msg=await press('cyGo');assert(msg.includes('限流'),msg);assert.equal(requests.length,1);
 api=()=>reply({unexpected:[]});msg=await press('cyGo');assert(msg.includes('无法识别'),msg);
 api=()=>({ok:true,status:200,json:async()=>({status:'error'})});msg=await press('cyGo');assert(msg.includes('登录'),msg);assert.equal(posts,3);
 pass('rate limit, unknown schema and rejected request stop without downloading');
 requests=[];api=()=>reply({list:[a],has_next:1});msg=await press('cyGo');assert.equal(requests.length,2);assert(msg.includes('重复返回'),msg);assert(db().scan.includes('中断'));
 pass('loop detection and partial checkpoint');
 requests=[];api=()=>{identity='222222';return reply([a],{has_next:1})};msg=await press('cyGo');assert(msg.includes('账号已切换'),msg);assert.equal(requests.length,1);identity='881122';
 pass('mid-scan account change');
 requests=[];api=()=>{$('cyStop').onclick();return reply([a],{has_next:1})};msg=await press('cyGo');assert(msg.includes('暂停'),msg);assert.equal(requests.length,1);assert.equal(posts,3);
 pass('pause with a resumable list');
 api=()=>reply([{id:77,text:'测试验证',link:{id:4444}}],{no_more:true});caseType='blocked';msg=await press('cyGo');assert(msg.includes('暂停'),msg);assert.equal(db().posts.at(-1).status,'待存');caseType='gone';await press('cyGo');assert.equal(db().posts.at(-1).status,'已跳过');
 pass('verification gate pauses, inaccessible post remains in index');
 caseType='ok';let prev=posts;await press('cyGo');assert.equal(posts,prev);assert.equal(db().posts.at(-1).status,'已跳过');
 $('cyRetrySkipped').checked=true;await press('cyGo');assert.equal(db().posts.at(-1).status,'完成');$('cyRetrySkipped').checked=false;
 pass('CY skip persists and explicit retry restores recovered content');
 const corrupt=new Dir('invalid');corrupt.files.set('CY记录.json','oops');await assert.rejects(arch.load(corrupt,uid),/无法读取/);
 assert.throws(()=>cy.check({...db(),owner:'another'},uid),/不匹配/);
 const pathdb=db();pathdb.posts[0].folder='../private';assert.throws(()=>cy.check(pathdb,uid),/不匹配/);
 pass('corrupt state, different owner, unsafe relative path');
 identity='221133';api=()=>reply([],{no_more:true});msg=await press('cyGo');assert(msg.includes('0 条'),msg);assert.equal(folder.dirs.size,2);
 pass('empty account separated from existing archive');
 main.window.storeV2API={read:async()=>({data:{snapshots:[{entry:{exists:true,value:881122}}]}})};
 identity='';
 assert.equal(await run('currentAccount(7)'),'881122');
 pass('website account-store fallback for missing ID cookie');
 identity='440011';caseType='ok';api=()=>reply([{id:13,comment_type:1,reply_id:22,text:'没有找到原评论',link:{id:4433}}],{no_more:true});
 await press('cyGo');
 const f=folder.dirs.get('小黑盒-CY-'+await run('ownerTag("440011")'));
 const unverified=JSON.parse(f.files.get('CY记录.json')).posts[0];
 assert.equal(unverified.status,'核对');assert(unverified.note.includes('被回复的原评论'));
 pass('uncertain parent comment flagged rather than silently marked complete');
 const long=cy.create('test');const done=await cy.collect(long,{read:async i=>({rows:Array.from({length:20},(_,j)=>cy.normalize({id:i*20+j+1,text:'m',link:{linkid:1000+i*20+j}})),noMore:i===12}),stopped:()=>false,delay:async()=>{},progress:async()=>{}});
 assert(done&&long.posts.length===260);pass('over 200 items (260 records in 13 pages)');
 const placeholder='<div id="page-bbs-link"><div class="empty"><img src="empty.svg"><span>暂 无 内 容 ～</span></div></div>';
 const missingPost='<main><div>该帖子已被删除。</div></main>';
 const emptyInline='<div class="post__content">暂无内容</div>';
 const normal='<article><div class="post__content"><p>显示暂无内容时，怎样找回帖子？</p></div></article><div class="link-comment">暂无内容</div>';
 function detect(markup){
   pageFixture=()=>markup;
   return vm.runInContext('('+run('readPage').toString()+')("ready",true)',postWorld({id:1,url:origin+'/app/bbs/link/123'}));
 }
 assert.equal(detect(placeholder).unavailable,'暂无内容');
 assert.equal(detect(emptyInline).unavailable,'暂无内容');
 assert.equal(detect(missingPost).unavailable,'该帖子已被删除');
 assert.equal(detect('暂无内容').unavailable,'暂无内容');
 pass('empty state in article, full page, bare body and explicit deletion');
 assert(detect(normal).title);
 assert(detect('<article><div class="post__content">帖子已删除时如何恢复</div></article>').title);
 assert(detect('<div class="post__content"><img src="p.png"></div><aside>暂无内容</aside>').title);
 for(const elt of ['<div class="comment-list"><p>暂无内容</p></div>','<aside>暂无内容</aside>','<div hidden>暂无内容</div>','<div class="recommend">暂无内容</div>','<div aria-busy="true">暂无内容</div>','<div>加载中</div>'])assert(detect(elt).waiting,elt);
 pass('real posts, image-only, sidebars, hidden and loading states are not skipped');
 for(const gate of ['请登录后查看','访问过于频繁','请完成安全验证','<div class="login-dialog">登录</div>'])
   assert(detect(placeholder+gate).blocked,gate);
 pass('login, CAPTCHA and rate limits take priority over empty labels');
 const statusById=t=>t.url.split('/').at(-1);
 const emptyPages={'9100':placeholder,'9101':missingPost,'9102':emptyInline};
 const tested=new Map();
 pageFixture=t=>{
   const id=statusById(t);
   tested.set(id,(tested.get(id)||0)+1);
   return emptyPages[id];
 };
 const persisted=[];
 chrome.storage.local.set=async state=>{persisted.push(structuredClone(state.queue))};
 const queue=ids=>{panel.items=ids.map(id=>[id,'测试'+id]);run('q=[];addItems(items);draw()')};
 queue(['9100','9101','9102','9103']);
 await press('pick');const tabCount=tabs.size,dirsBefore=folder.dirs.size;
 await press('start');
 assert.deepEqual(persisted.at(-1).map(x=>x.status),['已跳过','已跳过','已跳过','完成']);
 assert.equal(folder.dirs.size,dirsBefore+1);assert.equal(tabs.size,tabCount);
 assert.equal(Number($('meter').value),4);assert.equal(tested.get('9100'),3);
 assert($('count').textContent.includes('已跳过 3'));
 prev=posts;await press('start');assert.equal(posts,prev);
 pass('ordinary queue skips three unavailable posts, closes their tabs and saves the next one');
 identity='555551';api=()=>reply([9100,9101,9102,9103].map(id=>({id,text:'CY'+id,link:{linkid:id}})),{no_more:true});
 msg=await press('cyGo');assert(!msg.includes('暂停'),msg);
 const folderCY=folder.dirs.get('小黑盒-CY-'+await run('ownerTag("555551")'));
 const cyPosts=()=>JSON.parse(folderCY.files.get('CY记录.json')).posts;
 assert.deepEqual(cyPosts().map(x=>x.status),['已跳过','已跳过','已跳过','完成']);
 assert.equal(folderCY.dirs.size,1);assert.equal(tabs.size,tabCount);assert.equal(Number($('cyMeter').value),4);
 for(const name of ['打开索引.html','CY记录.md','CY记录.json']){
   const data=folderCY.files.get(name);
   assert(data.includes('CY9100')&&data.includes('暂无内容')&&data.includes('已跳过')&&data.includes('/app/bbs/link/9100'),name);
 }
 prev=posts;await press('cyGo');assert.equal(posts,prev);
 pass('CY queue continues after repeated empty pages and keeps notes, status and links on resume');
 let probes=0;pageFixture=()=>++probes<=2?placeholder:undefined;
 queue(['9200']);await press('start');assert.equal(persisted.at(-1)[0].status,'完成');
 assert(probes>=5);
 pass('a slow post can recover on the third probe');
 probes=0;pageFixture=()=>++probes<3?undefined:emptyInline;
 queue(['9300']);await press('start');assert.equal(persisted.at(-1)[0].status,'已跳过');
 pass('post removed between first render and final save');
 probes=0;pageFixture=()=>++probes===1?placeholder:'<div class="login-dialog">登录</div>'+placeholder;
 queue(['9400','9401']);prev=posts;await press('start');
 assert.equal(posts,prev+1);assert.equal(persisted.at(-1)[0].status,'待存');assert($('message').textContent.includes('已暂停'));
 pass('login during recheck pauses the queue rather than marking deletion');
 pageFixture=()=>'<main>加载中</main>';queue(['9500','9501']);prev=posts;await press('start');
 assert.equal(posts,prev+1);assert.equal(persisted.at(-1)[0].status,'待存');assert($('message').textContent.includes('未找到正文'));
 pass('unrecognized layout still pauses and remains retryable');
 {
 const probePage=(markup,action='save')=>{
   pageFixture=()=>'<article><div class="post__content">'+markup+'</div></article>';
   const context=postWorld({id:1,url:origin+'/app/bbs/link/123'});
   return vm.runInContext('('+run('readPage').toString()+')("'+action+'",true)',context);
 };
 const lazy='<img src=""><img src=" "><img src="'+origin+'/app/bbs/link/123">';
 const waiting=probePage(lazy);
 assert.equal(waiting.missingCount,3);
 assert(!JSON.stringify(waiting.body).includes('/app/bbs/link/123'));
 assert.equal(probePage(lazy,'hydrate').pending,3);
 pass('empty src and self references remain separate unresolved slots');
 const ready=probePage('<img data-original="//img.max-c.com/a.webp" src=""><img src="/b.png"><img data-lazy-src="https://img.max-c.com/c.jpeg">');
 assert.equal(ready.missingCount,0);
 assert.deepEqual(Array.from(ready.body[0].children,i=>i.src),['https://img.max-c.com/a.webp',origin+'/b.png','https://img.max-c.com/c.jpeg']);
 pass('original, protocol relative, root relative, and lazy image URLs');
 const duplicate=probePage('<img src="https://img.max-c.com/p.png"><p>文字</p><img src="https://img.max-c.com/p.png">');
 const tmp=new Dir('测试');
 let fetches=0;
 const mockFetch=panel.fetch;
 panel.fetch=async (...args)=>{fetches++;if(fetches===1)throw new TypeError('transient failure');return mockFetch(...args)};
 const saved=await run('savePost')(tmp,'4321',duplicate,'0',()=>{});
 const output=tmp.dirs.get(saved.folder);
 assert.equal(fetches,2);assert.equal(output.dirs.get('images').files.size,1);
 for(const key of ['正文.md','阅读.html'])assert.equal(output.files.get(key).split('images/001.png').length,3);
 pass('repeat placements, a single local image and transient failure recovery');
 panel.fetch=mockFetch;
 const incomplete=await run('savePost')(tmp,'4322',waiting,'0',()=>{});
 assert.equal(incomplete.status,'核对');assert(incomplete.note.includes('图片 0/3'));
 pass('unresolved slots are counted instead of claiming completion');
 const priorScroll=element.scrollIntoView;
 element.scrollIntoView=function(){if(this.hasAttribute('data-pending'))this.setAttribute('src','https://img.max-c.com/'+this.getAttribute('data-pending')+'.png')};
 const longPage='<article><div class="post__content">'+Array.from({length:28},(_,i)=>i<3?'<img src="https://img.max-c.com/'+i+'.png">':'<img data-pending="'+i+'" src="">').join('')+'</div></article>';
 pageFixture=()=>longPage;
 const live=postWorld({id:5,url:origin+'/app/bbs/link/123'});
 const readLive=action=>vm.runInContext('('+run('readPage').toString()+')("'+action+'",false)',live);
 assert.equal(readLive('hydrate').pending,25);assert.equal(readLive('hydrate').pending,0);
 assert.equal(readLive('save').body[0].children.length,28);
 element.scrollIntoView=priorScroll;
 pass('long posts only reveal image four and later when scrolled into view');
 }
 console.log('PASS',nTests);
})().catch(e=>{console.error(e);process.exitCode=1});
