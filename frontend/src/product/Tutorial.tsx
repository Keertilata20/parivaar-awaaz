import { useEffect, useRef, useState } from 'react';
import { getSpeechDiagnostics, prepareHindiVoice, speak, speechSupport, stopSpeaking, subscribeSpeechDiagnostics } from '../services/speech.js';
import './Tutorial.css';

type Chapter = { title:string; short:string; narration:string[]; steps:string[]; visual:'profile'|'family'|'conversation'|'record'|'listen'|'reply'; videoStart:number };
type SpeechDiagnostics = { ttsAvailable:boolean; voiceCount:number; voices:{name:string;lang:string;default:boolean;localService:boolean|null}[]; selectedHindiVoice:{name:string;lang:string;default:boolean;localService:boolean|null}|null; selection:string; lastPlaybackError:string|null };
const chapters:Chapter[]=[
  {title:'अपनी प्रोफ़ाइल बनाएँ',short:'पहचान',narration:['अपना नाम लिखें, ताकि परिवार आपको पहचान सके।','चाहें तो अपनी फ़ोटो जोड़ें। फिर शुरू करें दबाएँ।'],steps:['अपना नाम लिखें','फ़ोटो चाहें तो जोड़ें','शुरू करें दबाएँ'],visual:'profile',videoStart:0},
  {title:'परिवार से जुड़ें',short:'जुड़ें',narration:['अपना परिवार कोड बातचीत सूची में मिलेगा।','उसे अपने परिवार के सदस्य को भेजें। उनका कोड डालकर बातचीत शुरू करें।'],steps:['अपना कोड कॉपी करें','परिवार से उनका कोड लें','कोड डालकर बातचीत शुरू करें'],visual:'family',videoStart:18},
  {title:'बातचीत शुरू करें',short:'बातचीत',narration:['बातचीत सूची में किसी अपने का नाम चुनें।','उनकी बातचीत यहाँ खुल जाएगी। आप लिख सकते हैं या बोल सकते हैं।'],steps:['अपनों की सूची देखें','किसी नाम पर दबाएँ','बातचीत खुल गई'],visual:'conversation',videoStart:36},
  {title:'बोलकर संदेश भेजें',short:'बोलें',narration:['आवाज़ रिकॉर्ड करने के लिए बोलकर जवाब दें दबाएँ।','माइक की अनुमति दें, फिर अपनी बात बोलें और रोकें दबाएँ।','रिकॉर्डिंग सुनें। चाहें तो फिर रिकॉर्ड करें, या आवाज़ भेजें दबाएँ।'],steps:['माइक की अनुमति दें','बोलें, फिर रोकें दबाएँ','सुनें, हटाएँ या फिर रिकॉर्ड करें','आवाज़ भेजें दबाएँ'],visual:'record',videoStart:54},
  {title:'संदेश सुनें',short:'सुनें',narration:['आवाज़ संदेश में चलाएँ दबाकर मूल रिकॉर्डिंग सुनें।','लिखावट दिखे तो वह अनुमानित है। असली संदेश रिकॉर्डिंग है।'],steps:['नया आवाज़ संदेश देखें','मूल आवाज़ चलाएँ','लिखावट वैकल्पिक है'],visual:'listen',videoStart:86},
  {title:'जवाब दें',short:'जवाब',narration:['सुनने के बाद नीचे बोलकर जवाब दें दबाएँ।','अपनी बात रिकॉर्ड करके सुनें, और तैयार हों तो भेजें।'],steps:['बोलकर जवाब दें दबाएँ','रिकॉर्डिंग सुनकर जाँचें','आवाज़ भेजें दबाएँ'],visual:'reply',videoStart:108},
];

export function Tutorial({onClose,videoSrc,captionSrc}:{onClose:()=>void;videoSrc?:string;captionSrc?:string}){
  const [index,setIndex]=useState(()=>Math.max(0,Math.min(chapters.length-1,Number(sessionStorage.getItem('parivaar-tutorial-chapter')||0))));
  const [playing,setPlaying]=useState(false),[paused,setPaused]=useState(false),[muted,setMuted]=useState(false),[caption,setCaption]=useState(-1),[speechNotice,setSpeechNotice]=useState(''),[practice,setPractice]=useState(false),[practiceState,setPracticeState]=useState<'ready'|'recording'|'review'|'sent'>('ready');
  const [speechDiagnostics,setSpeechDiagnostics]=useState<SpeechDiagnostics>(()=>getSpeechDiagnostics() as SpeechDiagnostics),[voiceReadiness,setVoiceReadiness]=useState<'discovering'|'ready'|'unavailable'>(()=>getSpeechDiagnostics().selectedHindiVoice?'ready':'discovering');
  const run=useRef(0),video=useRef<HTMLVideoElement>(null),screen=useRef<HTMLElement>(null);
  const chapter=chapters[index];
  useEffect(()=>{sessionStorage.setItem('parivaar-tutorial-chapter',String(index));},[index]);
  useEffect(()=>()=>{run.current++;stopSpeaking();},[]);
  useEffect(()=>{
    let mounted=true;
    const unsubscribe=subscribeSpeechDiagnostics((diagnostics:SpeechDiagnostics)=>{
      if(!mounted)return;
      setSpeechDiagnostics(diagnostics);
      if(diagnostics.selectedHindiVoice){setVoiceReadiness('ready');setSpeechNotice('');}
    });
    setVoiceReadiness('discovering');
    void prepareHindiVoice().then(result=>{
      if(!mounted)return;
      const current=getSpeechDiagnostics() as SpeechDiagnostics;
      setSpeechDiagnostics(current);
      setVoiceReadiness(current.selectedHindiVoice?'ready':'unavailable');
      if(!current.selectedHindiVoice)setSpeechNotice(result.reason==='unsupported'?'इस ब्राउज़र में speechSynthesis उपलब्ध नहीं है। वेबसाइट को हिन्दी आवाज़ों की सूची नहीं मिल सकती।':`वेबसाइट को हिन्दी आवाज़ नहीं मिली (${current.voiceCount} आवाज़ें मिलीं)। नीचे आवाज़ जाँच विवरण देखें।`);
    });
    return()=>{mounted=false;unsubscribe();};
  },[]);
  useEffect(()=>{screen.current?.focus();const closeOnEscape=(event:KeyboardEvent)=>{if(event.key==='Escape'){stop();onClose();}};window.addEventListener('keydown',closeOnEscape);return()=>window.removeEventListener('keydown',closeOnEscape);},[]);
  useEffect(()=>{setCaption(-1);setSpeechNotice('');if(video.current&&videoSrc)video.current.currentTime=chapter.videoStart;},[index,chapter.videoStart,videoSrc]);

  async function play(){
    if(voiceReadiness!=='ready'){
      setSpeechNotice(voiceReadiness==='discovering'?'हिन्दी आवाज़ों की सूची जाँची जा रही है। थोड़ी देर में फिर कोशिश करें।':'वेबसाइट को हिन्दी आवाज़ नहीं मिली। मूल लिखे हुए निर्देश और दृश्य उपलब्ध हैं।');
      return;
    }
    const id=++run.current;setPlaying(true);setPaused(false);setSpeechNotice('');
    if(muted){setPlaying(false);return;}
    for(let i=0;i<chapter.narration.length;i++){
      if(id!==run.current)return;
      setCaption(i);
      const result=await speak(chapter.narration[i],{lang:'hi-IN',rate:.88});
      if(id!==run.current)return;
      if(result.status==='no-voice'){setSpeechNotice(`वेबसाइट को हिन्दी आवाज़ नहीं मिली (${getSpeechDiagnostics().voiceCount} आवाज़ें सूचीबद्ध हैं)। यह Android TTS इंस्टॉल न होने का प्रमाण नहीं है।`);setVoiceReadiness('unavailable');break;}
      if(result.status==='failed'){setSpeechNotice(speechSupport().tts?`ब्राउज़र हिन्दी आवाज़ नहीं चला सका (${result.reason||'unknown error'}). आवाज़ जाँच विवरण देखें।`:'इस ब्राउज़र में speechSynthesis उपलब्ध नहीं है। लिखे हुए निर्देश और दृश्य उपलब्ध हैं।');break;}
    }
    if(id===run.current){setPlaying(false);setPaused(false);setCaption(-1);}
  }
  function pause(){if(!('speechSynthesis'in window))return;window.speechSynthesis.pause();setPaused(true);}
  function resume(){if(!('speechSynthesis'in window))return;window.speechSynthesis.resume();setPaused(false);}
  function stop(){run.current++;stopSpeaking();setPlaying(false);setPaused(false);setCaption(-1);}
  function move(next:number){stop();setIndex(Math.max(0,Math.min(chapters.length-1,next)));}
  function toggleMute(){if(!muted){stop();setMuted(true);}else setMuted(false);}
  function practiceAction(action:'advance'|'discard'='advance'){if(action==='discard'){setPracticeState('ready');return;}setPracticeState(current=>current==='ready'?'recording':current==='recording'?'review':current==='review'?'sent':'ready');}

  return <main ref={screen} className="tutorial-screen" role="dialog" aria-modal="true" aria-labelledby="tutorial-title" tabIndex={-1}>
    <header className="tutorial-top"><a className="brand" href="#tutorial" onClick={event=>event.preventDefault()}><span className="brand-icon">◖))</span><span><strong>Parivaar Awaaz</strong><small>Communication without barriers.</small></span></a><button className="tutorial-exit" onClick={()=>{stop();onClose();}}>बातचीत पर लौटें <span aria-hidden>×</span></button></header>
    <div className="tutorial-layout">
      <aside className="tutorial-index"><p className="eyebrow">पहली बार यहाँ?</p><h1 id="tutorial-title">आइए, साथ शुरू करें।</h1><p className="tutorial-intro">देखें कि परिवार से बोलकर कैसे जुड़ें। अपनी गति से सीखें।</p><nav aria-label="ट्यूटोरियल अध्याय">{chapters.map((item,i)=><button key={item.short} className={i===index?'current':''} onClick={()=>move(i)}><span className="chapter-number">{String(i+1).padStart(2,'0')}</span><span>{item.title}</span>{i===index&&<i aria-label="चालू अध्याय"/>}</button>)}</nav><button className={`practice-toggle ${practice?'enabled':''}`} onClick={()=>{const next=!practice;setPractice(next);setPracticeState('ready');if(next)move(3);}}> {practice?'✓ अभ्यास चालू है':'अभ्यास करके देखें'}</button><small className="practice-disclaimer">अभ्यास में कुछ भेजा या रिकॉर्ड नहीं होता।</small></aside>
      <section className="tutorial-player" aria-label="अध्याय प्रदर्शन">
        <div className="tutorial-player-head"><span className="eyebrow">अध्याय {index+1} / {chapters.length}</span><span className="tutorial-progress-label">{chapter.short}</span></div>
        <div className="tutorial-stage" key={chapter.visual}>
          {videoSrc&&!practice?<video ref={video} className="tutorial-video" controls playsInline preload="metadata"><source src={videoSrc}/>{captionSrc&&<track kind="captions" src={captionSrc} srcLang="hi" label="हिन्दी" default/>}आपका ब्राउज़र यह वीडियो नहीं चला सकता।</video>:<ProductDemo kind={chapter.visual} practice={practice} state={practiceState} onPractice={practiceAction}/>}
          <div className="demo-caption" aria-live="polite">{caption>=0?chapter.narration[caption]:chapter.steps[0]}</div>
        </div>
        <div className="tutorial-controls"><div className="tutorial-chapter-title"><h2>{chapter.title}</h2><p>{chapter.steps.join(' · ')}</p></div><div className="tutorial-actions"><button className="tutorial-icon" disabled={voiceReadiness!=='ready'} onClick={()=>void play()} aria-label="अध्याय फिर सुनें" title="फिर सुनें">↺</button>{playing?(paused?<button className="tutorial-play" onClick={resume}>▶ जारी रखें</button>:<button className="tutorial-play" onClick={pause}>Ⅱ रोकें</button>):<button className="tutorial-play" disabled={voiceReadiness!=='ready'} onClick={()=>void play()}>{voiceReadiness==='discovering'?'हिन्दी आवाज़ जाँच रहे हैं…':voiceReadiness==='unavailable'?'हिन्दी आवाज़ नहीं मिली':'▶ सुनें'}</button>}<button className={`tutorial-icon ${muted?'muted':''}`} onClick={toggleMute} aria-label={muted?'आवाज़ चालू करें':'आवाज़ बंद करें'} title={muted?'आवाज़ चालू करें':'आवाज़ बंद करें'}>{muted?'◌':'♫'}</button></div></div>
        {speechNotice&&<p className="tutorial-notice" role="status">{speechNotice}</p>}
        <div className="tutorial-bottom"><button className="button secondary" disabled={index===0} onClick={()=>move(index-1)}>← पिछला</button><div className="tutorial-dots" aria-label={`अध्याय ${index+1} में से ${chapters.length}`}>{chapters.map((item,i)=><button key={item.short} aria-label={`अध्याय ${i+1}: ${item.title}`} className={i===index?'selected':''} onClick={()=>move(i)}/>)}</div><button className="button primary" disabled={index===chapters.length-1} onClick={()=>move(index+1)}>अगला →</button></div>
        <div className="tutorial-caption" aria-live="polite"><span>साथ-साथ समझें</span>{chapter.narration[caption<0?0:caption]}</div>
        <details className="speech-diagnostics"><summary>आवाज़ जाँच विवरण</summary><div><p><b>speechSynthesis:</b> {speechDiagnostics.ttsAvailable?'उपलब्ध':'उपलब्ध नहीं'} · <b>सूची में आवाज़ें:</b> {speechDiagnostics.voiceCount}</p><p><b>चुनी हिन्दी आवाज़:</b> {speechDiagnostics.selectedHindiVoice?`${speechDiagnostics.selectedHindiVoice.name} · ${speechDiagnostics.selectedHindiVoice.lang} · default ${speechDiagnostics.selectedHindiVoice.default}`:'कोई hi-* voice browser को नहीं मिली'}</p><p><b>चयन:</b> {speechDiagnostics.selection}</p><ul>{speechDiagnostics.voices.map((voice,i)=><li key={`${voice.name}-${voice.lang}-${i}`}>{voice.name} · {voice.lang} · default {String(voice.default)} · localService {String(voice.localService)}</li>)}</ul><p><b>पिछली playback error:</b> {speechDiagnostics.lastPlaybackError||'कोई नहीं'}</p></div></details>
      </section>
    </div>
  </main>;
}

function ProductDemo({kind,practice,state,onPractice}:{kind:Chapter['visual'];practice:boolean;state:'ready'|'recording'|'review'|'sent';onPractice:(action?:'advance'|'discard')=>void}){
  const [step,setStep]=useState(0),[demoState,setDemoState]=useState<'ready'|'recording'|'review'|'sent'>('ready');
  useEffect(()=>{setStep(0);setDemoState('ready');},[kind]);
  const stage=practice?state:demoState;
  function advanceDemo(){setDemoState(current=>current==='ready'?'recording':current==='recording'?'review':current==='review'?'sent':'ready');}
  const titles:Record<Chapter['visual'],string>={profile:'आपकी पहचान',family:'परिवार से जुड़ें',conversation:'बातचीत',record:'आवाज़ संदेश',listen:'आपके लिए आवाज़',reply:'आपका जवाब'};
  return <div className={`demo-product demo-${kind} ${practice?'is-practice':''}`}>
    <div className={practice?'practice-banner':'demo-banner'}>{practice?'अभ्यास · कोई रिकॉर्डिंग या संदेश नहीं भेजा जाएगा':'देखें · यह केवल प्रदर्शन है'}</div>
    <div className="demo-window-bar"><span/><span/><span/><b>Parivaar Awaaz</b></div>
    <div className="demo-window-content"><aside className="demo-rail"><span className="demo-logo">◖))</span><i/><i/><i/></aside><div className="demo-main"><div className="demo-topline"><span>आपका परिवार</span><span className="demo-avatar">{kind==='profile'?'आप':'म'}</span></div><h3>{titles[kind]}</h3>
      {kind==='profile'&&<div className="demo-card"><label>आपको किस नाम से बुलाएँ?</label><div className="demo-input">{step?'मीरा':'आपका नाम'}<b>⌁</b></div><div className="demo-photo"><span>＋</span> आपकी फ़ोटो (चाहें तो)</div><button onClick={()=>setStep(value=>value?0:1)}>{step?'शुरू करें ✓':'नाम लिखें'}</button></div>}
      {kind==='family'&&<div className="demo-card"><label>आपका परिवार कोड</label><div className="demo-code">parivaar · 48K2 <button onClick={()=>setStep(value=>value?0:1)}>{step?'कॉपी हुआ ✓':'कॉपी करें'}</button></div><div className="demo-input">परिवार का कोड</div><button onClick={()=>setStep(value=>value?0:1)}>{step?'बातचीत खुल गई ✓':'बातचीत शुरू करें ↗'}</button></div>}
      {kind==='conversation'&&<div className="demo-chat"><button className={`demo-contact-pick ${step?'chosen':''}`} onClick={()=>setStep(value=>value?0:1)}><span className="demo-avatar">म</span><span><b>माँ</b><small>{step?'बातचीत खुली है':'हाल की बातचीत · आवाज़ संदेश'}</small></span><span>›</span></button>{step?<><div className="demo-message incoming">नमस्ते, कैसे हो?<small>मूल संदेश सुनें</small></div><div className="demo-message outgoing">मैं ठीक हूँ।<small>भेज दिया</small></div><div className="demo-message incoming">♫ आवाज़ संदेश <small>▶ सुनें</small></div></>:<p className="demo-pick-hint">बातचीत खोलने के लिए नाम चुनें।</p>}</div>}
      {kind==='record'&&<div className="demo-card demo-record-card"><span className={`demo-mic ${stage==='recording'?'active':''}`}>♩</span><strong>{stage==='recording'?'आपकी आवाज़ रिकॉर्ड हो रही है':stage==='review'?'सुनें और तय करें':stage==='sent'?'आवाज़ भेज दी ✓':'अपनी बात बोलें'}</strong><small>{stage==='recording'?'0:08 सेकंड':'रिकॉर्ड करने के लिए दबाएँ'}</small>{stage==='recording'&&<div className="demo-wave">▂▄▆▃▇▄▂▅▇▃▆</div>}{stage==='review'&&<div className="demo-review">▶ ━━━━━━━ 0:08<br/><small>लिखावट वैकल्पिक है</small></div>}<div className="demo-buttons">{practice?stage==='review'?<><button onClick={()=>onPractice('discard')}>हटाएँ</button><button className="demo-saffron" onClick={()=>onPractice()}>आवाज़ भेजें</button></>:<button onClick={()=>onPractice()}>{stage==='ready'?'रिकॉर्ड शुरू करें':stage==='recording'?'रोकें':'फिर अभ्यास करें'}</button>:stage==='review'?<><button onClick={()=>setDemoState('ready')}>हटाएँ</button><button className="demo-saffron" onClick={advanceDemo}>आवाज़ भेजें</button></>:<button onClick={advanceDemo}>{stage==='ready'?'रिकॉर्ड शुरू करें':stage==='recording'?'रोकें':'फिर देखें'}</button>}</div></div>}
      {kind==='listen'&&<div className="demo-card demo-listen-card"><div className="demo-sender"><span className="demo-avatar">म</span><span><b>माँ</b><small>आपके अपने</small></span></div><div className="demo-original"><b>♫ मूल आवाज़</b><button onClick={()=>setStep(value=>value+1)}>{step%2?'Ⅱ सुन रहे हैं':'▶ सुनें'}</button><div className="demo-wave">▂▄▆▃▇▄▂▅</div></div><p>कल घर जल्दी आ जाना।<small>अनुमानित लिखावट · आवाज़ ही असली संदेश है</small></p></div>}
      {kind==='reply'&&<div className="demo-card demo-reply-card"><div className="demo-message incoming">माँ का आवाज़ संदेश <small>✓ सुन लिया</small></div><div className="demo-mic">♩</div><strong>{step?'आपका जवाब तैयार है':'जवाब बोलकर दें'}</strong><button onClick={()=>setStep(value=>value+1)}>{step?'आवाज़ भेज दी ✓':'बोलकर जवाब दें'}</button></div>}
    </div></div></div>
  ;
}
