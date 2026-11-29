export type Preferences = {
  preferredLanguage: 'hi' | 'original'; preferredScript: 'Devanagari' | 'Latin';
  simplifyIncoming: boolean; speechLanguage: 'hi-IN' | 'en-IN'; speechRate: number;
  experience: 'standard' | 'voice-first';
};
export type Profile = { id: string; displayName: string; avatarMediaId?: string | null; preferences: Preferences };
export type Contact = { id: string; ownerProfileId: string; profileId: string; displayName: string; profile?: Profile };
export type Message = { id: string; clientMessageId?: string; conversationId: string; senderId: string; recipientId: string; originalText: string; transcription?: {text:string; approximate:boolean} | null; adaptations?: Record<string,{text:string}>; attachments: {mediaId:string;kind:'voice'|'photo';mimeType:string;size:number}[]; createdAt: string; delivery?: Record<string,{status:string}> };
export type Conversation = { id:string; participantIds:string[]; updatedAt:string };
export type Workspace = { profile:Profile; profiles:Profile[]; contacts:Contact[]; conversations:Conversation[]; messages:Message[] };

async function request<T>(url:string, options:RequestInit = {}):Promise<T> {
  const response=await fetch(url,{...options,headers:{...(options.body instanceof Blob?{}:{'Content-Type':'application/json'}),...options.headers}});
  const payload=await response.json().catch(()=>({}));
  if(!response.ok)throw new Error(payload.error||`Request failed (${response.status})`);
  return payload as T;
}
const post=<T,>(url:string,body:unknown)=>request<T>(url,{method:'POST',body:JSON.stringify(body)});
const patch=<T,>(url:string,body:unknown)=>request<T>(url,{method:'PATCH',body:JSON.stringify(body)});
export const api={
  profiles:async()=>((await request<{profiles:Profile[]}>('/api/profiles')).profiles),
  workspace:(id:string)=>request<Workspace>(`/api/workspace?profileId=${encodeURIComponent(id)}`),
  createProfile:async(displayName:string)=>((await post<{profile:Profile}>('/api/profiles',{displayName})).profile),
  updateProfile:async(id:string,body:{displayName?:string;avatarMediaId?:string|null;preferences?:Partial<Preferences>})=>((await patch<{profile:Profile}>(`/api/profiles/${encodeURIComponent(id)}`,body)).profile),
  createContact:async(owner:string,profileId:string,displayName?:string)=>((await post<{contact:Contact}>(`/api/profiles/${encodeURIComponent(owner)}/contacts`,{profileId,displayName})).contact),
  updateContact:async(id:string,ownerProfileId:string,displayName:string)=>patch<{contact:Contact}>(`/api/contacts/${encodeURIComponent(id)}`,{ownerProfileId,displayName}),
  ensureConversation:async(profileId:string,contactId:string)=>((await post<{conversation:Conversation}>('/api/conversations',{profileId,contactId})).conversation),
  sendMessage:async(body:unknown)=>((await post<{message:Message}>('/api/messages',body)).message),
  markRead:(messageId:string,profileId:string)=>post(`/api/messages/${encodeURIComponent(messageId)}/read`,{profileId}),
  markDelivered:(messageId:string,profileId:string)=>post(`/api/messages/${encodeURIComponent(messageId)}/delivered`,{profileId}),
  upload:async(blob:Blob,uploadId:string)=>{
    const response=await fetch('/api/media?kind=voice',{method:'POST',headers:{'Content-Type':blob.type||'audio/webm','Idempotency-Key':uploadId},body:blob});
    const payload=await response.json();if(!response.ok)throw new Error(payload.error||`Upload failed (${response.status})`);return payload.media as {id:string;mimeType:string;size:number};
  },
  uploadPhoto:async(blob:Blob)=>{const response=await fetch('/api/media?kind=photo',{method:'POST',headers:{'Content-Type':blob.type||'image/jpeg'},body:blob});const payload=await response.json();if(!response.ok)throw new Error(payload.error||`Upload failed (${response.status})`);return payload.media as {id:string};},
  saveAdaptation:async(messageId:string,profileId:string,adaptation:{text:string;language:string;script:string;source:string;approximate:boolean})=>request(`/api/messages/${encodeURIComponent(messageId)}/adaptation`,{method:'PUT',body:JSON.stringify({profileId,adaptation})}),
  discardUpload:(id:string)=>request(`/api/media/staged/${encodeURIComponent(id)}`,{method:'DELETE'}),
  mediaUrl:(id:string)=>`/api/media/${encodeURIComponent(id)}`,
};
