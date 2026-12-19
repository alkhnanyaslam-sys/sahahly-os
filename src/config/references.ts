/**
 * المراجع الرسمية اللي المنصة بتبني عليها.
 *
 * القايمة في مكان واحد عشان الصفحة الرئيسية والفوتر يقرأوا نفس الحاجة:
 * أربع علامات، اسم كل جهة، وسطر وصف قصير. العلامات ملفات عندنا في الريبو
 * (مش لينكات لمواقع)، ومفيش أي فلتر أو تلوين عليها في أي مكان.
 */
export const CONTENT_REFERENCES = [
  {
    name: "وزارة التربية والتعليم والتعليم الفني",
    caption: "مناهج ومقررات دراسية رسمية",
    mark: "/brand/ministry-emblem.png",
    width: 140,
    height: 140,
    /** في الفوتر: الشعار الكبير الدائري زي ما كان، مش على بلاك بيضاء. */
    emblem: true,
  },
  {
    name: "بنك المعرفة المصري",
    caption: "مصادر تعليمية وتقييم حديث",
    mark: "/references/knowledge-bank.jpg",
    width: 517,
    height: 385,
    emblem: false,
  },
  {
    name: "المركز القومي للامتحانات والتقويم التربوي",
    caption: "مواصفات الورقة الامتحانية",
    mark: "/references/ncees.jpg",
    width: 421,
    height: 394,
    emblem: false,
  },
  {
    name: "بوابة التعليم الإلكتروني",
    caption: "الكتب الدراسية الرسمية",
    mark: "/references/econtent.jpg",
    width: 320,
    height: 320,
    emblem: false,
  },
] as const;
