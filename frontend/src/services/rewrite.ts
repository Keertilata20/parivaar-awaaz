// @ts-nocheck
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

const devanagariMap={
  'अ':'a','आ':'aa','इ':'i','ई':'ee','उ':'u','ऊ':'oo','ऋ':'ri','ए':'e','ऐ':'ai','ओ':'o','औ':'au',
  'क':'k','ख':'kh','ग':'g','घ':'gh','ङ':'ng','च':'ch','छ':'chh','ज':'j','झ':'jh','ञ':'ny',
  'ट':'t','ठ':'th','ड':'d','ढ':'dh','ण':'n','त':'t','थ':'th','द':'d','ध':'dh','न':'n',
  'प':'p','फ':'ph','ब':'b','भ':'bh','म':'m','य':'y','र':'r','ल':'l','व':'v','श':'sh','ष':'sh','स':'s','ह':'h',
  'ा':'aa','ि':'i','ी':'ee','ु':'u','ू':'oo','ृ':'ri','े':'e','ै':'ai','ो':'o','ौ':'au',
  'ं':'n','ँ':'n','ः':'h','़':'','्':'','़':'','ॐ':'om',
};
export function transliterateDevanagari(text=''){
  const chars=Array.from(String(text));let output='';
  const consonants=new Set(Array.from('कखगघङचछजझञटठडढणतथदधनपफबभमयरलवशषसह'));
  const matras=new Set(Array.from('ािीुूृेैोौ'));
  for(let i=0;i<chars.length;i++){
    const char=chars[i];
    if(consonants.has(char)){
      output+=devanagariMap[char];
      const next=chars[i+1];
      if(matras.has(next)){output+=devanagariMap[next];i++;}
      else if(next==='्'){i++;}
      else output+='a';
      continue;
    }
    output+=devanagariMap[char]??char;
  }
  return output;
}
