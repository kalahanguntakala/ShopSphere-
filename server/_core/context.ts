import type { CreateExpressContextOptions } from "@trpc/server/adapters/express";
import type { User } from "../../drizzle/schema";
import { ENV } from "./env";
import { sdk } from "./sdk";

export type TrpcContext = {
  req: CreateExpressContextOptions["req"];
  res: CreateExpressContextOptions["res"];
  user: User | null;
};

// Synthetic admin used in local dev so the admin dashboard works without the
// Manus OAuth provider (which isn't reachable off-platform). Enabled via
// DEV_FAKE_AUTH=1 and ignored in production.
const DEV_ADMIN: User = {
  id: 1,
  openId: "dev-admin",
  name: "Dev Admin",
  email: "admin@local.dev",
  loginMethod: "dev",
  role: "admin",
  createdAt: new Date(),
};

export async function createContext(
  opts: CreateExpressContextOptions
): Promise<TrpcContext> {
  let user: User | null = null;

  try {
    user = await sdk.authenticateRequest(opts.req);
  } catch (error) {
    // Authentication is optional for public procedures.
    user = null;
  }

  if (!user && ENV.devFakeAuth && !ENV.isProduction) {
    user = DEV_ADMIN;
  }

  return {
    req: opts.req,
    res: opts.res,
    user,
  };
}
