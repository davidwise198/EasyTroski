import { useEffect } from "react";
import { AppState } from "react-native";

import { touchDriverPresence } from "../services/transport";

/** How often an online driver refreshes their presence while in the foreground. */
export const PRESENCE_HEARTBEAT_MS = 30_000;

/**
 * Keeps an online driver's presence believable while the app is open.
 *
 * The GPS watcher is movement-driven, so a stationary driver may not produce a
 * fix at all — and then every liveness check (passenger map, route list, admin
 * status, and the server's booking guard) starts treating them as gone. While
 * `active` and the app is in the foreground this refreshes the same
 * `locationUpdatedAt` timestamp those checks already read, so a parked driver
 * stays visible and bookable.
 *
 * Deliberate limits:
 * - Backgrounding stops the beat. The server's freshness window stays the
 *   authority on whether a driver who walked away is still really there, and
 *   nothing here cancels trips, bookings or seats.
 * - The first beat waits one full interval, so the mount-time self-heal
 *   (`driverResumed`) always gets to judge a genuine restart on the real GPS
 *   timestamp rather than on a freshly touched one.
 */
export default function useDriverPresenceHeartbeat(
  driverId: string | undefined,
  active: boolean
): void {
  useEffect(() => {
    if (!active || !driverId) return;

    let timer: ReturnType<typeof setInterval> | null = null;
    let disposed = false;

    const stop = () => {
      if (timer) {
        clearInterval(timer);
        timer = null;
      }
    };

    const start = () => {
      if (disposed || timer) return;
      timer = setInterval(() => {
        void touchDriverPresence(driverId).catch(() => {});
      }, PRESENCE_HEARTBEAT_MS);
    };

    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "active") {
        start();
      } else {
        stop();
      }
    });

    if (AppState.currentState === "active") start();

    return () => {
      disposed = true;
      stop();
      subscription.remove();
    };
  }, [driverId, active]);
}
