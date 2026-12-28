/**
 * هل حدث لوحة المفاتيح جاي من حقل كتابة؟ الاختصارات العامة
 * (Ctrl+K وAlt+حرف) ما تخطفش الكتابة: جوه حقل أو محرر نصي
 * الاختصار للمتصفح/المحرر، وبره الحقول للمنصة.
 */
export function isTypingTarget(event: KeyboardEvent): boolean {
  const target = event.target as HTMLElement | null;
  if (!target) return false;
  return (
    target.tagName === "INPUT" ||
    target.tagName === "TEXTAREA" ||
    target.tagName === "SELECT" ||
    target.isContentEditable
  );
}
