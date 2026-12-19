/*
 * The 収 stamp landing (logging a harvest): a soft thunk and a tiny buzz, the one moment in the app that's
 * meant to feel like something. The sound is made here with Web Audio (no sound file): a low tone dropping
 * fast, and a short low burst of noise for the paper. On an iPhone it stays silent with the ringer switch
 * off (Web Audio follows it); Settings › "Sound when stamping a harvest" turns it off anywhere. The buzz is
 * Android's (iPhones don't let web pages vibrate).
 *
 * Browsers only let a page make sound from a tap: `readyStampSound` is called in the tap that saves the
 * harvest, and `stampLanded` when the stamp meets the paper, a moment later.
 */

let audio: AudioContext | null = null;

/** In the tap that will end with a stamp: wakes the audio so the thunk may play when it lands. */
export function readyStampSound(): void {
  try {
    audio ??= new AudioContext();
    if (audio.state === "suspended") void audio.resume();
  } catch {
    // No Web Audio here: the stamp lands quietly.
  }
}

/** The stamp has met the paper: the thunk (if wanted, and the audio was readied) and the buzz. */
export function stampLanded(sound: boolean): void {
  if (typeof navigator !== "undefined") navigator.vibrate?.(14);
  if (!sound || !audio || audio.state !== "running") return;
  try {
    const t = audio.currentTime;
    // The body: wood on paper, not a beep. A low tone that drops away in a fifth of a second.
    const tone = audio.createOscillator();
    tone.type = "sine";
    tone.frequency.setValueAtTime(150, t);
    tone.frequency.exponentialRampToValueAtTime(55, t + 0.12);
    const toneGain = audio.createGain();
    toneGain.gain.setValueAtTime(0.0001, t);
    toneGain.gain.exponentialRampToValueAtTime(0.32, t + 0.006);
    toneGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.18);
    tone.connect(toneGain).connect(audio.destination);
    tone.start(t);
    tone.stop(t + 0.2);
    // The paper: 50 ms of noise, fading, kept low.
    const length = Math.floor(audio.sampleRate * 0.05);
    const buffer = audio.createBuffer(1, length, audio.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / length) ** 2;
    const noise = audio.createBufferSource();
    noise.buffer = buffer;
    const low = audio.createBiquadFilter();
    low.type = "lowpass";
    low.frequency.value = 900;
    const noiseGain = audio.createGain();
    noiseGain.gain.value = 0.16;
    noise.connect(low).connect(noiseGain).connect(audio.destination);
    noise.start(t);
  } catch {
    // A sound that can't be made is left out.
  }
}

/** When the heavy press meets the paper: 45% into its 760 ms (globals.css inkpress-heavy). */
export const STAMP_LANDS_MS = 340;
