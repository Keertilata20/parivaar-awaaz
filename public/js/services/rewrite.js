const demoFallbacks = [
  { match:/kal evening tak pahunch jaunga/i, text:'मम्मी, कल शाम तक पहुँच जाऊँगा। सच में, चिंता मत करो।' },
  { match:/medicine ka parcel/i, text:'मम्मी, दवा का पार्सल भेज दिया है। उसकी जानकारी फ़ोन पर आ जाएगी।' },
  { match:/doctor ke paas 11/i, text:'कल डॉक्टर के पास 11 बजे चलना है।' },
];

export async function adaptMessage(original, fallback = '') {
  try {
    const response = await fetch('/api/rewrite', {
      method:'POST', headers:{'Content-Type':'application/json'},
      body:JSON.stringify({ text:original }), signal:AbortSignal.timeout(5000),
    });
    const data = await response.json();
    if (data.text) return { text:data.text, source:'ai', approximate:false };
  } catch (_) {}
  const known = demoFallbacks.find(item => item.match.test(original));
  if (known) return { text:known.text, source:'demo', approximate:false };
  if (fallback) return { text:fallback, source:'preset', approximate:false };
  return { text:'', source:'original', approximate:true };
}
