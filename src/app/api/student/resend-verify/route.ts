import { z } from "zod";
import { allowRequest } from "@/lib/rate-limit";
import { firstZodError } from "@/lib/validation";
import { verificationEnabled } from "@/lib/verification";
import { resendVerificationForLogin } from "@/lib/auth-login-recovery";

export const runtime = "nodejs";

const bodySchema = z.object({
  email: z.string().trim().toLowerCase().email("الإيميل مش مظبوط.").max(254),
  password: z.string().min(1, "اكتب كلمة السر.").max(100),
});

/**
 * طالب عنده حساب بس بريده لسه مش متأكد، ووقف على شاشة الدخول من غير توكن.
 * المنطق المشترك مع المدرس في auth-login-recovery: كلمة السر الصح إثبات،
 * وبعدها كود جديد وتوكن — التأكيد نفسه لسه محتاج الكود.
 */
export async function POST(request: Request) {
  if (!verificationEnabled()) {
    return Response.json(
      { error: "التحقق بالبريد مقفول. ادخل ببريدك وكلمة السر عادي." },
      { status: 400 }
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "الطلب مش مظبوط. جرّب تاني." }, { status: 400 });
  }

  const parsed = bodySchema.safeParse(body);
  if (!parsed.success) {
    return Response.json(
      { error: firstZodError(parsed.error, "البيانات ناقصة أو مش مظبوطة.") },
      { status: 400 }
    );
  }

  const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "unknown";
  if (!(await allowRequest("student-resend-verify", ip, 10 * 60, 10))) {
    return Response.json({ error: "محاولات كثيرة. حاول بعد شوية." }, { status: 429 });
  }

  const result = await resendVerificationForLogin(parsed.data.email, parsed.data.password);
  return Response.json(result.body, { status: result.status });
}
