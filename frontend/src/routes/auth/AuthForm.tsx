import { useState, type FormEvent } from "react";
import { Link, Navigate, useNavigate, useSearchParams } from "react-router";
import { useAuthActions, useMe } from "@/api/hooks";
import { ApiError } from "@/api/errors";
import { Button } from "@/components/primitives/Button";
import { Input } from "@/components/primitives/Field";
import { useDocumentTitle } from "@/lib/useDocumentTitle";

function safeNext(raw: string | null): string {
  return raw && raw.startsWith("/") && !raw.startsWith("//") ? raw : "/account";
}

export function AuthPage({ mode }: { mode: "signin" | "register" }) {
  const isRegister = mode === "register";
  useDocumentTitle(isRegister ? "Create account" : "Sign in");
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const me = useMe();
  const { login, register } = useAuthActions();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [error, setError] = useState<ApiError | null>(null);
  const next = safeNext(params.get("next"));
  const m = isRegister ? register : login;

  if (me.data) return <Navigate to={next} replace />;

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (m.isPending) return;
    setError(null);
    const onError = (err: Error) => setError(err instanceof ApiError ? err : new ApiError({ status: 0, code: "unknown", title: err.message }));
    const onSuccess = () => navigate(next, { replace: true });
    if (isRegister) register.mutate({ email, password, displayName }, { onSuccess, onError });
    else login.mutate({ email, password }, { onSuccess, onError });
  };
  const generic = error && error.errors.length === 0 ? (error.code === "invalid_credentials" ? "Email or password is incorrect." : (error.detail ?? error.title)) : null;
  const other = `${isRegister ? "/signin" : "/register"}${params.get("next") ? `?next=${encodeURIComponent(params.get("next") ?? "")}` : ""}`;

  return (
    <div className="container page page--narrow">
      <h1 className="page__title">{isRegister ? "Create your account" : "Sign in"}</h1>
      <form className="form" onSubmit={submit} noValidate>
        {generic ? (
          <p className="banner banner--error" role="alert">
            {generic}
          </p>
        ) : null}
        {isRegister ? <Input label="Name" autoComplete="name" value={displayName} onChange={(e) => setDisplayName(e.target.value)} error={error?.fieldMessage("displayName")} required maxLength={80} /> : null}
        <Input label="Email" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} error={error?.fieldMessage("email")} required />
        <Input
          label="Password"
          type="password"
          autoComplete={isRegister ? "new-password" : "current-password"}
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          error={error?.fieldMessage("password")}
          hint={isRegister ? "12 or more characters, mixing at least two of letters, numbers or symbols." : undefined}
          required
        />
        <Button variant="primary" type="submit" loading={m.isPending}>
          {isRegister ? "Create account" : "Sign in"}
        </Button>
        <p className="form__alt">
          {isRegister ? "Already have an account?" : "New to Varno?"} <Link to={other} style={{ minWidth: 44, minHeight: 44, justifyContent: "center" }}>{isRegister ? "Sign in" : "Create an account"}</Link>
        </p>
      </form>
    </div>
  );
}
