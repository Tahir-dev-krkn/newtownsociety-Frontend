/**
 * Turning on the buzz for "someone is at your gate".
 *
 * The browser hands us a registration — where to send, and the keys to encrypt with —
 * and the server stores it against the flat. Everything here is best effort: a resident
 * who says no to notifications, or whose phone does not support them, still sees every
 * visitor on their screen. The gate must never depend on this working.
 */

import { apiRequest } from "./api";

/** The key arrives base64url from the server; the browser wants raw bytes. */
function urlBase64ToUint8Array(base64) {
  const padded = `${base64}${"=".repeat((4 - (base64.length % 4)) % 4)}`
    .replace(/-/g, "+")
    .replace(/_/g, "/");
  const raw = window.atob(padded);
  const out = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i += 1) out[i] = raw.charCodeAt(i);
  return out;
}

export function pushSupported() {
  return (
    typeof window !== "undefined" &&
    "serviceWorker" in navigator &&
    "PushManager" in window &&
    "Notification" in window
  );
}

/** granted | denied | default | unsupported */
export function pushPermission() {
  if (!pushSupported()) return "unsupported";
  return Notification.permission;
}

/** Is this phone already registered? Says nothing about whether the server still has it. */
export async function pushSubscribed() {
  if (!pushSupported()) return false;
  try {
    const reg = await navigator.serviceWorker.ready;
    return Boolean(await reg.pushManager.getSubscription());
  } catch {
    return false;
  }
}

/**
 * Ask for permission, register with the browser's push service, and tell the server.
 * Returns { ok, reason } — reason is for the resident to read, not a stack trace.
 */
export async function enablePush(token) {
  if (!pushSupported()) {
    return { ok: false, reason: "This phone cannot show gate alerts. You will still see visitors on screen." };
  }

  let permission = Notification.permission;
  if (permission === "default") permission = await Notification.requestPermission();
  if (permission !== "granted") {
    return { ok: false, reason: "Alerts are switched off for this site. Turn them on in your browser settings." };
  }

  try {
    const { enabled, key } = await apiRequest("/push-key");
    if (!enabled || !key) {
      return { ok: false, reason: "Gate alerts are not switched on yet. The office has to set them up." };
    }

    const reg = await navigator.serviceWorker.ready;

    /* A registration made against an older key cannot be used with the new one. */
    const existing = await reg.pushManager.getSubscription();
    if (existing) await existing.unsubscribe().catch(() => undefined);

    const subscription = await reg.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(key),
    });

    await apiRequest("/push-token", {
      method: "POST",
      token,
      body: { subscription: subscription.toJSON() },
    });

    return { ok: true };
  } catch (error) {
    return { ok: false, reason: error.message || "Could not switch on gate alerts." };
  }
}

/** Stop this phone buzzing, on the phone and on the server. */
export async function disablePush(token) {
  if (!pushSupported()) return { ok: true };
  try {
    const reg = await navigator.serviceWorker.ready;
    const subscription = await reg.pushManager.getSubscription();
    if (!subscription) return { ok: true };

    const { endpoint } = subscription.toJSON();
    await subscription.unsubscribe().catch(() => undefined);
    /* Tell the server even if unsubscribing failed — a registration it keeps sending to
       is worse than one the phone has already forgotten. */
    await apiRequest("/push-token/remove", { method: "POST", token, body: { endpoint } });
    return { ok: true };
  } catch (error) {
    return { ok: false, reason: error.message || "Could not switch off gate alerts." };
  }
}
