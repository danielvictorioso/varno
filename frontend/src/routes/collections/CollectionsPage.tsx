import { Link } from "react-router";
import { useCollections } from "@/api/hooks";
import { CollectionRow, CollectionRowSkeleton } from "@/components/catalog/CollectionRow";
import { Button } from "@/components/primitives/Button";
import { useDocumentTitle } from "@/lib/useDocumentTitle";

export function CollectionsPage() {
  useDocumentTitle("Collections");
  const q = useCollections();
  return (
    <div className="container page">
      <h1 className="page__title">Collections</h1>
      <p className="page__lede">Watches, straps and carry pieces grouped by how they get worn.</p>
      {q.isError ? (
        <div className="state" role="alert">
          <h2>Couldn&rsquo;t load the collections</h2>
          <p>{q.error.message}</p>
          <Button variant="secondary" loading={q.isFetching} onClick={() => void q.refetch()}>
            Try again
          </Button>
        </div>
      ) : q.isPending ? (
        <ul className="crows" aria-busy="true">
          {[0, 1].map((i) => (
            <CollectionRowSkeleton key={i} />
          ))}
        </ul>
      ) : q.data.length === 0 ? (
        <div className="state">
          <h2>No collections yet</h2>
          <p>Until the first one is published, every watch is in the main shop.</p>
          <Link to="/c/watches" className="btn btn--secondary">
            <span className="btn__label">Shop watches</span>
          </Link>
        </div>
      ) : (
        <ul className="crows">
          {q.data.map((c, i) => (
            <CollectionRow key={c.slug} collection={c} index={i} eager={i === 0} />
          ))}
        </ul>
      )}
    </div>
  );
}
