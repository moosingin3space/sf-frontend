import React from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import ContactPhotoField from "@/components/contacts/ContactPhotoField";
import { photoSrc } from "@/lib/contacts/format";
import { MAX_PHOTO_BYTES } from "@/lib/contacts/schema";
import { makeContact } from "../mocks/handlers";

// jsdom implements neither half of the object-URL API, and the component leans
// on both — one to build the preview, one to release it again. The counter keeps
// each URL distinct so the revoke assertion can name the one it expects back.
let objectUrls = 0;

beforeAll(() => {
  URL.createObjectURL = jest.fn(() => `blob:preview-${++objectUrls}`);
  URL.revokeObjectURL = jest.fn();
});

beforeEach(() => {
  objectUrls = 0;
});

afterEach(() => jest.clearAllMocks());

const WITH_PHOTO = makeContact({
  photo_url: "/api/v1/contacts/1/photo?v=1756230000",
  photo_updated_at: "2026-08-26T09:00:00Z",
});

function makeFile(name: string, type: string, size = 1024): File {
  const file = new File(["x"], name, { type });
  // `userEvent.upload` filters on `accept`, and a real multi-megabyte buffer
  // would be wasteful, so drive the input directly and fake the size.
  Object.defineProperty(file, "size", { value: size });
  return file;
}

function choose(file: File): HTMLInputElement {
  const input = screen.getByLabelText(/^photo/i) as HTMLInputElement;
  Object.defineProperty(input, "files", { value: [file], configurable: true });
  fireEvent.change(input);
  return input;
}

describe("ContactPhotoField", () => {
  it("previews a newly chosen file before the form is submitted", () => {
    const { container } = render(<ContactPhotoField />);

    choose(makeFile("ada.png", "image/png"));

    expect(URL.createObjectURL).toHaveBeenCalled();
    expect(container.querySelector("img")).toHaveAttribute(
      "src",
      "blob:preview-1",
    );
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("rejects a file over the API's 5 MiB cap with a visible message", () => {
    const { container } = render(<ContactPhotoField />);

    const input = choose(
      makeFile("huge.png", "image/png", MAX_PHOTO_BYTES + 1),
    );

    expect(screen.getByRole("alert")).toHaveTextContent(/larger than 5 MB/i);
    expect(input).toHaveAttribute("aria-invalid", "true");
    // The rejected file is dropped, so a submit cannot smuggle it to the API.
    expect(input.value).toBe("");
    expect(container.querySelector("img")).toBeNull();
    expect(URL.createObjectURL).not.toHaveBeenCalled();
  });

  it("rejects a type the API does not accept", () => {
    render(<ContactPhotoField />);

    choose(makeFile("resume.pdf", "application/pdf"));

    expect(screen.getByRole("alert")).toHaveTextContent(/not supported/i);
    expect(URL.createObjectURL).not.toHaveBeenCalled();
  });

  it("shows the existing photo and offers to remove it", () => {
    const { container } = render(<ContactPhotoField contact={WITH_PHOTO} />);

    expect(container.querySelector("img")).toHaveAttribute(
      "src",
      photoSrc(WITH_PHOTO),
    );

    const remove = screen.getByLabelText(/remove photo/i);
    expect(remove).toHaveAttribute("name", "remove_photo");

    fireEvent.click(remove);
    expect(remove).toBeChecked();
    expect(container.querySelector("img")).toBeNull();
  });

  it("offers no removal control when there is nothing to remove", () => {
    render(<ContactPhotoField contact={makeContact()} />);

    expect(screen.queryByLabelText(/remove photo/i)).toBeNull();
    expect(screen.getByText("AL")).toBeInTheDocument();
  });

  it("un-ticks removal when a replacement is picked", () => {
    render(<ContactPhotoField contact={WITH_PHOTO} />);

    const remove = screen.getByLabelText(/remove photo/i);
    fireEvent.click(remove);
    choose(makeFile("new.jpg", "image/jpeg"));

    expect(remove).not.toBeChecked();
  });

  it("releases the object URL when the preview is replaced", () => {
    render(<ContactPhotoField />);

    choose(makeFile("first.png", "image/png"));
    choose(makeFile("second.png", "image/png"));

    expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:preview-1");
  });
});
