import { describe, expect, it } from "vitest";
import { emptyDraft, toNewReview, validateReview } from "@/lib/reviewValidation";

const good = { rating: 4 as const, title: "Wears daily", body: "Slim, light, and easy to read in any light." };

describe("validateReview", () => {
  it("accepts a complete review", () => {
    expect(validateReview(good)).toEqual({});
  });
  it("requires every field on an empty draft", () => {
    expect(Object.keys(validateReview(emptyDraft())).sort()).toEqual(["body", "rating", "title"]);
  });
  it("enforces title 3-80 after trimming", () => {
    expect(validateReview({ ...good, title: "  ab " }).title).toBeDefined();
    expect(validateReview({ ...good, title: "abc" }).title).toBeUndefined();
    expect(validateReview({ ...good, title: "a".repeat(81) }).title).toBeDefined();
    expect(validateReview({ ...good, title: "a".repeat(80) }).title).toBeUndefined();
  });
  it("enforces body 20-2000 after trimming", () => {
    expect(validateReview({ ...good, body: "too short" }).body).toBeDefined();
    expect(validateReview({ ...good, body: "x".repeat(20) }).body).toBeUndefined();
    expect(validateReview({ ...good, body: "x".repeat(2001) }).body).toBeDefined();
  });
});

describe("toNewReview", () => {
  it("trims text for the API", () => {
    expect(toNewReview({ ...good, title: "  Hi there  " })).toEqual({ rating: 4, title: "Hi there", body: good.body });
  });
});
