"use client";

import { useEffect, useRef, useState, type ChangeEvent } from "react";
import { UserRound } from "lucide-react";
import ContactAvatar from "./ContactAvatar";
import { photoSrc } from "@/lib/contacts/format";
import { PHOTO_ACCEPT, photoFileError } from "@/lib/contacts/schema";
import type { Contact } from "@/lib/contacts/types";

const FIELD_ID = "field-photo";
const ERROR_ID = `${FIELD_ID}-error`;

const CIRCLE = "h-20 w-20 shrink-0 rounded-full";

/**
 * Profile-photo picker for the contact form.
 *
 * Everything the JavaScript adds — the live preview, the size/type check, the
 * emptied input after a rejected file — is additive. With scripting off this is
 * still a plain `<input type="file">` plus a plain checkbox, both of which the
 * server action reads out of the submitted `FormData` exactly the same way.
 *
 * "Remove photo" is a checkbox rather than a button toggling a hidden input for
 * that reason: a button would do nothing before hydration, whereas a checkbox
 * submits `remove_photo` on its own.
 */
export default function ContactPhotoField({ contact }: { contact?: Contact }) {
  const existing = contact ? photoSrc(contact) : null;

  const [preview, setPreview] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [removing, setRemoving] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  // An object URL pins its blob until it is revoked, so re-picking a file would
  // otherwise leak every earlier choice for the lifetime of the page.
  useEffect(() => {
    if (!preview) return;
    return () => URL.revokeObjectURL(preview);
  }, [preview]);

  function handleFileChange(event: ChangeEvent<HTMLInputElement>) {
    const input = event.currentTarget;
    const file = input.files?.[0] ?? null;

    if (!file) {
      setError(null);
      setPreview(null);
      return;
    }

    const rejection = photoFileError(file);
    if (rejection) {
      setError(rejection);
      setPreview(null);
      // Drop the rejected file so a submit cannot carry it to the API anyway.
      input.value = "";
      return;
    }

    setError(null);
    // Picking a replacement is the opposite of removing; un-tick the box rather
    // than letting the two instructions reach the server together.
    setRemoving(false);
    setPreview(URL.createObjectURL(file));
  }

  function handleRemoveChange(event: ChangeEvent<HTMLInputElement>) {
    const checked = event.currentTarget.checked;
    setRemoving(checked);
    if (!checked) return;

    setError(null);
    setPreview(null);
    if (inputRef.current) inputRef.current.value = "";
  }

  const shown = preview ?? (removing ? null : existing);

  return (
    <fieldset className="space-y-4">
      <legend className="sr-only">Photo</legend>

      <div className="border-b border-hairline pb-2">
        <h2 className="font-display text-sm font-semibold text-foreground">
          Photo
        </h2>
        <p className="text-[13px] text-muted-foreground">
          A square image looks best. JPEG, PNG, WebP, or GIF, up to 5 MB.
        </p>
      </div>

      <div className="flex items-start gap-4">
        {shown ? (
          // Decorative for the same reason as ContactAvatar's photo: the name is
          // right there on the page, and this is a preview of the user's own pick.
          // eslint-disable-next-line @next/next/no-img-element -- a blob: preview or our own proxy URL; next/image can optimise neither.
          <img
            src={shown}
            alt=""
            aria-hidden="true"
            decoding="async"
            className={`${CIRCLE} bg-secondary object-cover`}
          />
        ) : contact ? (
          // Blank the photo fields: this branch is "there is nothing to show",
          // and the avatar would otherwise render the very photo being removed.
          <ContactAvatar
            contact={{ ...contact, photo_url: null, photo_updated_at: null }}
            size="xl"
          />
        ) : (
          <span
            aria-hidden="true"
            className={`${CIRCLE} inline-flex items-center justify-center bg-secondary text-muted-foreground`}
          >
            <UserRound className="h-8 w-8" strokeWidth={1.5} />
          </span>
        )}

        <div className="min-w-0 flex-1 space-y-2">
          <div>
            {/* The section heading above already reads "Photo", so showing the
                label again just duplicates it. It stays in the accessibility
                tree — the input still needs a name — but not on screen. */}
            <label htmlFor={FIELD_ID} className="sr-only">
              Photo (optional)
            </label>

            <input
              ref={inputRef}
              id={FIELD_ID}
              name="photo"
              type="file"
              accept={PHOTO_ACCEPT}
              onChange={handleFileChange}
              aria-invalid={error ? true : undefined}
              aria-describedby={error ? ERROR_ID : undefined}
              className="block w-full text-[13px] text-muted-foreground file:mr-3 file:rounded-md file:border file:border-border file:bg-secondary file:px-2.5 file:py-1.5 file:text-[13px] file:font-medium file:text-secondary-foreground file:transition-colors hover:file:bg-secondary/70"
            />
          </div>

          {existing ? (
            <label className="inline-flex items-center gap-2 text-[13px] text-muted-foreground">
              <input
                type="checkbox"
                name="remove_photo"
                value="1"
                checked={removing}
                onChange={handleRemoveChange}
                className="h-4 w-4 rounded border-border accent-primary"
              />
              Remove photo
            </label>
          ) : null}

          {error ? (
            <p
              id={ERROR_ID}
              role="alert"
              className="text-[13px] text-destructive"
            >
              {error}
            </p>
          ) : null}
        </div>
      </div>
    </fieldset>
  );
}
