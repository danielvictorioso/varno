import { keepPreviousData, useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/api/client";
import { ApiError } from "@/api/errors";
import type { Money, OrderStatus, Page } from "@/api/types";

/* ---------- DTOs (section 6.4.5: analytics, audit, team) ---------- */

export type AnalyticsRange = "30d" | "90d" | "12m";
export const ANALYTICS_RANGES: { value: AnalyticsRange; label: string }[] = [
  { value: "30d", label: "30 days" },
  { value: "90d", label: "90 days" },
  { value: "12m", label: "12 months" },
];

export type AnalyticsTotals = { revenueCents: Money; orders: number; aovCents: Money; refundedCents: Money; returnRate: number; newCustomers: number };
export type RevenuePoint = { date: string; cents: Money; orders: number };
export type TopProduct = { productId: string; name: string; units: number; cents: Money };
export type CategoryShare = { slug: string; name: string; cents: Money };
export type Analytics = {
  range: AnalyticsRange;
  totals: AnalyticsTotals;
  previous: AnalyticsTotals;
  revenueSeries: RevenuePoint[];
  /** The prior period's buckets, aligned one to one with `revenueSeries`. Optional until every API build sends it. */
  previousSeries?: RevenuePoint[];
  topProducts: TopProduct[];
  byCategory: CategoryShare[];
  statusMix: Record<OrderStatus, number>;
};

export type AuditEntry = {
  id: string;
  actor: string;
  action: string;
  entityType: string;
  entityId: string;
  summary: string;
  /** `{ field: [before, after] }`, or null when the action recorded no diff. */
  changes: Record<string, [unknown, unknown]> | null;
  createdAt: string;
};

export type TeamRole = "staff" | "admin";
export type TeamMember = { id: string; email: string; displayName: string; roles: string[] };

export const insightKeys = {
  analytics: (range: AnalyticsRange) => ["admin", "analytics", range] as const,
  audit: (q: string, entityType: string, actor: string) => ["admin", "audit", { q, entityType, actor }] as const,
  team: ["admin", "team"] as const,
};

const retryNot4xx = (count: number, err: unknown) => !(err instanceof ApiError && err.status >= 400 && err.status < 500) && count < 2;

/** Analytics for one range. The previous range's data stays on screen (flagged by `isPlaceholderData`) while the next one loads. */
export function useAnalytics(range: AnalyticsRange) {
  return useQuery({
    queryKey: insightKeys.analytics(range),
    queryFn: () => api<Analytics>("/admin/analytics", { query: { range } }),
    placeholderData: keepPreviousData,
    retry: retryNot4xx,
  });
}

export function useAuditLog(q: string, entityType: string, actor: string) {
  return useInfiniteQuery({
    queryKey: insightKeys.audit(q, entityType, actor),
    queryFn: ({ pageParam }) =>
      api<Page<AuditEntry>>("/admin/audit", { query: { q: q || undefined, entityType: entityType || undefined, actor: actor || undefined, cursor: pageParam || undefined, limit: 40 } }),
    initialPageParam: "",
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    placeholderData: keepPreviousData,
    retry: retryNot4xx,
  });
}

export function useTeam() {
  return useQuery({ queryKey: insightKeys.team, queryFn: () => api<TeamMember[]>("/admin/team"), retry: retryNot4xx });
}

export function useSetTeamRole() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (v: { email: string; role: TeamRole }) => api<TeamMember>("/admin/team", { method: "POST", body: v }),
    onSettled: () => {
      void qc.invalidateQueries({ queryKey: insightKeys.team });
      void qc.invalidateQueries({ queryKey: ["admin", "audit"] });
    },
  });
}

export function useRevokeTeamMember() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api<unknown>(`/admin/team/${encodeURIComponent(id)}`, { method: "DELETE" }),
    onSettled: () => {
      void qc.invalidateQueries({ queryKey: insightKeys.team });
      void qc.invalidateQueries({ queryKey: ["admin", "audit"] });
    },
  });
}
