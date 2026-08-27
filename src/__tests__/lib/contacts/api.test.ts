import { File as NodeFile } from "node:buffer";
import { http, HttpResponse } from "msw";
import { server } from "../../mocks/server";
import { api, makeContact } from "../../mocks/handlers";
import { ApiError } from "@/lib/apiClient";
import {
  apiErrorMessage,
  createContact,
  deleteContact,
  deleteContactPhoto,
  fetchContactPhoto,
  getContact,
  getHealth,
  listContacts,
  setContactPhoto,
  toFieldErrors,
} from "@/lib/contacts/api";
import type { ContactInput } from "@/lib/contacts/types";

beforeAll(() => server.listen({ onUnhandledRequest: "error" }));
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

const INPUT: ContactInput = {
  first_name: "Grace",
  last_name: "Hopper",
  email: "grace@example.com",
  phone: null,
  company: null,
  job_title: null,
  address: null,
  city: null,
  state: null,
  postal_code: null,
  country: null,
  notes: null,
};

describe("listContacts", () => {
  it("returns the page envelope", async () => {
    const page = await listContacts();
    expect(page.total).toBe(2);
    expect(page.items).toHaveLength(2);
  });

  it("forwards search, paging and sorting as query params", async () => {
    let seen: URLSearchParams | undefined;
    server.use(
      http.get(api("/api/v1/contacts"), ({ request }) => {
        seen = new URL(request.url).searchParams;
        return HttpResponse.json({ items: [], total: 0, limit: 10, offset: 20 });
      }),
    );

    await listContacts({
      search: "ada",
      limit: 10,
      offset: 20,
      sortBy: "email",
      order: "desc",
    });

    expect(Object.fromEntries(seen!)).toEqual({
      search: "ada",
      limit: "10",
      offset: "20",
      sort_by: "email",
      order: "desc",
    });
  });
});

describe("getContact", () => {
  it("returns the contact", async () => {
    await expect(getContact(1)).resolves.toMatchObject({ id: 1 });
  });

  it("returns null on 404 rather than throwing", async () => {
    await expect(getContact(4242)).resolves.toBeNull();
  });

  it("still throws on other failures", async () => {
    server.use(
      http.get(api("/api/v1/contacts/:id"), () =>
        HttpResponse.json({ detail: "nope" }, { status: 500 }),
      ),
    );

    await expect(getContact(1)).rejects.toBeInstanceOf(ApiError);
  });
});

describe("createContact", () => {
  it("posts the input and returns the stored contact", async () => {
    await expect(createContact(INPUT)).resolves.toMatchObject({ id: 99 });
  });

  it("surfaces a 409 as an ApiError", async () => {
    server.use(
      http.post(api("/api/v1/contacts"), () =>
        HttpResponse.json(
          { detail: "Email grace@example.com is already in use" },
          { status: 409 },
        ),
      ),
    );

    await expect(createContact(INPUT)).rejects.toMatchObject({ status: 409 });
  });
});

describe("deleteContact", () => {
  it("resolves on 204", async () => {
    await expect(deleteContact(1)).resolves.toBeUndefined();
  });

  it("throws on 404", async () => {
    server.use(
      http.delete(api("/api/v1/contacts/:id"), () =>
        HttpResponse.json({ detail: "Contact 9 not found" }, { status: 404 }),
      ),
    );

    await expect(deleteContact(9)).rejects.toMatchObject({ status: 404 });
  });
});

describe("contact photos", () => {
  // jsdom's `File` is not a `Blob` as far as Node's `FormData` is concerned, and
  // jest-fixed-jsdom leaves both globals side by side. On the Next server every
  // one of these comes from Node, so build the Node file rather than assert
  // against a mix that cannot occur in production.
  const PHOTO = new NodeFile([new Uint8Array([1, 2, 3])], "ada.png", {
    type: "image/png",
  }) as unknown as File;

  it("uploads the file as multipart and returns the refreshed contact", async () => {
    let contentType: string | null = null;
    let partName: string | undefined;

    server.use(
      http.put(api("/api/v1/contacts/:id/photo"), async ({ request }) => {
        contentType = request.headers.get("Content-Type");
        const body = await request.formData();
        partName = [...body.keys()][0];
        return HttpResponse.json(
          makeContact({ photo_url: "/api/v1/contacts/1/photo?v=2" }),
        );
      }),
    );

    await expect(setContactPhoto(1, PHOTO)).resolves.toMatchObject({
      photo_url: "/api/v1/contacts/1/photo?v=2",
    });
    // Not application/json: the boundary fetch generated has to survive.
    expect(contentType).toMatch(/^multipart\/form-data; *boundary=/);
    expect(partName).toBe("file");
  });

  it("surfaces a 413 as an ApiError the action can map", async () => {
    server.use(
      http.put(api("/api/v1/contacts/:id/photo"), () =>
        HttpResponse.json({ detail: "Photo too large" }, { status: 413 }),
      ),
    );

    await expect(setContactPhoto(1, PHOTO)).rejects.toMatchObject({
      status: 413,
    });
  });

  it("resolves the delete on 204 and throws on 404", async () => {
    await expect(deleteContactPhoto(1)).resolves.toBeUndefined();

    server.use(
      http.delete(api("/api/v1/contacts/:id/photo"), () =>
        HttpResponse.json({ detail: "no photo" }, { status: 404 }),
      ),
    );
    await expect(deleteContactPhoto(1)).rejects.toMatchObject({ status: 404 });
  });

  it("hands the raw response back so the proxy can forward its headers", async () => {
    server.use(
      http.get(api("/api/v1/contacts/:id/photo"), ({ request }) =>
        request.headers.get("If-None-Match") === '"abc"'
          ? new HttpResponse(null, { status: 304, headers: { ETag: '"abc"' } })
          : HttpResponse.arrayBuffer(new Uint8Array([1, 2, 3]).buffer, {
              headers: { "Content-Type": "image/png", ETag: '"abc"' },
            }),
      ),
    );

    const fresh = await fetchContactPhoto(1);
    expect(fresh.status).toBe(200);
    expect(fresh.headers.get("Content-Type")).toBe("image/png");

    const cached = await fetchContactPhoto(1, '"abc"');
    expect(cached.status).toBe(304);
  });
});

describe("getHealth", () => {
  it("returns the probe result", async () => {
    await expect(getHealth()).resolves.toMatchObject({ status: "ok" });
  });

  it("returns null instead of throwing when the probe fails", async () => {
    server.use(http.get(api("/health"), () => HttpResponse.error()));
    await expect(getHealth()).resolves.toBeNull();
  });
});

describe("error translation", () => {
  it("reads the API's detail string", () => {
    const error = new ApiError(409, JSON.stringify({ detail: "taken" }));
    expect(apiErrorMessage(error, "fallback")).toBe("taken");
  });

  it("falls back when the body has no usable detail", () => {
    expect(apiErrorMessage(new ApiError(500, "boom"), "fallback")).toBe(
      "fallback",
    );
  });

  it("maps a 422 body onto field names", () => {
    const error = new ApiError(
      422,
      JSON.stringify({
        detail: [
          { loc: ["body", "email"], msg: "value is not a valid email address" },
          { loc: ["body", "first_name"], msg: "String should have at least 1 character" },
        ],
      }),
    );

    expect(toFieldErrors(error)).toEqual({
      email: "value is not a valid email address",
      first_name: "String should have at least 1 character",
    });
  });

  it("returns nothing for a non-validation body", () => {
    expect(toFieldErrors(new ApiError(500, "boom"))).toEqual({});
  });
});
