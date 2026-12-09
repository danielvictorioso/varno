export type FieldError = { field: string; message: string; available?: number; variantId?: string };

export class ApiError extends Error {
  status: number;
  code: string;
  title: string;
  detail?: string;
  traceId?: string;
  errors: FieldError[];

  constructor(init: { status: number; code: string; title: string; detail?: string; traceId?: string; errors?: FieldError[] }) {
    super(init.detail ?? init.title);
    this.name = "ApiError";
    this.status = init.status;
    this.code = init.code;
    this.title = init.title;
    this.detail = init.detail;
    this.traceId = init.traceId;
    this.errors = init.errors ?? [];
  }

  /** Message for the field with this name, if the API reported one. */
  fieldMessage(field: string): string | undefined {
    const key = field.toLowerCase();
    const raw = this.errors.find((e) => {
      const f = e.field.toLowerCase();
      return f === key || f.endsWith(`.${key}`);
    })?.message;
    return raw ? friendlyMessage(raw) : undefined;
  }
}

/** Rewrites terse server wording into plain sentences without leaking internal limits. */
export function friendlyMessage(raw: string): string {
  if (/^is required/i.test(raw)) return "This field is required.";
  const fewer = /^must be (\d+) characters or fewer/i.exec(raw);
  if (fewer) return `Keep this to ${fewer[1]} characters or fewer.`;
  if (/^must be at most \d+ characters/i.test(raw)) return "This is too long.";
  const s = raw.charAt(0).toUpperCase() + raw.slice(1);
  return /[.!?]$/.test(s) ? s : `${s}.`;
}

/** User-facing text for any failure: the ProblemDetail detail or title, never a raw `Error.message`. */
export function describeError(e: unknown, fallback = "Something went wrong. Try again."): string {
  return e instanceof ApiError ? (e.detail ?? e.title) : fallback;
}

export function isApiError(e: unknown): e is ApiError {
  return e instanceof ApiError;
}

export async function parseProblem(res: Response): Promise<ApiError> {
  const type = res.headers.get("content-type") ?? "";
  if (type.includes("json")) {
    try {
      const body = (await res.json()) as Record<string, unknown>;
      return new ApiError({
        status: typeof body.status === "number" ? body.status : res.status,
        code: typeof body.code === "string" ? body.code : "unknown_error",
        title: typeof body.title === "string" ? body.title : "Something went wrong",
        detail: typeof body.detail === "string" ? body.detail : undefined,
        traceId: typeof body.traceId === "string" ? body.traceId : undefined,
        errors: Array.isArray(body.errors) ? (body.errors as FieldError[]) : [],
      });
    } catch {
      /* fall through */
    }
  }
  return new ApiError({ status: res.status, code: "unknown_error", title: res.statusText || "Something went wrong" });
}

export function networkError(): ApiError {
  return new ApiError({
    status: 0,
    code: "network_error",
    title: "Can't reach the store",
    detail: "Check your connection and try again.",
  });
}
