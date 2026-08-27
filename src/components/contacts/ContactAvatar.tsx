import type { CSSProperties } from "react";
import { avatarHue, initials, photoSrc } from "@/lib/contacts/format";
import type { Contact } from "@/lib/contacts/types";

const SIZES = {
  sm: { box: "h-8 w-8", text: "text-[11px]" },
  md: { box: "h-10 w-10", text: "text-sm" },
  lg: { box: "h-14 w-14", text: "text-lg" },
  xl: { box: "h-20 w-20", text: "text-2xl" },
} as const;

export type ContactAvatarSize = keyof typeof SIZES;

/** Everything the avatar reads — the photo fields as well as the initials. */
export type AvatarContact = Pick<
  Contact,
  "id" | "first_name" | "last_name" | "email" | "photo_url" | "photo_updated_at"
>;

/**
 * The contact's photo when there is one, otherwise an initials bubble tinted
 * with a hue derived from their email. Either way it is a circle of the same
 * size, so swapping between them never moves the layout.
 */
export default function ContactAvatar({
  contact,
  size = "md",
}: {
  contact: AvatarContact;
  size?: ContactAvatarSize;
}) {
  const { box, text } = SIZES[size];
  const src = photoSrc(contact);

  if (src) {
    return (
      // Decorative on purpose, exactly like the initials bubble below: the
      // contact's name is always rendered right next to the avatar, so a real
      // `alt` would only make a screen reader announce it twice.
      // eslint-disable-next-line @next/next/no-img-element -- a fixed-size photo served through our own proxy gains nothing from next/image, which would additionally need the backend in `images.remotePatterns`.
      <img
        src={src}
        alt=""
        aria-hidden="true"
        loading="lazy"
        decoding="async"
        className={`inline-block shrink-0 rounded-full bg-secondary object-cover ${box}`}
      />
    );
  }

  const style = {
    "--avatar-hue": avatarHue(contact.email),
  } as CSSProperties;

  return (
    <span
      aria-hidden="true"
      style={style}
      className={`contact-avatar inline-flex shrink-0 select-none items-center justify-center rounded-full font-display font-semibold ${box} ${text}`}
    >
      {initials(contact)}
    </span>
  );
}
