import { createHash, randomUUID } from "node:crypto";
import { isIP } from "node:net";
import { NextResponse, type NextRequest } from "next/server";
import {
  createOwnerSessionToken,
  OWNER_SESSION_COOKIE,
  OWNER_SESSION_TTL_SECONDS,
} from "@/lib/owner-session";
import { OWNER_EMAIL } from "@/lib/owner-email";
import { isAdminRole } from "@/lib/admin-roles";
import { createAdminClient, createClient } from "@/lib/supabase/server";

export const runtime = "nodejs";

const MAX_BODY_BYTES = 8192;
const MAX_PASSWORD_LENGTH = 200;
const GENERIC_ERROR = "بيانات الدخول غير صحيحة.";
const RESPONSE_HEADERS = {
  "Cache-Control": "no-store, max-age=0",
  "X-Robots-Tag": "noindex, nofollow",
};

type OwnerRpcName = "claim_owner_login_attempt" | "complete_owner_login_attempt";
type OwnerRpcClient = {
  rpc: (
    functionName: OwnerRpcName,
    args: Record<string, unknown>
  ) => Promise<{ data: unknown; error: { code?: string; message?: string } | null }>;
};
type AttemptClaim = {
  attempt_id: string | null;
  locked_until: string | null;
};

function isMissingOptionalOwnerSchema(error: { code?: string; message?: string } | null) {
  const message = error?.message ?? "";
  return (
    (error?.code === "PGRST202" || error?.code === "42883")
      && /claim_owner_login_attempt|complete_owner_login_attempt/i.test(message)
  ) || (
    (error?.code === "42P01" || error?.code === "PGRST205")
      && /platform_admins|platform_settings/i.test(message)
  );
}

function ownerRpc(
  admin: ReturnType<typeof createAdminClient>,
  functionName: OwnerRpcName,
  args: Record<string, unknown>
) {
  return (admin as unknown as OwnerRpcClient).rpc(functionName, args);
}

async function completeLoginAttempt(
  admin: ReturnType<typeof createAdminClient>,
  attemptId: string,
  outcome: "success" | "failure",
  actorId: string | null = null
): Promise<boolean> {
  try {
    const { error } = await ownerRpc(admin, "complete_owner_login_attempt", {
      p_attempt_id: attemptId,
      p_outcome: outcome,
      p_actor_id: actorId,
    });
    return !error;
  } catch {
    return false;
  }
}

function jsonError(status = 401) {
  return NextResponse.json(
    { error: GENERIC_ERROR },
    { status, headers: RESPONSE_HEADERS }
  );
}

function jsonOk(body: Record<string, unknown>) {
  return NextResponse.json(body, { status: 200, headers: RESPONSE_HEADERS });
}

function getClientIp(request: NextRequest): string {
  const forwardedAddress = request.headers
    .get("x-forwarded-for")
    ?.split(",")[0]
    ?.trim();
  const realAddress = request.headers.get("x-real-ip")?.trim();
  const candidate = forwardedAddress || realAddress;

  return candidate && isIP(candidate) ? candidate : "0.0.0.0";
}

function fingerprintEmail(email: string): string {
  const digest = createHash("sha256").update(email).digest("hex");
  return `\\x${digest}`;
}

function hasSameOrigin(request: NextRequest): boolean {
  const origin = request.headers.get("origin");
  if (!origin) return false;

  try {
    return new URL(origin).origin === new URL(request.url).origin;
  } catch {
    return false;
  }
}

async function readBody(request: NextRequest): Promise<unknown | null> {
  const contentLength = Number(request.headers.get("content-length") ?? 0);
  if (contentLength > MAX_BODY_BYTES) return null;

  try {
    const rawBody = await request.text();
    if (new TextEncoder().encode(rawBody).byteLength > MAX_BODY_BYTES) {
      return null;
    }
    return JSON.parse(rawBody);
  } catch {
    return null;
  }
}

async function loginWithPassword(
  request: NextRequest,
  email: string,
  password: string
) {
  // الدخول للمالك أو لطاقم إداري معيّن منه في platform_admins.
  // العضوية والدور بيتفحصوا بعد التحقق من كلمة السر، والرد عام دايمًا.
  if (!email || !password || password.length > MAX_PASSWORD_LENGTH) {
    return jsonError();
  }

  const ipAddress = getClientIp(request);
  const userAgent = request.headers.get("user-agent")?.slice(0, 512) ?? null;
  const requestId = randomUUID();
  let admin: ReturnType<typeof createAdminClient> | null = null;
  let supabase: Awaited<ReturnType<typeof createClient>> | null = null;
  let attemptId: string | null = null;

  try {
    admin = createAdminClient();
    const { data: claimData, error: claimError } = await ownerRpc(
      admin,
      "claim_owner_login_attempt",
      {
        p_email_fingerprint: fingerprintEmail(email),
        p_ip_address: ipAddress,
        p_user_agent: userAgent,
        p_request_id: requestId,
      }
    );

    if (claimError && !isMissingOptionalOwnerSchema(claimError)) return jsonError();
    if (!claimError) {
      const claim = Array.isArray(claimData)
        ? claimData[0] as AttemptClaim | undefined
        : undefined;
      if (!claim) return jsonError();
      if (!claim.attempt_id) return jsonError(429);
      attemptId = claim.attempt_id;
    }

    supabase = await createClient();
    const { data: signIn, error: signInError } =
      await supabase.auth.signInWithPassword({ email, password });

    const user = signIn?.user ?? null;
    const isOwnerEmail = user?.email?.trim().toLowerCase() === OWNER_EMAIL;
    // eslint-disable-next-line
    const membership = user
      ? await (admin.from("platform_admins") as any)
          .select("user_id, role, is_active")
          .eq("user_id", user.id)
          .maybeSingle()
      : null;
    let membershipIsValid = false;
    if (membership && !membership.error && membership.data) {
      const role = (membership.data as { role?: unknown }).role;
      const isActive =
        (membership.data as { is_active?: unknown }).is_active === true;
      membershipIsValid = isOwnerEmail
        ? true
        : isActive && isAdminRole(role) && role !== "owner";
    } else if (
      membership?.error &&
      (membership.error.code === "42703" ||
        membership.error.code === "PGRST204" ||
        /role|is_active/i.test(membership.error.message ?? ""))
    ) {
      // ترحيل الأدوار لسه ما اتطبقش: المالك بس، زي قبل كده بالضبط.
      if (isOwnerEmail && user) {
        const legacy = await admin
          .from("platform_admins")
          .select("user_id")
          .eq("user_id", user.id)
          .maybeSingle();
        membershipIsValid = Boolean(!legacy.error && legacy.data);
      }
    }

    if (signInError || !user || !user.email_confirmed_at || !membershipIsValid) {
      await supabase.auth.signOut();
      if (attemptId) await completeLoginAttempt(admin, attemptId, "failure");
      attemptId = null;
      return jsonError();
    }

    const { data: sessionSettings, error: settingsError } = await admin
      .from("platform_settings")
      .select("require_owner_mfa, owner_idle_timeout_seconds")
      .eq("id", 1)
      .maybeSingle();
    if (settingsError && !isMissingOptionalOwnerSchema(settingsError)) {
      await supabase.auth.signOut();
      if (attemptId) await completeLoginAttempt(admin, attemptId, "failure");
      attemptId = null;
      return jsonError();
    }

    const sessionPolicy = sessionSettings as {
      require_owner_mfa?: boolean;
      owner_idle_timeout_seconds?: number;
    } | null;

    // علم MFA خاص بالمالك بالاسم: بيقفل دخول المالك بس لحد ما خطوة
    // التحقق الإضافية تتنفذ، ومش بيقفل الطاقم الإداري.
    if (isOwnerEmail && sessionPolicy?.require_owner_mfa) {
      await supabase.auth.signOut();
      if (attemptId) await completeLoginAttempt(admin, attemptId, "failure");
      attemptId = null;
      return jsonError();
    }

    // جلسة المالك ثابتة بقرار إسلام (2026-12-25): 90 يومًا منزلقة
    // بتتجدد مع كل طلب، فمهلة الخمول القديمة (12 ساعة) ما عادتش
    // بتقصر الجلسة. الخروج اليدوي بزر الخروج يفضل متاحًا دائمًا.
    const ownerToken = await createOwnerSessionToken(
      user.id,
      OWNER_SESSION_TTL_SECONDS
    );
    if (!ownerToken) {
      await supabase.auth.signOut();
      if (attemptId) await completeLoginAttempt(admin, attemptId, "failure");
      attemptId = null;
      return jsonError();
    }

    if (attemptId) {
      const attemptCompleted = await completeLoginAttempt(
        admin,
        attemptId,
        "success",
        user.id
      );
      if (!attemptCompleted) {
        await supabase.auth.signOut();
        return jsonError();
      }
      attemptId = null;
    }

    const response = jsonOk({ ok: true });
    response.cookies.set(OWNER_SESSION_COOKIE, ownerToken, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
      maxAge: OWNER_SESSION_TTL_SECONDS,
    });
    return response;
  } catch {
    if (supabase) {
      try {
        await supabase.auth.signOut();
      } catch {
        // Keep the generic response even if cleanup fails.
      }
    }
    if (admin && attemptId) {
      await completeLoginAttempt(admin, attemptId, "failure");
    }
    return jsonError();
  }
}

export async function POST(request: NextRequest) {
  if (!hasSameOrigin(request)) return jsonError(403);

  const body = await readBody(request);
  if (!body || typeof body !== "object") return jsonError();

  const payload = body as { email?: unknown; password?: unknown };
  const email = typeof payload.email === "string"
    ? payload.email.trim().toLowerCase()
    : "";
  if (!email || email.length > 254) return jsonError();

  if (typeof payload.password === "string") {
    return loginWithPassword(request, email, payload.password);
  }

  return jsonError();
      }
