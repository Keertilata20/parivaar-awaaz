async function request(path, options = {}) {
  const response=await fetch(path,{...options,headers:{...(options.body instanceof Blob?{}:{'Content-Type':'application/json'}),...options.headers}});
  const type=response.headers.get('content-type')||'';
  const payload=type.includes('application/json')?await response.json():null;
  if(!response.ok)throw new Error(payload?.error||`Request failed (${response.status})`);
  return payload;
}

const post=(path,body)=>request(path,{method:'POST',body:JSON.stringify(body)});
const patch=(path,body)=>request(path,{method:'PATCH',body:JSON.stringify(body)});

export const api={
  profiles:async()=>((await request('/api/profiles')).profiles),
  workspace:async profileId=>request(`/api/workspace?profileId=${encodeURIComponent(profileId)}`),
  createProfile:async body=>(await post('/api/profiles',body)).profile,
  updateProfile:async(id,body)=>(await patch(`/api/profiles/${encodeURIComponent(id)}`,body)).profile,
  createContact:async(ownerId,body)=>(await post(`/api/profiles/${encodeURIComponent(ownerId)}/contacts`,body)).contact,
  updateContact:async(id,ownerProfileId,body)=>(await patch(`/api/contacts/${encodeURIComponent(id)}`,{...body,ownerProfileId})).contact,
  ensureConversation:async(profileId,contactId)=>(await post('/api/conversations',{profileId,contactId})).conversation,
  sendMessage:async body=>(await post('/api/messages',body)).message,
  saveAdaptation:async(messageId,profileId,adaptation)=>request(`/api/messages/${encodeURIComponent(messageId)}/adaptation`,{method:'PUT',body:JSON.stringify({profileId,adaptation})}),
  markRead:async(messageId,profileId)=>post(`/api/messages/${encodeURIComponent(messageId)}/read`,{profileId}),
  markDelivered:async(messageId,profileId)=>post(`/api/messages/${encodeURIComponent(messageId)}/delivered`,{profileId}),
  upload:async(blob,kind)=>{
    const type=blob.type|| (kind==='photo'?'image/jpeg':'audio/webm');
    const response=await fetch(`/api/media?kind=${encodeURIComponent(kind)}`,{method:'POST',headers:{'Content-Type':type},body:blob});
    const payload=await response.json();
    if(!response.ok)throw new Error(payload.error||`Upload failed (${response.status})`);
    return payload.media;
  },
  mediaUrl:id=>`/api/media/${encodeURIComponent(id)}`,
};
