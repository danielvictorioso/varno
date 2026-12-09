import { describe, expect, it } from "vitest";
import { countryName, optionLabel, truncateWords } from "@/lib/format";

describe("format helpers", () => {
  it("formats option labels the same everywhere", () => {
    expect(optionLabel("black-pvd")).toBe("Black PVD");
    expect(optionLabel("tan-leather")).toBe("Tan leather");
  });
  it("names countries", () => {
    expect(countryName("US")).toBe("United States");
  });
  it("truncates at a word boundary with an ellipsis", () => {
    const out = truncateWords("Bartholomew Maximilian Featherstonehaugh the Third of Many Names", 32);
    expect(out.endsWith("…")).toBe(true);
    expect(out.length).toBeLessThanOrEqual(33);
    expect(truncateWords("Short name")).toBe("Short name");
  });
});
