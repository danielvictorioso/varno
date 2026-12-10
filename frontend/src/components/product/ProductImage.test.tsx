import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { ProductImage } from "@/components/product/ProductImage";

describe("ProductImage", () => {
  it("renders the still when there is a source", () => {
    render(<ProductImage src="/renders/a.png" alt="Field watch" kind="watch" name="Field" width={800} height={1000} />);
    expect(screen.getByAltText("Field watch")).toHaveAttribute("src", "/renders/a.png");
  });

  it("renders the designed fallback when the source is missing", () => {
    const { container } = render(<ProductImage src={null} alt="Field watch" kind="watch" name="Field Chronograph" width={800} height={1000} />);
    expect(container.querySelector("img")).toBeNull();
    expect(screen.getByRole("img", { name: "Field watch" })).toBeInTheDocument();
    expect(screen.getByText("Field Chronograph")).toBeInTheDocument();
  });

  it("swaps to the fallback when the image fails to load", () => {
    const { container } = render(<ProductImage src="/renders/missing.png" alt="Strap" kind="strap" name="Leather strap" width={800} height={1000} />);
    fireEvent.error(container.querySelector("img") as HTMLImageElement);
    expect(container.querySelector("img")).toBeNull();
    expect(screen.getByRole("img", { name: "Strap" })).toBeInTheDocument();
    expect(screen.getByText("Leather strap")).toBeInTheDocument();
  });

  it("hides the name on thumbnails", () => {
    render(<ProductImage src={undefined} alt="" name="Tiny" width={40} height={50} />);
    expect(screen.queryByText("Tiny")).toBeNull();
  });
});
