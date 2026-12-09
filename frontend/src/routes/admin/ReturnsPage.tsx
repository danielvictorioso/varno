import { useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router";
import { RETURN_REASON_LABEL, RETURN_STATUSES, useAdminReturn, useAdminReturns, useReturnStatus, type AdminReturn, type ReturnStatus } from "@/api/adminCare";
import { isApiError } from "@/api/errors";
import { MasterDetail, useWide } from "@/components/admin/MasterDetail";
import { ConfirmDialog, EmptyState, ErrorState, FilterTabs, PageHead, RowSkeleton, ShowMore, StatusTag, scrollRegion } from "@/components/admin/parts";
import { Button } from "@/components/primitives/Button";
import { Skeleton } from "@/components/primitives/Skeleton";
import { useToast } from "@/components/primitives/Toast";
import { ProductImage } from "@/components/product/ProductImage";
import { formatDate, formatDateTime, formatMoney, titleCase } from "@/lib/format";
import { useDocumentTitle } from "@/lib/useDocumentTitle";
import { useUrlEnum } from "@/routes/admin/useUrlFilters";

type Filter = "" | ReturnStatus;
const FILTERS: readonly Filter[] = ["", ...RETURN_STATUSES];
const TAB_OPTIONS: { value: Filter; label: string }[] = [{ value: "", label: "All" }, ...RETURN_STATUSES.map((s) => ({ value: s, label: titleCase(s) }))];

function Row({ r, selected, qs, onOpen }: { r: AdminReturn; selected: boolean; qs: string; onOpen: () => void }) {
  return (
    <tr className={selected ? "adm-row--selected" : undefined} aria-selected={selected || undefined} onClick={onOpen}>
      <th scope="row" className="adm-cell-strong adm-nowrap">
        <Link to={`/admin/returns/${r.id}${qs ? `?${qs}` : ""}`} className="adm-link tabular" aria-current={selected ? "true" : undefined} onClick={(e) => e.stopPropagation()}>
          {r.number}
        </Link>
      </th>
      <td className="tabular adm-nowrap">{r.orderNumber}</td>
      <td className="adm-col-opt">
        <span className="adm-cell-wrap">{r.email}</span>
      </td>
      <td className="adm-col-opt">{RETURN_REASON_LABEL[r.reason] ?? titleCase(r.reason)}</td>
      <td className="adm-nowrap adm-col-opt">{formatDate(r.createdAt)}</td>
      <td>
        <StatusTag status={r.status} />
      </td>
      <td className="adm-num tabular">{formatMoney(r.refundCents)}</td>
    </tr>
  );
}

function ReturnList({ selectedId }: { selectedId: string | undefined }) {
  const [status, setStatus] = useUrlEnum<Filter>("status", FILTERS, "");
  const list = useAdminReturns(status);
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const qs = params.toString();
  const rows = list.data?.pages.flatMap((p) => p.items) ?? [];
  return (
    <>
      <PageHead title="Returns" lede="Approve, reject and receive return requests. Refunds are issued from the order." />
      <div className="adm-toolbar">
        <FilterTabs label="Return status" value={status} options={TAB_OPTIONS} onChange={setStatus} />
      </div>
      {list.isPending ? <RowSkeleton rows={8} cols={7} /> : null}
      {list.isError && rows.length === 0 ? <ErrorState error={list.error} onRetry={() => void list.refetch()} /> : null}
      {list.isSuccess && rows.length === 0 ? (
        <EmptyState
          title={status ? `No ${status} returns` : "No returns"}
          body={status ? "Try another status." : "Return requests appear here when customers send them."}
          action={
            status ? (
              <Button variant="secondary" size="sm" onClick={() => setStatus("")}>
                Show all returns
              </Button>
            ) : undefined
          }
        />
      ) : null}
      {rows.length > 0 ? (
        <div className={`adm-table-wrap adm-table-wrap--sticky${list.isPlaceholderData ? " adm-dim" : ""}`} {...scrollRegion("Returns table")}>
          <table className="adm-table adm-table--dense adm-table--click">
            <thead>
              <tr>
                <th scope="col">Return</th>
                <th scope="col">Order</th>
                <th scope="col" className="adm-col-opt">Customer</th>
                <th scope="col" className="adm-col-opt">Reason</th>
                <th scope="col" className="adm-col-opt">Requested</th>
                <th scope="col">Status</th>
                <th scope="col" className="adm-num">
                  Value
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <Row key={r.id} r={r} selected={r.id === selectedId} qs={qs} onOpen={() => void navigate(`/admin/returns/${r.id}${qs ? `?${qs}` : ""}`)} />
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
      <ShowMore shown={rows.length} hasMore={!!list.hasNextPage} loading={list.isFetchingNextPage} onMore={() => void list.fetchNextPage()} />
    </>
  );
}

type Move = { status: "approved" | "rejected" | "received"; label: string; title: string; body: string; destructive?: boolean };
const MOVES: Record<string, Move[]> = {
  requested: [
    { status: "approved", label: "Approve", title: "Approve this return?", body: "The customer is emailed and can send the items back." },
    { status: "rejected", label: "Reject", title: "Reject this return?", body: "The customer is emailed with your note. This cannot be undone.", destructive: true },
  ],
  approved: [{ status: "received", label: "Mark received", title: "Mark the items received?", body: "The returned quantities go back into stock and the customer is emailed." }],
};

export function ReturnDetail({ id, panel }: { id: string; panel: boolean }) {
  const q = useAdminReturn(id);
  const move = useReturnStatus();
  const toast = useToast();
  const [params] = useSearchParams();
  const [pending, setPending] = useState<Move | null>(null);
  const qs = params.toString();
  const back = `/admin/returns${qs ? `?${qs}` : ""}`;
  const r = q.data;
  useDocumentTitle(r ? `Return ${r.number}` : "Return");

  const head = (
    <div className="adm-panel__head">
      {panel ? (
        <Link to={back} className="adm-link">
          Close
        </Link>
      ) : (
        <nav className="adm-crumb" aria-label="Breadcrumb">
          <Link to={back} className="adm-link">
            Returns
          </Link>
          <span aria-hidden="true">/</span>
          <span aria-current="page" className="tabular">
            {r?.number ?? "Return"}
          </span>
        </nav>
      )}
    </div>
  );

  if (q.isPending)
    return (
      <div className="adm-load" role="status" aria-label="Loading return">
        {head}
        <Skeleton height={28} width="50%" />
        <Skeleton height={160} />
      </div>
    );
  if (q.isError || !r)
    return (
      <div>
        {head}
        <ErrorState error={q.error} onRetry={() => void q.refetch()} />
      </div>
    );

  const moves = MOVES[r.status] ?? [];
  const run = (m: Move, note: string) =>
    move.mutate(
      { id: r.id, status: m.status, resolutionNote: note || undefined },
      {
        onSuccess: () => {
          setPending(null);
          toast.show(`Return ${m.status}.`, "success");
        },
        onError: (e) => {
          setPending(null);
          toast.show(isApiError(e) && e.code === "invalid_status_transition" ? "That move is no longer allowed. The return was reloaded." : isApiError(e) ? (e.detail ?? e.title) : "Could not update the return.", "error");
        },
      },
    );

  return (
    <div className="adm-detail">
      {head}
      <header className="adm-detail__head">
        <h2 className="adm-title adm-title--sm tabular">{r.number}</h2>
        <p className="adm-muted">
          <StatusTag status={r.status} /> <span className="adm-cell-wrap">{r.email}</span>
        </p>
      </header>
      <dl className="adm-facts">
        <div>
          <dt>Order</dt>
          <dd className="tabular">
            <Link to={`/admin/orders?q=${encodeURIComponent(r.orderNumber)}`} className="adm-link">
              {r.orderNumber}
            </Link>
          </dd>
        </div>
        <div>
          <dt>Reason</dt>
          <dd>{RETURN_REASON_LABEL[r.reason] ?? titleCase(r.reason)}</dd>
        </div>
        <div>
          <dt>Requested</dt>
          <dd>{formatDateTime(r.createdAt)}</dd>
        </div>
        <div>
          <dt>Value</dt>
          <dd className="tabular">{formatMoney(r.refundCents)}</dd>
        </div>
      </dl>
      {r.note ? (
        <section className="adm-detail__sec" aria-labelledby={`rn-${id}`}>
          <h3 className="adm-h3" id={`rn-${id}`}>
            Customer note
          </h3>
          <p className="adm-prose">{r.note}</p>
        </section>
      ) : null}

      <section className="adm-detail__sec" aria-labelledby={`ri-${id}`}>
        <h3 className="adm-h3" id={`ri-${id}`}>
          Items
        </h3>
        <ul className="adm-list adm-list--items">
          {r.items.map((it) => (
            <li key={it.orderItemId}>
              <ProductImage className="adm-thumb" src={it.image?.url} alt="" width={32} height={40} loading="lazy" />
              <span className="adm-picker__name">
                <span className="adm-cell-wrap">{it.productName}</span>
                <span className="adm-sku">{it.variantName}</span>
              </span>
              <span className="tabular">x{it.quantity}</span>
              <span className="tabular adm-list__end">{formatMoney(it.unitPriceCents * it.quantity)}</span>
            </li>
          ))}
        </ul>
      </section>

      {r.resolutionNote ? (
        <section className="adm-detail__sec" aria-labelledby={`rr-${id}`}>
          <h3 className="adm-h3" id={`rr-${id}`}>
            Resolution note
          </h3>
          <p className="adm-prose">{r.resolutionNote}</p>
        </section>
      ) : null}

      {moves.length > 0 ? (
        <div className="adm-detail__actions" role="group" aria-label="Return actions">
          {moves.map((m, i) => (
            <Button key={m.status} variant={m.destructive ? "destructive" : i === 0 ? "primary" : "secondary"} disabled={move.isPending} onClick={() => setPending(m)}>
              {m.label}
            </Button>
          ))}
        </div>
      ) : (
        <p className="adm-muted">{r.status === "received" ? "Received. Issue the refund from the order." : "No further actions for this return."}</p>
      )}

      <ConfirmDialog
        key={pending?.status ?? "none"}
        open={pending !== null}
        title={pending?.title ?? ""}
        body={<p>{pending?.body}</p>}
        noteLabel="Resolution note (optional)"
        confirmLabel={pending?.label ?? "Confirm"}
        destructive={pending?.destructive}
        busy={move.isPending}
        onClose={() => setPending(null)}
        onConfirm={(note) => pending && run(pending, note)}
      />
    </div>
  );
}

export function ReturnsPage() {
  useDocumentTitle("Admin returns");
  const { id } = useParams();
  const wide = useWide();
  return <MasterDetail list={<ReturnList selectedId={id} />} detail={id ? <ReturnDetail id={id} panel={wide} /> : null} detailLabel="Return detail" />;
}
