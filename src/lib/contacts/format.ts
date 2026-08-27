import type { Contact } from "./types";

/** Presentation helpers shared by the list, the detail page, and the cards. */

/** Up to two letters for the avatar bubble. */
export function initials(contact: Pick<Contact, "first_name" | "last_name">) {
  return `${contact.first_name.at(0) ?? ""}${contact.last_name.at(0) ?? ""}`
    .toUpperCase()
    .trim();
}

/**
 * Stable hue per contact so the same person keeps the same avatar colour
 * across renders and machines (no randomness, no hydration mismatch).
 */
export function avatarHue(seed: string): number {
  let hash = 0;
  for (let i = 0; i < seed.length; i += 1) {
    hash = (hash * 31 + seed.charCodeAt(i)) % 360;
  }
  return hash;
}

// Rendered on the server and hydrated on the client, so pin the locale and zone
// rather than letting each side pick its own and mismatch.
const TIMESTAMP_FORMAT = new Intl.DateTimeFormat("en-GB", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "UTC",
});

export function formatTimestamp(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "—";
  return `${TIMESTAMP_FORMAT.format(date)} UTC`;
}

/** "Ada Lovelace · Mathematician at Analytical Engines"-style subtitle. */
export function jobLine(contact: Contact): string | null {
  if (contact.job_title && contact.company) {
    return `${contact.job_title} at ${contact.company}`;
  }
  return contact.job_title ?? contact.company ?? null;
}

/** Single-line postal address, skipping the parts that are not filled in. */
export function addressLine(contact: Contact): string | null {
  const parts = [
    contact.address,
    contact.city,
    [contact.state, contact.postal_code].filter(Boolean).join(" "),
    contact.country,
  ].filter((part): part is string => Boolean(part && part.trim()));

  return parts.length ? parts.join(", ") : null;
}

/**
 * Browser-facing URL for a contact's photo, or `null` when they have none.
 *
 * The bytes come from our own route handler (`src/app/api/contacts/[id]/photo`)
 * rather than the backend directly, because the backend URL is server-only —
 * see `lib/apiClient.ts`. `photo_updated_at` rides along as a cache buster so a
 * replaced photo shows up at once even though the bytes are served with an
 * `ETag` and a long `Cache-Control`.
 *
 * The trailing slash matches `trailingSlash: true` in `next.config.ts`; without
 * it every `<img>` would spend a 308 redirect before reaching the handler.
 */
export function photoSrc(
  contact: Pick<Contact, "id" | "photo_url" | "photo_updated_at">,
): string | null {
  if (!contact.photo_url) return null;

  const stamp = Date.parse(contact.photo_updated_at ?? "");
  const version = Number.isNaN(stamp) ? "" : `?v=${stamp}`;
  return `/api/contacts/${contact.id}/photo/${version}`;
}
