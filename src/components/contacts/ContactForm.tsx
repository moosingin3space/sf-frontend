"use client";

import { useActionState, useRef, useState } from "react";
import { useFormStatus } from "react-dom";
import Link from "next/link";
import { AlertCircle, Loader2, Plus, Trash2 } from "lucide-react";
import Field from "@/components/ui/Field";
import Button, { buttonClasses } from "@/components/ui/Button";
import { CONTACT_FIELD_GROUPS, MAX_ADDRESSES } from "@/lib/contacts/schema";
import {
  EMPTY_FORM_STATE,
  type AddressFormValue,
  type Contact,
  type ContactInput,
  type FormState,
} from "@/lib/contacts/types";

export type ContactFormAction = (
  state: FormState,
  formData: FormData,
) => Promise<FormState>;

function SubmitButton({ label }: { label: string }) {
  const { pending } = useFormStatus();

  return (
    <Button type="submit" disabled={pending}>
      {pending ? (
        <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
      ) : null}
      {pending ? "Saving…" : label}
    </Button>
  );
}

const EMPTY_ADDRESS: AddressFormValue = {
  type: "home",
  address: "",
  city: "",
  state: "",
  postal_code: "",
  country: "",
};

type AddressRow = { key: number; value: AddressFormValue };

function AddressInput({
  index,
  value,
  errors,
  onChange,
  onRemove,
}: {
  index: number;
  value: AddressFormValue;
  errors?: Record<string, string>;
  onChange: (name: keyof AddressFormValue, value: string) => void;
  onRemove: () => void;
}) {
  const prefix = `addresses.${index}`;
  const input = (
    name: keyof AddressFormValue,
    label: string,
    maxLength: number,
    options: { placeholder?: string; autoComplete?: string } = {},
  ) => {
    const fieldName = `${prefix}.${name}`;
    const error = errors?.[fieldName];
    return (
      <label className={name === "address" ? "space-y-1.5 sm:col-span-2" : "space-y-1.5"}>
        <span className="text-[13px] font-medium text-foreground">{label}</span>
        <input
          name={fieldName}
          value={value[name]}
          onChange={(event) => onChange(name, event.target.value)}
          required={name === "address"}
          maxLength={maxLength}
          placeholder={options.placeholder}
          autoComplete={options.autoComplete}
          aria-invalid={error ? "true" : undefined}
          aria-describedby={error ? `${fieldName}-error` : undefined}
          className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm outline-none focus:border-primary focus:ring-2 focus:ring-primary/20"
        />
        {error ? (
          <span id={`${fieldName}-error`} role="alert" className="block text-xs text-destructive">
            {error}
          </span>
        ) : null}
      </label>
    );
  };

  return (
    <div className="space-y-4 rounded-md border border-hairline bg-background/40 p-4">
      <div className="flex items-end justify-between gap-4">
        <label className="space-y-1.5">
          <span className="text-[13px] font-medium text-foreground">Address type</span>
          <select
            name={`${prefix}.type`}
            value={value.type}
            onChange={(event) => onChange("type", event.target.value)}
            className="block rounded-md border border-input bg-background px-3 py-2 text-sm outline-none focus:border-primary focus:ring-2 focus:ring-primary/20"
          >
            <option value="home">Home</option>
            <option value="work">Work</option>
            <option value="other">Other</option>
          </select>
        </label>
        <Button type="button" variant="secondary" onClick={onRemove}>
          <Trash2 className="h-4 w-4" aria-hidden="true" />
          Remove
        </Button>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        {input("address", "Street address", 300, {
          placeholder: "1 Market St, Suite 400",
          autoComplete: "street-address",
        })}
        {input("city", "City", 120, { autoComplete: "address-level2" })}
        {input("state", "State / region", 120, { autoComplete: "address-level1" })}
        {input("postal_code", "Postal code", 20, { autoComplete: "postal-code" })}
        {input("country", "Country", 120, { autoComplete: "country-name" })}
      </div>
    </div>
  );
}

/**
 * Create/edit form. The field list comes from `CONTACT_FIELD_GROUPS`, and the
 * action is a bound server action — so a submit is a plain POST that works
 * before hydration and reports errors through `useActionState`.
 */
export default function ContactForm({
  action,
  contact,
  submitLabel,
  cancelHref,
}: {
  action: ContactFormAction;
  contact?: Contact;
  submitLabel: string;
  cancelHref: string;
}) {
  const [state, formAction] = useActionState(action, EMPTY_FORM_STATE);
  const initialAddresses =
    state.values?.addresses ??
    contact?.addresses.map(({ type, address, city, state, postal_code, country }) => ({
      type,
      address,
      city: city ?? "",
      state: state ?? "",
      postal_code: postal_code ?? "",
      country: country ?? "",
    })) ??
    [];
  const nextAddressKey = useRef(initialAddresses.length);
  const [hiddenAddressErrors, setHiddenAddressErrors] = useState<
    FormState["fieldErrors"]
  >(undefined);
  const [addresses, setAddresses] = useState<AddressRow[]>(() =>
    initialAddresses.map((value, key) => ({ key, value })),
  );
  const showAddressErrors = state.fieldErrors !== hiddenAddressErrors;

  function valueFor(name: Exclude<keyof ContactInput, "addresses">): string {
    return String(state.values?.[name] ?? contact?.[name] ?? "");
  }

  return (
    <form action={formAction} noValidate className="space-y-8">
      {state.status === "error" && state.message ? (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2.5 text-sm text-foreground"
        >
          <AlertCircle
            className="mt-0.5 h-4 w-4 shrink-0 text-destructive"
            strokeWidth={2}
            aria-hidden="true"
          />
          <span>{state.message}</span>
        </div>
      ) : null}

      {CONTACT_FIELD_GROUPS.map((group) => (
        <fieldset key={group.title} className="space-y-4">
          <legend className="sr-only">{group.title}</legend>

          <div className="border-b border-hairline pb-2">
            <h2 className="font-display text-sm font-semibold text-foreground">
              {group.title}
            </h2>
            <p className="text-[13px] text-muted-foreground">
              {group.description}
            </p>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            {group.fields.map((field) => (
              <Field
                key={field.name}
                field={field}
                defaultValue={valueFor(field.name)}
                error={state.fieldErrors?.[field.name]}
              />
            ))}
          </div>
        </fieldset>
      ))}

      <fieldset className="space-y-4">
        <legend className="sr-only">Addresses</legend>
        <div className="flex items-end justify-between gap-4 border-b border-hairline pb-2">
          <div>
            <h2 className="font-display text-sm font-semibold text-foreground">Addresses</h2>
            <p className="text-[13px] text-muted-foreground">
              Add up to 20 home, work, or other postal addresses.
            </p>
          </div>
          <Button
            type="button"
            variant="secondary"
            disabled={addresses.length >= MAX_ADDRESSES}
            onClick={() => {
              setHiddenAddressErrors(state.fieldErrors);
              const key = nextAddressKey.current;
              nextAddressKey.current += 1;
              setAddresses((current) => [
                ...current,
                { key, value: { ...EMPTY_ADDRESS } },
              ]);
            }}
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            Add address
          </Button>
        </div>
        {showAddressErrors && state.fieldErrors?.addresses ? (
          <p role="alert" className="text-xs text-destructive">
            {state.fieldErrors.addresses}
          </p>
        ) : null}
        {addresses.length ? (
          <div className="space-y-4">
            {addresses.map((row, index) => (
              <AddressInput
                key={row.key}
                index={index}
                value={row.value}
                errors={showAddressErrors ? state.fieldErrors : undefined}
                onChange={(name, value) =>
                  setAddresses((current) =>
                    current.map((item) =>
                      item.key === row.key
                        ? { ...item, value: { ...item.value, [name]: value } }
                        : item,
                    ),
                  )
                }
                onRemove={() => {
                  setHiddenAddressErrors(state.fieldErrors);
                  setAddresses((current) =>
                    current.filter((item) => item.key !== row.key),
                  );
                }}
              />
            ))}
          </div>
        ) : (
          <p className="rounded-md border border-dashed border-hairline px-4 py-5 text-center text-sm text-muted-foreground">
            No addresses added.
          </p>
        )}
      </fieldset>

      <div className="flex items-center gap-2 border-t border-hairline pt-4">
        <SubmitButton label={submitLabel} />
        <Link href={cancelHref} className={buttonClasses("secondary")}>
          Cancel
        </Link>
      </div>
    </form>
  );
}
