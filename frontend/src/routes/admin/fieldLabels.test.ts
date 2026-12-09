import { describe, expect, it } from "vitest";
import { humanizeFieldPath } from "@/routes/admin/fieldLabels";

describe("humanizeFieldPath", () => {
  it("labels indexed groups from one-based positions", () => {
    expect(humanizeFieldPath("variants[0].sku")).toBe("Variant 1, SKU");
    expect(humanizeFieldPath("Variants[2].PriceCents")).toBe("Variant 3, Price");
    expect(humanizeFieldPath("images[1].alt")).toBe("Image 2, Alt text");
    expect(humanizeFieldPath("specs[0].k")).toBe("Spec 1, Name");
  });

  it("labels plain and model fields", () => {
    expect(humanizeFieldPath("slug")).toBe("Slug");
    expect(humanizeFieldPath("variants")).toBe("Variants");
    expect(humanizeFieldPath("model.caseDiameterMm")).toBe("3D model, Case diameter (mm)");
    expect(humanizeFieldPath("someNewField")).toBe("Some new field");
  });
});
