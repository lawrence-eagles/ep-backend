import { z } from "zod";

// Real Better Auth user IDs validation.
// export const userId = z.string().trim().regex(/^[A-Za-z0-9]+$/).min(1).max(128);

// For Better auth Ids validation
export const userId = z.string().trim().min(1).max(128);

export function parseIds(value: string): string[] {
  return value
    .split(",")
    .map((id) => id.trim())
    .filter(Boolean);
}

const envSchema = z.object({
  NODE_ENV: z
    .enum(["development", "production", "test"])
    .default("development"),
  PORT: z.coerce.number().default(9000),
  DATABASE_URL: z.string().min(1),
  FRONTEND_URL: z.url(),
  BACKEND_URL: z.url(),
  REDIS_URL: z.url(),
  OPENAI_API_KEY: z.string().min(1),
  INNGEST_EVENT_KEY: z.string().min(1),
  INNGEST_SIGNING_KEY: z.string().min(1),
  BETTER_AUTH_SECRET: z
    .string()
    .min(32, { message: "BETTER_AUTH_SECRET must be at least 32 characters" }),
  BETTER_AUTH_URL: z.url(),
  FACEBOOK_CLIENT_ID: z.string().min(1),
  FACEBOOK_CLIENT_SECRET: z.string().min(1),
  GOOGLE_WEB_CLIENT_ID: z.string().min(1),
  GOOGLE_IOS_CLIENT_ID: z.string().min(1),
  GOOGLE_ANDROID_CLIENT_ID: z.string().min(1),
  GOOGLE_CLIENT_SECRET: z.string().min(1),
  CRON_SECRET: z.string().min(1),
  IP_HASH_SECRET: z.string().min(1),
  FCM_PROJECT_ID: z.string().min(1),
  FCM_CLIENT_EMAIL: z.string().min(1),
  FCM_PRIVATE_KEY: z.string().min(1),
  RESEND_API_KEY: z.string().min(1),
  DOMAIN: z.string().min(1),
  IMAGEKIT_PRIVATE_KEY: z.string().min(1),
  R2_ACCOUNT_ID: z.string().min(1),
  R2_ACCESS_KEY_ID: z.string().min(1),
  R2_SECRET_ACCESS_KEY: z.string().min(1),
  R2_BUCKET_NAME: z.string().min(1),
  TURNSTILE_SECRET_KEY: z.string().min(1),
  MODERATOR_ADMIN_USER_IDS: z
    .string()
    .optional()
    .refine(
      (val) =>
        !val || parseIds(val).every((id) => userId.safeParse(id).success),
      {
        message:
          "MODERATOR_ADMIN_USER_IDS must be comma-separated Better Auth user IDs",
      },
    ),
  //   CLERK_PUBLISHABLE_KEY: z.string().min(1),
  //   CLERK_WEBHOOK_SECRET: z.string().optional(),
  //   POLAR_ACCESS_TOKEN: z.string().optional(),
  //   POLAR_WEBHOOK_SECRET: z.string().optional(),
  //   POLAR_API_BASE: z.string().url().default("https://api.polar.sh"),
  //   POLAR_CHECKOUT_PRODUCT_ID: z.string(), //.uuid(),
  //   STREAM_API_KEY: z.string().min(1),
  //   IMAGEKIT_PUBLIC_KEY: z.string().min(1),
  //   IMAGEKIT_PRIVATE_KEY: z.string().min(1),
  //   IMAGEKIT_URL_ENDPOINT: z.url(),
  //   SENTRY_DSN: z.string().url().optional(),
});

export type Env = z.infer<typeof envSchema>;

export function loadEnv() {
  const parsed = envSchema.safeParse(process.env);

  if (!parsed.success) {
    const tree = z.treeifyError(parsed.error);

    console.error("❌ Invalid environment variables");
    console.error(JSON.stringify(tree, null, 2));

    /**
     * Optional: flat readable logs
     */
    console.error(
      parsed.error.issues.map((issue) => ({
        path: issue.path.join("."),
        message: issue.message,
      })),
    );

    throw new Error("Invalid environment variables");
  }

  return parsed.data;
}

let cachedEnv: Env | null = null;

export function getEnv() {
  if (!cachedEnv) {
    cachedEnv = loadEnv();
  }

  return cachedEnv;
}
