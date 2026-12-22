// Transfer a user-opened GLB across a full-page stage change. Four built-in maps only need their map ID.
async function fileStore(mode,op){
  const db=await new Promise((resolve,reject)=>{
    const request=indexedDB.open('env-art-stage-handoff',1);
    request.onupgradeneeded=()=>request.result.createObjectStore('files');
    request.onsuccess=()=>resolve(request.result);request.onerror=()=>reject(request.error);
  });
  try{
    return await new Promise((resolve,reject)=>{
      const tx=db.transaction('files',mode),result=op(tx.objectStore('files'));
      tx.oncomplete=()=>resolve(result.result);tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error);
    });
  }finally{db.close();}
}
const fileSlot=()=>{
  let id=sessionStorage.getItem('env-art.file-slot');
  if(!id){id=crypto.randomUUID();sessionStorage.setItem('env-art.file-slot',id);}return id;
};
export const handoffFile=file=>fileStore('readwrite',s=>s.put(file,fileSlot()));
export async function takeFile(){
  const key=fileSlot(),file=await fileStore('readonly',s=>s.get(key));
  if(!file)throw Error('这次导入的 GLB 已结束，请重新选择文件。');
  return file;
}

