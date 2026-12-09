import { render, screen } from "@testing-library/react";
import { App } from "@/App";

describe("App shell", () => {
  it("renders the wordmark in the header", () => {
    render(<App />);
    expect(screen.getByRole("banner")).toHaveTextContent("Varno");
  });
});
