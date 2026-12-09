import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { FilterChips } from "@/components/search/FilterChips";

describe("FilterChips", () => {
  it("renders nothing without chips", () => {
    const { container } = render(<FilterChips chips={[]} onRemove={vi.fn()} onClear={vi.fn()} />);
    expect(container).toBeEmptyDOMElement();
  });

  it("removes one chip and clears all", () => {
    const chip = { key: "material:Steel", label: "Steel", remove: { material: [] } };
    const onRemove = vi.fn();
    const onClear = vi.fn();
    render(<FilterChips chips={[chip]} onRemove={onRemove} onClear={onClear} />);
    fireEvent.click(screen.getByRole("button", { name: "Remove filter: Steel" }));
    expect(onRemove).toHaveBeenCalledWith(chip);
    fireEvent.click(screen.getByRole("button", { name: "Clear all" }));
    expect(onClear).toHaveBeenCalled();
  });
});
