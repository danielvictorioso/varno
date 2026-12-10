import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "react-router";
import { api } from "@/api/client";
import { ApiError } from "@/api/errors";
import { markSession } from "@/api/hooks";
import type { Address, AddressInput, Preferences, Profile, Role, User } from "@/api/types";
import { WISHLIST_IDS_KEY } from "@/features/care/api";
import { useToast } from "@/components/primitives/Toast";

export const isStaff = (roles: readonly Role[] | undefined): boolean => !!roles && (roles.includes("staff") || roles.includes("admin"));

export const ACCOUNT_KEY = ["account"] as const;
export const ADDRESSES_KEY = ["account", "addresses"] as const;

export function useProfile(enabled = true) {
  return useQuery({ queryKey: ACCOUNT_KEY, enabled, queryFn: () => api<Profile>("/account") });
}

export function useAddresses(enabled = true) {
  return useQuery({ queryKey: ADDRESSES_KEY, enabled, queryFn: () => api<Address[]>("/account/addresses") });
}


export function useWishlistCount(enabled = true) {
  return useQuery({ queryKey: WISHLIST_IDS_KEY, enabled, retry: false, queryFn: () => api<string[]>("/wishlist/ids"), select: (ids) => ids.length });
}

export function useUpdateProfile() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: { displayName?: string; preferences?: Partial<Preferences> }) => api<Profile>("/account", { method: "PATCH", body }),
    onSuccess: (profile, vars) => {
      qc.setQueryData(ACCOUNT_KEY, profile);
      if (vars.displayName !== undefined) qc.setQueryData<User | null>(["me"], (me) => (me ? { ...me, displayName: profile.displayName } : me));
    },
  });
}

/** Switch toggles apply at once and roll back (with a toast) when the API refuses. */
export function useTogglePreference() {
  const qc = useQueryClient();
  const toast = useToast();
  return useMutation({
    mutationFn: (patch: Partial<Preferences>) => api<Profile>("/account", { method: "PATCH", body: { preferences: patch } }),
    onMutate: async (patch) => {
      await qc.cancelQueries({ queryKey: ACCOUNT_KEY });
      const previous = qc.getQueryData<Profile>(ACCOUNT_KEY);
      if (previous) qc.setQueryData<Profile>(ACCOUNT_KEY, { ...previous, preferences: { ...previous.preferences, ...patch } });
      return { previous, patch };
    },
    onError: (_e, _patch, ctx) => {
      // Undo only the keys this request touched so a second, still-pending toggle is not clobbered.
      qc.setQueryData<Profile>(ACCOUNT_KEY, (cur) => {
        if (!cur || !ctx?.previous) return cur;
        const restored = { ...cur.preferences };
        for (const k of Object.keys(ctx.patch) as (keyof Preferences)[]) restored[k] = ctx.previous.preferences[k];
        return { ...cur, preferences: restored };
      });
      toast.show("Couldn't save that change. It was undone.", "error");
    },
    onSuccess: () => toast.show("Preference saved", "success"),
  });
}

export function toAddressInput(a: Address, over: Partial<AddressInput> = {}): AddressInput {
  const { fullName, line1, line2, city, region, postalCode, country, phone, label, isDefaultShipping } = a;
  return {
    fullName,
    line1,
    ...(line2 ? { line2 } : {}),
    city,
    region,
    postalCode,
    country,
    ...(phone ? { phone } : {}),
    ...(label ? { label } : {}),
    isDefaultShipping,
    ...over,
  };
}

export function useAddressMutations() {
  const qc = useQueryClient();
  const toast = useToast();
  const settle = () => void qc.invalidateQueries({ queryKey: ADDRESSES_KEY });
  const create = useMutation({ mutationFn: (b: AddressInput) => api<Address>("/account/addresses", { method: "POST", body: b }), onSuccess: settle });
  const update = useMutation({
    mutationFn: ({ id, body }: { id: string; body: AddressInput }) => api<Address>(`/account/addresses/${id}`, { method: "PUT", body }),
    onSuccess: settle,
  });
  const remove = useMutation({
    mutationFn: (id: string) => api<undefined>(`/account/addresses/${id}`, { method: "DELETE" }),
    onSuccess: settle,
  });
  const makeDefault = useMutation({
    mutationFn: (a: Address) => api<Address>(`/account/addresses/${a.id}`, { method: "PUT", body: toAddressInput(a, { isDefaultShipping: true }) }),
    onMutate: async (a) => {
      await qc.cancelQueries({ queryKey: ADDRESSES_KEY });
      const previous = qc.getQueryData<Address[]>(ADDRESSES_KEY);
      if (previous) {
        const next = previous.map((x) => ({ ...x, isDefaultShipping: x.id === a.id }));
        next.sort((x, y) => Number(y.isDefaultShipping) - Number(x.isDefaultShipping));
        qc.setQueryData(ADDRESSES_KEY, next);
      }
      return { previous };
    },
    onError: (_e, _a, ctx) => {
      if (ctx?.previous) qc.setQueryData(ADDRESSES_KEY, ctx.previous);
      toast.show("Couldn't change the default address. It was undone.", "error");
    },
    onSettled: settle,
  });
  return { create, update, remove, makeDefault };
}

export function useSecurityActions() {
  const qc = useQueryClient();
  const toast = useToast();
  const navigate = useNavigate();

  const endSession = (to: string, message: string) => {
    // Leave the account area first so its guard never sees the signed-out state.
    navigate(to, { replace: true });
    markSession(false);
    qc.removeQueries({ predicate: (q) => q.queryKey[0] !== "me" });
    qc.setQueryData(["me"], null);
    void qc.invalidateQueries({ queryKey: ["cart"] });
    toast.show(message, "info");
  };

  const changeEmail = useMutation({
    mutationFn: (b: { newEmail: string; currentPassword: string }) => api<Profile>("/account/email", { method: "POST", body: b }),
    onSuccess: (profile) => qc.setQueryData(ACCOUNT_KEY, profile),
  });
  const changePassword = useMutation({
    mutationFn: (b: { currentPassword: string; newPassword: string }) => api<undefined>("/account/password", { method: "POST", body: b }),
    onSuccess: () => toast.show("Password changed. Other devices were signed out.", "success"),
  });
  const revokeSessions = useMutation({
    mutationFn: (b: { currentPassword: string }) => api<undefined>("/account/sessions/revoke", { method: "POST", body: b }),
    onSuccess: () => endSession("/signin", "You were signed out everywhere. Sign in again to continue."),
  });
  const deleteAccount = useMutation({
    mutationFn: (b: { currentPassword: string }) => api<undefined>("/account", { method: "DELETE", body: { ...b, confirm: "DELETE" } }),
    onSuccess: () => endSession("/", "Your account was deleted."),
  });
  return { changeEmail, changePassword, revokeSessions, deleteAccount };
}

export function useConfirmEmail(params: { userId: string; newEmail: string; token: string }) {
  const qc = useQueryClient();
  return useQuery({
    queryKey: ["account", "confirm-email", params.userId, params.newEmail, params.token],
    enabled: !!(params.userId && params.newEmail && params.token),
    retry: false,
    staleTime: Infinity,
    gcTime: Infinity,
    queryFn: async () => {
      const user = await api<User>("/account/email/confirm", { method: "POST", body: params });
      void qc.invalidateQueries({ queryKey: ["me"] });
      void qc.invalidateQueries({ queryKey: ACCOUNT_KEY });
      return user;
    },
  });
}

/** Maps an error from a re-authenticating form onto the field that caused it. */
export function passwordError(e: unknown): string | undefined {
  if (e instanceof ApiError && e.code === "reauth_failed") return "That password isn't correct.";
  return e instanceof ApiError ? e.fieldMessage("currentPassword") : undefined;
}
