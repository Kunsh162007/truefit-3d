/**
 * Safely parses a fetch Response as JSON, turning plain-text gateway errors
 * (e.g. AWS Amplify HTTP 504 "Gateway Timeout" or 502 HTML) into clear messages
 * instead of crashing with "Unexpected token 'G' ... is not valid JSON".
 */
export async function safeParseJson<T>(res: Response): Promise<{
  ok: boolean;
  status: number;
  data: T | null;
  errorText: string | null;
}> {
  const raw = await res.text().catch(() => "");
  if (raw) {
    try {
      const parsed = JSON.parse(raw) as T;
      return { ok: res.ok, status: res.status, data: parsed, errorText: null };
    } catch {
      // Non-JSON response (e.g., AWS CloudFront/Amplify 504 Gateway Timeout)
    }
  }

  if (res.status === 504 || raw.toLowerCase().includes("gateway timeout")) {
    return {
      ok: false,
      status: res.status || 504,
      data: null,
      errorText:
        "The server took too long to respond (HTTP 504 Gateway Timeout — 0 extra credits were charged). Please tap Retry in a few seconds.",
    };
  }

  if (res.status === 502 || res.status === 503) {
    return {
      ok: false,
      status: res.status,
      data: null,
      errorText: `Virtual try-on service is temporarily busy (HTTP ${res.status} — 0 credits were charged). Please retry shortly.`,
    };
  }

  return {
    ok: res.ok,
    status: res.status,
    data: null,
    errorText: raw.slice(0, 140).trim() || `Unexpected server response (HTTP ${res.status}).`,
  };
}
