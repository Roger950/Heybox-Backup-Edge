// Runs in the page's MAIN world, bounded to account ID lookup. No auth tokens are returned.
async function pageAccount(){
  if(location.origin!=='https://www.xiaoheihe.cn')return '';
  const numeric=v=>/^[1-9]\d{0,19}$/.test(String(v))?String(v):'';
  for(const name of ['heybox_id','user_heybox_id']){
    try{
      const v=numeric((await window.cookieStore?.get(name))?.value);
      if(v)return v;
    }catch{}
  }
  try{
    const snapshot=await Promise.race([
      window.storeV2API?.read(['account.heybox_id']),
      new Promise(resolve=>setTimeout(()=>resolve(null),2500))
    ]);
    const entry=snapshot?.data?.snapshots?.[0]?.entry;
    if(entry?.exists===true)return numeric(entry.value);
  }catch{}
  return '';
}
// Runs in an ISOLATED world with the packaged client. Only normalized fields cross back to the panel.
async function readCYPage(uid,page){
  if(location.origin!=='https://www.xiaoheihe.cn'||!globalThis.HeyboxReader||
     !/^[1-9]\d{0,19}$/.test(uid)||!Number.isInteger(page)||page<0)return {error:'来源页已改变，请从小黑盒重新打开扩展。'};
  try{
    const client=globalThis.HeyboxReader;
    const data=await client.fetchCyPage(uid,page*client.pageSize);
    return {rows:data.list.map(globalThis.CY.normalize),noMore:data.noMore};
  }catch(e){
    const msg=String(e.message||'');
    return {error:/^(小黑盒|无法识别 CY|请求超时|意外的请求)/.test(msg)?msg:
      '读取 CY 失败。请确认网络与网页登录状态，若有验证请在网页处理后再试。'};
  }
}
async function currentAccount(tabId){
  const tab=await chrome.tabs.get(tabId).catch(()=>null);
  if(!tab?.url?.startsWith('https://www.xiaoheihe.cn/'))throw Error('请先在小黑盒网页版登录，并在该标签页点击扩展图标。');
  const [{result}]=await chrome.scripting.executeScript({target:{tabId},func:pageAccount,world:'MAIN'});
  if(!/^[1-9]\d{0,19}$/.test(result))throw Error('没有识别到当前登录账号。请在小黑盒网页重新登录，打开个人主页后重试。');
  return String(result);
}
async function ownerTag(uid){
  const bytes=new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode('heybox-cy:'+uid)));
  return Array.from(bytes.slice(0,8),b=>b.toString(16).padStart(2,'0')).join('');
}
function cyStatus(text){$('cyMessage').textContent=text}
function cySummary(db){
  $('cyCount').textContent=archiveCY.stats(db);
  $('cyMeter').max=db.posts.length||1;
  $('cyMeter').value=db.posts.filter(a=>['完成','核对','已跳过'].includes(a.status)).length;
}
async function backupCY(listOnly){
  const tabId=source;
  $('cyCount').textContent='';$('cyMeter').value=0;
  cyStatus('请选择一个固定的备份位置。');
  if(!tabId)throw Error('请在登录后的小黑盒网页点击扩展图标。');
  // The native directory picker needs the initial button's user activation.
  const parent=await window.showDirectoryPicker({mode:'readwrite',id:'heybox-cy'});
  const uid=await currentAccount(tabId),owner=await ownerTag(uid);
  const checkAccount=async()=>{
    if(await currentAccount(tabId)!==uid)throw Error('登录账号已切换，已暂停以免混合两个账号的数据。');
  };
  const dir=await archiveCY.folderFor(parent,owner);
  const db=await archiveCY.load(dir,owner), before=db.rows.length;
  $('cyPath').textContent=dir.name;
  cySummary(db);
  await chrome.scripting.executeScript({target:{tabId},world:'ISOLATED',files:['heybox-cy.js','cy-core.js']});
  let scanned=false, count=0, pages=0;
  db.scan='正在读取';
  try{
    cyStatus('正在读取当前账号的 CY 列表…');
    scanned=await CY.collect(db,{
      async read(page){
        await checkAccount();
        const packet=await inject(tabId,readCYPage,[uid,page]);
        if(packet.error)throw Error(packet.error);
        return packet;
      },
      stopped:()=>stop,
      delay:()=>wait(1350),
      async progress(page,total){
        pages=page;count=total;
        db.scan='清单未读完，已读 '+page+' 页';
        cyStatus('正在读取第 '+page+' 页，本次识别 '+total+' 条插眼。');
        cySummary(db);
        if(page===1||page%5===0)await archiveCY.write(dir,db,false);
      }
    });
    if(scanned){
      db.scan='已读到列表末尾，本次 '+count+' 条，新增 '+(db.rows.length-before)+' 条。保留过往记录。';
      for(const p of db.posts){
        if(stop)break;
        if(['完成','核对'].includes(p.status)&&!(await archiveCY.exists(dir,p))){
          p.status='待存';p.note='本地正文缺失';delete p.folder;
        }
      }
    }
  }finally{
    if(!scanned)db.scan='读取中断，只读到 '+pages+' 页，清单可能不完整。';
    if(pages||before)await archiveCY.write(dir,db);
    cySummary(db);
  }
  if(stop||!scanned){cyStatus('已暂停。选择同一位置可继续。');return}
  if(!count){cyStatus('当前列表返回 0 条插眼，请核对 App 内数量。已保留所有历史记录。');return}
  if(listOnly){cyStatus(db.scan+' 已写入索引和清单，本次没有下载原帖。');return}
  const retrySkipped=$('cyRetrySkipped').checked;
  $('cyRetrySkipped').checked=false;
  const todo=db.posts.filter(p=>p.status==='待存'||p.status==='失败'||(retrySkipped&&p.status==='已跳过'));
  const byPost=new Map();
  for(const r of db.rows){
    if(!byPost.has(r.postId))byPost.set(r.postId,[]);
    byPost.get(r.postId).push(r);
  }
  const mode=$('cyMode').value;
  let errors=0,reason='';
  try{
    for(const [i,p] of todo.entries()){
      if(stop)break;
      await checkAccount();
      if(stop)break;
      const label='正在保存 '+(i+1)+' / '+todo.length+'　';
      cyStatus(label+(p.title||p.id));
      try{
        await exportOne(p,dir,mode,v=>cyStatus(label+v),byPost.get(p.id));
        errors=0;
      }catch(e){
        const pause=/限流|登录|验证|未找到正文|地址发生变化|访问被拒绝|权限|网络/i.test(e.message)||
          ['NotAllowedError','NotReadableError','QuotaExceededError','NoModificationAllowedError','SecurityError'].includes(e.name);
        p.status=pause?'待存':'失败';p.note=String(e.message).slice(0,300);
        if(pause||++errors>=2)reason=p.note;
      }
      cySummary(db);
      await archiveCY.write(dir,db,(i+1)%10===0);
      if(reason||stop)break;
      if(i+1<todo.length)for(let j=0;j<8&&!stop;j++)await wait(500);
    }
  }finally{await archiveCY.write(dir,db);cySummary(db)}
  cyStatus(reason?'已暂停。'+reason+'　处理后选择同一位置继续。':stop?
    '已暂停。重新选择同一位置即可继续。':
    '已写入「打开索引.html」。'+(db.posts.some(p=>p.status==='已跳过')?'已跳过的原帖仍保留插眼和链接。':'')+
    (db.posts.some(p=>['待存','核对','失败'].includes(p.status))?'请检查核对、失败和待存项。':'')+'本次新增 '+(db.rows.length-before)+' 条插眼。');
}
async function startCY(listOnly){
  if(busy)return;
  busy=true;stop=false;cyRunning=true;draw();
  try{
    await navigator.locks.request('heybox-cy-writer',{ifAvailable:true},async lock=>{
      if(!lock)throw Error('另一个面板正在备份 CY，请等待该任务结束。');
      await backupCY(listOnly);
    });
  }catch(e){
    cyStatus(e.name==='AbortError'?'已取消选择。':'已停止。'+e.message);
  }finally{busy=false;cyRunning=false;draw()}
}
$('cyGo').onclick=()=>startCY(false);
$('cyList').onclick=()=>startCY(true);
$('cyStop').onclick=()=>{stop=true;cyStatus('正在暂停，完成当前读写后保留进度。')};
