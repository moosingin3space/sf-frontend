import { ApiUnreachableError } from "@/lib/apiClient";
import { fetchContactPhoto } from "@/lib/contacts/api";

/**
 * Photo proxy: `/api/contacts/{id}/photo/` → the backend's photo endpoint.
 *
 * The backend URL is server-only (see `lib/apiClient.ts`), so the browser cannot
 * fetch photo bytes itself. This handler is the one place where it does not have
 * to: an `<img src>` points here, and the bytes are streamed straight through.
 *
 * Conditional requests survive the hop. The browser's `If-None-Match` is passed
 * upstream and a 304 comes back as a 304 with no body, so a cached photo still
 * costs one small request rather than a re-download.
 *
 * Note `trailingSlash: true` in `next.config.ts`: the canonical path ends in a
 * slash, which is what `photoSrc` in `lib/contacts/format.ts` generates.
 */

/** Headers that belong to the image, not to this hop. */
const FORWARDED_HEADERS = ["Content-Type", "Content-Length", "ETag", "Cache-Control"];

/** Only used when the backend does not state a policy of its own. */
const FALLBACK_CACHE_CONTROL = "private, max-age=0, must-revalidate";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const id = Number.parseInt((await params).id, 10);
  if (!Number.isInteger(id) || id < 1) {
    return new Response(null, { status: 404 });
  }

  let upstream: Response;
  try {
    upstream = await fetchContactPhoto(id, request.headers.get("If-None-Match"));
  } catch (error) {
    // A dead backend is not a broken image URL; say so with a gateway status
    // rather than a 404 that would make the browser cache the absence.
    if (error instanceof ApiUnreachableError) {
      return new Response(null, { status: 502 });
    }
    throw error;
  }

  const headers = new Headers();
  for (const name of FORWARDED_HEADERS) {
    const value = upstream.headers.get(name);
    if (value) headers.set(name, value);
  }
  if (!headers.has("Cache-Control")) {
    headers.set("Cache-Control", FALLBACK_CACHE_CONTROL);
  }

  if (upstream.status === 304) {
    // A 304 carries no body, so it must not claim a length either.
    headers.delete("Content-Length");
    return new Response(null, { status: 304, headers });
  }

  if (!upstream.ok) {
    return new Response(null, {
      status: upstream.status === 404 ? 404 : 502,
    });
  }

  // Streamed, not buffered: a photo should never be held in this server's heap.
  return new Response(upstream.body, { status: 200, headers });
}
