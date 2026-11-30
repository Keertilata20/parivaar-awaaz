export const HINDI_TTS_UNAVAILABLE_MESSAGE: string;
export type BrowserVoice = { name?:string; lang?:string; default?:boolean; localService?:boolean };
export function voiceLanguage(voice:BrowserVoice):string;
export function selectHindiVoice(voices?:BrowserVoice[]):BrowserVoice|null;
export function readVoices(engine:SpeechSynthesis|undefined|null):SpeechSynthesisVoice[];
export function waitForHindiVoice(engine:SpeechSynthesis|undefined|null, options?:{timeoutMs?:number;pollMs?:number;onVoices?:(voices:SpeechSynthesisVoice[])=>void}):Promise<{voice:SpeechSynthesisVoice|null;voices:SpeechSynthesisVoice[];reason:string}>;
export function configureHindiUtterance<T extends SpeechSynthesisUtterance>(utterance:T,voice:SpeechSynthesisVoice,rate?:number):T;
