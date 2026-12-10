import { act, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { beforeEach, describe, expect, it } from "vitest";
import { CompareToggle } from "@/components/catalog/CompareToggle";
import { CompareTray } from "@/components/catalog/CompareTray";
import { compareStore } from "@/features/catalog/compareStore";

const p = (slug: string) => ({ slug, name: `Watch ${slug}`, kind: "watch", image: null });

beforeEach(() => {
  window.localStorage.clear();
  compareStore.reload();
});

describe("compare tray", () => {
  it("is absent when empty, offers Compare from two products, and explains the fourth", () => {
    render(
      <MemoryRouter>
        <CompareTray />
        {["a", "b", "c", "d"].map((s) => (
          <CompareToggle key={s} product={p(s)} />
        ))}
      </MemoryRouter>,
    );
    expect(screen.queryByLabelText("Compare tray")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Compare Watch a" }));
    expect(screen.getByText("Add one more to compare.")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /Compare \(/ })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Compare Watch b" }));
    expect(screen.getByRole("link", { name: "Compare (2)" })).toHaveAttribute("href", "/compare?p=a,b");
    fireEvent.click(screen.getByRole("button", { name: "Compare Watch c" }));
    fireEvent.click(screen.getByRole("button", { name: "Compare Watch d" }));
    expect(screen.getByText(/up to 3 products/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Compare Watch d" })).toHaveAttribute("aria-pressed", "false");
    act(() => compareStore.clear());
  });
});
