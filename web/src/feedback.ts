import { useEffect, useState } from "react";
import type { Change } from "./changes";

export type Cue = "gain" | "loss" | "go" | "win";
export type Setting = "sound" | "vibration";

/** Frequencies in hertz, played one after another. */
const NOTES: Record<Cue, number[]> = {
  gain: [660, 880],
  loss: [330, 247],
  go: [523, 659, 784, 1047],
  win: [523, 523, 523, 698, 880, 1047],
};
/** Milliseconds on, off, on… */
const PULSES: Record<Cue, number[]> = {
  gain: [40],
  loss: [30, 60, 30],
  go: [40, 40, 40, 40, 120],
  win: [80, 60, 80, 60, 250],
};
const NOTE_SECONDS = 0.11;

export const canVibrate = () => "vibrate" in navigator;

/**
 * What a change should sound like on this phone, or null for silence. A phone
 * that belongs to one player only reacts to that player's money.
 */
export function cueFor(change: Pick<Change, "deltas" | "go">, me: number | null): Cue | null {
  const own = me === null ? change.deltas : [change.deltas[me]];
  if (me === null ? change.go.length > 0 : change.go.includes(me)) return "go";
  if (own.some((delta) => delta > 0)) return "gain";
  return own.some((delta) => delta < 0) ? "loss" : null;
}

const key = (setting: Setting) => `monopoly-banker-${setting}`;

function isOn(setting: Setting): boolean {
  try {
    return localStorage.getItem(key(setting)) === "on";
  } catch {
    return false;
  }
}

export function useSetting(setting: Setting): [on: boolean, change: (on: boolean) => void] {
  const [on, setOn] = useState(() => isOn(setting));
  return [on, (next) => {
    try {
      localStorage.setItem(key(setting), next ? "on" : "off");
    } catch {
      return; // Storage is blocked, and the setting is read from there.
    }
    setOn(next);
    if (next) play("gain", setting);
  }];
}

let audio: AudioContext | undefined;

/** Browsers only allow sound after a tap, so every tap makes sure it is ready. */
export function useAudioUnlock() {
  useEffect(() => {
    const unlock = () => { if (isOn("sound")) void wake(); };
    document.addEventListener("click", unlock);
    return () => document.removeEventListener("click", unlock);
  }, []);
}

function wake(): AudioContext {
  audio ??= new AudioContext();
  if (audio.state !== "running") audio.resume().catch(() => {});
  return audio;
}

/** Plays a cue through whichever settings are on, or only through the given one. */
export function play(cue: Cue, only?: Setting) {
  if (only !== "sound" && isOn("vibration") && canVibrate()) navigator.vibrate(PULSES[cue]);
  if (only === "vibration" || !isOn("sound")) return;
  // Without a tap since the page opened, a sound would be held back and play late.
  if (!only && audio?.state !== "running") return;

  const context = wake();
  NOTES[cue].forEach((frequency, i) => {
    const start = context.currentTime + i * NOTE_SECONDS;
    const tone = context.createOscillator();
    const volume = context.createGain();
    tone.type = "triangle";
    tone.frequency.value = frequency;
    volume.gain.setValueAtTime(0.0001, start);
    volume.gain.exponentialRampToValueAtTime(0.25, start + 0.015);
    volume.gain.exponentialRampToValueAtTime(0.0001, start + NOTE_SECONDS * 1.8);
    tone.connect(volume).connect(context.destination);
    tone.start(start);
    tone.stop(start + NOTE_SECONDS * 2);
  });
}
