import NextAuth from "next-auth";
import Credentials from "next-auth/providers/credentials";
import { verifyCredentials } from "@/modules/auth/auth.service";

/**
 * Auth.js (NextAuth v5) configuration.
 *
 * How a login works:
 *   1. The client posts an email and password to /api/auth/callback/credentials.
 *   2. Auth.js calls `authorize` below, which checks them against the database.
 *   3. On success Auth.js creates a session token containing the user's id,
 *      encrypts it with AUTH_SECRET and sends it as a cookie.
 *
 * How later requests are recognised:
 *   The browser sends the cookie back automatically. `auth()` decrypts it and
 *   returns the session. Nobody can forge or edit the cookie without knowing
 *   AUTH_SECRET.
 *
 * The cookie is HttpOnly (JavaScript cannot read it), SameSite=Lax (other
 * sites cannot make the browser send it with a POST) and Secure on HTTPS.
 * These are Auth.js defaults.
 *
 * The token deliberately stores ONLY the user id. The role and account status
 * are read from the database on every request (see modules/auth/session.ts),
 * so a role change or suspension takes effect immediately instead of when the
 * token expires.
 */
const SESSION_MAX_AGE_SECONDS = 7 * 24 * 60 * 60;

export const { handlers, auth, signIn, signOut } = NextAuth({
  session: { strategy: "jwt", maxAge: SESSION_MAX_AGE_SECONDS },
  providers: [
    Credentials({
      credentials: {
        email: { label: "Email", type: "email" },
        password: { label: "Password", type: "password" },
      },
      async authorize(credentials) {
        const user = await verifyCredentials(credentials?.email, credentials?.password);
        return user ? { id: user.id, name: user.name, email: user.email } : null;
      },
    }),
  ],
  callbacks: {
    // Runs when the token is created (at login, `user` is set) and on each read.
    jwt({ token, user }) {
      if (user?.id) token.sub = user.id;
      return token;
    },
    // Copies the user id from the token into the session object `auth()` returns.
    session({ session, token }) {
      if (token.sub) session.user.id = token.sub;
      return session;
    },
  },
});
