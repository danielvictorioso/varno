import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { Link } from "react-router";
import { useCreateReview, useMe, useReviews } from "@/api/hooks";
import { ApiError } from "@/api/errors";
import type { Review, ReviewRating, ReviewSort, ReviewSummary } from "@/api/types";
import { Button } from "@/components/primitives/Button";
import { Input, Textarea } from "@/components/primitives/Field";
import { Icon } from "@/components/primitives/Icon";
import { Skeleton } from "@/components/primitives/Skeleton";
import { SweepLoader } from "@/components/primitives/SweepLoader";
import { useToast } from "@/components/primitives/Toast";
import { Stars } from "@/components/reviews/Stars";
import { formatDate } from "@/lib/format";
import { BODY_MAX, emptyDraft, TITLE_MAX, toNewReview, validateReview, type ReviewDraft, type ReviewErrors } from "@/lib/reviewValidation";

const SORT_LABEL: Record<ReviewSort, string> = { newest: "Newest", rating_desc: "Highest rated", rating_asc: "Lowest rated" };

function Summary({ summary }: { summary: ReviewSummary }) {
  const max = Math.max(1, ...Object.values(summary.distribution));
  return (
    <div className="rsum">
      <div className="rsum__score">
        <p className="rsum__avg tabular">
          {summary.avg.toFixed(1)}
          <span className="sr-only"> out of 5</span>
        </p>
        <Stars value={summary.avg} size={20} />
        <p className="rsum__count tabular">
          {summary.count} {summary.count === 1 ? "review" : "reviews"}
        </p>
      </div>
      <ul className="rsum__bars" aria-label="Rating distribution">
        {([5, 4, 3, 2, 1] as const).map((n) => {
          const c = summary.distribution[String(n) as "1"];
          return (
            <li key={n} className="rsum__bar">
              <span className="rsum__star tabular">{n} {n === 1 ? "star" : "stars"}</span>
              <span className="rsum__track" aria-hidden="true">
                <span className="rsum__fill" style={{ transform: `scaleX(${c / max})` }} />
              </span>
              <span className="rsum__n tabular">{c}</span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function StarInput({ value, onChange, error }: { value: ReviewDraft["rating"]; onChange: (r: ReviewRating) => void; error?: string }) {
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const move = (e: KeyboardEvent, i: number) => {
    let next = i;
    if (e.key === "ArrowRight" || e.key === "ArrowDown") next = Math.min(4, i + 1);
    else if (e.key === "ArrowLeft" || e.key === "ArrowUp") next = Math.max(0, i - 1);
    else if (e.key === "Home") next = 0;
    else if (e.key === "End") next = 4;
    else return;
    e.preventDefault();
    onChange((next + 1) as ReviewRating);
    refs.current[next]?.focus();
  };
  const stop = value >= 1 ? value - 1 : 0;
  return (
    <div className={`field${error ? " field--error" : ""}`}>
      <span className="field__label" id="rating-label">
        Rating
      </span>
      <div className="starinput" role="radiogroup" aria-labelledby="rating-label" aria-describedby={error ? "rating-error" : undefined} aria-invalid={error ? true : undefined}>
        {[1, 2, 3, 4, 5].map((n, i) => (
          <button
            key={n}
            ref={(el) => {
              refs.current[i] = el;
            }}
            type="button"
            role="radio"
            aria-checked={value === n}
            aria-label={`${n} ${n === 1 ? "star" : "stars"}`}
            tabIndex={i === stop ? 0 : -1}
            className="starinput__btn"
            onClick={() => onChange(n as ReviewRating)}
            onKeyDown={(e) => move(e, i)}
          >
            <Icon name={n <= value ? "starFill" : "star"} size={28} />
          </button>
        ))}
      </div>
      {error ? (
        <p className="field__error" id="rating-error">
          <Icon name="alert" size={16} />
          <span>{error}</span>
        </p>
      ) : null}
    </div>
  );
}

function ReviewForm({
  draft,
  setDraft,
  errors,
  onSubmit,
  onCancel,
}: {
  draft: ReviewDraft;
  setDraft: (d: ReviewDraft) => void;
  errors: ReviewErrors;
  onSubmit: () => void;
  onCancel: () => void;
}) {
  const formRef = useRef<HTMLFormElement>(null);
  // Opening the form moves focus to the rating group (its selected, or first, star).
  useEffect(() => {
    formRef.current?.querySelector<HTMLElement>('.starinput [tabindex="0"]')?.focus();
  }, []);
  return (
    <form
      ref={formRef}
      className="rform"
      noValidate
      aria-label="Write a review"
      onSubmit={(e) => {
        e.preventDefault();
        onSubmit();
      }}
    >
      <StarInput value={draft.rating} onChange={(rating) => setDraft({ ...draft, rating })} error={errors.rating} />
      <Input label="Title" value={draft.title} maxLength={TITLE_MAX + 20} autoComplete="off" error={errors.title} onChange={(e) => setDraft({ ...draft, title: e.target.value })} />
      <div className="rform__body">
        <Textarea label="Review" rows={5} value={draft.body} error={errors.body} onChange={(e) => setDraft({ ...draft, body: e.target.value })} />
        <p className={`rform__counter tabular${draft.body.trim().length > BODY_MAX ? " rform__counter--over" : ""}`} aria-hidden="true">
          {draft.body.trim().length} / {BODY_MAX}
        </p>
      </div>
      <div className="actions rform__actions">
        <Button variant="primary" type="submit">
          Post review
        </Button>
        <Button variant="quiet" onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </form>
  );
}

function ReviewRow({ review, focusRef }: { review: Review; focusRef?: (el: HTMLLIElement | null) => void }) {
  return (
    <li className={`review${review.pending ? " review--pending" : ""}`} ref={focusRef} tabIndex={focusRef ? -1 : undefined}>
      <div className="review__top">
        <Stars value={review.rating} size={16} />
        <span className="sr-only">{review.rating} out of 5 stars</span>
        {review.pending ? (
          <span className="review__posting">
            <SweepLoader label="Posting" size={16} />
          </span>
        ) : null}
      </div>
      <h4 className="review__title">{review.title}</h4>
      <p className="review__body">{review.body}</p>
      <p className="review__meta">
        <span>{review.authorName}</span>
        <span aria-hidden="true">&middot;</span>
        <time dateTime={review.createdAt}>{formatDate(review.createdAt)}</time>
      </p>
    </li>
  );
}

export function Reviews({ slug }: { slug: string }) {
  const [sort, setSort] = useState<ReviewSort>("newest");
  const q = useReviews(slug, sort);
  const me = useMe();
  const toast = useToast();
  const create = useCreateReview(slug, sort, me.data?.displayName ?? "You");
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<ReviewDraft>(emptyDraft);
  const [errors, setErrors] = useState<ReviewErrors>({});
  const [invalidTick, setInvalidTick] = useState(0);
  const [cancelTick, setCancelTick] = useState(0);
  const [postedTitle, setPostedTitle] = useState<string | null>(null);
  const postedRow = useRef<HTMLLIElement | null>(null);

  const first = q.data?.pages[0];
  const viewer = first?.viewer;
  const all = q.data?.pages.flatMap((p) => p.items) ?? [];
  // A pending row is dropped once the confirmed copy of the same review is in the list.
  const items = all.filter((r) => !r.pending || !all.some((o) => !o.pending && o.title === r.title && o.authorName === r.authorName));

  const target = postedTitle === null ? undefined : items.find((r) => r.title === postedTitle);
  const targetId = target?.id;

  // Focus follows the action: first invalid field after a failed submit, the trigger after Cancel, the new review after a post.
  useEffect(() => {
    if (invalidTick === 0) return;
    document.querySelector<HTMLElement>('#review-form .field--error input, #review-form .field--error textarea, #review-form .field--error .starinput [tabindex="0"]')?.focus();
  }, [invalidTick]);
  useEffect(() => {
    if (cancelTick > 0) document.getElementById("review-trigger")?.focus();
  }, [cancelTick]);
  useEffect(() => {
    if (targetId) postedRow.current?.focus();
  }, [targetId]);

  const submit = () => {
    const found = validateReview(draft);
    setErrors(found);
    if (Object.keys(found).length > 0) {
      setInvalidTick((t) => t + 1);
      return;
    }
    setPostedTitle(draft.title.trim());
    setOpen(false);
    create.mutate(toNewReview(draft), {
      onSuccess: () => {
        setDraft(emptyDraft());
        toast.show("Thanks, your review is up.", "success");
      },
      onError: (err) => {
        setPostedTitle(null);
        setOpen(true);
        setInvalidTick((t) => t + 1);
        if (err instanceof ApiError) {
          setErrors({
            rating: err.fieldMessage("rating"),
            title: err.fieldMessage("title"),
            body: err.fieldMessage("body"),
          });
          toast.show(
            err.code === "not_verified_buyer"
              ? "Reviews are open to customers who bought this piece."
              : err.code === "review_exists"
                ? "You already reviewed this piece."
                : (err.detail ?? err.title),
            "error",
          );
        } else toast.show("Couldn't post your review. Try again.", "error");
      },
    });
  };

  let eligibility: React.ReactNode = null;
  if (viewer) {
    if (viewer.reason === "not_signed_in")
      eligibility = (
        <Link to={`/signin?next=${encodeURIComponent(`/p/${slug}`)}`} className="btn btn--secondary">
          <span className="btn__label">Sign in to write a review</span>
        </Link>
      );
    else if (viewer.reason === "not_verified_buyer") eligibility = <p className="muted">Reviews are open to customers who bought this piece.</p>;
    else if (viewer.reason === "review_exists") eligibility = <p className="muted">You reviewed this piece.</p>;
    else if (viewer.canReview && !open)
      eligibility = (
        <Button variant="secondary" id="review-trigger" aria-expanded={false} aria-controls="review-form" onClick={() => setOpen(true)}>
          Write a review
        </Button>
      );
  }

  return (
    <div className="reviews" id="reviews">
      <h2 className="pdp__h2 reviews__h2">Reviews</h2>
      {q.isPending ? (
        <div className="reviews__loading" aria-busy="true">
          <Skeleton width={160} height={64} />
          {[0, 1, 2].map((i) => (
            <div key={i} className="review review--skeleton">
              <Skeleton width={96} height={16} />
              <Skeleton width="50%" height={20} style={{ marginTop: 8 }} />
              <Skeleton width="100%" height={16} style={{ marginTop: 8 }} />
            </div>
          ))}
        </div>
      ) : q.isError && !first ? (
        <div className="state" role="alert">
          <h3>{q.error instanceof ApiError ? q.error.title : "Couldn't load reviews"}</h3>
          <p>{q.error.message}</p>
          <Button variant="secondary" onClick={() => void q.refetch()}>
            Retry
          </Button>
        </div>
      ) : first ? (
        <>
          {first.summary.count > 0 ? <Summary summary={first.summary} /> : null}
          <div className="reviews__eligibility">{eligibility}</div>
          {open && viewer?.canReview ? (
            <div id="review-form">
              <ReviewForm draft={draft} setDraft={setDraft} errors={errors} onSubmit={submit} onCancel={() => {
                  setOpen(false);
                  setCancelTick((t) => t + 1);
                }}
              />
            </div>
          ) : null}
          {items.length === 0 ? (
            <div className="reviews__empty">
              <h3>No reviews yet</h3>
              <p className="muted">{viewer?.canReview ? "Bought this piece? Be the first to say how it wears." : "Reviews from verified buyers will show here."}</p>
            </div>
          ) : (
            <>
              <div className="reviews__bar">
                <p className="reviews__shown tabular">
                  Showing {items.length} of {Math.max(items.length, first.summary.count)}
                </p>
                <label className="sort">
                  <span className="sort__label">Sort</span>
                  <select className="input select sort__select" value={sort} onChange={(e) => setSort(e.target.value as ReviewSort)}>
                    {(Object.keys(SORT_LABEL) as ReviewSort[]).map((k) => (
                      <option key={k} value={k}>
                        {SORT_LABEL[k]}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              <ul className="reviews__list">
                {items.map((r) => (
                  <ReviewRow key={r.id} review={r} focusRef={r.id === targetId ? (el) => void (postedRow.current = el) : undefined} />
                ))}
              </ul>
              {q.hasNextPage ? (
                <div className="more more--tight">
                  <Button variant="secondary" loading={q.isFetchingNextPage} onClick={() => void q.fetchNextPage()}>
                    Show more
                  </Button>
                </div>
              ) : null}
            </>
          )}
        </>
      ) : null}
    </div>
  );
}
