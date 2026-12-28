import { createHash, randomUUID } from "node:crypto";
import { isIP } from "node:net";
import { NextResponse, after, type NextRequest } from "next/server";
import {
  createOwnerSessionToken,
  OWNER_SESSION_COOKIE,
  OWNER_SESSION_TTL_SECONDS,
} from "@/lib/owner-session";
import { OWNER_EMAIL } from "@/lib/owner-email";
import { isAdminRole } from "@/lib/admin-roles";
import { createAdminClient, createClient } from "@/lib/supabase/server";
import { clientKey } from "@/lib/rate-limit";
import { alertOwnerThrottled } from "@/lib/owner-alert";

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

/**
 * تنبيه المالك عند حظر محاولات دخوله (بند أمن ٨): الحظر بيحصل بعد
 * فشل متكرر (٥ للزوج IP+بريد أو ٢٥ عالميًا في ١٥ دقيقة)، فهو إشارة
 * نشاط مشبوه تستاهل بريدًا. مقيد ببريد المالك نفسه عشان تخمين بريد
 * عشوائي ما يعملش ضوضاء، ومخنوق لتنبيه واحد في الساعة عبر عدّاد
 * دائم. النص بلا بريد محاوَل ولا كلمة سر ولا كود ولا User-Agent —
 * الوقت وعنوان IP ونهاية القفل بس. بيتبعت بعد الرد (after) عشان
 * زمن البريد ما يبقاش إشارة توقيت ولا يعطّل الرد العام.
 */
function notifyOwnerLoginLockout(
  email: string,
  ipAddress: string,
  lockedUntil: string | null
) {
  if (email !== OWNER_EMAIL) return;
  const until = lockedUntil ?? "غير معروف";
  after(async () => {
    await alertOwnerThrottled(
      "owner-login-lockout",
      "تنبيه أمني: حظر محاولات دخول بوابة الإدارة — نظملي",
      `اتحظرت محاولات دخول بوابة الإدارة بعد فشل متكرر.\n\nالوقت: ${new Date().toISOString()}\nعنوان IP: ${ipAddress}\nالقفل لحد: ${until}\n\nلو ده مش انت، غيّر كلمة السر وفعّل التحقق الإضافي (TOTP) من صفحة أمان المالك. التنبيه ده بيتبعت مرة واحدة في الساعة كحد أقصى مهما استمرت المحاولات.`
    );
  });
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
  // آخر قيمة موثقة في X-Forwarded-For عبر clientKey المشترك: أول
  // قيمة يقدر العميل يزوّرها فيدوّر مفتاح قفل محاولات الدخول.
  const candidate = clientKey(request);
  return candidate !== "unknown" && isIP(candidate) ? candidate : "0.0.0.0";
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

type SupabaseServerClient = Awaited<ReturnType<typeof createClient>>;

/** عامل TOTP موثّق للمستخدم الحالي، أو null لو ما سجّلش تحققًا إضافيًا. */
async function verifiedTotpFactorId(supabase: SupabaseServerClient) {
  const { data, error } = await supabase.auth.mfa.listFactors();
  if (error) return null;
  const factor = (data?.totp ?? []).find((f) => f.status === "verified");
  return factor?.id ?? null;
}

/**
 * إصدار جلسة بوابة الإدارة بعد اكتمال كل الخطوات (كلمة سر، وTOTP إن
 * كان مسجلًا). محاولة الدخول بتتكمل هنا بس، فخطوة طلب الكود ما
 * بتتحسبش فشلًا يقفل الحساب.
 */
async function issueOwnerSession(
  admin: ReturnType<typeof createAdminClient>,
  supabase: SupabaseServerClient,
  userId: string,
  attemptId: string | null
) {
  const ownerToken = await createOwnerSessionToken(
    userId,
    OWNER_SESSION_TTL_SECONDS
  );
  if (!ownerToken) {
    await supabase.auth.signOut();
    if (attemptId) await completeLoginAttempt(admin, attemptId, "failure");
    return jsonError();
  }
  if (attemptId) {
    const completed = await completeLoginAttempt(
      admin,
      attemptId,
      "success",
      userId
    );
    if (!completed) {
      await supabase.auth.signOut();
      return jsonError();
    }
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
      if (!claim.attempt_id) {
        notifyOwnerLoginLockout(email, ipAddress, claim.locked_until);
        return jsonError(429);
      }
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

    // التحقق الإضافي اختياري بتسجيل عامل TOTP من صفحة الأمان:
    // - من سجّل عاملًا موثّقًا: كلمة السر وحدها لا تصدر جلسة بوابة،
    //   ونطلب الكود في خطوة تانية (الجلسة aal1 وحدها لا تفتح الإدارة،
    //   وgetPlatformAdmin بيرفضها كمان).
    // - من لم يسجّل: الدخول زي ما هو بالضبط، وعلم require_owner_mfa
    //   وحده ما بيقفلش حد — كان فخًا بيقفل المالك بلا خطوة تحقق.
    const factorId = await verifiedTotpFactorId(supabase);
    if (factorId) {
      // محاولة «طلب الكود» مش فشل: بنشيل صفها المعلّق عشان ما
      // تتحسبش ضمن قفل الخمس محاولات، والخطوة التانية بتطالب
      // بمحاولة جديدة بتتكمل نجاحًا أو فشلًا حسب الكود.
      if (attemptId) {
        await admin.from("login_attempts").delete().eq("id", attemptId);
        attemptId = null;
      }
      return jsonOk({ ok: false, mfa_required: true });
    }

    const response = await issueOwnerSession(admin, supabase, user.id, attemptId);
    attemptId = null;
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

/**
 * الخطوة التانية: جلسة كلمة سر قائمة (aal1) + كود TOTP.
 * العضوية بتتفحص من جديد، والمحاولة بتتطالب وتتكمل هنا: كود غلط
 * بيتحسب فشلًا ضمن قفل المحاولات، وكود صح بيصدر جلسة البوابة.
 */
async function loginWithTotp(request: NextRequest, code: string) {
  if (!/^\d{6}$/.test(code)) return jsonError();
  const ipAddress = getClientIp(request);
  const userAgent = request.headers.get("user-agent")?.slice(0, 512) ?? null;
  let admin: ReturnType<typeof createAdminClient> | null = null;
  let supabase: SupabaseServerClient | null = null;
  let attemptId: string | null = null;
  try {
    admin = createAdminClient();
    supabase = await createClient();
    const {
      data: { user },
      error: userError,
    } = await supabase.auth.getUser();
    if (userError || !user?.email || !user.email_confirmed_at) {
      return jsonError();
    }
    const email = user.email.trim().toLowerCase();
    const isOwnerEmail = email === OWNER_EMAIL;
    // eslint-disable-next-line
    const { data: membership } = await (admin.from("platform_admins") as any)
      .select("user_id, role, is_active")
      .eq("user_id", user.id)
      .maybeSingle();
    const membershipIsValid = membership
      ? isOwnerEmail ||
        (membership.is_active === true &&
          isAdminRole(membership.role) &&
          membership.role !== "owner")
      : false;
    if (!membershipIsValid) {
      await supabase.auth.signOut();
      return jsonError();
    }

    const { data: claimData, error: claimError } = await ownerRpc(
      admin,
      "claim_owner_login_attempt",
      {
        p_email_fingerprint: fingerprintEmail(email),
        p_ip_address: ipAddress,
        p_user_agent: userAgent,
        p_request_id: randomUUID(),
      }
    );
    if (claimError && !isMissingOptionalOwnerSchema(claimError)) {
      return jsonError();
    }
    if (!claimError) {
      const claim = Array.isArray(claimData)
        ? (claimData[0] as AttemptClaim | undefined)
        : undefined;
      if (!claim) return jsonError();
      if (!claim.attempt_id) {
        notifyOwnerLoginLockout(email, ipAddress, claim.locked_until);
        return jsonError(429);
      }
      attemptId = claim.attempt_id;
    }

    const factorId = await verifiedTotpFactorId(supabase);
    if (!factorId) {
      if (attemptId) await completeLoginAttempt(admin, attemptId, "failure");
      attemptId = null;
      return jsonError();
    }
    const { data: challenge, error: challengeError } =
      await supabase.auth.mfa.challenge({ factorId });
    const { error: verifyError } = challengeError || !challenge
      ? { error: challengeError ?? new Error("challenge") }
      : await supabase.auth.mfa.verify({
          factorId,
          challengeId: challenge.id,
          code,
        });
    if (verifyError) {
      if (attemptId) await completeLoginAttempt(admin, attemptId, "failure");
      attemptId = null;
      return jsonError();
    }

    const response = await issueOwnerSession(admin, supabase, user.id, attemptId);
    attemptId = null;
    return response;
  } catch {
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

  const payload = body as {
    email?: unknown;
    password?: unknown;
    totp_code?: unknown;
  };
  if (typeof payload.totp_code === "string" && !payload.password) {
    return loginWithTotp(request, payload.totp_code.trim());
  }
  const email = typeof payload.email === "string"
    ? payload.email.trim().toLowerCase()
    : "";
  if (!email || email.length > 254) return jsonError();

  if (typeof payload.password === "string") {
    return loginWithPassword(request, email, payload.password);
  }

  return jsonError();
}
