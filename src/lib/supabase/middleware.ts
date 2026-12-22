import { createServerClient, type CookieOptions } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { OWNER_SESSION_COOKIE, refreshOwnerSessionToken } from "@/lib/owner-session";
import { OWNER_EMAIL } from "@/lib/owner-email";
import type { Database } from "@/types/database";

const PROTECTED_PREFIX = "/dashboard";

/**
 * مهلة قصيرة لأي استدعاء شبكي في الـ middleware (إصلاح 504): لو قاعدة
 * البيانات أو خدمة المصادقة بطيئة، ما نعلّقش الطلب لحد مهلة المنصة.
 * السقوط آمن: getUser المتأخر = مفيش مستخدم، فالمسارات المحمية تتحوّل
 * للدخول بدل ما تتفتح.
 */
const AUTH_TIMEOUT_MS = 2500;

const TIMED_OUT = Symbol("auth-timed-out");

function withTimeout<T>(
  promise: PromiseLike<T>,
  ms: number
): Promise<T | typeof TIMED_OUT | null> {
  return Promise.race([
    Promise.resolve(promise).catch(() => null),
    new Promise<typeof TIMED_OUT>((resolve) =>
      setTimeout(() => resolve(TIMED_OUT), ms)
    ),
  ]);
}

/**
 * قفل الاشتراك: بعد ما التجربة أو الاشتراك يخلص، لوحة المدرس بتتحوّل لصفحة
 * اشتراك واحدة فيها السعر وزر واتساب. الحساب الموقوف بيروح لصفحة «موقوف».
 * الحسابات اللي لسه في التجربة أو مفعّلة بتعدي عادي.
 */
const LOCK_EXEMPT = ["/dashboard/settings", "/subscription", "/suspended"];

async function teacherLockState(userId: string): Promise<"open" | "locked" | "suspended"> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceKey) return "open";

  const headers = { apikey: serviceKey, Authorization: `Bearer ${serviceKey}` };
  try {
    const [teacherRes, entitlementRes] = await Promise.all([
      fetch(`${url}/rest/v1/teachers?id=eq.${userId}&select=is_suspended,subscription_status,trial_ends_at`, { headers, cache: "no-store", signal: AbortSignal.timeout(AUTH_TIMEOUT_MS) }),
      fetch(`${url}/rest/v1/account_entitlements?kind=eq.teacher&subject_id=eq.${userId}&select=status,ends_at`, { headers, cache: "no-store", signal: AbortSignal.timeout(AUTH_TIMEOUT_MS) }),
    ]);
    const teacher = ((await teacherRes.json()) as Array<{ is_suspended: boolean | null; subscription_status: string | null; trial_ends_at: string | null }>)[0];
    if (!teacher) return "open";
    if (teacher.is_suspended) return "suspended";

    const entitlement = ((await entitlementRes.json()) as Array<{ status: string; ends_at: string | null }>)[0];
    if (entitlement) {
      if (entitlement.status === "stopped") return "suspended";
      if (entitlement.ends_at && Date.parse(entitlement.ends_at) <= Date.now()) return "locked";
      return "open";
    }

    if (teacher.subscription_status === "expired") return "locked";
    if (teacher.subscription_status === "trial" && teacher.trial_ends_at) {
      const ends = Date.parse(teacher.trial_ends_at);
      if (Number.isFinite(ends) && ends <= Date.now()) return "locked";
    }
    return "open";
  } catch {
    // فشل مفتوح: القفل الخاطئ يمنع مدرسًا مدفوعًا من الشغل.
    return "open";
  }
}


/**
 * تجديد جلسة Supabase في كل طلب، وحماية مسارات لوحة التحكم.
 * - المستخدم غير المسجّل الذي يفتح /dashboard يُحوَّل إلى /login.
 * - المستخدم المسجّل الذي يفتح /login أو /signup يُحوَّل إلى /dashboard.
 */
export async function updateSession(request: NextRequest) {
  let response = NextResponse.next({ request });
  const { pathname } = request.nextUrl;
  const isOwnerRoute = pathname === "/owner"
    || pathname.startsWith("/owner/")
    || pathname === "/api/owner"
    || pathname.startsWith("/api/owner/");

  if (isOwnerRoute) {
    response.headers.set("X-Robots-Tag", "noindex, nofollow");
  }

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (!url || !anonKey) {
    return response;
  }

  const supabase = createServerClient<Database>(url, anonKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
        setAll(
          cookiesToSet: { name: string; value: string; options: CookieOptions }[]
        ) {
        cookiesToSet.forEach(({ name, value }) => {
          request.cookies.set(name, value);
        });
        response = NextResponse.next({ request });
        cookiesToSet.forEach(({ name, value, options }) => {
          response.cookies.set(name, value, options);
        });
      },
    },
  });

  const authResult = await withTimeout(supabase.auth.getUser(), AUTH_TIMEOUT_MS);
  const authTimedOut = authResult === TIMED_OUT;
  const user =
    authResult && authResult !== TIMED_OUT ? authResult.data?.user ?? null : null;

  // مهلة Auth مش معناها «مفيش جلسة»: تحت تشبع قاعدة البيانات كان
  // الطالب/المدرس المسجّل بيترمي على صفحة الدخول كل ما يفتح صفحته،
  // فيبان كأن دخوله اترفض. لو فيه كوكي جلسة والفحص بس بطيء، بنعدّي
  // الطلب وصفحة السيرفر نفسها (مهلة أطول + حارس requireAuth/
  // requireStudent) هي اللي بتقرر. مسارات المالك مستثناة: بتفضل
  // مقفولة عند الشك.
  const hasAuthCookie = request.cookies
    .getAll()
    .some((cookie) => cookie.name.startsWith("sb-") && cookie.name.includes("auth-token"));
  if (authTimedOut && hasAuthCookie && !isOwnerRoute) {
    return response;
  }

  // الحساب اللي بريده لسه مش متأكد ممنوع من أي مساحة محمية.
  if (user && !user.email_confirmed_at) {
    const isStudentArea = pathname.startsWith("/student");
    const isLoginish = pathname === "/student/login" || pathname === "/student/signup" || pathname === "/login" || pathname === "/signup";
    const isProtected = pathname.startsWith("/dashboard") || pathname.startsWith("/owner") || isStudentArea;
    if (isProtected && !isLoginish && pathname !== "/owner/login") {
      const confirmUrl = request.nextUrl.clone();
      confirmUrl.pathname = isStudentArea ? "/student/login" : "/login";
      confirmUrl.search = "";
      confirmUrl.searchParams.set("unconfirmed", "1");
      confirmUrl.searchParams.set("next", pathname);
      return NextResponse.redirect(confirmUrl);
    }
  }

  if (user && pathname.startsWith("/dashboard") && !LOCK_EXEMPT.some((p) => pathname === p || pathname.startsWith(`${p}/`))) {
    const state = await teacherLockState(user.id);
    if (state === "suspended") {
      const target = request.nextUrl.clone();
      target.pathname = "/suspended";
      target.search = "";
      return NextResponse.redirect(target);
    }
    if (state === "locked") {
      const target = request.nextUrl.clone();
      target.pathname = "/subscription";
      target.search = "";
      return NextResponse.redirect(target);
    }
  }

  const isOwnerLoginRoute = pathname === "/owner/login";
  const isPublicOwnerApi = pathname === "/api/owner/login";

  if (isOwnerRoute && !isOwnerLoginRoute && !isPublicOwnerApi) {
    const ownerEmailMatches = Boolean(
      user?.email
      && user.email.trim().toLowerCase() === OWNER_EMAIL
    );
    const renewedOwnerToken = ownerEmailMatches && user
      ? await refreshOwnerSessionToken(
          request.cookies.get(OWNER_SESSION_COOKIE)?.value,
          user.id
        )
      : null;

    if (!renewedOwnerToken) {
      if (pathname.startsWith("/api/owner/")) {
        return NextResponse.json(
          { error: "الصفحة مش موجودة" },
          { status: 404, headers: { "X-Robots-Tag": "noindex, nofollow" } }
        );
      }

      const loginUrl = request.nextUrl.clone();
      loginUrl.pathname = "/owner/login";
      loginUrl.search = "";
      const redirectResponse = NextResponse.redirect(loginUrl);
      redirectResponse.headers.set("X-Robots-Tag", "noindex, nofollow");
      return redirectResponse;
    }

    response.cookies.set(OWNER_SESSION_COOKIE, renewedOwnerToken, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
      maxAge: 12 * 60 * 60,
    });
  }

  if (!user && pathname.startsWith(PROTECTED_PREFIX)) {
    const loginUrl = request.nextUrl.clone();
    loginUrl.pathname = "/login";
    loginUrl.searchParams.set("next", pathname);
    return NextResponse.redirect(loginUrl);
  }

  // منطقة الطالب: غير المسجل يتحوّل لدخول الطالب على السيرفر بدل ما
  // يستلم shell فاضي 200 ويكتشف من الواجهة. (الـmatcher بيستثني
  // /student/login و/student/signup أصلًا.)
  if (!user && (pathname === "/student" || pathname.startsWith("/student/"))) {
    const loginUrl = request.nextUrl.clone();
    loginUrl.pathname = "/student/login";
    loginUrl.searchParams.set("next", pathname);
    return NextResponse.redirect(loginUrl);
  }

  // لا تحويل من صفحات الدخول بناءً على وجود كوكي: الجلسة قد تكون منتهية أو
  // لحساب غير مدرس، وكان ذلك يصنع حلقة تحويل بين /login و/dashboard.
  // الصفحة نفسها تقرر على السيرفر بعد التحقق الحقيقي من الجلسة.

  return response;
}
