import { api } from '../services/api.js';

const esc=value=>String(value??'').replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
const photo=profile=>profile?.avatarMediaId?api.mediaUrl(profile.avatarMediaId):'/assets/avatar-fallback.svg';

export function renderSettings({profile,profiles,contacts}){
  const linked=new Set(contacts.map(contact=>contact.profileId));
  const available=profiles.filter(item=>item.id!==profile.id&&!linked.has(item.id));
  const preferences=profile.preferences||{};
  return `<div class="settings-backdrop" data-action="close-settings">
    <section class="settings-panel" role="dialog" aria-modal="true" aria-labelledby="settings-title" data-settings-panel>
      <header class="settings-heading"><div><span class="eyebrow">PARIVAAR AAWAAZ · YOUR SPACE</span><h2 id="settings-title">Profile & preferences</h2><p>Make the experience feel right for you.</p></div><button type="button" class="icon-button close-settings" data-action="close-settings" aria-label="Close settings">×</button></header>
      <form id="profile-settings-form" class="settings-form">
        <section class="settings-section identity-section"><div class="settings-section-heading"><span class="section-index">01</span><div><h3>Your identity</h3><p>How you appear to the people you message.</p></div></div>
          <div class="settings-profile-photo"><img src="${photo(profile)}" alt="${esc(profile.displayName)} profile photo"><label class="secondary-btn photo-picker">Change photo<input id="profile-photo" type="file" accept="image/png,image/jpeg,image/webp" hidden></label><span>Photos are stored with your profile.</span></div>
          <label class="field-label">Display name<input name="displayName" maxlength="80" required value="${esc(profile.displayName)}"></label>
        </section>
        <section class="settings-section"><div class="settings-section-heading"><span class="section-index">02</span><div><h3>How messages appear</h3><p>Your original messages are always kept.</p></div></div>
          <label class="field-label">Incoming message<select name="preferredLanguage"><option value="hi" ${preferences.preferredLanguage==='hi'?'selected':''}>Show simple Hindi when available</option><option value="original" ${preferences.preferredLanguage==='original'?'selected':''}>Show the original message</option></select></label>
          <label class="field-label">Hindi script<select name="preferredScript"><option value="Devanagari" ${preferences.preferredScript==='Devanagari'?'selected':''}>देवनागरी · हिन्दी</option><option value="Latin" ${preferences.preferredScript==='Latin'?'selected':''}>Latin letters · approximate</option></select></label>
          <label class="check-setting"><input name="simplifyIncoming" type="checkbox" ${preferences.simplifyIncoming?'checked':''}><span><strong>Adapt incoming messages</strong><small>Show simpler Hindi when an adaptation is available.</small></span></label>
        </section>
        <section class="settings-section"><div class="settings-section-heading"><span class="section-index">03</span><div><h3>Listening</h3><p>Set the voice you prefer to hear.</p></div></div>
          <div class="settings-grid"><label class="field-label">Speech language<select name="speechLanguage"><option value="hi-IN" ${preferences.speechLanguage==='hi-IN'?'selected':''}>Hindi · India</option><option value="en-IN" ${preferences.speechLanguage==='en-IN'?'selected':''}>English · India</option></select></label>
          <label class="field-label">Speech speed<select name="speechRate"><option value="0.72" ${Number(preferences.speechRate)<0.8?'selected':''}>Slow</option><option value="0.88" ${Number(preferences.speechRate)>=0.8&&Number(preferences.speechRate)<1.1?'selected':''}>Comfortable</option><option value="1.15" ${Number(preferences.speechRate)>=1.1?'selected':''}>Faster</option></select></label></div>
        </section>
        <section class="settings-section"><div class="settings-section-heading"><span class="section-index">04</span><div><h3>Your experience</h3><p>Switch any time. Your conversations stay together.</p></div></div>
          <label class="field-label">Open Parivaar Awaaz in<select name="experience"><option value="standard" ${preferences.experience==='standard'?'selected':''}>Standard · familiar messages</option><option value="voice-first" ${preferences.experience==='voice-first'?'selected':''}>Voice-first · listen and speak</option></select></label>
        </section>
        <button class="primary-btn settings-save" type="submit">Save my preferences <span>→</span></button>
      </form>
      <section class="settings-section contacts-section"><div class="settings-section-heading"><span class="section-index">05</span><div><h3>Your people</h3><p>Choose names and profiles you recognize.</p></div></div>
        <div class="settings-contact-list">${contacts.map(contact=>`<form class="contact-edit" data-contact-form="${esc(contact.id)}"><img src="${photo(contact.profile)}" alt=""><label><span class="sr-only">Name shown for ${esc(contact.profile?.displayName||'contact')}</span><input name="displayName" maxlength="80" required value="${esc(contact.displayName)}"></label><button class="contact-save" type="submit" aria-label="Save contact name">Save</button></form>`).join('')||'<div class="settings-empty">No contacts yet.</div>'}</div>
        ${available.length?`<form id="add-contact-form" class="add-contact"><label class="field-label">Add someone already on this demo<select name="profileId">${available.map(item=>`<option value="${esc(item.id)}">${esc(item.displayName)}</option>`).join('')}</select></label><button class="secondary-btn" type="submit">Add person</button></form>`:'<p class="settings-empty">All available profiles are already in your contacts.</p>'}
      </section>
      <section class="settings-section create-profile-section"><div class="settings-section-heading"><span class="section-index">06</span><div><h3>Add a profile</h3><p>Use another browser session to try a separate identity.</p></div></div><form id="create-profile-form" class="add-contact"><label class="field-label">Name<input name="displayName" maxlength="80" required placeholder="For example, Nani"></label><button class="secondary-btn" type="submit">Create profile</button></form></section>
      <p class="prototype-note">Profiles in this demo are not password-protected accounts. Transcripts are approximate, and a voice recording can always be sent without one.</p>
    </section>
  </div>`;
}
