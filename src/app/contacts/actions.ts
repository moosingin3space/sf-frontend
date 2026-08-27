"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { ApiError, ApiUnreachableError } from "@/lib/apiClient";
import {
  apiErrorMessage,
  createContact,
  deleteContact,
  deleteContactPhoto,
  replaceContact,
  setContactPhoto,
  toFieldErrors,
} from "@/lib/contacts/api";
import {
  contactInputSchema,
  formDataToValues,
  photoFileError,
  zodFieldErrors,
  PHOTO_TOO_LARGE_MESSAGE,
  PHOTO_UNSUPPORTED_MESSAGE,
  type PhotoErrorCode,
} from "@/lib/contacts/schema";
import type { Contact, FormState } from "@/lib/contacts/types";

/** Mutations for the contacts UI. Every one of these runs only on the server. */

function invalidate(contactId?: number) {
  revalidatePath("/contacts");
  if (contactId) revalidatePath(`/contacts/${contactId}`);
}

const UNREACHABLE =
  "Could not reach the Contacts API. Check that the backend is running.";

/**
 * The chosen photo out of a submit, or `null` when none was picked.
 *
 * Duck-typed rather than `instanceof File`, for the same reason `isTimeout` in
 * `lib/apiClient.ts` is: the value is constructed by the runtime and can belong
 * to a different realm than this module's `File` global, where `instanceof`
 * quietly answers false. Here that would drop the upload and report success —
 * a silent data loss rather than a visible error.
 *
 * An untouched `<input type="file">` still submits, as a zero-byte file.
 */
function submittedFile(value: FormDataEntryValue | null): File | null {
  if (value === null || typeof value === "string") return null;
  const file = value as File;
  return typeof file.arrayBuffer === "function" && file.size > 0 ? file : null;
}

interface PhotoFailure {
  /** Short, URL-safe reason, for the redirect off the create path. */
  code: PhotoErrorCode;
  /** What to actually show the user when staying on the form. */
  message: string;
}

/**
 * Apply the photo half of a submit, once the contact itself is safely stored:
 * upload a newly chosen file, or drop the existing one when "Remove photo" was
 * ticked. Reports failure by returning instead of throwing, so the caller can
 * surface it without losing what the user typed.
 */
async function applyPhoto(
  saved: Contact,
  formData: FormData,
): Promise<PhotoFailure | null> {
  const file = submittedFile(formData.get("photo"));
  const wantsRemoval = formData.get("remove_photo") !== null;

  try {
    if (file) {
      // The same guard the picker applies in the browser, for the no-JS path.
      const rejection = photoFileError(file);
      if (rejection) {
        return {
          code:
            rejection === PHOTO_TOO_LARGE_MESSAGE ? "too-large" : "unsupported",
          message: rejection,
        };
      }
      await setContactPhoto(saved.id, file);
    } else if (wantsRemoval && saved.photo_url) {
      await deleteContactPhoto(saved.id);
    }
  } catch (error) {
    if (error instanceof ApiUnreachableError) {
      return { code: "unreachable", message: UNREACHABLE };
    }
    if (error instanceof ApiError) {
      if (error.status === 413) {
        return { code: "too-large", message: PHOTO_TOO_LARGE_MESSAGE };
      }
      if (error.status === 415) {
        return { code: "unsupported", message: PHOTO_UNSUPPORTED_MESSAGE };
      }
      return {
        code: "failed",
        message: apiErrorMessage(error, "The photo could not be saved."),
      };
    }
    throw error;
  }

  return null;
}

/**
 * Create (when `contactId` is null) or fully replace a contact.
 *
 * Bind the id at the call site — `saveContactAction.bind(null, contact.id)` —
 * so the form itself never carries a mutable record id.
 */
export async function saveContactAction(
  contactId: number | null,
  _prevState: FormState,
  formData: FormData,
): Promise<FormState> {
  const values = formDataToValues(formData);

  const parsed = contactInputSchema.safeParse(values);
  if (!parsed.success) {
    return {
      status: "error",
      message: "Please fix the highlighted fields.",
      fieldErrors: zodFieldErrors(parsed.error),
      values,
    };
  }

  let saved: Contact;
  try {
    saved =
      contactId === null
        ? await createContact(parsed.data)
        : await replaceContact(contactId, parsed.data);
  } catch (error) {
    if (error instanceof ApiUnreachableError) {
      return { status: "error", message: UNREACHABLE, values };
    }
    if (error instanceof ApiError) {
      if (error.status === 409) {
        return {
          status: "error",
          message: "That email address is already taken.",
          fieldErrors: {
            email: apiErrorMessage(error, "This email is already in use."),
          },
          values,
        };
      }
      if (error.status === 422) {
        return {
          status: "error",
          message: "The API rejected these values.",
          fieldErrors: toFieldErrors(error),
          values,
        };
      }
      return {
        status: "error",
        message: apiErrorMessage(error, "The contact could not be saved."),
        values,
      };
    }
    throw error;
  }

  // Before the redirect, so a failed upload can still report itself.
  const photoError = await applyPhoto(saved, formData);
  invalidate(saved.id);

  if (photoError && contactId !== null) {
    // Editing an existing contact: the form is already bound to its id, so
    // staying put is safe — resubmitting retries the photo against the same
    // record. Say that the other fields did land.
    return {
      status: "error",
      message: `The contact was saved, but its photo was not. ${photoError.message}`,
      values,
    };
  }

  // Outside the try/catch: redirect() signals by throwing.
  if (photoError) {
    // The create path has no such luxury. The contact now exists, but this form
    // is still bound to `contactId: null`, so resubmitting would call POST again
    // and collide with the contact just made — a 409 the user cannot escape.
    // Hand them the edit page for that contact instead, where a retry is a PUT.
    redirect(`/contacts/${saved.id}/edit/?photoError=${photoError.code}`);
  }

  redirect(`/contacts/${saved.id}`);
}

export interface DeleteResult {
  error?: string;
}

/**
 * Delete a contact. Pass `redirectToList` from the detail page, where staying
 * put would leave the user on a 404.
 */
export async function deleteContactAction(
  contactId: number,
  redirectToList = false,
): Promise<DeleteResult> {
  try {
    await deleteContact(contactId);
  } catch (error) {
    if (error instanceof ApiUnreachableError) return { error: UNREACHABLE };
    if (error instanceof ApiError) {
      return {
        error:
          error.status === 404
            ? "That contact has already been deleted."
            : apiErrorMessage(error, "The contact could not be deleted."),
      };
    }
    throw error;
  }

  invalidate(contactId);
  if (redirectToList) redirect("/contacts");
  return {};
}
