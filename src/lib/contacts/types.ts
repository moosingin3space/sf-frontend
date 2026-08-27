/**
 * Types mirroring the Contacts API OpenAPI 3.1 document (`GET /openapi.json`).
 * Field names stay snake_case so payloads map 1:1 onto the wire format.
 */

/** `ContactRead` — a stored contact, as returned by every contact endpoint. */
export interface Contact {
  id: number;
  first_name: string;
  last_name: string;
  email: string;
  phone: string | null;
  company: string | null;
  job_title: string | null;
  address: string | null;
  city: string | null;
  state: string | null;
  postal_code: string | null;
  country: string | null;
  notes: string | null;
  created_at: string;
  updated_at: string;
  full_name: string;
  /**
   * Backend-relative path to the photo bytes, e.g.
   * `/api/v1/contacts/1/photo?v=1756230000`, or `null` when there is none. It is
   * only ever a "has a photo" signal here: the browser fetches photos through
   * our own proxy instead (see `photoSrc` in `./format.ts`).
   */
  photo_url: string | null;
  /** When the photo was last written, ISO-8601 UTC. `null` when there is none. */
  photo_updated_at: string | null;
}

/**
 * Every editable field, i.e. `ContactCreate` / `ContactReplace`.
 *
 * The photo fields are excluded deliberately: they are not form text inputs and
 * they are not part of the contact JSON payload — the photo has its own
 * endpoint, so the `PUT` body shape is exactly what it always was.
 */
export type ContactInput = Omit<
  Contact,
  | "id"
  | "created_at"
  | "updated_at"
  | "full_name"
  | "photo_url"
  | "photo_updated_at"
>;

/** `ContactPage` — one page of contacts plus the totals needed to paginate. */
export interface ContactPage {
  items: Contact[];
  total: number;
  limit: number;
  offset: number;
}

/** `HealthResponse` — result of the liveness probe. */
export interface HealthResponse {
  status: string;
  database: string;
  contacts: number;
}

/** Sort fields the API's allow-list accepts. */
export const SORT_FIELDS = [
  "id",
  "first_name",
  "last_name",
  "email",
  "company",
  "created_at",
  "updated_at",
] as const;

export type SortField = (typeof SORT_FIELDS)[number];
export type SortOrder = "asc" | "desc";

/** Bounds the API enforces on `limit`. */
export const MIN_LIMIT = 1;
export const MAX_LIMIT = 200;
export const DEFAULT_PER_PAGE = 25;
export const PER_PAGE_OPTIONS = [10, 25, 50, 100] as const;

/**
 * Result of a server action, consumed by `useActionState` in the forms.
 * Lives here (not in the `"use server"` module) so client components can import
 * the type without pulling server code into the browser bundle.
 */
export type FormState = {
  status: "idle" | "error";
  /** Message shown above the form; used for API-level failures. */
  message?: string;
  /** Per-field messages keyed by input name. */
  fieldErrors?: Partial<Record<keyof ContactInput, string>>;
  /** Echo of the submitted values so the form survives a failed round trip. */
  values?: Partial<Record<keyof ContactInput, string>>;
};

export const EMPTY_FORM_STATE: FormState = { status: "idle" };
