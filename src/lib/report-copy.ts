/**
 * نصوص التقارير: مصدرين منفصلين عن قصد.
 *
 * REPORT_SCREEN = اللي المدرس بيقراه على الشاشة: عامية مصرية، بتحكي معاه.
 * REPORT_DOCUMENT = اللي بيتطبع أو يتبعت لولي الأمر: فصحى كاملة.
 *
 * الفصل هنا بالاسم مش بتعليق: أي شاشة تقرأ من الأول، وأي مستند يقرأ من التاني،
 * فمفيش سلسلة نصية واحدة بتخدم الاتنين وتقلب السجل في إيد المدرس.
 */

export const REPORT_SCREEN = {
  heading: (monthLabel: string) => `كشف الطلاب — ${monthLabel}`,
  intro: "دي حالة كل طالب الشهر ده: حضوره، ونسبة حضوره، وآخر ورقة سلّمها.",
  printButton: "اطبع الكشف",
  searchLabel: "بحث",
  searchPlaceholder: "ابحث باسم الطالب أو الكود",
  monthLabel: "الشهر",
  applyMonth: "اعرض الشهر",
  cards: {
    students: "إجمالي الطلاب",
    present: "حالات الحضور المسجلة",
    absent: "حالات الغياب المسجلة",
    papers: "أوراق إجابة هذا الشهر",
  },
  table: {
    student: "الطالب",
    present: "حضر",
    absent: "غاب",
    late: "تأخر",
    makeup: "تعويضية",
    rate: "نسبة الحضور",
    paper: "أحدث ورقة إجابة",
  },
  inactive: "غير نشط",
  noRecords: "مفيش سجلات",
  noPaper: "مفيش ورقة الشهر ده",
  emptyNoMatch: "مفيش نتائج مطابقة",
  emptyNoStudents: "مفيش طلاب مسجلين",
  emptyNoMatchHint: "جرّب البحث باسم مختلف أو بكود الطالب.",
  emptyNoStudentsHint: "ستظهر تقارير الطلاب هنا بعد إضافتهم.",
} as const;

export const REPORT_DOCUMENT = {
  heading: (monthLabel: string) => `كشف متابعة الطلاب — ${monthLabel}`,
  intro:
    "يُعرض في هذا الكشف حضور كل طالب وغيابه خلال الشهر، ونسبة حضوره، وآخر ورقة إجابة سلّمها.",
  table: {
    student: "اسم الطالب",
    code: "كود الطالب",
    present: "الحضور",
    absent: "الغياب",
    late: "التأخير",
    makeup: "الحصص التعويضية",
    rate: "نسبة الحضور",
    paper: "آخر ورقة إجابة",
  },
  inactive: "غير نشط",
  noRecords: "لا توجد سجلات",
  noPaper: "لم يسلّم ورقة هذا الشهر",
  footer: "هذا الكشف صادر من منصة Nazemly OS، ويُعد للاطلاع فقط.",
} as const;
