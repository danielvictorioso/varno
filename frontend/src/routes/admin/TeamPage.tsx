import { useState, type FormEvent } from "react";
import { useRevokeTeamMember, useSetTeamRole, useTeam, type TeamMember, type TeamRole } from "@/api/adminInsights";
import { isApiError } from "@/api/errors";
import { ConfirmDialog, EmptyState, ErrorState, PageHead, RowSkeleton } from "@/components/admin/parts";
import { Button } from "@/components/primitives/Button";
import { Input, Select } from "@/components/primitives/Field";
import { useToast } from "@/components/primitives/Toast";
import { useDocumentTitle } from "@/lib/useDocumentTitle";

const ROLE_LABEL: Record<TeamRole, string> = { staff: "Staff", admin: "Admin" };

/** Plain sentence for a team mutation failure; the two documented codes get their own wording. */
export function teamErrorMessage(err: unknown): string {
  if (isApiError(err)) {
    if (err.code === "not_found") return "No account has that email. They need to create an account first.";
    if (err.code === "last_admin") return "There must always be one admin. Make someone else an admin first.";
    return err.detail ?? err.title;
  }
  return "Something went wrong. Try again.";
}

function memberRole(m: TeamMember): TeamRole {
  return m.roles.includes("admin") ? "admin" : "staff";
}

function MemberRow({ m }: { m: TeamMember }) {
  const setRole = useSetTeamRole();
  const revoke = useRevokeTeamMember();
  const toast = useToast();
  const [confirm, setConfirm] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const role = memberRole(m);
  return (
    <li className="adm-team__item">
      <div className="adm-team__row">
      <div className="adm-team__who">
        <span className="adm-cell-strong adm-cell-wrap">{m.displayName || m.email}</span>
        <span className="adm-sku adm-cell-wrap">{m.email}</span>
      </div>
      <div className="adm-team__role">
        <Select
          label="Role"
          value={role}
          disabled={setRole.isPending}
          onChange={(e) => {
            setError(null);
            setRole.mutate(
              { email: m.email, role: e.target.value as TeamRole },
              { onError: (err) => setError(teamErrorMessage(err)), onSuccess: () => toast.show(`${m.email} is now ${e.target.value}.`, "success") },
            );
          }}
        >
          <option value="staff">{ROLE_LABEL.staff}</option>
          <option value="admin">{ROLE_LABEL.admin}</option>
        </Select>
      </div>
      <Button variant="quiet" size="sm" className="adm-team__remove" onClick={() => setConfirm(true)} aria-label={`Remove ${m.email} from the team`}>
        Remove
      </Button>
      </div>
      {error ? (
        <p className="adm-team__error" role="alert">
          {error}
        </p>
      ) : null}
      <ConfirmDialog
        open={confirm}
        title="Remove from the team?"
        body={`${m.email} goes back to a regular customer account. They lose access to the admin area immediately.`}
        confirmLabel="Remove"
        destructive
        busy={revoke.isPending}
        onClose={() => setConfirm(false)}
        onConfirm={() => {
          setError(null);
          revoke.mutate(m.id, {
            onSuccess: () => {
              setConfirm(false);
              toast.show(`${m.email} removed from the team.`, "success");
            },
            onError: (err) => {
              setConfirm(false);
              setError(teamErrorMessage(err));
            },
          });
        }}
      />
    </li>
  );
}

function AddMember() {
  const grant = useSetTeamRole();
  const toast = useToast();
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<TeamRole>("staff");
  const [error, setError] = useState<string | null>(null);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const value = email.trim();
    if (!/^\S+@\S+\.\S+$/.test(value)) {
      setError("Enter the email of an existing account.");
      return;
    }
    setError(null);
    grant.mutate(
      { email: value, role },
      {
        onSuccess: (m) => {
          setEmail("");
          toast.show(`${m.email} is now ${role}.`, "success");
        },
        onError: (err) => setError(teamErrorMessage(err)),
      },
    );
  };
  return (
    <form className="adm-team__add" onSubmit={submit} noValidate>
      <Input label="Email of an existing account" type="email" value={email} onChange={(e) => setEmail(e.target.value)} error={error ?? undefined} autoComplete="off" />
      <Select label="Role" value={role} onChange={(e) => setRole(e.target.value as TeamRole)}>
        <option value="staff">{ROLE_LABEL.staff}</option>
        <option value="admin">{ROLE_LABEL.admin}</option>
      </Select>
      <Button type="submit" variant="primary" loading={grant.isPending}>
        Add team member
      </Button>
    </form>
  );
}

export function TeamPage() {
  useDocumentTitle("Team");
  const team = useTeam();
  const members = team.data ?? [];
  return (
    <>
      <PageHead title="Team" lede="Staff manage the store; admins also handle refunds, the team and the audit log." />
      <section className="adm-section" aria-labelledby="team-add">
        <h2 className="adm-h2" id="team-add">
          Add a team member
        </h2>
        <AddMember />
      </section>
      <section className="adm-section" aria-labelledby="team-list">
        <h2 className="adm-h2" id="team-list">
          Staff and admins
        </h2>
        {team.isPending ? <RowSkeleton rows={4} cols={3} /> : null}
        {team.isError ? <ErrorState error={team.error} onRetry={() => void team.refetch()} /> : null}
        {team.isSuccess && members.length === 0 ? <EmptyState title="No team members" body="Add an existing account above." /> : null}
        {members.length > 0 ? (
          <ul className="adm-team">
            {members.map((m) => (
              <MemberRow key={m.id} m={m} />
            ))}
          </ul>
        ) : null}
      </section>
    </>
  );
}
