import { createServerClient, type CookieOptions } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import {
  OWNER_SESSION_COOKIE,
  OWNER_SESSION_TTL_SECONDS,
  refreshOwnerSessionToken,
  verifyOwnerSessionToken,
} from "@/lib/owner-session";
import type { Database } from "@/types/database";
import { sameOriginDecision } from "@/lib/same-origin";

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

type TeacherLockState = "open" | "locked" | "suspended";

/**
 * حالة إيقاف المدرس كانت بتتقرا باستعلامين مع كل طلب لوحة (صفحة وRSC
 * وكل تنقل)، وهي بتتغير نادرًا جدًا. كاش ذاكرة 15 ثانية لكل مدرس مع
 * تجميع الطلبات المتزامنة: الإيقاف يسمع خلال 15 ثانية كحد أقصى،
 * وحارس الصفحة نفسه (getAuthContext) لسه بيتحقق حيًا في كل طلب.
 */
const teacherLockCache = new Map<string, { state: TeacherLockState; at: number }>();
const teacherLockInFlight = new Map<string, Promise<TeacherLockState>>();
const TEACHER_LOCK_TTL_MS = 15_000;

async function fetchTeacherLockState(userId: string): Promise<TeacherLockState> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceKey) return "open";

  const headers = { apikey: serviceKey, Authorization: `Bearer ${serviceKey}` };
  try {
    const [teacherRes, entitlementRes] = await Promise.all([
      fetch(`${url}/rest/v1/teachers?id=eq.${userId}&select=is_suspended`, { headers, cache: "no-store", signal: AbortSignal.timeout(1_500) }),
      fetch(`${url}/rest/v1/account_entitlements?kind=eq.teacher&subject_id=eq.${userId}&select=status`, { headers, cache: "no-store", signal: AbortSignal.timeout(1_500) }),
    ]);
    if (!teacherRes.ok || !entitlementRes.ok) return "open";
    const teacher = ((await teacherRes.json()) as Array<{ is_suspended: boolean | null }>)[0];
    if (!teacher) return "open";
    if (teacher.is_suspended) return "suspended";

    const entitlement = ((await entitlementRes.json()) as Array<{ status: string }>)[0];
    if (entitlement?.status === "stopped") return "suspended";
    // المجانية دائمة بحدودها: لا قفل بعد تجربة ولا بعد انتهاء مدفوع.
    return "open";
  } catch {
    // فشل مفتوح: القفل الخاطئ يمنع مدرسًا مدفوعًا من الشغل.
    return "open";
  }
}

function teacherLockState(userId: string): Promise<TeacherLockState> {
  const cached = teacherLockCache.get(userId);
  if (cached && Date.now() - cached.at < TEACHER_LOCK_TTL_MS) {
    return Promise.resolve(cached.state);
  }
  let pending = teacherLockInFlight.get(userId);
  if (!pending) {
    pending = fetchTeacherLockState(userId)
      .then((state) => {
        teacherLockCache.set(userId, { state, at: Date.now() });
        return state;
      })
      .finally(() => teacherLockInFlight.delete(userId));
    teacherLockInFlight.set(userId, pending);
  }
  return pending;
}


/* ------------------------------------------------------------------ */
/* وضع الصيانة من إعدادات المنصة                                       */
/* ------------------------------------------------------------------ */

/**
 * كاش ذاكرة لحالة الصيانة داخل الـ middleware: قراءة واحدة كل
 * 60 ثانية بمهلة 700ms، والطلبات المتزامنة بتتشارك نفس القراءة
 * بدل ما كلها تضرب القاعدة لحظة انتهاء الكاش. الفشل مفتوح (المنصة
 * شغالة) عشان تشبع قاعدة البيانات عمره ما يقفل الموقع بالغلط.
 * أعمدة آمنة بس.
 */
let maintenanceCache: { on: boolean; at: number } | null = null;
let maintenanceInFlight: Promise<boolean> | null = null;
const MAINTENANCE_TTL_MS = 60_000;

async function fetchMaintenanceMode(): Promise<boolean> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceKey) return false;
  try {
    const res = await fetch(
      `${url}/rest/v1/platform_settings?id=eq.1&select=maintenance_mode`,
      {
        headers: { apikey: serviceKey, Authorization: `Bearer ${serviceKey}` },
        cache: "no-store",
        signal: AbortSignal.timeout(700),
      }
    );
    if (!res.ok) return maintenanceCache?.on ?? false;
    const rows = (await res.json()) as Array<{ maintenance_mode?: unknown }>;
    const on = rows[0]?.maintenance_mode === true;
    maintenanceCache = { on, at: Date.now() };
    return on;
  } catch {
    return maintenanceCache?.on ?? false;
  }
}

function maintenanceModeOn(): Promise<boolean> {
  if (maintenanceCache && Date.now() - maintenanceCache.at < MAINTENANCE_TTL_MS) {
    return Promise.resolve(maintenanceCache.on);
  }
  maintenanceInFlight ??= fetchMaintenanceMode().finally(() => {
    maintenanceInFlight = null;
  });
  return maintenanceInFlight;
}

/** مسارات ما بتتوقفش في الصيانة: بوابة الإدارة ومهام النظام والوارد. */
function maintenanceExempt(pathname: string): boolean {
  return (
    pathname === "/maintenance" ||
    pathname === "/owner" ||
    pathname.startsWith("/owner/") ||
    pathname.startsWith("/api/owner/") ||
    pathname.startsWith("/api/cron/") ||
    pathname.startsWith("/api/webhooks/") ||
    pathname.startsWith("/api/whatsapp/") ||
    pathname === "/api/platform/status"
  );
}

/** المسارات اللي كانت محمية قبل الصيانة ولسه محتاجة فحص جلسة كامل. */
function needsSessionCheck(pathname: string): boolean {
  return (
    pathname === "/dashboard" ||
    pathname.startsWith("/dashboard/") ||
    pathname === "/owner" ||
    pathname.startsWith("/owner/") ||
    pathname.startsWith("/api/owner/") ||
    pathname === "/student" ||
    (pathname.startsWith("/student/") &&
      pathname !== "/student/login" &&
      pathname !== "/student/signup")
  );
}

/**
 * تجديد جلسة Supabase في كل طلب، وحماية مسارات لوحة التحكم.
 * - المستخدم غير المسجّل الذي يفتح /dashboard يُحوَّل إلى /login.
 * - المستخدم المسجّل الذي يفتح /login أو /signup يُحوَّل إلى /dashboard.
 */
export async function updateSession(request: NextRequest) {
  const { pathname } = request.nextUrl;

  // حارس CSRF المركزي (بند أمن ١٦): أي طلب مغيّر على /api/* لازم
  // ييجي من أصل المنصة نفسه، إلا الاستثناءات الموثقة في
  // src/lib/same-origin.ts (webhook/cron/داخلي بسرّها).
  const originDecision = sameOriginDecision({
    method: request.method,
    pathname,
    requestOrigin: request.nextUrl.origin,
    host: request.headers.get("host"),
    origin: request.headers.get("origin"),
    secFetchSite: request.headers.get("sec-fetch-site"),
  });
  if (!originDecision.allowed) {
    return NextResponse.json(
      { error: "الطلب ده مش مسموح من هنا." },
      { status: 403, headers: { "Cache-Control": "no-store" } }
    );
  }
  // مسار الطلب لتخطيطات الخادم (تحويل اللغة الثانية خادميًا بدل سباق
  // router.replace العميل مع redirect الصفحة — React #310 في AppRouter).
  request.headers.set("x-pathname", pathname);
  let response = NextResponse.next({ request });

  // وضع الصيانة: الزوار والطلاب والمدرسون يشوفوا صفحة الصيانة،
  // وصاحب جلسة بوابة الإدارة (المالك أو طاقمه) بيعدي عشان يقدر
  // يقفل الصيانة من الإعدادات. الفحص مكاش وفشله مفتوح.
  if (!maintenanceExempt(pathname) && (await maintenanceModeOn())) {
    const adminSession = await verifyOwnerSessionToken(
      request.cookies.get(OWNER_SESSION_COOKIE)?.value
    );
    if (!adminSession) {
      if (pathname.startsWith("/api/")) {
        return NextResponse.json(
          { error: "المنصة تحت الصيانة مؤقتًا. يرجى المحاولة لاحقًا.", maintenance: true },
          { status: 503, headers: { "Cache-Control": "no-store", "Retry-After": "300" } }
        );
      }
      const target = request.nextUrl.clone();
      target.pathname = "/maintenance";
      target.search = "";
      return NextResponse.rewrite(target, {
        headers: { "Cache-Control": "no-store" },
      });
    }
  }

  // الرئيسية مكاشة للزائر: أي طلب معاه كوكي جلسة (Supabase أو بوابة
  // مالك) يتحوّل داخليًا لمسار ديناميكي يطبّق تحويل كل دور للوحته،
  // فقراءة الجلسة ما تمنعش كاش اللاندنج ولا تبطّأ الزائر. التحويل
  // rewrite مش redirect: العنوان يفضل / والمسار الداخلي no-store.
  if (pathname === "/") {
    const hasHomeSessionCookie =
      Boolean(request.cookies.get(OWNER_SESSION_COOKIE)?.value) ||
      request.cookies
        .getAll()
        .some(
          (cookie) =>
            cookie.name.startsWith("sb-") && cookie.name.includes("auth-token")
        );
    if (hasHomeSessionCookie) {
      const target = request.nextUrl.clone();
      target.pathname = "/home-session";
      return NextResponse.rewrite(target, {
        request,
        headers: { "Cache-Control": "private, no-store" },
      });
    }
    return response;
  }

  // الصفحات العامة: فحص الصيانة بس، من غير Auth (إصلاح 504).
  if (!needsSessionCheck(pathname)) {
    return response;
  }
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
    cookieOptions: {
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
    },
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
    // جلسة بوابة الإدارة بتتصدر بس بعد فحص العضوية والدور عند الدخول،
    // فالـ middleware بيتحقق من توقيعها وإنها لنفس مستخدم Supabase
    // الحالي. فرض نطاقات الدور نفسه على السيرفر في كل صفحة وAPI،
    // فإلغاء دور بيشتغل فورًا حتى لو الجلسة لسه سارية.
    const sessionCookie = request.cookies.get(OWNER_SESSION_COOKIE)?.value;
    const sessionUserId = await verifyOwnerSessionToken(sessionCookie);
    // التجديد المنزلق لجلسة بوابة مربوطة بجلسة Supabase قائمة لنفس
    // المستخدم بس: كوكي بوابة مسروق لوحده ما يتجدّدش للأبد بعد ما
    // جلسة Supabase تموت أو كلمة السر تتغيّر، وgetPlatformAdmin أصلًا
    // بيشترط المستخدم، فمفيش دخول شرعي بيخسر حاجة هنا.
    const renewedOwnerToken =
      sessionUserId && user && user.id === sessionUserId
        ? await refreshOwnerSessionToken(sessionCookie, sessionUserId)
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
      // نفس عمر التوكن المنزلق: جلسة مالك ثابتة، لا خروج بعد 12 ساعة.
      maxAge: OWNER_SESSION_TTL_SECONDS,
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
