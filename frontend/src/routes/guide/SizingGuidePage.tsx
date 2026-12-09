import { Link } from "react-router";
import { Button } from "@/components/primitives/Button";
import { Skeleton } from "@/components/primitives/Skeleton";
import { scrollRegion } from "@/lib/scrollRegion";
import { useDocumentTitle } from "@/lib/useDocumentTitle";
import { CaseSizeScale, LugWidthScale } from "@/routes/guide/SizeScale";
import { useFitData, type FitData } from "@/routes/guide/useFitData";

function groupByWidth(data: FitData) {
  const widths = [...new Set([...data.watches.map((w) => w.lugWidthMm), ...data.straps.map((s) => s.widthMm)])].sort((a, b) => a - b);
  return widths.map((w) => ({ width: w, watches: data.watches.filter((x) => x.lugWidthMm === w), straps: data.straps.filter((x) => x.widthMm === w) }));
}

function Guide({ data }: { data: FitData }) {
  const groups = groupByWidth(data);
  const sorted = [...data.watches].sort((a, b) => a.lugWidthMm - b.lugWidthMm || a.name.localeCompare(b.name));
  return (
    <>
      <section aria-labelledby="g-lug">
        <h2 id="g-lug">Lug width</h2>
        <p>
          Lug width is the gap between a watch&rsquo;s lugs, measured in millimetres. A strap fits when its width matches that gap. Check the number first, then the style.
        </p>
        <div className="guide__table" role="region" aria-label="Lug width by watch">
          <table className="gtable">
            <thead>
              <tr>
                <th scope="col">Watch</th>
                <th scope="col" className="num">
                  Case size
                </th>
                <th scope="col" className="num">
                  Lug width
                </th>
              </tr>
            </thead>
            <tbody>
              {sorted.map((w) => (
                <tr key={w.slug}>
                  <th scope="row">
                    <Link to={`/p/${w.slug}`}>{w.name}</Link>
                  </th>
                  <td className="num tabular">{w.caseSizeMm === null ? "-" : `${w.caseSizeMm} mm`}</td>
                  <td className="num tabular">{w.lugWidthMm} mm</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <LugWidthScaleBlock data={data} />
      </section>
      <section aria-labelledby="g-fit">
        <h2 id="g-fit">Find straps that fit</h2>
        <p>
          Every strap below is listed under the width it is made for. Open a strap to see the watches it fits, or{" "}
          <Link to="/c/straps">browse all straps</Link>.
        </p>
        {groups.map((g) => (
          <div key={g.width} className="guide__group">
            <h3 className="tabular">{g.width} mm</h3>
            {g.straps.length > 0 ? (
              <ul className="guide__list">
                {g.straps.map((s) => (
                  <li key={s.slug}>
                    <Link to={`/p/${s.slug}`}>{s.name}</Link>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="muted">No straps in this width right now.</p>
            )}
            <p className="muted guide__for">
              For {g.watches.length} {g.watches.length === 1 ? "watch" : "watches"}: {g.watches.map((w) => w.name).join(", ") || "none listed"}.
            </p>
          </div>
        ))}
      </section>
      <section aria-labelledby="g-case">
        <h2 id="g-case">Case size</h2>
        <p>
          Case size is the diameter of the case without the crown, also in millimetres. It is the number that decides how a watch sits on the wrist, and it is separate from lug width: two watches of different diameters can take the same strap.
        </p>
        <figure className="guide__fig">
          <div className="guide__svg" {...scrollRegion("Case size diagram")}>
            <CaseSizeScale sizes={data.watches.flatMap((w) => (w.caseSizeMm === null ? [] : [w.caseSizeMm]))} />
          </div>
          <figcaption>Case diameters of the watches in the shop, drawn near life size. Screens vary, so use it to compare sizes with each other.</figcaption>
        </figure>
      </section>
    </>
  );
}

function LugWidthScaleBlock({ data }: { data: FitData }) {
  return (
    <figure className="guide__fig">
      <div className="guide__svg" {...scrollRegion("Lug width diagram")}>
        <LugWidthScale widths={data.watches.map((w) => w.lugWidthMm)} />
      </div>
      <figcaption>Lug widths drawn near life size.</figcaption>
    </figure>
  );
}

export function SizingGuidePage() {
  useDocumentTitle("Strap and size guide");
  const q = useFitData();
  return (
    <div className="container page">
      <article className="guide">
        <h1 className="page__title">Strap and size guide</h1>
        <p className="page__lede">How to pick a strap that fits, and how case sizes compare.</p>
        {q.isError ? (
          <div className="state" role="alert">
            <h2>Couldn&rsquo;t load the sizes</h2>
            <p>{q.error.message}</p>
            <Button variant="secondary" loading={q.isFetching} onClick={() => void q.refetch()}>
              Try again
            </Button>
          </div>
        ) : q.isPending ? (
          <div aria-busy="true">
            <Skeleton width="40%" height={32} />
            <Skeleton width="100%" height={240} style={{ marginTop: 16 }} />
          </div>
        ) : q.data.watches.length === 0 ? (
          <div className="state">
            <h2>No sizes to show yet</h2>
            <p>The watches have no lug widths listed, so there is nothing to match yet.</p>
            <Link to="/c/straps" className="btn btn--secondary">
              <span className="btn__label">Browse straps</span>
            </Link>
          </div>
        ) : (
          <Guide data={q.data} />
        )}
      </article>
    </div>
  );
}
