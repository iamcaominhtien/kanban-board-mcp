/** The server's own words for a refused request, `undefined` when it gave none. */
export function detailOf(error: unknown): string | undefined {
  const detail = (error as { response?: { data?: { detail?: unknown } } } | null)?.response?.data?.detail;
  return typeof detail === 'string' ? detail : undefined;
}
