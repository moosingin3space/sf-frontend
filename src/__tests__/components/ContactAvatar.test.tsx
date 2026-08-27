import React from "react";
import { render, screen } from "@testing-library/react";
import ContactAvatar from "@/components/contacts/ContactAvatar";
import { photoSrc } from "@/lib/contacts/format";
import { makeContact } from "../mocks/handlers";

const WITH_PHOTO = makeContact({
  photo_url: "/api/v1/contacts/1/photo?v=1756230000",
  photo_updated_at: "2026-08-26T09:00:00Z",
});

describe("ContactAvatar", () => {
  it("renders the photo through our proxy when the contact has one", () => {
    const { container } = render(<ContactAvatar contact={WITH_PHOTO} />);

    const img = container.querySelector("img");
    expect(img).toHaveAttribute("src", photoSrc(WITH_PHOTO));
    expect(img).toHaveClass("rounded-full", "object-cover");
    expect(img).toHaveAttribute("loading", "lazy");
    expect(img).toHaveAttribute("decoding", "async");
    expect(screen.queryByText("AL")).toBeNull();
  });

  it("keeps the photo decorative, since the name is always adjacent", () => {
    const { container } = render(<ContactAvatar contact={WITH_PHOTO} />);

    const img = container.querySelector("img");
    expect(img).toHaveAttribute("alt", "");
    expect(img).toHaveAttribute("aria-hidden", "true");
  });

  it("falls back to the initials bubble without a photo", () => {
    const { container } = render(<ContactAvatar contact={makeContact()} />);

    expect(container.querySelector("img")).toBeNull();
    expect(screen.getByText("AL")).toBeInTheDocument();
  });

  it("sizes both variants identically", () => {
    const photo = render(<ContactAvatar contact={WITH_PHOTO} size="lg" />);
    const bubble = render(<ContactAvatar contact={makeContact()} size="lg" />);

    expect(photo.container.querySelector("img")).toHaveClass("h-14", "w-14");
    expect(bubble.getByText("AL")).toHaveClass("h-14", "w-14");
  });
});
