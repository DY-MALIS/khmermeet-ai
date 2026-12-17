import { betterAuth } from "better-auth";
import { prismaAdapter } from "better-auth/adapters/prisma";
import { prisma } from "@/lib/prisma";

// Keep the production PostgreSQL database and existing User IDs. Better Auth
// uses the same User table and links a Google-verified email to its existing
// row, preserving ownership of meetings and billing records. Preexisting
// users have emailVerified=false because that column was absent before this
// change, so local email verification cannot be required for the link.
export const auth = betterAuth({
  baseURL: process.env.NEXTAUTH_URL,
  secret: process.env.BETTER_AUTH_SECRET,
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
