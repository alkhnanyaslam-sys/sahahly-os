/**
 * جلسة ردّ دخول Google بشكل idempotent.
 *
 * عميل Supabase في المتصفح (detectSessionInUrl افتراضيًا) بيبدّل كود
 * PKCE اللي في الرابط بجلسة تلقائيًا أول ما يتبني، فأي تبادل يدوي
 * بعده بيفشل بـ«الكود استُخدم» رغم إن الجلسة اتعملت فعلًا — وده
 * اللي ظهر لإسلام 2026-12-28: سجلات Auth فيها signup+login ناجحين
 * والواجهة عرضت خطأ.
 *
 * الترتيب الآمن: اسأل عن جلسة قائمة الأول (getUser بيستنى تهيئة
 * العميل والتبادل التلقائي)، ولو مفيش بدّل الكود مرة واحدة، ولو
 * التبادل فشل اسأل تاني — جلسة صالحة تعني نجاح مهما كان سبب فشل
 * التبادل الثاني. الخطأ يظهر فقط عند فشل حقيقي بلا جلسة.
 */
export interface CallbackAuth {
  getUser(): Promise<{ data: { user: { id: string } | null } }>;
  exchangeCodeForSession(
    code: string
  ): Promise<{ error: { message: string } | null }>;
}

export async function ensureGoogleSession(
  auth: CallbackAuth,
  code: string | null
): Promise<{ userId: string }> {
  const existing = await auth.getUser();
  if (existing.data.user) return { userId: existing.data.user.id };

  if (!code) {
    throw new Error("مفيش جلسة Google قائمة. سجّل دخول من صفحة الدخول.");
  }

  const { error } = await auth.exchangeCodeForSession(code);
  const after = await auth.getUser();
  if (after.data.user) return { userId: after.data.user.id };

  if (error) {
    throw new Error("رابط دخول Google انتهى أو اتستخدم. جرّب تدخل تاني.");
  }
  throw new Error("مفيش جلسة Google قائمة. سجّل دخول من صفحة الدخول.");
}
