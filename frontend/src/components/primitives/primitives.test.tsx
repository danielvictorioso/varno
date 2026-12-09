import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { Button } from "@/components/primitives/Button";
import { Input } from "@/components/primitives/Field";
import { Swatch } from "@/components/primitives/Swatch";

describe("primitives", () => {
  it("wires the field error to the input with aria-describedby", () => {
    render(<Input label="Email" error="Enter a valid email" />);
    const input = screen.getByLabelText("Email");
    expect(input).toHaveAttribute("aria-invalid", "true");
    const id = input.getAttribute("aria-describedby");
    expect(id).toBeTruthy();
    expect(document.getElementById(id as string)).toHaveTextContent("Enter a valid email");
  });

  it("disables the button while loading so a double tap does nothing", () => {
    const onClick = vi.fn();
    render(
      <Button variant="primary" loading onClick={onClick}>
        Pay
      </Button>,
    );
    const btn = screen.getByRole("button");
    expect(btn).toBeDisabled();
    fireEvent.click(btn);
    expect(onClick).not.toHaveBeenCalled();
  });

  it("swatch reports selection state and selects on click", () => {
    const onSelect = vi.fn();
    render(<Swatch label="Steel" color="#ccc" selected={false} onSelect={onSelect} />);
    const r = screen.getByRole("radio", { name: "Steel" });
    expect(r).toHaveAttribute("aria-checked", "false");
    fireEvent.click(r);
    expect(onSelect).toHaveBeenCalledOnce();
  });
});
