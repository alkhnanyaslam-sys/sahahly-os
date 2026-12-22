import { allowRequest } from "@/lib/rate-limit";
import { verificationEnabled } from "@/lib/verification";
import { confirmLegacyUnconfirmedForLogin } from "@/lib/auth-login-recovery";
import { z } from "zod";
import { firstZodError } from "@/lib/validation";

export const runtime = "nodejs";

/**
 * حساب طالب قديم اتعمل قبل خطوة كود البريد، فبقى بريده «مش متأكد» ومش
 * قادر يدخل أبدًا. لما التحقق مقفول، كلمة السر الصح هي الإثبات وبنأكّد
 * البريد وبنكمّل الدخول. لما التحقق شغال، الباب ده مقفول: التأكيد
 * محتاج الكود نفسه (resend-verify)، وكلمة السر لوحدها مش إثبات ملكية بريد.
 */
const bodySchema = z.object({
  email: z.string().trim().toLowerCase().email("الإيميل مش مظبوط.").max(254),
  password: z.string().min(1, "اكتب كلمة السر.").max(100),
});

export async function POST(request: Request) {
  if (verificationEnabled()) {
    return Response.json(
      { error: "بريدك محتاج كود التأكيد. اطلب كود جديد واكتبه عشان تكمّل." },
      { status: 403 }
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
  if (!(await allowRequest("student-confirm-email", ip, 10 * 60, 10))) {
    return Response.json({ error: "محاولات كثيرة. حاول بعد شوية." }, { status: 429 });
  }

  const result = await confirmLegacyUnconfirmedForLogin(
    parsed.data.email,
    parsed.data.password,
    "student"
  );
  return Response.json(result.body, { status: result.status });
}
