/**
 * What this file does: Wraps browser fetch with a consistent error contract for hooks and client components.
 * What calls it: React Query hooks under `src/hooks`.
 * What it calls: Browser `fetch`.
 * One thing a junior engineer would likely get wrong when writing something similar: Letting every hook parse a slightly different response shape until retry and error states become inconsistent.
 */
type ApiSuccess<T> = {
  data: T;
};

type ApiFailure = {
  error: {
    message: string;
  };
};

export async function apiFetch<T>(input: RequestInfo, init?: RequestInit): Promise<T> {
  const response = await fetch(input, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      ...(init?.headers ?? {})
    }
  });

  const payload = (await response.json()) as ApiSuccess<T> | ApiFailure;

  if (!response.ok || "error" in payload) {
    throw new Error("error" in payload ? payload.error.message : "Request failed");
  }

  return payload.data;
}
