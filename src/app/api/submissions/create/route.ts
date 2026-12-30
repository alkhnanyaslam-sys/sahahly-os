export const runtime = "nodejs";
/** بوابة التسليم بالصورة اتلغت نهائيًا؛ التسليم إلكتروني داخل حساب الطالب. */
export async function POST() {
  return Response.json(
    { error: "التسليم بالصورة اتلغى. سجّل دخولك وافتح واجبات وكويزات مدرسينك، وسلّم الكويز الإلكتروني من حسابك." },
    { status: 410 }
  );
}
