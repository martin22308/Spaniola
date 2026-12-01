import { eq } from "drizzle-orm";
import { db, hasConfiguredDatabase } from "@/db";
import { users } from "@/db/schema";
import { createSession, destroySession, getCurrentUser, publicUser, verifyPassword } from "@/lib/auth";
import { ensureSeeded } from "@/lib/seed";

export const dynamic = "force-dynamic";

export async function GET() {
  const user = await getCurrentUser();
  return Response.json({ user: user ? publicUser(user) : null });
}

export async function POST(request: Request) {
  try {
    await ensureSeeded();
  } catch (err: any) {
    const detail = err?.cause?.message || err?.message || "Could not connect to PostgreSQL";
    console.error("Database connection error in /api/auth:", err);
    if (!hasConfiguredDatabase()) {
      return Response.json(
        { error: "Database not configured. Add DATABASE_URL or POSTGRES_URL in your hosting Environment Variables (e.g. Neon / Supabase / Vercel Postgres)." },
        { status: 500 }
      );
    }
    return Response.json(
      { error: `Database error: ${detail}` },
      { status: 500 }
    );
  }
  try {
    const body = (await request.json()) as { action?: string; email?: string; password?: string; name?: string; nativeLang?: string };
    const action = body.action;
    if (action === "logout") {
      await destroySession();
      return Response.json({ ok: true });
    }
    if (action === "guest" || action === "register" || action === "demo") {
      return Response.json({ error: "Registration and guest mode are disabled." }, { status: 403 });
    }
    const email = (body.email ?? "").trim().toLowerCase();
    const password = body.password ?? "";
    if (!email.includes("@") || email.length > 180) return Response.json({ error: "Enter a valid email address." }, { status: 400 });
    if (action === "login") {
      const [user] = await db.select().from(users).where(eq(users.email, email)).limit(1);
      if (!user || !user.passwordHash || !verifyPassword(password, user.passwordHash)) {
        return Response.json({ error: "Incorrect email or password." }, { status: 401 });
      }
      await createSession(user.id);
      return Response.json({ user: publicUser(user) });
    }
    return Response.json({ error: "Unknown auth action." }, { status: 400 });
  } catch (err: any) {
    console.error("Auth action failed:", err);
    return Response.json({ error: err?.message || "Operation failed" }, { status: 500 });
  }
}
