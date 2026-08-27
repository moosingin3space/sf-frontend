import "server-only";

import { ApiError, apiFetch, apiJson } from "@/lib/apiClient";
import type {
  Contact,
  ContactInput,
  ContactPage,
  HealthResponse,
  SortField,
  SortOrder,
} from "./types";

/**
 * Server-side data access for the Contacts API.
 *
 * Everything here runs on the Next server (RSC render or server action), so the
 * backend URL stays private and the browser never makes a cross-origin request.
 */

const CONTACTS_PATH = "/api/v1/contacts";

export interface ListContactsParams {
  search?: string;
  limit?: number;
  offset?: number;
  sortBy?: SortField;
  order?: SortOrder;
}

export async function listContacts(
  params: ListContactsParams = {},
): Promise<ContactPage> {
  const query = new URLSearchParams();
  if (params.search) query.set("search", params.search);
  if (params.limit != null) query.set("limit", String(params.limit));
  if (params.offset) query.set("offset", String(params.offset));
  if (params.sortBy) query.set("sort_by", params.sortBy);
  if (params.order) query.set("order", params.order);

  return apiJson<ContactPage>(`${CONTACTS_PATH}?${query}`, {
    cache: "no-store",
  });
}

/** Fetch one contact, or `null` when the API reports 404. */
export async function getContact(id: number): Promise<Contact | null> {
  try {
    return await apiJson<Contact>(`${CONTACTS_PATH}/${id}`, {
      cache: "no-store",
    });
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) return null;
    throw error;
  }
}

export async function createContact(input: ContactInput): Promise<Contact> {
  return apiJson<Contact>(CONTACTS_PATH, {
    method: "POST",
    body: JSON.stringify(input),
  });
}

/**
 * Full replacement (`PUT`). The edit form submits every field, so omitted values
 * really should be cleared — which is exactly `PUT`'s contract here.
 */
export async function replaceContact(
  id: number,
  input: ContactInput,
): Promise<Contact> {
  return apiJson<Contact>(`${CONTACTS_PATH}/${id}`, {
    method: "PUT",
    body: JSON.stringify(input),
  });
}

/** Partial update (`PATCH`) — only the keys present are written. */
export async function updateContact(
  id: number,
  patch: Partial<ContactInput>,
): Promise<Contact> {
  return apiJson<Contact>(`${CONTACTS_PATH}/${id}`, {
    method: "PATCH",
    body: JSON.stringify(patch),
  });
}

export async function deleteContact(id: number): Promise<void> {
  const res = await apiFetch(`${CONTACTS_PATH}/${id}`, { method: "DELETE" });
  if (!res.ok) {
    throw new ApiError(res.status, await res.text().catch(() => ""));
  }
}

/* ------------------------------------------------------------------ */
/* Photos                                                              */
/* ------------------------------------------------------------------ */

const photoPath = (id: number) => `${CONTACTS_PATH}/${id}/photo`;

/**
 * Upload (or replace) a contact's photo. The API answers with the whole
 * `ContactRead`, so the caller gets the fresh `photo_url` / `photo_updated_at`
 * without a second round trip.
 */
export async function setContactPhoto(id: number, file: File): Promise<Contact> {
  const body = new FormData();
  // The API names the part `file`; a filename is required for it to be treated
  // as a file part at all, and some browsers submit an empty one.
  body.append("file", file, file.name || "photo");

  return apiJson<Contact>(photoPath(id), { method: "PUT", body });
}

export async function deleteContactPhoto(id: number): Promise<void> {
  const res = await apiFetch(photoPath(id), { method: "DELETE" });
  if (!res.ok) {
    throw new ApiError(res.status, await res.text().catch(() => ""));
  }
}

/**
 * The raw photo response, handed straight to the route handler that proxies it
 * to the browser. Unlike the helpers above this does *not* translate a non-2xx
 * into an `ApiError`: the handler needs the upstream status (404, 304…) and the
 * caching headers verbatim, so it gets the `Response` itself.
 */
export async function fetchContactPhoto(
  id: number,
  ifNoneMatch?: string | null,
): Promise<Response> {
  const headers = new Headers({ Accept: "image/*" });
  if (ifNoneMatch) headers.set("If-None-Match", ifNoneMatch);

  return apiFetch(photoPath(id), { cache: "no-store", headers });
}

export async function getHealth(): Promise<HealthResponse | null> {
  try {
    // The badge is decoration; never let it hold the page open for long.
    return await apiJson<HealthResponse>("/health", {
      cache: "no-store",
      signal: AbortSignal.timeout(2000),
    });
  } catch {
    return null;
  }
}

/* ------------------------------------------------------------------ */
/* Error translation                                                   */
/* ------------------------------------------------------------------ */

interface ValidationIssue {
  loc: (string | number)[];
  msg: string;
}

/** `{"detail": "..."}` from the API, or a sensible fallback. */
export function apiErrorMessage(error: ApiError, fallback: string): string {
  const detail = error.json<{ detail?: unknown }>()?.detail;
  return typeof detail === "string" && detail ? detail : fallback;
}

/**
 * Turn a 422 `HTTPValidationError` into per-field messages. FastAPI reports the
 * location as `["body", "<field>"]`, so the second element is the input name.
 */
export function toFieldErrors(
  error: ApiError,
): Partial<Record<keyof ContactInput, string>> {
  const detail = error.json<{ detail?: ValidationIssue[] }>()?.detail;
  if (!Array.isArray(detail)) return {};

  const fieldErrors: Partial<Record<keyof ContactInput, string>> = {};
  for (const issue of detail) {
    const field = issue.loc?.[issue.loc.length - 1];
    if (typeof field === "string" && field !== "body") {
      fieldErrors[field as keyof ContactInput] ??= issue.msg;
    }
  }
  return fieldErrors;
}
