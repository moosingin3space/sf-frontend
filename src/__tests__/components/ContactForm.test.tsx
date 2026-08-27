import React from "react";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import ContactForm from "@/components/contacts/ContactForm";
import { makeContact } from "../mocks/handlers";
import type { FormState } from "@/lib/contacts/types";

function renderForm(action: jest.Mock, contact?: ReturnType<typeof makeContact>) {
  return render(
    <ContactForm
      action={action as never}
      contact={contact}
      submitLabel="Create contact"
      cancelHref="/contacts"
    />,
  );
}

describe("ContactForm", () => {
  it("renders every editable field", () => {
    renderForm(jest.fn());

    expect(screen.getByLabelText(/first name/i)).toBeRequired();
    expect(screen.getByLabelText(/last name/i)).toBeRequired();
    expect(screen.getByLabelText(/^email/i)).toBeRequired();
    expect(screen.getByLabelText(/phone/i)).not.toBeRequired();
    expect(screen.getByLabelText(/notes/i).tagName).toBe("TEXTAREA");
  });

  it("prefills from an existing contact", () => {
    renderForm(jest.fn(), makeContact());

    expect(screen.getByLabelText(/first name/i)).toHaveValue("Ada");
    expect(screen.getByLabelText(/^email/i)).toHaveValue("ada@example.com");
    expect(screen.getByLabelText(/street address/i)).toHaveValue("1 Market St");
    expect(screen.getByLabelText(/address type/i)).toHaveValue("home");
  });

  it("adds and removes independently typed addresses", async () => {
    renderForm(jest.fn());

    expect(screen.queryByLabelText(/street address/i)).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: /add address/i }));
    await userEvent.type(screen.getByLabelText(/street address/i), "42 Work Way");
    await userEvent.selectOptions(screen.getByLabelText(/address type/i), "work");

    expect(screen.getByLabelText(/street address/i)).toHaveValue("42 Work Way");
    expect(screen.getByLabelText(/address type/i)).toHaveValue("work");

    await userEvent.click(screen.getByRole("button", { name: /remove/i }));
    expect(screen.queryByLabelText(/street address/i)).not.toBeInTheDocument();
  });

  it("keeps the correct values when an earlier address is removed", async () => {
    renderForm(jest.fn());
    const addButton = screen.getByRole("button", { name: /add address/i });

    await userEvent.click(addButton);
    await userEvent.type(screen.getByLabelText(/street address/i), "First St");
    await userEvent.click(addButton);
    await userEvent.type(screen.getAllByLabelText(/street address/i)[1], "Second St");
    await userEvent.click(screen.getAllByRole("button", { name: /remove/i })[0]);

    expect(screen.getByLabelText(/street address/i)).toHaveValue("Second St");
  });

  it("preserves address edits when the action returns an error", async () => {
    const action = jest.fn(
      async (_state: FormState, formData: FormData): Promise<FormState> => ({
        status: "error",
        message: "Please fix the highlighted fields.",
        fieldErrors: { "addresses.0.city": "City is invalid" },
        values: {
          first_name: String(formData.get("first_name")),
          last_name: String(formData.get("last_name")),
          email: String(formData.get("email")),
          phone: "",
          company: "",
          job_title: "",
          notes: "",
          addresses: [
            {
              type: String(formData.get("addresses.0.type")),
              address: String(formData.get("addresses.0.address")),
              city: String(formData.get("addresses.0.city")),
              state: "",
              postal_code: "",
              country: "",
            },
          ],
        },
      }),
    );
    renderForm(action);

    await userEvent.type(screen.getByLabelText(/first name/i), "Grace");
    await userEvent.type(screen.getByLabelText(/last name/i), "Hopper");
    await userEvent.type(screen.getByLabelText(/^email/i), "grace@example.com");
    await userEvent.click(screen.getByRole("button", { name: /add address/i }));
    await userEvent.type(screen.getByLabelText(/street address/i), "42 Work Way");
    await userEvent.type(screen.getByLabelText(/^city/i), "Arlington");
    await userEvent.click(screen.getByRole("button", { name: /create contact/i }));

    expect(await screen.findByText("City is invalid")).toBeInTheDocument();
    expect(screen.getByLabelText(/street address/i)).toHaveValue("42 Work Way");
    expect(screen.getByLabelText(/^city/i)).toHaveValue("Arlington");
  });

  it("shows collection errors and clears stale address errors after removal", async () => {
    const action = jest.fn(
      async (): Promise<FormState> => ({
        status: "error",
        message: "Please fix the highlighted fields.",
        fieldErrors: {
          addresses: "A contact can have at most 20 addresses",
          "addresses.0.address": "Street address is required",
        },
      }),
    );
    renderForm(action);
    await userEvent.click(screen.getByRole("button", { name: /add address/i }));
    await userEvent.click(screen.getByRole("button", { name: /create contact/i }));

    expect(
      await screen.findByText("A contact can have at most 20 addresses"),
    ).toBeInTheDocument();
    expect(screen.getByText("Street address is required")).toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: /remove/i }));
    expect(
      screen.queryByText("A contact can have at most 20 addresses"),
    ).not.toBeInTheDocument();
    expect(screen.queryByText("Street address is required")).not.toBeInTheDocument();
  });

  it("submits the entered values to the action", async () => {
    const action = jest.fn<Promise<FormState>, [FormState, FormData]>(
      async () => ({ status: "idle" }),
    );
    renderForm(action);

    await userEvent.type(screen.getByLabelText(/first name/i), "Grace");
    await userEvent.type(screen.getByLabelText(/last name/i), "Hopper");
    await userEvent.type(screen.getByLabelText(/^email/i), "grace@example.com");
    await userEvent.click(screen.getByRole("button", { name: /create contact/i }));

    await waitFor(() => expect(action).toHaveBeenCalled());

    const formData = action.mock.calls[0][1];
    expect(formData.get("first_name")).toBe("Grace");
    expect(formData.get("email")).toBe("grace@example.com");
  });

  it("shows the summary and the per-field errors the action returns", async () => {
    const action = jest.fn(
      async (): Promise<FormState> => ({
        status: "error",
        message: "That email address is already taken.",
        fieldErrors: { email: "This email is already in use." },
        values: { first_name: "Grace" },
      }),
    );
    renderForm(action);

    await userEvent.click(screen.getByRole("button", { name: /create contact/i }));

    const alerts = await screen.findAllByRole("alert");
    expect(alerts.map((node) => node.textContent)).toEqual(
      expect.arrayContaining([
        "That email address is already taken.",
        "This email is already in use.",
      ]),
    );
    expect(screen.getByLabelText(/^email/i)).toHaveAttribute(
      "aria-invalid",
      "true",
    );
  });

  it("links back out without submitting", () => {
    renderForm(jest.fn());
    expect(screen.getByRole("link", { name: /cancel/i })).toHaveAttribute(
      "href",
      "/contacts",
    );
  });
});
