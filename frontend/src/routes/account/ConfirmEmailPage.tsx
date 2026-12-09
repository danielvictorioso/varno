import { Link, useSearchParams } from "react-router";
import { ApiError } from "@/api/errors";
import { Button } from "@/components/primitives/Button";
import { SweepLoader } from "@/components/primitives/SweepLoader";
import { useConfirmEmail } from "@/features/account/api";
import { useDocumentTitle } from "@/lib/useDocumentTitle";

/** Public page the emailed link opens: confirms the new address, or explains why the link no longer works. */
export function ConfirmEmailPage() {
  useDocumentTitle("Confirm email");
  const [params] = useSearchParams();
  const userId = params.get("userId") ?? "";
  const newEmail = params.get("newEmail") ?? "";
  const token = params.get("token") ?? "";
  const q = useConfirmEmail({ userId, newEmail, token });
  const missing = !userId || !newEmail || !token;
  const invalid = missing || (q.error instanceof ApiError && q.error.code === "token_invalid");
  return (
    <div className="container page page--narrow">
      <h1 className="page__title">Confirm your email</h1>
      {q.isSuccess ? (
        <div className="state state--left" role="status">
          <h2>Email updated</h2>
          <p>
            You'll now sign in with <strong className="arow__break">{q.data.email}</strong>.
          </p>
          <Link to="/account/security" className="btn btn--primary">
            <span className="btn__label">Back to security</span>
          </Link>
        </div>
      ) : invalid ? (
        <div className="state state--left" role="alert">
          <h2>This link has expired</h2>
          <p>The confirmation link is no longer valid, or it was already used. Request a new one from your security settings.</p>
          <Link to="/account/security" className="btn btn--primary">
            <span className="btn__label">Go to security</span>
          </Link>
        </div>
      ) : q.isError ? (
        <div className="state state--left" role="alert">
          <h2>We couldn't confirm that</h2>
          <p>{q.error instanceof ApiError ? (q.error.detail ?? q.error.title) : "Something went wrong."}</p>
          <Button variant="secondary" onClick={() => void q.refetch()}>
            Try again
          </Button>
        </div>
      ) : (
        <div className="state state--left" role="status">
          <SweepLoader label="Confirming your email" size={32} />
        </div>
      )}
    </div>
  );
}
