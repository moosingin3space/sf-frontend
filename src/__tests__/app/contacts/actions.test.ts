import { File as NodeFile } from "node:buffer";
import { http, HttpResponse } from "msw";
import { server } from "../../mocks/server";
import { api, makeContact } from "../../mocks/handlers";
import { saveContactAction } from "@/app/contacts/actions";
import { EMPTY_FORM_STATE } from "@/lib/contacts/types";

/**
 * `redirect()` signals by throwing, so these tests catch that throw and read the
 * destination off it — which is exactly what the create path's recovery relies
 * on being able to do.
 */
const redirects: string[] = [];

jest.mock("next/cache", () => ({ revalidatePath: jest.fn() }));
jest.mock("next/navigation", () => ({
  redirect: (url: string) => {
    const error = new Error(`NEXT_REDIRECT:${url}`);
    (error as Error & { digest: string }).digest = `NEXT_REDIRECT;${url}`;
    throw error;
  },
}));

beforeAll(() => server.listen({ onUnhandledRequest: "error" }));
afterEach(() => {
  server.resetHandlers();
  redirects.length = 0;
});
afterAll(() => server.close());

/** Run the action, returning the redirect target instead of letting it throw. */
async function submit(contactId: number | null, formData: FormData) {
  try {
    const state = await saveContactAction(contactId, EMPTY_FORM_STATE, formData);
    return { state, redirectedTo: null as string | null };
  } catch (error) {
    const message = (error as Error).message ?? "";
    if (message.startsWith("NEXT_REDIRECT:")) {
      return { state: null, redirectedTo: message.slice("NEXT_REDIRECT:".length) };
    }
    throw error;
  }
}

function form(withPhoto: boolean) {
  const data = new FormData();
  data.set("first_name", "Grace");
  data.set("last_name", "Hopper");
  data.set("email", "grace@example.com");
  for (const name of [
    "phone",
    "company",
    "job_title",
    "address",
    "city",
    "state",
    "postal_code",
    "country",
    "notes",
  ]) {
    data.set(name, "");
  }
  if (withPhoto) {
    // A Node File: undici's FormData rejects a jsdom one (see jest.setup.ts).
    const png = new NodeFile([Buffer.from([0x89, 0x50, 0x4e, 0x47])], "a.png", {
      type: "image/png",
    });
    data.set("photo", png as unknown as File);
  }
  return data;
}

describe("saveContactAction — photo failures", () => {
  test("a create whose photo fails redirects to that contact's edit page", async () => {
    const created = makeContact({ id: 77 });
    server.use(
      http.post(api("/api/v1/contacts"), () => HttpResponse.json(created, { status: 201 })),
      http.put(api("/api/v1/contacts/77/photo"), () =>
        HttpResponse.json({ detail: "too big" }, { status: 413 }),
      ),
    );

    const { redirectedTo } = await submit(null, form(true));

    // The whole point: NOT back to the create form, which would re-POST the
    // contact that now exists and collide on its unique email.
    expect(redirectedTo).toBe("/contacts/77/edit/?photoError=too-large");
  });

  test("a create whose photo succeeds redirects to the contact", async () => {
    const created = makeContact({ id: 78 });
    server.use(
      http.post(api("/api/v1/contacts"), () => HttpResponse.json(created, { status: 201 })),
      http.put(api("/api/v1/contacts/78/photo"), () => HttpResponse.json(created)),
    );

    const { redirectedTo } = await submit(null, form(true));

    expect(redirectedTo).toBe("/contacts/78");
  });

  test("an edit whose photo fails stays put and keeps the typed values", async () => {
    const existing = makeContact({ id: 79 });
    server.use(
      http.put(api("/api/v1/contacts/79"), () => HttpResponse.json(existing)),
      http.put(api("/api/v1/contacts/79/photo"), () =>
        HttpResponse.json({ detail: "nope" }, { status: 415 }),
      ),
    );

    const { state, redirectedTo } = await submit(79, form(true));

    // Editing is already bound to the right id, so a resubmit is a safe retry.
    expect(redirectedTo).toBeNull();
    expect(state?.status).toBe("error");
    expect(state?.message).toMatch(/contact was saved, but its photo was not/i);
    expect(state?.values?.first_name).toBe("Grace");
  });
});
