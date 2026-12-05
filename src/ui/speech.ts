// Speaks Norwegian with the browser's speech synthesis. The button is only
// shown when a Norwegian (nb-NO) voice exists; cards work fully without it.

import { useEffect, useState } from 'react';

function findNorwegianVoice(): SpeechSynthesisVoice | null {
  if (typeof speechSynthesis === 'undefined') return null;
  const voices = speechSynthesis.getVoices();
  const norm = (l: string) => l.toLowerCase().replace('_', '-');
  return (
    voices.find((v) => norm(v.lang) === 'nb-no') ??
    voices.find((v) => norm(v.lang).startsWith('nb')) ??
    voices.find((v) => norm(v.lang) === 'no-no' || norm(v.lang) === 'no') ??
    null
  );
}

/** The Norwegian voice, or null if none (voices may load late, so this updates). */
export function useNorwegianVoice(): SpeechSynthesisVoice | null {
  const [voice, setVoice] = useState<SpeechSynthesisVoice | null>(findNorwegianVoice);
  useEffect(() => {
    if (typeof speechSynthesis === 'undefined') return;
    const update = () => setVoice(findNorwegianVoice());
    speechSynthesis.addEventListener('voiceschanged', update);
    update();
    return () => speechSynthesis.removeEventListener('voiceschanged', update);
  }, []);
  return voice;
}

export function speak(text: string, voice: SpeechSynthesisVoice): void {
  speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text);
  u.voice = voice;
  u.lang = voice.lang;
  u.rate = 0.9;
  speechSynthesis.speak(u);
}
