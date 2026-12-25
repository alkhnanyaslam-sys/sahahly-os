import type { ReactNode } from "react";
import Link from "next/link";
import DemoIcon, { type DemoIconName } from "@/components/dashboard/DemoIcon";
import type { TeacherTone } from "@/components/dashboard/TeacherUI";

/**
 * رأس صفحة المدرس — نقل حرفي من head() في الديمو v10:
 * شريط «رجوع للرئيسية» في كل قسم غير الرئيسية، عنوان 1.65rem وأيقونته
 * بعده، سطر شرح، وإجراءات على الجهة التانية (.sp). لا بلاطة أيقونة
 * ولا eyebrow كما كان في إعادة البناء.
 *
 * مكوّن خادم عمدًا: الأيقونة مكوّن (دالة) بيتبعت من صفحات خادم، وتمرير
 * دالة لمكوّن عميل بيوقع الصفحة كلها بخطأ تسلسل RSC — وهو عطل
 * «حصلت مشكلة في تحميل القسم» في صفحات المدرس الفرعية. شريط الرجوع
 * بيظهر افتراضيًا لأن كل مستدعينه أقسام فرعية؛ الرئيسية مش بتستخدمه.
 */
export default function PageHeader({
  title,
  subtitle,
  actions,
  icon,
  showBack = true,
}: {
  title: string;
  subtitle?: string;
  actions?: ReactNode;
  eyebrow?: string;
  icon?: DemoIconName;
  tone?: TeacherTone;
  showBack?: boolean;
}) {
  return (
    <>
      {showBack ? (
        <Link href="/dashboard" className="nz-back-bar">
          <DemoIcon name="arrow" size={16} className="-scale-x-100" />
          رجوع للرئيسية
        </Link>
      ) : null}
      <header className="nz-page-head">
        <div className="min-w-0">
          <h1>
            {title}
            {icon ? <DemoIcon name={icon} size={26} /> : null}
          </h1>
          {subtitle ? <p>{subtitle}</p> : null}
        </div>
        {actions ? <div className="sp">{actions}</div> : null}
      </header>
    </>
  );
}
