const $=id=>document.getElementById(id);
let cyRunning=false;
let source=Number(new URL(location.href).searchParams.get('source')), q=[], root, busy=false, stop=false;
function say(s){$('message').textContent=s}
async function showSource(){
 const t=await chrome.tabs.get(source).catch(()=>null);
 $('source').textContent=t?.url?.startsWith('https://www.xiaoheihe.cn/')?'已连接网页　'+(t.title||t.url):'请在已登录的小黑盒网页点击扩展图标，再回到这里。';
}
chrome.runtime.onMessage.addListener((m,sender,reply)=>{if(!busy&&m.source){source=m.source;showSource()}reply({ok:true})});
const persist=()=>chrome.storage.local.set({queue:q,mode:$('mode').value});
const el=(tag,v)=>{const n=document.createElement(tag);n.textContent=v;return n};
function draw(){
 const count=s=>q.filter(a=>a.status===s).length;
 $('count').textContent='共 '+q.length+' 篇　待存 '+count('待存')+'　完成 '+count('完成')+'　核对 '+count('核对')+'　已跳过 '+count('已跳过')+'　失败 '+count('失败');
 $('meter').max=q.length||1;$('meter').value=count('完成')+count('核对')+count('已跳过');
 $('queue').replaceChildren();
 for(const a of q){
   const row=el('article',''),state=el('b',a.status),desc=el('div',''),link=el('a',a.title||a.id);
   if(['失败','核对'].includes(a.status))state.className='warn';
   link.href=postURL(a.id);link.target='_blank';link.rel='noreferrer';
   desc.append(link,el('small',a.note||postURL(a.id)));
   const ops=el('div','');
   if(!busy){
     if(a.status!=='待存'){
       const r=el('button','重存');r.onclick=()=>{a.status='待存';a.note='';persist();draw()};ops.append(r);
     }
     const rm=el('button','移除');rm.onclick=()=>{q=q.filter(x=>x!==a);persist();draw()};ops.append(rm);
   }
   row.append(state,desc,ops);$('queue').append(row);
 }
 for(const b of document.querySelectorAll('button,select,textarea,input'))b.disabled=
   b.id==='cyStop'?!cyRunning:b.id==='stop'?(!busy||cyRunning):busy;
}
function addItems(items){
 const old=new Map(q.map(a=>[a.id,a]));let n=0;
 for(const [id,title] of items){
   if(typeof id!=='string'||!valid(id)||typeof title!=='string')continue;
   if(old.has(id)){if(!old.get(id).title)old.get(id).title=title;continue}
   const a={id,title,status:'待存',note:''};q.push(a);old.set(id,a);n++;
 }
 return n;
}
async function task(fn){
 if(busy)return;
 busy=true;stop=false;draw();
 try{await fn()}catch(e){say('已停止。'+e.message)}
 finally{busy=false;draw();await persist().catch(e=>say('进度未能写入。'+e.message))}
}
async function inject(tabId,func,args,world='ISOLATED'){
 const [{result}]=await chrome.scripting.executeScript({target:{tabId},func,args,world});
 if(!result)throw Error('页面无响应，请检查标签页');
 return result;
}
async function scan(scroll){
 let last='',stable=0,total=0,round=0;
 const t=await chrome.tabs.get(source).catch(()=>null);
 if(!t?.url?.startsWith('https://www.xiaoheihe.cn/'))throw Error('请在小黑盒网页版打开收藏夹，点击扩展图标后再收集。');
 if(parseURLs(t.url).length)throw Error('当前是帖子页。请打开收藏夹后重新点扩展，或选择「添加已打开的帖子」。');
 const seen=new Set();
 for(;round<150&&!stop;round++){
   const data=await inject(source,collectCards,[scroll],'MAIN');
   if(data.error)throw Error(data.error);
   for(const [id] of data.items)if(valid(id))seen.add(id);
   const n=addItems(data.items);total+=n;
   if(n){draw();await persist()}
   say('收集中，识别 '+seen.size+' 条链接，新增 '+total+' 篇。');
   if(!scroll||!data.items.length)break;
   stable=last===data.mark&&!n?stable+1:0;last=data.mark;
   if(stable>=4)break;
   await wait(1450);
 }
 say(!seen.size?'没有识别到链接。请确认收藏列表已加载。也可以批量打开几个帖子，点「添加已打开的帖子」，或粘贴链接。':
   (stop?'收集已暂停。':'本次识别 '+seen.size+' 条，新增 '+total+' 篇。')+'请对照收藏夹数量。若还有「加载更多」或下一页，请打开后再次收集。');
}
$('scan').onclick=()=>task(()=>scan(true));
$('once').onclick=()=>task(()=>scan(false));
$('tabs').onclick=()=>task(async()=>{
 const tabs=await chrome.tabs.query({currentWindow:true});
 say('新增 '+addItems(parseURLs(tabs.map(t=>t.url||'').join('\n')))+' 篇，已忽略重复链接。');
});
$('add').onclick=()=>task(async()=>{
 const items=parseURLs($('links').value);
 say('识别 '+items.length+' 条，新增 '+addItems(items)+' 篇。');if(items.length)$('links').value='';
});
$('pick').onclick=async()=>{
 try{root=await window.showDirectoryPicker({mode:'readwrite',id:'heyboxbackup'});$('path').textContent=root.name;say('文件夹已连接。可以先试存一篇。')}
 catch(e){if(e.name!=='AbortError')say('请使用电脑端新版 Edge，在桌面新建一个普通子文件夹后选择。'+e.message)}
};
$('stop').onclick=()=>{stop=true;say('正在暂停，当前操作结束后停止。已保存文件会保留。')};
$('clear').onclick=()=>{if(confirm('只清空此扩展的链接和进度，保留电脑里的所有文件？')){q=[];persist();draw();say('队列已清空。')}};
$('mode').onchange=persist;
$('list').onclick=()=>{
 const url=URL.createObjectURL(new Blob([JSON.stringify(q.map(a=>({...a,url:postURL(a.id)})),null,2)],{type:'application/json'}));
 const link=el('a','');link.href=url;link.download='小黑盒存档清单.json';link.click();setTimeout(()=>URL.revokeObjectURL(url),30000);
};
class UnavailablePost extends Error {}
async function exportOne(a,destination=root,mode=$('mode').value,report=say,events=[]){
 const start=Date.now();
 const tab=await chrome.tabs.create({url:postURL(a.id),active:false});
 let keep=false;
 try{
   const probe=async action=>{
     const current=await chrome.tabs.get(tab.id);
     if(!current.url?.startsWith('https://www.xiaoheihe.cn/')||!parseURLs(current.url).some(x=>x[0]===a.id)){
       if(action==='ready'&&Date.now()-start<9000)return {waiting:true};
       keep=true;throw Error('地址发生变化，请检查新标签页和登录状态');
     }
     const data=await inject(tab.id,readPage,[action,mode!=='0']);
     if(data.blocked){keep=true;throw Error('遇到验证或登录提示，请处理后继续')}
     return data;
   };
   const read=async action=>{
     // An empty placeholder may disappear after hydration. Confirm it on
     // three separate reads, checking the URL and login gate each time.
     let data=await probe(action);
     for(let n=0;data.unavailable&&n<2;n++){
       report((a.title||a.id)+'　页面显示「'+data.unavailable+'」，正在复查…');
       await wait(1250);
       if(stop)return {waiting:true};
       data=await probe(action);
     }
     if(data.unavailable)throw new UnavailablePost('页面显示「'+data.unavailable+'」，未保存正文');
     if(data.waiting&&action!=='ready')throw Error('内容尚未加载');
     return data;
   };
   let data;
   for(let i=0;i<18;i++){
     await wait(1250);
     if(stop)return;
     data=await read('ready');if(stop)return;if(!data.waiting)break;
   }
   if(data.waiting){keep=true;throw Error('未找到正文。请查看保留的标签页，检查登录、网络或页面布局。')}
   a.title=data.title||a.title;
   await read('expand');if(stop)return;await wait(1900);
   let last='',stable=0;
   if(mode==='10')for(let i=0;i<10&&!stop;i++){
     report(a.title+'　加载评论，第 '+(i+1)+' 轮');
     const r=await read('more');
     stable=r.mark===last?stable+1:0;last=r.mark;
     if(stable>=3)break;
     await wait(1750);
   }
   if(stop)return;
   for(let pass=0;pass<4&&!stop;pass++){
     const result=await read('hydrate');
     if(!result.pending)break;
     report(a.title+'　正在加载配图，剩余 '+result.pending+' / '+result.total);
     await wait(550+pass*350);
   }
   if(stop)return;
   const p=await read('save');
   if(stop)return;
   if(events.length)p.cy=CY.joinComments(events,p.replies);
   Object.assign(a,await savePost(destination,a.id,p,mode,v=>report(a.title+'　'+v)));
 }catch(e){
   if(!(e instanceof UnavailablePost))throw e;
   a.status='已跳过';a.note=e.message;
   report((a.title||a.id)+'　已跳过。'+a.note);
 }finally{
   if(!keep){
     const t=await chrome.tabs.get(tab.id).catch(()=>null);
     if(t&&parseURLs(t.url||t.pendingUrl||'').some(x=>x[0]===a.id))await chrome.tabs.remove(tab.id).catch(()=>{});
   }
 }
}
async function run(trial,retry){
 if(!root)throw Error('请先选择存档文件夹。重新打开扩展后，需要再选一次。');
 const pending=q.filter(a=>retry?['失败','核对'].includes(a.status):a.status==='待存');
 if(!pending.length)throw Error('没有待存的帖子。可添加链接，或点「重存」。');
 let errors=0;
 for(const [i,a] of pending.entries()){
   if(stop)break;
   say('正在打开 '+(i+1)+' / '+pending.length+'　'+(a.title||a.id));
   try{await exportOne(a);errors=0}
   catch(e){
     const pause=/限流|登录|验证|未找到正文|地址发生变化|访问被拒绝/i.test(e.message)||['NotAllowedError','QuotaExceededError','NoModificationAllowedError','SecurityError'].includes(e.name);
     a.note=e.message;a.status=pause?'待存':'失败';errors++;
     if(pause||errors>=2){say('已暂停。'+e.message+'　排查后可继续或重试异常项。');return}
   }
   await persist();draw();
   if(trial||stop)break;
   if(i<pending.length-1)for(let j=0;j<8&&!stop;j++)await wait(500);
 }
 const a=pending[0];
 const skipped=pending.filter(x=>x.status==='已跳过').length;
 say(stop?'已暂停，可点「开始 / 继续」。':trial?'试存结果　'+a.status+'　'+(a.note||'')+(a.status==='已跳过'?'。可继续试存下一篇。':'。请打开存档检查正文和图片。'):
   '本轮结束。已跳过 '+skipped+' 篇。可点单篇的「重存」再次尝试。');
}
$('trial').onclick=()=>task(()=>run(true,false));
$('start').onclick=()=>task(()=>run(false,false));
$('retry').onclick=()=>task(()=>run(false,true));
draw();showSource();
chrome.storage.local.get(['queue','mode']).then(x=>{q=x.queue||[];$('mode').value=x.mode||'1';draw()});
