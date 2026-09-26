// ---------------------------------------------------------------------------
// Notification sounds
//
// Short, local tones for the booking events a Mate or a passenger cares about
// while the app is open. They are generated WAV files bundled with the app
// (assets/sounds/*.wav) — no remote URLs, no downloads, no third-party audio.
//
// This is deliberately NOT push notification infrastructure: sounds only play
// while one of our live Firestore listeners is mounted. (Background push is a
// later phase.)
//
// Two rules keep it feeling professional instead of noisy:
//
//   1. Four sounds only, reused across events: "request", "success",
//      "alert", "complete".
//   2. `playSoundOnce` remembers an event key (for example
//      `booking:ABC123:confirmed`) and plays it at most once per app session,
//      so a Firestore snapshot storm or two screens observing the same booking
//      can never produce a double sound.
//
// Audio resources: at most four small players exist, created lazily on first
// use and reused afterwards — that is what keeps playback latency-free. They
// are never created per render. `releaseSounds()` drops them all (teardown /
// tests) and the next `playSound` simply recreates what it needs.
//
// Playback is best-effort: a device with audio trouble must still show toasts
// and banners, so nothing here ever throws to the caller.
// ---------------------------------------------------------------------------

import { createAudioPlayer, setAudioModeAsync, type AudioPlayer } from "expo-audio";

import type { BookingStatus } from "../types/models";

export type SoundKind = "request" | "success" | "alert" | "complete";

const SOURCES: Record<SoundKind, number> = {
  /** Two rising pips — a new booking request needs an answer. */
  request: require("../../assets/sounds/request.wav"),
  /** Short rising pair — accepted, or payment verified. */
  success: require("../../assets/sounds/success.wav"),
  /** Low descending pair — declined, expired, released. */
  alert: require("../../assets/sounds/alert.wav"),
  /** Three-note rise — the ride is finished. */
  complete: require("../../assets/sounds/complete.wav"),
};

const players: Partial<Record<SoundKind, AudioPlayer>> = {};

/** Event keys already announced in this app session (bounded, oldest first). */
const announcedEvents = new Set<string>();
const MAX_REMEMBERED_EVENTS = 100;

let audioModeConfigured = false;

/** Audio is allowed to sound even with the ringer off, and ducks other audio. */
function configureAudioModeOnce(): void {
  if (audioModeConfigured) return;
  audioModeConfigured = true;
  setAudioModeAsync({ playsInSilentMode: true, interruptionMode: "duckOthers" }).catch(
    (error) => {
      // Leave the flag unset so the next sound tries again.
      audioModeConfigured = false;
      console.warn("[sound] could not set the audio mode:", error);
    }
  );
}

function getPlayer(kind: SoundKind): AudioPlayer {
  const existing = players[kind];
  if (existing) return existing;
  const player = createAudioPlayer(SOURCES[kind]);
  players[kind] = player;
  return player;
}

/** Play one of the four tones. Never throws; safe to call from callbacks. */
export function playSound(kind: SoundKind): void {
  try {
    configureAudioModeOnce();
    const player = getPlayer(kind);
    // These tones are shorter than a second: rewind so a repeat plays from the
    // start instead of sitting at the end of the previous playback.
    player.seekTo(0).catch(() => {});
    player.play();
  } catch (error) {
    console.warn(`[sound] could not play "${kind}":`, error);
  }
}

/**
 * Play a tone at most once per event key.
 *
 * The key must identify the *event*, not the screen: `bookingId + status` (or
 * `mate-booking:<id>:<status>` on the Mate side). Two screens observing the
 * same change therefore still produce exactly one sound.
 */
export function playSoundOnce(eventKey: string, kind: SoundKind): void {
  if (announcedEvents.has(eventKey)) return;

  announcedEvents.add(eventKey);
  if (announcedEvents.size > MAX_REMEMBERED_EVENTS) {
    const oldest = announcedEvents.values().next().value;
    if (oldest !== undefined) announcedEvents.delete(oldest);
  }

  playSound(kind);
}

/**
 * Which tone a booking status change deserves (null = stay silent).
 *
 * Kept here so the passenger map, the checkout and any future screen agree on
 * what each event sounds like instead of each inventing its own mapping.
 * A passenger ending their own booking needs no alarm, hence `cancelledBy`.
 */
export function bookingStatusSound(
  status: BookingStatus | string | undefined,
  cancelledBy?: string
): SoundKind | null {
  switch (status) {
    case "awaiting_payment":
    case "confirmed":
      return "success";
    case "cancelled":
      return cancelledBy === "passenger" ? null : "alert";
    case "expired":
      return "alert";
    case "completed":
      return "complete";
    default:
      // `pending` and `picked_up` are quiet on purpose.
      return null;
  }
}

/** Release every cached player. The next play recreates what it needs. */
export function releaseSounds(): void {
  for (const kind of Object.keys(players) as SoundKind[]) {
    try {
      players[kind]?.remove();
    } catch (error) {
      console.warn(`[sound] could not release "${kind}":`, error);
    }
    delete players[kind];
  }
}
