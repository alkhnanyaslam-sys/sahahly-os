/**
 * عدّ عربي صحيح في كل المدى: 1 مفرد، 2 مثنى، 3-10 جمع، 11+ تمييز مفرد.
 *
 * «4 طالب» و«12 طالب» غلط في الاتنين: الأول محتاج جمع، والتاني محتاج تمييز
 * مفرد منصوب. القاعدة واحدة، والقوائم هنا عشان أي شاشة تعدّ تستخدمها بدل
 * ما تكتب الرقم جنب الاسم المفرد.
 */
export interface CountForms {
  one: string;
  two: string;
  few: string;
  many: string;
}

export function countPhrase(count: number, forms: CountForms): string {
  const n = Math.max(0, Math.trunc(count));
  if (n === 1) return forms.one;
  if (n === 2) return forms.two;
  if (n <= 10) return `${n} ${forms.few}`;
  return `${n} ${forms.many}`;
}

export const STUDENTS: CountForms = {
  one: "طالب واحد",
  two: "طالبين",
  few: "طلاب",
  many: "طالبًا",
};

export const PAPERS: CountForms = {
  one: "ورقة واحدة",
  two: "ورقتين",
  few: "أوراق",
  many: "ورقة",
};

export const QUESTIONS: CountForms = {
  one: "سؤال واحد",
  two: "سؤالين",
  few: "أسئلة",
  many: "سؤالًا",
};

export const FILES: CountForms = {
  one: "ملف واحد",
  two: "ملفين",
  few: "ملفات",
  many: "ملفًا",
};

export const NOTIFICATIONS: CountForms = {
  one: "إشعار واحد",
  two: "إشعارين",
  few: "إشعارات",
  many: "إشعارًا",
};

export const SUBMISSIONS: CountForms = {
  one: "تسليم واحد",
  two: "تسليمين",
  few: "تسليمات",
  many: "تسليمًا",
};
