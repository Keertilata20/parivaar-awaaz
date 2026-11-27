import { api } from '../services/api.js';
const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const media=id=>id?api.mediaUrl(id):'/assets/avatar-fallback.svg';

export function renderSettings({profile,profiles,contacts}){
  const linked=new Set(contacts.map(contact=>contact.profileId));
  const choices=profiles.filter(item=>item.id!==profile.id&&!linked.has(item.id));
  return `<div class="settings-backdrop" data-action="close-settings">
    <section class="settings-panel" role="dialog" aria-modal="true" aria-labelledby="settings-title" data-settings-panel>
      <header class="settings-heading"><div><span class="eyebrow">YOUR PARIVAAR AAWAZ</span><h2 id="settings-title">Profile & preferences</h2></div><button class="icon-btn" data-action="close-settings" aria-label="Close">×</button></header>
      <form id="profile-settings-form" class="settings-form">
        <div class="settings-profile-photo"><img src="${media(profile.avatarMediaId)}" alt=""><label class="secondary-btn">Change photo<input id="profile-photo" type="file" accept="image/png,image/jpeg,image/webp" hidden></label><span>Choose a photo stored with this profile.</span></div>
        <label>Display name<input name="displayName" maxlength="80" required value="${esc(profile.displayName)}"></label>
        <div class="settings-grid">
          <label>Incoming message language<select name="preferredLanguage"><option value="hi" ${profile.preferences.preferredLanguage==='hi'?'selected':''}>Simple Hindi</option><option value="original" ${profile.preferences.preferredLanguage==='original'?'selected':''}>Original message</option></select></label>
          <label>Preferred script<select name="preferredScript"><option value="Devanagari" ${profile.preferences.preferredScript==='Devanagari'?'selected':''}>देवनागरी</option><option value="Latin" ${profile.preferences.preferredScript==='Latin'?'selected':''}>Latin letters</option></select></label>
          <label>Speech language<select name="speechLanguage"><option value="hi-IN" ${profile.preferences.speechLanguage==='hi-IN'?'selected':''}>Hindi · India</option><option value="en-IN" ${profile.preferences.speechLanguage==='en-IN'?'selected':''}>English · India</option></select></label>
          <label>Speech speed<select name="speechRate"><option value="0.72" ${Number(profile.preferences.speechRate)<0.8?'selected':''}>Slow</option><option value="0.88" ${Number(profile.preferences.speechRate)>=0.8&&Number(profile.preferences.speechRate)<1.1?'selected':''}>Comfortable</option><option value="1.15" ${Number(profile.preferences.speechRate)>=1.1?'selected':''}>Faster</option></select></label>
        </div>
        <label class="check-setting"><input name="simplifyIncoming" type="checkbox" ${profile.preferences.simplifyIncoming?'checked':''}> Adapt incoming messages to my language when available</label>
        <label class="check-setting">Preferred experience<select name="experience"><option value="standard" ${profile.preferences.experience==='standard'?'selected':''}>Standard</option><option value="voice-first" ${profile.preferences.experience==='voice-first'?'selected':''}>Voice-first</option></select></label>
        <button class="primary-btn" type="submit">Save preferences</button>
      </form>
      <section class="settings-section"><h3>Contacts</h3><p>Profiles are demo participants shared by this local prototype.</p>
        ${contacts.map(contact=>`<form class="contact-edit" data-contact-form="${esc(contact.id)}"><img src="${media(contact.profile?.avatarMediaId)}" alt=""><input name="displayName" aria-label="Contact name" maxlength="80" required value="${esc(contact.displayName)}"><button class="secondary-btn" type="submit">Save name</button></form>`).join('')||'<div class="settings-empty">No contacts yet. Add another profile below.</div>'}
        ${choices.length?`<form id="add-contact-form" class="add-contact"><label>Add a profile to contacts<select name="profileId">${choices.map(item=>`<option value="${esc(item.id)}">${esc(item.displayName)}</option>`).join('')}</select></label><button class="secondary-btn" type="submit">Add contact</button></form>`:'<div class="settings-empty">All available profiles are already contacts.</div>'}
      </section>
      <section class="settings-section"><h3>Create another profile</h3><p>Use a second browser session and choose that profile to try messaging between sessions.</p><form id="create-profile-form" class="add-contact"><label>Profile name<input name="displayName" maxlength="80" required placeholder="Name"></label><button class="secondary-btn" type="submit">Create profile</button></form></section>
      <p class="prototype-note">Profiles in this prototype are for local testing and are not password-protected accounts. Hindi is the initial adaptation language. Latin script is an approximate transliteration.</p>
    </section>
  </div>`;
}
