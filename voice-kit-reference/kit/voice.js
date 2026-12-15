// Voice in (mic -> text) and voice out (Listen button) for English, Roman Urdu and Urdu. No libraries.
//
//   import { attachMic, listenButton, LABELS } from './voice.js';
//   attachMic(micButton, textarea, { lang: 'en', apiBase: 'api/', onHint: (t) => hint.textContent = t });
//   answerBox.append(listenButton(answerText, 'roman_urdu', { lang: 'en' }));
//
// lang is the UI language: 'en' | 'ru' (Roman Urdu) | 'ur'. The server routes are POST {apiBase}transcribe
// (raw audio body, ?name=voice.webm&lang=..) -> {text}, and POST {apiBase}speak {text, language} -> audio/mpeg.

export const LABELS = {
  listen:      { en: 'Listen', ru: 'Sunein', ur: 'سنیں' },
  listen_wait: { en: 'Getting the voice…', ru: 'Awaaz aa rahi hai…', ur: 'آواز آ رہی ہے…' },
  listen_stop: { en: 'Stop', ru: 'Rokein', ur: 'روکیں' },
  listen_fail: { en: 'Could not play the voice right now. The written answer is above.', ru: 'Abhi awaaz nahi chal saki. Likha hua jawab upar hai.', ur: 'ابھی آواز نہیں چل سکی۔ لکھا ہوا جواب اوپر ہے۔' },
  listening:   { en: 'Listening… tap again to stop', ru: 'Sun raha hoon… rokne ke liye dobara dabayein', ur: 'سن رہا ہوں… روکنے کے لیے دوبارہ دبائیں' },
  transcribing:{ en: 'Writing down what you said…', ru: 'Aap ki baat likh raha hoon…', ur: 'آپ کی بات لکھ رہا ہوں…' },
  mic_denied:  { en: 'Microphone not allowed. Please type instead.', ru: 'Mic ki ijazat nahi mili. Likh kar poochein.', ur: 'مائیک کی اجازت نہیں ملی۔ لکھ کر پوچھیں۔' },
  speak:       { en: 'Speak', ru: 'Bol kar poochein', ur: 'بول کر پوچھیں' },
};
const L = (k, lang) => (LABELS[k] || {})[lang] || (LABELS[k] || {}).en || k;

function toast(msg) {   // replace with your app's own toast
  const t = document.createElement('div'); t.className = 'voice-toast'; t.textContent = msg;
  document.body.append(t); setTimeout(() => t.remove(), 4000);
}

// ---------------------------------------------------------------- mic: tap to record, tap again to stop
export function attachMic(btn, input, { lang = 'en', apiBase = 'api/', onHint = () => {}, onText } = {}) {
  let rec = null, chunks = [];
  btn.setAttribute('aria-label', L('speak', lang));
  btn.addEventListener('click', async () => {
    if (rec) { rec.stop(); return; }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      rec = new MediaRecorder(stream); chunks = [];
      rec.ondataavailable = (ev) => chunks.push(ev.data);
      rec.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        btn.classList.remove('rec'); rec = null;
        onHint(L('transcribing', lang));
        try {
          const blob = new Blob(chunks, { type: chunks[0]?.type || 'audio/webm' });
          // Safari records mp4, Firefox ogg, Chrome webm: tell Whisper which one it is.
          const ext = blob.type.includes('mp4') ? 'mp4' : blob.type.includes('ogg') ? 'ogg' : 'webm';
          const r = await fetch(`${apiBase}transcribe?name=voice.${ext}&lang=${lang}`,
            { method: 'POST', body: blob, headers: { 'Content-Type': blob.type || 'application/octet-stream' } });
          const j = await r.json();
          if (!r.ok) throw new Error(j.error || 'Voice not understood');
          input.value = j.text; input.dispatchEvent(new Event('input')); input.focus();
          if (onText) onText(j.text);
        } catch (err) { toast(err.message); }
        onHint('');
      };
      rec.start(); btn.classList.add('rec'); onHint(L('listening', lang));
    } catch { toast(L('mic_denied', lang)); }
  });
}

// ---------------------------------------------------------------- Listen: one voice at a time, click again stops
let playing = null;   // { audio, btn }
const label = (btn, icon, key, lang) => { btn.textContent = `${icon} ${L(key, lang)}`; };

export function listenButton(text, language, { lang = 'en', apiBase = 'api/', className = 'btn voice-listen' } = {}) {
  const btn = document.createElement('button');
  btn.type = 'button'; btn.className = className; label(btn, '🔊', 'listen', lang);
  btn.addEventListener('click', () => say(text, language, btn, { lang, apiBase }));
  return btn;
}

export async function say(text, language, btn, { lang = 'en', apiBase = 'api/' } = {}) {
  const wasMine = playing && playing.btn === btn;
  if (playing) { playing.audio.pause(); label(playing.btn, '🔊', 'listen', lang); playing = null; }
  if (wasMine) return;
  // Don't read citations like "(manual p.20)" aloud.
  const clean = String(text || '').replace(/\([^)]*p\.\s*\d+[^)]*\)/g, '').trim();
  label(btn, '⏳', 'listen_wait', lang);
  try {
    const r = await fetch(`${apiBase}speak`, { method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ text: clean, language }) });
    if (!r.ok) throw new Error('speech');
    const audio = new Audio(URL.createObjectURL(await r.blob()));
    playing = { audio, btn }; label(btn, '⏹', 'listen_stop', lang);
    audio.onended = () => { playing = null; label(btn, '🔊', 'listen', lang); };
    await audio.play();
  } catch {
    playing = null; label(btn, '🔊', 'listen', lang); toast(L('listen_fail', lang));
  }
}
