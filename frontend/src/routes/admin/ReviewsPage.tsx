import { useAdminReviews, useSetReviewStatus, type AdminReview, type ReviewStatus } from "@/api/admin";
import { isApiError } from "@/api/errors";
import { EmptyState, ErrorState, FilterTabs, PageHead, RowSkeleton, ShowMore, StatusTag, scrollRegion } from "@/components/admin/parts";
import { Button } from "@/components/primitives/Button";
import { useToast } from "@/components/primitives/Toast";
import { formatDate } from "@/lib/format";
import { useDocumentTitle } from "@/lib/useDocumentTitle";
import { useUrlEnum } from "@/routes/admin/useUrlFilters";

const FILTERS = ["", "published", "hidden"] as const;
type Filter = (typeof FILTERS)[number];
const TABS: { value: Filter; label: string }[] = [
  { value: "", label: "All" },
  { value: "published", label: "Published" },
  { value: "hidden", label: "Hidden" },
];

function Stars({ n }: { n: number }) {
  return (
    <span className="adm-stars tabular" role="img" aria-label={`${n} out of 5`}>
      {n}/5
    </span>
  );
}

function Row({ r, onToggle, pending }: { r: AdminReview; onToggle: (next: ReviewStatus) => void; pending: boolean }) {
  const next: ReviewStatus = r.status === "hidden" ? "published" : "hidden";
  return (
    <tr>
      <td className="adm-nowrap">
        <Stars n={r.rating} />
      </td>
      <td className="adm-review-cell">
        <span className="adm-cell-strong adm-cell-wrap">{r.title}</span>
        <span className="adm-review-body">{r.body}</span>
        <span className="adm-sku">
          {r.authorName} · {r.productName} · {formatDate(r.createdAt)}
        </span>
      </td>
      <td>
        <StatusTag status={r.status} />
      </td>
      <td className="adm-actions-col">
        <Button variant="secondary" size="sm" disabled={pending} onClick={() => onToggle(next)} aria-label={`${next === "hidden" ? "Hide" : "Publish"} review "${r.title}"`}>
          {next === "hidden" ? "Hide" : "Publish"}
        </Button>
      </td>
    </tr>
  );
}

export function ReviewsPage() {
  useDocumentTitle("Admin reviews");
  const [status, setStatus] = useUrlEnum<Filter>("status", FILTERS, "");
  const list = useAdminReviews(status);
  const set = useSetReviewStatus();
  const toast = useToast();
  const rows = list.data?.pages.flatMap((p) => p.items) ?? [];

  const toggle = (r: AdminReview, next: ReviewStatus) =>
    set.mutate(
      { id: r.id, status: next },
      {
        onSuccess: () => toast.show(next === "hidden" ? "Review hidden." : "Review published.", "success"),
        onError: (e) => toast.show(isApiError(e) ? (e.detail ?? e.title) : "Could not update the review.", "error"),
      },
    );

  return (
    <>
      <PageHead title="Reviews" lede="Hidden reviews disappear from the shop and from product ratings." />
      <div className="adm-toolbar">
        <FilterTabs label="Filter by status" value={status} options={TABS} onChange={setStatus} />
      </div>
      {list.isPending ? <RowSkeleton rows={6} cols={4} /> : null}
      {list.isError && rows.length === 0 ? <ErrorState error={list.error} onRetry={() => void list.refetch()} /> : null}
      {list.isSuccess && rows.length === 0 ? (
        <EmptyState
          title={status ? `No ${status} reviews` : "No reviews yet"}
          body={status ? "Try another filter." : "Reviews from verified buyers show up here for moderation."}
          action={
            status ? (
              <Button variant="secondary" size="sm" onClick={() => setStatus("")}>
                Show all reviews
              </Button>
            ) : undefined
          }
        />
      ) : null}
      {rows.length > 0 ? (
        <div className={`adm-table-wrap${list.isPlaceholderData ? " adm-dim" : ""}`} {...scrollRegion("Reviews table")}>
          <table className="adm-table">
            <thead>
              <tr>
                <th scope="col">Rating</th>
                <th scope="col">Review</th>
                <th scope="col">Status</th>
                <th scope="col" className="adm-actions-col">
                  <span className="sr-only">Moderate</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <Row key={r.id} r={r} pending={set.isPending && set.variables?.id === r.id} onToggle={(n) => toggle(r, n)} />
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
      <ShowMore shown={rows.length} hasMore={!!list.hasNextPage} loading={list.isFetchingNextPage} onMore={() => void list.fetchNextPage()} />
    </>
  );
}
