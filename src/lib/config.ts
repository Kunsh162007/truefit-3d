export interface ServerConfig {
  mockMode: boolean;
  hasExplicitMockOverride: boolean;
  clothsyApiKey: string;
  clothsyKeyConfigured: boolean;
  appUrl: string;
  upstash: {
    enabled: boolean;
    url: string;
    token: string;
  };
  r2: {
    enabled: boolean;
    accountId: string;
    accessKeyId: string;
    secretAccessKey: string;
    bucketName: string;
    publicBaseUrl: string;
  };
  modal: {
    enabled: boolean;
    endpointUrl: string;
    webhookSecret: string;
  };
}

export function getServerConfig(): ServerConfig {
  const clothsyApiKey = (process.env.CLOTHSY_API_KEY ?? "").trim();
  const mockEnv = (process.env.MOCK_MODE ?? "").trim().toLowerCase();
  const hasExplicitMockOverride = mockEnv === "true" || mockEnv === "false";
  // Default cleanly to Practice Mode when no live Clothsy key is configured so 0 credits/keys are needed locally.
  const mockMode = mockEnv === "true" || (!clothsyApiKey && mockEnv !== "false");

  const upstashUrl = (process.env.UPSTASH_REDIS_REST_URL ?? "").trim().replace(/\/+$/, "");
  const upstashToken = (process.env.UPSTASH_REDIS_REST_TOKEN ?? "").trim();

  const r2AccountId = (process.env.R2_ACCOUNT_ID ?? "").trim();
  const r2AccessKeyId = (process.env.R2_ACCESS_KEY_ID ?? "").trim();
  const r2SecretAccessKey = (process.env.R2_SECRET_ACCESS_KEY ?? "").trim();
  const r2BucketName = (process.env.R2_BUCKET_NAME ?? "").trim();
  const r2PublicBaseUrl = (process.env.R2_PUBLIC_BASE_URL ?? "").trim().replace(/\/+$/, "");

  const modalEndpointUrl = (process.env.MODAL_3D_ENDPOINT_URL ?? "").trim().replace(/\/+$/, "");
  const modalWebhookSecret = (process.env.MODAL_WEBHOOK_SECRET ?? "").trim();

  const appUrl = (
    process.env.NEXT_PUBLIC_APP_URL ??
    (process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : "http://localhost:3000")
  )
    .trim()
    .replace(/\/+$/, "");

  return {
    mockMode,
    hasExplicitMockOverride,
    clothsyApiKey,
    clothsyKeyConfigured: Boolean(clothsyApiKey),
    appUrl,
    upstash: {
      enabled: Boolean(upstashUrl && upstashToken),
      url: upstashUrl,
      token: upstashToken,
    },
    r2: {
      enabled: Boolean(r2AccountId && r2AccessKeyId && r2SecretAccessKey && r2BucketName),
      accountId: r2AccountId,
      accessKeyId: r2AccessKeyId,
      secretAccessKey: r2SecretAccessKey,
      bucketName: r2BucketName,
      publicBaseUrl: r2PublicBaseUrl,
    },
    modal: {
      enabled: Boolean(modalEndpointUrl),
      endpointUrl: modalEndpointUrl,
      webhookSecret: modalWebhookSecret,
    },
  };
}

export function isServerlessRuntime(): boolean {
  return Boolean(
    process.env.AWS_LAMBDA_FUNCTION_NAME ||
      process.env.AWS_EXECUTION_ENV ||
      process.env.VERCEL
  );
}

export function resolveRequestOrigin(req?: {
  headers: { get(name: string): string | null };
}): string {
  const explicitEnv = (process.env.NEXT_PUBLIC_APP_URL ?? "").trim().replace(/\/+$/, "");
  if (
    explicitEnv &&
    !explicitEnv.includes("localhost") &&
    !explicitEnv.includes("127.0.0.1")
  ) {
    return explicitEnv;
  }

  if (req) {
    const rawHost =
      req.headers.get("x-forwarded-host") ?? req.headers.get("host") ?? "";
    const host = rawHost.split(",")[0].trim();
    if (host) {
      const isLocal = host.startsWith("localhost") || host.startsWith("127.0.0.1");
      const rawProto = (req.headers.get("x-forwarded-proto") ?? "").split(",")[0].trim();
      const proto = rawProto || (isLocal ? "http" : "https");
      return `${proto}://${host}`;
    }
  }

  return getServerConfig().appUrl;
}
