import type { NewReview, ReviewRating } from "@/api/types";

export const TITLE_MIN = 3;
export const TITLE_MAX = 80;
export const BODY_MIN = 20;
export const BODY_MAX = 2000;

export type ReviewDraft = { rating: ReviewRating | 0; title: string; body: string };
export type ReviewErrors = Partial<Record<"rating" | "title" | "body", string>>;

export function emptyDraft(): ReviewDraft {
  return { rating: 0, title: "", body: "" };
}

/** Client-side check that mirrors the API limits: title 3-80, body 20-2000, rating 1-5. */
export function validateReview(d: ReviewDraft): ReviewErrors {
  const e: ReviewErrors = {};
  if (d.rating < 1 || d.rating > 5) e.rating = "Choose a rating from 1 to 5.";
  const title = d.title.trim();
  if (title.length < TITLE_MIN) e.title = `Title needs at least ${TITLE_MIN} characters.`;
  else if (title.length > TITLE_MAX) e.title = `Title can be at most ${TITLE_MAX} characters.`;
  const body = d.body.trim();
  if (body.length < BODY_MIN) e.body = `Tell us a bit more: at least ${BODY_MIN} characters.`;
  else if (body.length > BODY_MAX) e.body = `Review can be at most ${BODY_MAX} characters.`;
  return e;
}

export function toNewReview(d: ReviewDraft): NewReview {
  return { rating: d.rating as ReviewRating, title: d.title.trim(), body: d.body.trim() };
}
