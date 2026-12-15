import { createRemoteJWKSet, jwtVerify } from "jose";

export interface AuthUser {
  id: string;
  email: string;
}

let jwks: ReturnType<typeof createRemoteJWKSet> | undefined;

/** Verifies a Supabase access token against the project's public JWKS (no shared secret needed). */
export async function verifyToken(token: string): Promise<AuthUser> {
  const base = process.env.SUPABASE_URL;
  const jwksUrl = process.env.SUPABASE_JWKS_URL;
  if (!base || !jwksUrl) throw new Error("SUPABASE_URL and SUPABASE_JWKS_URL must be set");
  jwks ??= createRemoteJWKSet(new URL(jwksUrl));
  const { payload } = await jwtVerify(token, jwks, {
    issuer: `${base}/auth/v1`,
    audience: "authenticated",
  });
  if (!payload.sub) throw new Error("token has no subject");
  return { id: payload.sub, email: typeof payload.email === "string" ? payload.email : "" };
}
