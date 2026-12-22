import { betterAuth } from "better-auth";
import { prismaAdapter } from "better-auth/adapters/prisma";
import { prisma } from "@/lib/prisma";

// Replaces Supabase Auth (see .push-repo/docs/supabase-exit-plan.md - Supabase's
// project got billing-restricted, which took Auth down with it). Points
// directly at the existing Prisma `User` table (modelName mapping below)
// instead of a separate auth-owned table, so sign-in reuses the User rows
// already migrated from Supabase: a Google sign-in with an email that
// already has a User row links to it after Google verifies the email.
// Migrated Supabase users have emailVerified=false because that column did
// not exist in the old schema, so local email verification cannot be required.
export const auth = betterAuth({
  baseURL: process.env.NEXTAUTH_URL,
  secret: process.env.BETTER_AUTH_SECRET,
  // Better Auth derives one trusted origin from baseURL automatically, but
  // that depends on NEXTAUTH_URL being read exactly as expected at runtime -
  // listing the known production origins directly here means a sign-in
  // request is never rejected with "Invalid origin" over an env var mismatch.
  trustedOrigins: [
    "https://khmermeet.angkorgate.ai",
    "https://khmermeet-ai.vercel.app",
    "http://localhost:3000"
  ],
  database: prismaAdapter(prisma, { provider: "postgresql" }),
  user: {
    modelName: "User"
  },
  session: {
    modelName: "Session"
  },
  account: {
    modelName: "Account",
    accountLinking: {
      requireLocalEmailVerified: false
    }
  },
  verification: {
    modelName: "Verification"
  },
  socialProviders: {
    google: {
      clientId: process.env.GOOGLE_CLIENT_ID as string,
      clientSecret: process.env.GOOGLE_CLIENT_SECRET as string
    }
  }
});
