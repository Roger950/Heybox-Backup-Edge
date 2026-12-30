chrome.action.onClicked.addListener(async tab=>{
 const url=chrome.runtime.getURL("index.html");
 const {panel}=await chrome.storage.session.get("panel");
 const old=panel?await chrome.tabs.get(panel).catch(()=>null):null;
 if(old&&(!old.url||old.url.startsWith(url))){
   try{
     const ack=await chrome.runtime.sendMessage({source:tab.id});
     if(ack?.ok){
       await chrome.tabs.update(old.id,{active:true});
       await chrome.windows.update(old.windowId,{focused:true});
       return;
     }
   }catch{}
 }
 const t=await chrome.tabs.create({url:url+"?source="+tab.id});
 await chrome.storage.session.set({panel:t.id});
});
