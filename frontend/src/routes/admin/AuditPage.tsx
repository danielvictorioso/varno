import { useState } from "react";
import { Link } from "react-router";
import { useAuditLog, type AuditEntry } from "@/api/adminInsights";
import { ENTITY_TYPES, changeText, entityLink, formatClock, groupByDay } from "@/components/admin/insights";
import { EmptyState, ErrorState, PageHead, RowSkeleton, ShowMore } from "@/components/admin/parts";
import { Button } from "@/components/primitives/Button";
import { Input, Select } from "@/components/primitives/Field";
import { useDocumentTitle } from "@/lib/useDocumentTitle";
import { useUrlEnum, useUrlSearch } from "@/routes/admin/useUrlFilters";

const TYPE_VALUES = ["", ...ENTITY_TYPES.map((t) => t.value)] as const;

/** Array values (e.g. roles) read as a list, one item per line; `marked` items are the ones that changed. */
function ChangeValue({ v, marked, mark }: { v: unknown; marked?: Set<string>; mark?: "del" | "ins" }) {
  if (Array.isArray(v) && v.length > 0) {
    return (
      <ul className="adm-diff__list">
        {v.map((item, i) => {
          const text = changeText(item);
          const Tag = mark && marked?.has(text) ? mark : "span";
          return (
            <li key={i}>
              <Tag>{text}</Tag>
            </li>
          );
        })}
      </ul>
    );
  }
  return <>{Array.isArray(v) ? "none" : changeText(v)}</>;
}

/** For list fields only the items that left are struck and the items that arrived are marked, never the ones that stayed. */
function listDelta(before: unknown, after: unknown) {
  if (!Array.isArray(before) || !Array.isArray(after)) return null;
  const was = new Set(before.map(changeText));
  const now = new Set(after.map(changeText));
  return { removed: new Set([...was].filter((x) => !now.has(x))), added: new Set([...now].filter((x) => !was.has(x))) };
}

function Changes({ changes }: { changes: NonNullable<AuditEntry["changes"]> }) {
  const fields = Object.entries(changes);
  return (
    <div className="adm-diff" role="table" aria-label="Changes">
      <div className="adm-diff__row adm-diff__row--head" role="row">
        <span role="columnheader">Field</span>
        <span role="columnheader">Before</span>
        <span role="columnheader">After</span>
      </div>
      {fields.map(([field, pair]) => {
        const delta = listDelta(pair[0], pair[1]);
        return (
          <div className="adm-diff__row" role="row" key={field}>
            <span className="adm-diff__field" role="rowheader">
              {field}
            </span>
            {delta ? (
              <span className="adm-diff__before adm-diff__before--list" role="cell">
                <ChangeValue v={pair[0]} marked={delta.removed} mark="del" />
              </span>
            ) : (
              <del className="adm-diff__before" role="cell">
                <ChangeValue v={pair[0]} />
              </del>
            )}
            <span className="adm-diff__after" role="cell">
              <ChangeValue v={pair[1]} marked={delta?.added} mark="ins" />
            </span>
          </div>
        );
      })}
    </div>
  );
}

function Row({ e }: { e: AuditEntry }) {
  const [open, setOpen] = useState(false);
  const link = entityLink(e);
  const hasChanges = !!e.changes && Object.keys(e.changes).length > 0;
  const panel = `audit-${e.id}`;
  return (
    <li className="adm-audit__row">
      <time className="adm-audit__time tabular" dateTime={e.createdAt}>
        {formatClock(e.createdAt)}
      </time>
      <div className="adm-audit__main">
        <p className="adm-audit__sentence">
          <span className="adm-audit__actor">{e.actor}</span> <span className="adm-audit__summary">{e.summary}</span>
        </p>
        <p className="adm-audit__meta">
          <span className="adm-audit__type">{e.entityType}</span>
          {link ? (
            <Link to={link} className="adm-link">
              Open {e.entityType}
            </Link>
          ) : null}
          {hasChanges ? (
            <button type="button" className="adm-audit__toggle" aria-expanded={open} aria-controls={panel} onClick={() => setOpen((o) => !o)}>
              {open ? "Hide changes" : "Show changes"}
            </button>
          ) : null}
        </p>
        {open && e.changes ? (
          <div id={panel}>
            <Changes changes={e.changes} />
          </div>
        ) : null}
      </div>
    </li>
  );
}

export function AuditPage() {
  useDocumentTitle("Audit log");
  const search = useUrlSearch(400, "q");
  const actor = useUrlSearch(400, "actor");
  const [type, setType] = useUrlEnum<string>("type", TYPE_VALUES, "");
  const list = useAuditLog(search.query, type, actor.query);
  const rows = list.data?.pages.flatMap((p) => p.items) ?? [];
  const days = groupByDay(rows);
  const filtered = !!(search.query || type || actor.query);
  const clear = () => {
    search.clear();
    actor.clear();
    setType("");
  };
  return (
    <>
      <PageHead title="Audit log" lede="Every change made in the admin, newest first." />
      <div className="adm-toolbar">
        <div className="adm-toolbar__search">
          <Input
            label="Search"
            type="search"
            placeholder="Search summaries"
            value={search.text}
            onChange={(e) => search.onChange(e.target.value)}
          />
        </div>
        <div className="adm-toolbar__select">
          <Select label="Type" value={type} onChange={(e) => setType(e.target.value)}>
            <option value="">All types</option>
            {ENTITY_TYPES.map((t) => (
              <option key={t.value} value={t.value}>
                {t.label}
              </option>
            ))}
          </Select>
        </div>
        <div className="adm-toolbar__search">
          <Input
            label="Actor email"
            type="search"
            placeholder="staff@varno.test"
            value={actor.text}
            onChange={(e) => actor.onChange(e.target.value)}
          />
        </div>
      </div>
      {list.isPending ? <RowSkeleton rows={8} cols={3} /> : null}
      {list.isError && rows.length === 0 ? <ErrorState error={list.error} onRetry={() => void list.refetch()} /> : null}
      {list.isSuccess && rows.length === 0 ? (
        <EmptyState
          title={filtered ? "Nothing matches" : "Nothing recorded yet"}
          body={filtered ? "Try a different search, type or actor." : "Changes made in the admin are listed here as they happen."}
          action={
            filtered ? (
              <Button variant="secondary" size="sm" onClick={clear}>
                Clear filters
              </Button>
            ) : undefined
          }
        />
      ) : null}
      {days.length > 0 ? (
        <div className={`adm-audit${list.isPlaceholderData ? " adm-dim" : ""}`}>
          {days.map((d) => (
            <section key={d.day} aria-labelledby={`day-${d.day}`} className="adm-audit__day">
              <h2 className="adm-audit__heading" id={`day-${d.day}`}>
                {d.heading}
              </h2>
              <ul className="adm-audit__list">
                {d.entries.map((e) => (
                  <Row key={e.id} e={e} />
                ))}
              </ul>
            </section>
          ))}
        </div>
      ) : null}
      <ShowMore shown={rows.length} hasMore={!!list.hasNextPage} loading={list.isFetchingNextPage} onMore={() => void list.fetchNextPage()} />
    </>
  );
}
