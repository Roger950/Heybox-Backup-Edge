// File System Access helpers. Keep CY state on disk, separate from the ordinary queue.
const archiveCY = (() => {
  const stateFile='CY记录.json', indexFile='打开索引.html', notesFile='CY记录.md';
  async function folderFor(parent,owner){
    const name='小黑盒-CY-'+owner;
    if(parent.name===name)return parent;
    return parent.getDirectoryHandle(name,{create:true});
  }
  async function load(folder,owner){
    let file;
    try{file=await folder.getFileHandle(stateFile)}
    catch(e){
      if(e.name!=='NotFoundError')throw e;
      for await(const entry of folder.keys()){
        throw Error('同名目录中有文件但缺少 CY 清单，请更换保存位置，避免覆盖原文件。');
      }
      return CY.create(owner);
    }
    let db;
    try{db=JSON.parse(await (await file.getFile()).text())}
    catch{throw Error('无法读取原有 CY 记录，已停止。请另选空文件夹。')}
    return CY.check(db,owner);
  }
  async function exists(dir,post){
    if(!CY.localFolder(post))return false;
    try{
      const sub=await dir.getDirectoryHandle(post.folder);
      for(const name of ['正文.md','阅读.html']){
        const f=await (await sub.getFileHandle(name)).getFile();
        if(!f.size)return false;
      }
      return true;
    }catch(e){if(e.name==='NotFoundError')return false;throw e}
  }
  function stats(db) {
    const n=s=>db.posts.filter(p=>p.status===s).length;
    return db.rows.length+' 条插眼 · '+db.posts.length+' 篇原帖 · 完成 '+n('完成')+
      ' · 核对 '+n('核对')+' · 已跳过 '+n('已跳过')+' · 失败 '+n('失败')+' · 待存 '+n('待存')+
      ' · 无原帖链接 '+db.rows.filter(r=>!r.postId).length;
  }
  const fmt=s=>s?new Date(s).toLocaleString('zh-CN',{hour12:false}):'时间未知';
  const segment=s=>encodeURIComponent(s).replaceAll('(','%28').replaceAll(')','%29');
  function render(db){
    const jobs=new Map(db.posts.map(p=>[p.id,p]));
    const sorted=[...db.rows].sort((a,b)=>String(b.created).localeCompare(String(a.created)));
    const total=stats(db), summary='最后写入 '+fmt(db.updated)+' · '+db.scan;
    let md='# 小黑盒 · CY 插眼\n\n'+mdText(total)+'\n\n'+mdText(summary)+'\n\n';
    let html='<!doctype html><html lang="zh-CN"><meta charset="utf-8"><title>小黑盒 · CY 插眼</title>'+
      '<meta name="viewport" content="width=device-width, initial-scale=1"><meta name="referrer" content="no-referrer">'+
      '<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; style-src \'unsafe-inline\'">'+
      '<style>body{font:16px/1.7 system-ui,sans-serif;max-width:820px;padding:24px;margin:0 auto;color:#19383b;background:#f5f7f4}'+
      'header{margin:2em 0}h1{letter-spacing:.03em;font-size:29px;line-height:1.2;margin:.4em 0}h2{font-size:18px;margin:6px 0}'+
      'article{padding:20px 24px;background:white;margin:14px 0;border-radius:12px;border:1px solid #dde6df;overflow-wrap:anywhere}'+
      'b,a{color:#00685c}small,footer{color:#586868;font-size:13px}p,blockquote{white-space:pre-wrap;margin:8px 0 12px}blockquote{border-left:3px solid #97cfc5;padding:8px 14px;background:#f2f8f6}'+
      'a{display:inline-block;margin-right:18px;text-underline-offset:4px}a:hover{color:#aa4800}footer{margin-top:10px}@media(prefers-color-scheme:dark){body{background:#172325;color:#ebf4f2}article,blockquote{background:#233337;border-color:#385050}small,footer{color:#bed0d1}a,b{color:#8de3ce}}</style>'+
      '<body><header><b>HEYBOX  /  本地备份</b><h1>CY 插眼</h1><div>'+esc(total)+'</div><small>'+esc(summary)+'<br>按 Ctrl + F 查找标题或插眼文字。点击「离线阅读」打开已保存的正文。</small></header>';
    for(const [i,r] of sorted.entries()){
      const job=jobs.get(r.postId);
      const title=job?.title||r.title||(r.postId?'帖子 '+r.postId:'原帖信息缺失');
      const meta=fmt(r.created)+' · '+r.kind+(r.commentId?' · 评论 '+r.commentId:'')+(r.replyTo?' · 回复 '+r.replyTo:'');
      const note=job?(job.status+(job.note?' · '+job.note:'')):'未返回有效的原帖 ID，已单独保留插眼。';
      const text=r.text||'（没有附言）';
      const links=[];
      if(job&&CY.localFolder(job)&&['完成','核对'].includes(job.status)){
        const path='./'+segment(job.folder)+'/';
        links.push(['离线阅读',path+'阅读.html'],['Markdown',path+'正文.md']);
      }
      const url=CY.postLink(r.postId);
      if(url)links.push(['线上原帖',url]);
      md+='## '+(i+1)+'. '+mdText(title)+'\n\n'+mdText(meta)+'\n\n'+mdText(text)+'\n\n';
      if(r.quote)md+='> '+mdText(r.quote).replaceAll('\n','\n> ')+'\n\n';
      md+=links.map(([name,to])=>'['+name+']('+to+')').join(' · ')+'\n\n'+mdText(note)+'\n\n';
      html+='<article><small>'+esc(meta)+'</small><h2>'+esc(title)+'</h2><p>'+esc(text)+'</p>'+
         (r.quote?'<blockquote>'+esc(r.quote)+'</blockquote>':'')+
         links.map(([name,to])=>'<a rel="noreferrer" href="'+esc(to)+'">'+name+'</a>').join('')+
         '<footer>'+esc(note)+'</footer></article>';
    }
    return {html:html+'</body></html>',md};
  }
  async function write(dir,db,full=true){
    db.updated=new Date().toISOString();
    await put(dir,stateFile,JSON.stringify(db,null,2));
    if(full){
      const {html,md}=render(db);
      await put(dir,indexFile,html);
      await put(dir,notesFile,md);
    }
  }
  return {load,write,render,exists,stats,folderFor};
})();
