// The same parser runs in the extension panel and in an isolated content world.
globalThis.CY = (() => {
  'use strict';
  const str = (v, max=16000) => typeof v==='string' ? v.trim().slice(0,max) : '';
  const id = v => (typeof v==='string'||Number.isSafeInteger(v)) &&
    /^[A-Za-z0-9_-]{1,64}$/.test(String(v)) && String(v)!=='0' ? String(v) : '';
  const post = v => /^[A-Za-z0-9_-]{3,50}$/.test(id(v)) ? id(v) : '';
  const postLink = v => post(v) ? 'https://www.xiaoheihe.cn/app/bbs/link/'+v : '';
  const iso = v => {
    if(!v)return '';
    const n=Number(v), d=new Date(Number.isFinite(n)?(n<1e11?n*1000:n):v);
    return isNaN(+d)?'':d.toISOString();
  };
  function normalize(raw){
    if(!raw || typeof raw!=='object')return null;
    const l=raw.link||{};
    const row={
      postId:post(l.linkid)||post(l.id)||post(l.link_id)||post(raw.link_id)||post(raw.linkid),
      title:str(l.title,500)||str(raw.link_title,500), text:str(raw.text)||str(raw.content),
      created:iso(raw.create_at||raw.created_at||raw.create_time),
      kind:Number(raw.comment_type)===1?'回复':'评论',
      commentId:id(raw.comment_id)||id(raw.commentid)||id(raw.id),
      replyTo:id(raw.reply_id)||id(raw.replyid)||id(raw.parent_id)||id(raw.reply?.id),
      rootId:id(raw.root_id)||id(raw.rootid),
      quote:str(raw.reply?.text)||str(raw.reply_comment?.text)||str(raw.parent_comment?.text)||
        str(raw.reply_info?.text)||str(raw.reply_text)
    };
    if(!row.postId && !row.text && !row.commentId && !row.title && !row.quote)return null;
    row.url=postLink(row.postId);
    return row;
  }
  // Keep CY events separate from the single download job for each post.
  function identity(r){
    return JSON.stringify(r.commentId ? [r.postId,r.commentId] :
      [r.postId,r.created,r.kind,r.replyTo,r.text,r.quote,r.postId?'':r.title]);
  }
  function create(owner){
    return {format:'heybox-cy/1',owner,updated:'',scan:'未开始',rows:[],posts:[]};
  }
  function localFolder(p) {
    return typeof p.folder==='string' && p.folder.startsWith('['+p.id+'] ') &&
      !/[\/\\:\u0000-\u001F]/.test(p.folder) && p.folder.length<=200;
  }
  function check(data,owner){
    if(data?.format!=='heybox-cy/1'||data.owner!==owner||
       !Array.isArray(data.posts)||!Array.isArray(data.rows)||
       data.posts.some(p=>!post(p?.id)||!['待存','完成','核对','失败','已跳过'].includes(p.status)||
         (p.folder&&!localFolder(p)))||
       data.rows.some(r=>!r||typeof r.text!=='string'||typeof r.title!=='string'||typeof r.postId!=='string'||
          (r.postId&&!post(r.postId)))||
       new Set(data.posts.map(p=>p.id)).size!==data.posts.length) {
      throw Error('原目录清单格式或账号不匹配。请改选空文件夹，原文件已保留。');
    }
    for(const row of data.rows)row.url=postLink(row.postId);
    return data;
  }
  function merge(db){
    const records=new Map(db.rows.map(r=>[identity(r),r]));
    const jobs=new Map(db.posts.map(p=>[p.id,p]));
    return rows=>{
      for(const r of rows){
        const key=identity(r), existing=records.get(key);
        if(!existing){db.rows.push(r);records.set(key,r)}
        else for(const field of ['text','title','quote','replyTo','rootId','created'])
          if(r[field])existing[field]=r[field];
        if(!r.postId)continue;
        const p=jobs.get(r.postId);
        if(!p){
          const job={id:r.postId,title:r.title,status:'待存',note:''};
          jobs.set(job.id,job);db.posts.push(job);
        }else if(!p.title)p.title=r.title;
      }
    };
  }
  async function collect(db,{read,stopped,delay,progress,maxPages=1000}){
    const add=merge(db), pages=new Set(), seen=new Set();
    for(let page=0;page<maxPages;page++){
      if(stopped())return false;
      const packet=await read(page);
      if(!packet||!Array.isArray(packet.rows)||typeof packet.noMore!=='boolean')
        throw Error('没有收到有效的 CY 列表，请重新打开扩展。');
      if(packet.rows.some(r=>!r))throw Error('出现无法识别的插眼记录，已停止并保留先前进度。');
      if(!packet.rows.length&&!packet.noMore)throw Error('分页返回空数据但仍有下一页，请稍后重试。');
      const keys=packet.rows.map(identity),mark=JSON.stringify(keys);
      if(keys.length&&pages.has(mark))throw Error('小黑盒重复返回同一页，已停止以避免重复请求。');
      pages.add(mark); keys.forEach(k=>seen.add(k)); add(packet.rows);
      await progress(page+1,seen.size);
      if(packet.noMore)return true;
      if(stopped())return false;
      await delay();
    }
    throw Error('本次达到了分页上限，已保留已读取的记录，清单不完整。');
  }
  function joinComments(records,comments){
    const visible=new Map(comments.filter(c=>c.commentId&&c.plain).map(c=>[c.commentId,c.plain]));
    for(const row of records){
      if(!row.quote && row.replyTo && visible.has(row.replyTo)){
        row.quote=str(visible.get(row.replyTo));
      }
    }
    return records;
  }
  return {create,normalize,merge,collect,check,postLink,localFolder,joinComments};
})();
void 0;
