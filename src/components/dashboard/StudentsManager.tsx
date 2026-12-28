"use client";

import ModalPortal from "@/components/ModalPortal";
import DemoIcon from "@/components/dashboard/DemoIcon";
import { countPhrase, STUDENTS } from "@/lib/arabic-count";
import { PRINT_TOKENS } from "@/config/palette";

import { useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { cn, formatEGP, formatMonthLabel, toArabicDigits } from "@/lib/utils";
import type { PaymentStatus } from "@/types/database";
import KpiCard from "@/components/dashboard/KpiCard";
import FilterBar from "@/components/dashboard/FilterBar";
import WhatsAppAction from "@/components/dashboard/WhatsAppAction";
import { AvatarInitials, EmptyState, IconTile, SectionCard, StatusPill } from "@/components/dashboard/TeacherUI";
import { generalDraft } from "@/lib/whatsapp-link";

export interface ManagerGroup {
  id: string;
  name: string;
  grade_level: string;
  schedule_info: string | null;
  weekday: number | null;
  starts_at: string | null;
}

export interface ManagerStudent {
  id: string;
  name: string;
  student_code: string;
  group_id: string | null;
  student_phone: string | null;
  parent_phone: string;
  is_active: boolean;
  payment_status: PaymentStatus;
  payment_amount: number;
  /** حضور اليوم إن سُجّل، وnull لو لسه. */
  attendance_today: string | null;
}

interface StudentsManagerProps {
  groups: ManagerGroup[];
  students: ManagerStudent[];
  month: string;
  canManagePayments: boolean;
  /** صفحة الطلاب تعرض الطلاب، وصفحة المجموعات تعرض المجموعات — نفس البيانات والعمليات الحقيقية. */
  focus?: "students" | "groups";
}

interface GroupForm {
  id?: string;
  name: string;
  grade_level: string;
  schedule_info: string;
  weekday: string;
  starts_at: string;
}

interface StudentForm {
  id?: string;
  name: string;
  student_code: string;
  group_id: string;
  student_phone: string;
  parent_phone: string;
  is_active: boolean;
}

interface PaymentForm {
  student: ManagerStudent;
  amount: string;
  status: PaymentStatus;
}

interface ImportRow {
  name: string;
  parent_phone: string;
  student_phone: string | null;
  student_code: string | null;
  group_name: string | null;
}

interface ImportResult {
  imported: number;
  failed: number;
  errors: { row: number; error: string }[];
}

type Feedback = { kind: "success" | "error"; text: string } | null;

const EMPTY_GROUP: GroupForm = { name: "", grade_level: "", schedule_info: "", weekday: "", starts_at: "" };
const EMPTY_STUDENT: StudentForm = {
  name: "",
  student_code: "",
  group_id: "",
  student_phone: "",
  parent_phone: "",
  is_active: true,
};

const PAYMENT_LABELS: Record<PaymentStatus, { label: string; tone: "success" | "amber" | "danger" }> = {
  paid: { label: "مدفوع", tone: "success" },
  partial: { label: "مدفوع جزئيًا", tone: "amber" },
  unpaid: { label: "غير مدفوع", tone: "danger" },
};

/** أسماء الأعمدة المقبولة (عربي/إنجليزي) لكل حقل في ملف الاستيراد. */
const HEADER_ALIASES: Record<keyof ImportRow, string[]> = {
  name: ["name", "student name", "student_name", "الاسم", "اسم الطالب", "اسم"],
  parent_phone: [
    "parent_phone",
    "parent phone",
    "parent",
    "رقم ولي الأمر",
    "هاتف ولي الأمر",
    "موبايل ولي الأمر",
    "ولي الأمر",
  ],
  student_phone: [
    "student_phone",
    "student phone",
    "phone",
    "رقم الطالب",
    "هاتف الطالب",
    "موبايل الطالب",
    "الموبايل",
  ],
  student_code: ["student_code", "code", "كود", "كود الطالب", "الكود"],
  group_name: ["group_name", "group", "المجموعة", "اسم المجموعة", "مجموعة"],
};

function normalizeHeader(value: string): string {
  return value.trim().toLowerCase().replace(/\s+/g, " ");
}

function cellToString(value: unknown): string {
  if (value === null || value === undefined) return "";
  return String(value).trim();
}

function mapRecords(records: Record<string, unknown>[]): ImportRow[] {
  return records.map((record) => {
    const lookup = new Map<string, unknown>();
    for (const [key, value] of Object.entries(record)) {
      lookup.set(normalizeHeader(key), value);
    }

    const pick = (field: keyof ImportRow): string => {
      for (const alias of HEADER_ALIASES[field]) {
        const value = lookup.get(normalizeHeader(alias));
        const text = cellToString(value);
        if (text) return text;
      }
      return "";
    };

    let parentPhone = pick("parent_phone");
    let studentPhone = pick("student_phone");
    // أرقام Excel تفقد الصفر الأول أحيانًا (1012345678): نعيده لتُقبل الصيغة.
    if (/^1[0125]\d{8}$/.test(parentPhone)) parentPhone = `0${parentPhone}`;
    if (/^1[0125]\d{8}$/.test(studentPhone)) studentPhone = `0${studentPhone}`;

    return {
      name: pick("name"),
      parent_phone: parentPhone,
      student_phone: studentPhone || null,
      student_code: pick("student_code") || null,
      group_name: pick("group_name") || null,
    };
  });
}

async function parseImportFile(file: File): Promise<ImportRow[]> {
  const lowerName = file.name.toLowerCase();

  if (lowerName.endsWith(".csv")) {
    const Papa = (await import("papaparse")).default;
    const text = await file.text();
    const result = Papa.parse<Record<string, unknown>>(text.replace(/^\uFEFF/, ""), {
      header: true,
      skipEmptyLines: true,
    });
    return mapRecords(result.data);
  }

  const ExcelJS = await import("exceljs");
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(await file.arrayBuffer());
  const worksheet = workbook.worksheets[0];
  if (!worksheet) return [];
  if (worksheet.rowCount > 1001) {
    throw new Error("Workbook exceeds the supported row limit.");
  }

  const headerRow = worksheet.getRow(1);
  if (headerRow.cellCount > 64) {
    throw new Error("Workbook exceeds the supported column limit.");
  }
  const headers = Array.from({ length: headerRow.cellCount }, (_, index) =>
    headerRow.getCell(index + 1).text
  );
  const records: Record<string, unknown>[] = [];
  worksheet.eachRow((row, rowNumber) => {
    if (rowNumber === 1) return;
    const record: Record<string, unknown> = {};
    headers.forEach((header, index) => {
      if (header) record[header] = row.getCell(index + 1).text;
    });
    records.push(record);
  });

  return mapRecords(records);
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

async function readError(response: Response, fallback: string): Promise<string> {
  const body = (await response.json().catch(() => ({}))) as { error?: string };
  return body.error ?? fallback;
}

function Modal({
  title,
  onClose,
  children,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
}) {
  return (
    <ModalPortal scopeClass="nz-teacher" onClose={onClose}>
    <div className="modal-backdrop no-print" role="dialog" aria-modal="true" aria-label={title}>
      <button type="button" aria-label="إغلاق" className="absolute inset-0 bg-[#0a1e46]/40" onClick={onClose} />
      <div className="modal relative max-h-[90vh] overflow-y-auto p-0">
        <div className="flex items-center justify-between border-b border-[light-dark(#e2e8f4,#263453)] px-5 py-4">
          <h2 className="text-lg font-extrabold text-[light-dark(#0a1e46,#f2f6ff)]">{title}</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق"
            className="flex size-11 items-center justify-center rounded-[12px] text-[light-dark(#5d6d8c,#a9b8d2)] hover:bg-[light-dark(#f5f8fd,#16243f)]"
          >
            <DemoIcon name="x" size={18} aria-hidden="true" />
          </button>
        </div>
        <div className="p-5">{children}</div>
      </div>
    </div>
    </ModalPortal>
  );
}

export default function StudentsManager({
  groups: initialGroups,
  students: initialStudents,
  month,
  canManagePayments,
  focus = "students",
}: StudentsManagerProps) {
  const router = useRouter();
  const importInputRef = useRef<HTMLInputElement>(null);

  const [groups, setGroups] = useState<ManagerGroup[]>(initialGroups);
  const [students, setStudents] = useState<ManagerStudent[]>(initialStudents);

  useEffect(() => setGroups(initialGroups), [initialGroups]);
  useEffect(() => setStudents(initialStudents), [initialStudents]);

  const [search, setSearch] = useState("");
  const [groupFilter, setGroupFilter] = useState("all");
  const [paymentFilter, setPaymentFilter] = useState<"all" | PaymentStatus>("all");
  const [showInactive, setShowInactive] = useState(false);

  const [groupForm, setGroupForm] = useState<GroupForm | null>(null);
  const [studentForm, setStudentForm] = useState<StudentForm | null>(null);
  const [paymentForm, setPaymentForm] = useState<PaymentForm | null>(null);
  const [importState, setImportState] = useState<{
    rows: ImportRow[];
    fileName: string;
    defaultGroupId: string;
  } | null>(null);
  const [importResult, setImportResult] = useState<ImportResult | null>(null);

  const [busy, setBusy] = useState(false);
  const [modalError, setModalError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<Feedback>(null);
  const [printingGroupId, setPrintingGroupId] = useState<string | null>(null);

  const groupNameById = useMemo(
    () => new Map(groups.map((group) => [group.id, group.name])),
    [groups]
  );

  const countsByGroup = useMemo(() => {
    const counts = new Map<string, number>();
    for (const student of students) {
      if (!student.is_active || !student.group_id) continue;
      counts.set(student.group_id, (counts.get(student.group_id) ?? 0) + 1);
    }
    return counts;
  }, [students]);

  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    return students.filter((student) => {
      if (!showInactive && !student.is_active) return false;
      if (groupFilter === "none" && student.group_id) return false;
      if (groupFilter !== "all" && groupFilter !== "none" && student.group_id !== groupFilter) {
        return false;
      }
      if (paymentFilter !== "all" && student.payment_status !== paymentFilter) return false;
      if (!term) return true;
      return (
        student.name.toLowerCase().includes(term) ||
        student.student_code.toLowerCase().includes(term) ||
        student.parent_phone.includes(term) ||
        (student.student_phone ?? "").includes(term)
      );
    });
  }, [students, search, groupFilter, paymentFilter, showInactive]);

  const summary = useMemo(() => {
    const active = students.filter((s) => s.is_active);
    return {
      active: active.length,
      paid: active.filter((s) => s.payment_status === "paid").length,
      unpaid: active.filter((s) => s.payment_status !== "paid").length,
    };
  }, [students]);

  function closeModals() {
    setGroupForm(null);
    setStudentForm(null);
    setPaymentForm(null);
    setImportState(null);
    setImportResult(null);
    setModalError(null);
  }

  /* ---------------------------- المجموعات ---------------------------- */

  async function submitGroup(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!groupForm) return;
    setModalError(null);
    setBusy(true);

    try {
      const isEdit = Boolean(groupForm.id);
      const response = await fetch("/api/groups", {
        method: isEdit ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...(isEdit ? { id: groupForm.id } : {}),
          name: groupForm.name,
          grade_level: groupForm.grade_level,
          schedule_info: groupForm.schedule_info.trim() || null,
          weekday: groupForm.weekday === "" ? null : Number(groupForm.weekday),
          starts_at: groupForm.starts_at.trim() || null,
        }),
      });

      if (!response.ok) {
        setModalError(await readError(response, "مقدرناش نحفظ المجموعة."));
        return;
      }

      const body = (await response.json()) as { group: ManagerGroup };
      setGroups((prev) =>
        isEdit
          ? prev.map((g) => (g.id === body.group.id ? body.group : g))
          : [...prev, body.group].sort((a, b) => a.name.localeCompare(b.name, "ar"))
      );
      setFeedback({ kind: "success", text: isEdit ? "اتعدلت المجموعة." : "اتضافت المجموعة." });
      closeModals();
      router.refresh();
    } catch {
      setModalError("مفيش اتصال. جرّب تاني.");
    } finally {
      setBusy(false);
    }
  }

  async function deleteGroup(group: ManagerGroup) {
    const ok = window.confirm(
      `حذف المجموعة "${group.name}"؟ لن يُحذف الطلاب، لكنهم سيصبحون بلا مجموعة.`
    );
    if (!ok) return;

    setBusy(true);
    setFeedback(null);
    try {
      const response = await fetch(`/api/groups?id=${encodeURIComponent(group.id)}`, {
        method: "DELETE",
      });
      if (!response.ok) {
        setFeedback({ kind: "error", text: await readError(response, "مقدرناش نحذف المجموعة.") });
        return;
      }
      setGroups((prev) => prev.filter((g) => g.id !== group.id));
      setStudents((prev) =>
        prev.map((s) => (s.group_id === group.id ? { ...s, group_id: null } : s))
      );
      if (groupFilter === group.id) setGroupFilter("all");
      setFeedback({ kind: "success", text: "اتحذفت المجموعة." });
      router.refresh();
    } catch {
      setFeedback({ kind: "error", text: "مفيش اتصال. جرّب تاني." });
    } finally {
      setBusy(false);
    }
  }

  /* ----------------------------- الطلاب ------------------------------ */

  async function submitStudent(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!studentForm) return;
    setModalError(null);
    setBusy(true);

    try {
      const isEdit = Boolean(studentForm.id);
      const code = studentForm.student_code.trim();
      const response = await fetch("/api/students", {
        method: isEdit ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...(isEdit ? { id: studentForm.id } : {}),
          name: studentForm.name,
          ...(code ? { student_code: code } : {}),
          group_id: studentForm.group_id || null,
          student_phone: studentForm.student_phone.trim() || null,
          parent_phone: studentForm.parent_phone,
          is_active: studentForm.is_active,
        }),
      });

      if (!response.ok) {
        setModalError(await readError(response, "مقدرناش نحفظ بيانات الطالب."));
        return;
      }

      const body = (await response.json()) as {
        student: Omit<ManagerStudent, "payment_status" | "payment_amount">;
      };

      setStudents((prev) => {
        if (isEdit) {
          return prev.map((s) => (s.id === body.student.id ? { ...s, ...body.student } : s));
        }
        return [
          ...prev,
          { ...body.student, payment_status: "unpaid" as PaymentStatus, payment_amount: 0 },
        ].sort((a, b) => a.name.localeCompare(b.name, "ar"));
      });
      setFeedback({ kind: "success", text: isEdit ? "اتعدلت بيانات الطالب." : "اتضاف الطالب." });
      closeModals();
      router.refresh();
    } catch {
      setModalError("مفيش اتصال. جرّب تاني.");
    } finally {
      setBusy(false);
    }
  }

  async function deactivateStudent(student: ManagerStudent) {
    const ok = window.confirm(
      `إيقاف الطالب "${student.name}"؟ ستبقى سجلات حضوره ودرجاته محفوظة، ولن يستطيع التسليم.`
    );
    if (!ok) return;

    setBusy(true);
    setFeedback(null);
    try {
      const response = await fetch(`/api/students?id=${encodeURIComponent(student.id)}`, {
        method: "DELETE",
      });
      if (!response.ok) {
        setFeedback({ kind: "error", text: await readError(response, "مقدرناش نوقف الطالب. جرّب تاني.") });
        return;
      }
      setStudents((prev) =>
        prev.map((s) => (s.id === student.id ? { ...s, is_active: false } : s))
      );
      setFeedback({ kind: "success", text: "اتوقف الطالب." });
      router.refresh();
    } catch {
      setFeedback({ kind: "error", text: "مفيش اتصال. جرّب تاني." });
    } finally {
      setBusy(false);
    }
  }

  /* ----------------------------- المدفوعات --------------------------- */

  async function submitPayment(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!paymentForm) return;
    setModalError(null);

    const amount = Number(paymentForm.amount.replace(",", "."));
    if (paymentForm.status !== "unpaid" && (!Number.isFinite(amount) || amount <= 0)) {
      setModalError("أدخل مبلغًا أكبر من صفر.");
      return;
    }

    setBusy(true);
    try {
      const response = await fetch("/api/payments/record", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          student_id: paymentForm.student.id,
          month,
          amount: paymentForm.status === "unpaid" ? 0 : amount,
          status: paymentForm.status,
        }),
      });

      if (!response.ok) {
        setModalError(await readError(response, "مقدرناش نسجّل الدفع."));
        return;
      }

      const savedAmount = paymentForm.status === "unpaid" ? 0 : amount;
      setStudents((prev) =>
        prev.map((s) =>
          s.id === paymentForm.student.id
            ? { ...s, payment_status: paymentForm.status, payment_amount: savedAmount }
            : s
        )
      );
      setFeedback({ kind: "success", text: "اتحدثت حالة الاشتراك." });
      closeModals();
      router.refresh();
    } catch {
      setModalError("مفيش اتصال. جرّب تاني.");
    } finally {
      setBusy(false);
    }
  }

  /* ----------------------------- الاستيراد --------------------------- */

  async function handleImportFile(file: File | undefined) {
    if (!file) return;
    setFeedback(null);
    setModalError(null);
    setImportResult(null);

    const lower = file.name.toLowerCase();
    if (![".xlsx", ".csv"].some((ext) => lower.endsWith(ext))) {
      setFeedback({ kind: "error", text: "الصيغة مش مدعومة. اختار ملف Excel بصيغة XLSX أو CSV." });
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setFeedback({ kind: "error", text: "حجم الملف أكبر من 5 ميجابايت." });
      return;
    }

    setBusy(true);
    try {
      const rows = (await parseImportFile(file)).filter(
        (row) => row.name || row.parent_phone || row.student_code
      );
      if (rows.length === 0) {
        setFeedback({
          kind: "error",
          text: "مفيش صفوف صالحة. اتأكد إن فيه عمود للاسم وعمود لرقم ولي الأمر في أول صف.",
        });
        return;
      }
      if (rows.length > 1000) {
        setFeedback({ kind: "error", text: "الحد الأقصى 1000 طالب في الاستيراد الواحد." });
        return;
      }
      setImportState({ rows, fileName: file.name, defaultGroupId: "" });
    } catch {
      setFeedback({ kind: "error", text: "مقدرناش نقرا الملف. ارفع نسخة أوضح. تأكد أنه ملف Excel أو CSV سليم." });
    } finally {
      setBusy(false);
      if (importInputRef.current) importInputRef.current.value = "";
    }
  }

  async function confirmImport() {
    if (!importState) return;
    setModalError(null);
    setBusy(true);

    try {
      const response = await fetch("/api/students/import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          default_group_id: importState.defaultGroupId || null,
          rows: importState.rows,
        }),
      });

      if (!response.ok) {
        setModalError(await readError(response, "مقدرناش نستورد الملف."));
        return;
      }

      const body = (await response.json()) as ImportResult;
      setImportResult(body);
      setImportState(null);
      router.refresh();
    } catch {
      setModalError("مفيش اتصال. جرّب تاني.");
    } finally {
      setBusy(false);
    }
  }

  /* --------------------------- بطاقات الـ QR ------------------------- */

  async function printGroupCards(group: ManagerGroup) {
    const members = students.filter((s) => s.group_id === group.id && s.is_active);
    if (members.length === 0) {
      setFeedback({ kind: "error", text: "مفيش طلاب نشطين في المجموعة دي، فمفيش بطاقات تتطبع." });
      return;
    }

    // نفتح النافذة أولًا (داخل حدث الضغط) حتى لا يحجبها المتصفح.
    const printWindow = window.open("", "_blank", "width=900,height=700");
    if (!printWindow) {
      setFeedback({ kind: "error", text: "المتصفح منع فتح نافذة الطباعة. اسمح بالنوافذ المنبثقة." });
      return;
    }

    setPrintingGroupId(group.id);
    try {
      const QRCode = (await import("qrcode")).default;
      const cards: string[] = [];

      for (const student of members) {
        const dataUrl = await QRCode.toDataURL(student.student_code, {
          margin: 1,
          width: 260,
          errorCorrectionLevel: "M",
        });
        cards.push(`
          <div class="card">
            <div class="group">${escapeHtml(group.name)}</div>
            <img src="${dataUrl}" alt="QR" width="130" height="130" />
            <div class="name">${escapeHtml(student.name)}</div>
            <div class="code">${escapeHtml(student.student_code)}</div>
          </div>`);
      }

      printWindow.document.open();
      printWindow.document.write(`<!doctype html>
<html lang="ar" dir="rtl">
<head>
<meta charset="utf-8" />
<title>بطاقات ${escapeHtml(group.name)}</title>
<style>
  * { box-sizing: border-box; }
  body { margin: 0; padding: 16px; font-family: "IBM Plex Sans Arabic", Rubik, Arial, sans-serif; color: ${PRINT_TOKENS.ink}; }
  h1 { font-size: 16px; margin: 0 0 12px; }
  .grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 10px; }
  .card { border: 1px solid ${PRINT_TOKENS.line}; border-radius: 8px; padding: 10px; text-align: center; break-inside: avoid; page-break-inside: avoid; }
  .card img { width: 130px; height: 130px; display: block; margin: 6px auto; }
  .group { font-size: 11px; color: ${PRINT_TOKENS.brandDeep}; font-weight: 700; }
  .name { font-size: 14px; font-weight: 700; margin-top: 2px; }
  .code { font-size: 13px; letter-spacing: 2px; direction: ltr; color: ${PRINT_TOKENS.body}; margin-top: 2px; }
  @media print { body { padding: 0; } h1 { display: none; } }
</style>
</head>
<body>
<h1>بطاقات مجموعة ${escapeHtml(group.name)} (${members.length} طالب)</h1>
<div class="grid">${cards.join("")}</div>
<script>
  window.addEventListener("load", function () { setTimeout(function () { window.print(); }, 300); });
</script>
</body>
</html>`);
      printWindow.document.close();
    } catch {
      printWindow.close();
      setFeedback({ kind: "error", text: "مقدرناش نطلّع بطاقات الـ QR. جرّب تاني." });
    } finally {
      setPrintingGroupId(null);
    }
  }

  /* ------------------------------ الواجهة ---------------------------- */

  return (
    <div className="space-y-6">
      {feedback ? (
        <p
          role={feedback.kind === "error" ? "alert" : "status"}
          className={cn(
            feedback.kind === "error" ? "flex items-start gap-2.5 rounded-[14px] border-[1.5px] px-4 py-3 text-sm font-semibold leading-7 border-[light-dark(#f3c2cd,#6d2438)] bg-[light-dark(#fdeef1,#3a1622)] text-[light-dark(#b02a45,#ff9db2)]" : "flex items-start gap-2.5 rounded-[14px] border-[1.5px] px-4 py-3 text-sm font-semibold leading-7 border-[light-dark(#bfe6cc,#1d5c3a)] bg-[light-dark(#f0faf3,#0f2417)] text-[light-dark(#14663a,#7fe3ae)]"
          )}
        >
          {feedback.kind === "error" ? (
            <DemoIcon name="alert" size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
          ) : (
            <DemoIcon name="checkCircle" size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
          )}
          <span className="flex-1">{feedback.text}</span>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            aria-label="إخفاء الرسالة"
            className="-m-2 flex size-11 shrink-0 items-center justify-center rounded-[12px] text-current opacity-70 hover:opacity-100"
          >
            <DemoIcon name="x" size={16} aria-hidden="true" />
          </button>
        </p>
      ) : null}

      {focus === "students" ? (
      <section aria-label="ملخص" className="grid gap-3 sm:grid-cols-3">
        <KpiCard
          icon="users"
          tone="blue"
          label="الطلاب النشطون"
          value={toArabicDigits(summary.active)}
          caption={`من ${countPhrase(students.length, STUDENTS)} مسجّل`}
        />
        <KpiCard
          icon="wallet"
          tone="violet"
          label={`مسدّدو اشتراك ${formatMonthLabel(month)}`}
          value={toArabicDigits(summary.paid)}
          caption="دفعوا الشهر بالكامل"
          state={summary.unpaid > 0 ? "wait" : "ok"}
          stateLabel={
            summary.unpaid > 0 ? `${toArabicDigits(summary.unpaid)} عليهم باقي` : "الكل سدّد"
          }
        />
        <KpiCard
          icon="alert"
          tone="amber"
          label="عليهم باقي"
          value={toArabicDigits(summary.unpaid)}
          caption={`في ${formatMonthLabel(month)}`}
          state={summary.unpaid > 0 ? "wait" : "ok"}
          stateLabel={summary.unpaid > 0 ? "محتاجين متابعة" : "مفيش متأخرات"}
        />
      </section>
      ) : null}

      {focus === "groups" ? (
      <SectionCard
        title="المجموعات"
        subtitle="مجموعاتك بمواعيدها وعدد طلابها وبطاقات QR"
        icon="users"
        tone="blue"
        ariaLabel="المجموعات"
        action={
          <button
            type="button"
            className="nz-btn nz-sm px-3.5 py-2"
            onClick={() => {
              setModalError(null);
              setGroupForm({ ...EMPTY_GROUP });
            }}
          >
            <DemoIcon name="plus" size={16} aria-hidden="true" />
            مجموعة جديدة
          </button>
        }
      >

        {groups.length > 0 ? (
          <ul className="divide-y divide-[light-dark(#edf1f8,#1b2947)]">
            {groups.map((group) => (
              <li key={group.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 transition-colors hover:bg-[light-dark(#f5f8fd,#16243f)] sm:px-5">
                <div className="flex min-w-0 items-center gap-3">
                  <IconTile icon="users" tone="blue" size="sm" />
                  <div className="min-w-0">
                    <p className="truncate font-extrabold text-[light-dark(#0a1e46,#f2f6ff)]">{group.name}</p>
                    <p className="text-xs leading-5 text-[light-dark(#5d6d8c,#a9b8d2)]">
                      {group.grade_level}
                      {group.schedule_info ? ` · ${group.schedule_info}` : ""}
                    </p>
                  </div>
                  <StatusPill tone="blue" dot={false}>
                    {countPhrase(countsByGroup.get(group.id) ?? 0, STUDENTS)}
                  </StatusPill>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    className="nz-ghost-btn px-3 py-1.5"
                    onClick={() => void printGroupCards(group)}
                    disabled={printingGroupId === group.id}
                  >
                    {printingGroupId === group.id ? (
                      <DemoIcon name="loader" size={14} className="animate-spin" aria-hidden="true" />
                    ) : (
                      <DemoIcon name="printer" size={14} aria-hidden="true" />
                    )}
                    طباعة بطاقات QR
                  </button>
                  <button
                    type="button"
                    className="nz-ghost-btn px-3 py-1.5"
                    onClick={() => {
                      setModalError(null);
                      setGroupForm({
                        id: group.id,
                        name: group.name,
                        grade_level: group.grade_level,
                        schedule_info: group.schedule_info ?? "",
                        weekday: group.weekday === null || group.weekday === undefined ? "" : String(group.weekday),
                        starts_at: group.starts_at ?? "",
                      });
                    }}
                    aria-label={`تعديل ${group.name}`}
                  >
                    <DemoIcon name="pen" size={14} aria-hidden="true" />
                    تعديل
                  </button>
                  <button
                    type="button"
                    className="flex size-11 items-center justify-center rounded-[12px] border border-[light-dark(#e2e8f4,#263453)] text-[light-dark(#5d6d8c,#a9b8d2)] hover:bg-danger-50 hover:text-danger-700"
                    onClick={() => void deleteGroup(group)}
                    disabled={busy}
                    aria-label={`حذف ${group.name}`}
                  >
                    <DemoIcon name="trash" size={16} aria-hidden="true" />
                  </button>
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <EmptyState icon="users" tone="blue" title="لم تضف أي مجموعة بعد" body="ابدأ بإنشاء مجموعتك الأولى، وبعدها ضيف طلابها أو شارك رابط انضمامها." />
        )}
      </SectionCard>
      ) : null}

      {focus === "students" ? (
      <SectionCard
        title="الطلاب"
        subtitle="إضافة يدوية أو استيراد Excel/CSV، وحضور واشتراك كل طالب"
        icon="users"
        tone="teal"
        ariaLabel="الطلاب"
        action={
          <div className="flex flex-wrap items-center gap-2">
            <input
              ref={importInputRef}
              type="file"
              accept=".xlsx,.csv"
              className="sr-only"
              onChange={(e) => void handleImportFile(e.target.files?.[0])}
            />
            <button
              type="button"
              className="nz-ghost-btn px-3 py-2"
              onClick={() => importInputRef.current?.click()}
              disabled={busy}
            >
              <DemoIcon name="sheet" size={16} aria-hidden="true" />
              استيراد من Excel / CSV
            </button>
            <button
              type="button"
              className="nz-btn nz-sm px-3 py-2"
              onClick={() => {
                setModalError(null);
                setStudentForm({ ...EMPTY_STUDENT, group_id: groups[0]?.id ?? "" });
              }}
            >
              <DemoIcon name="plus" size={16} aria-hidden="true" />
              طالب جديد
            </button>
          </div>
        }
      >
        <FilterBar>
          <div className="search md:col-span-2">
            <label htmlFor="student-search" className="sr-only">
              بحث
            </label>
            <DemoIcon name="search" className="search-icon" aria-hidden="true" />
            <input
              id="student-search"
              type="search"
              className="w-full rounded-[13px] border-2 border-[light-dark(#e2e8f4,#263453)] bg-[light-dark(#fcfdff,#101b31)] px-3.5 py-2.5 text-sm text-[light-dark(#0a1e46,#f2f6ff)] placeholder:text-[light-dark(#93a3bb,#7d90b3)] outline-none transition-colors focus:border-[#1457e6] disabled:opacity-60"
              placeholder="ابحث بالاسم أو الكود أو رقم الهاتف"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          <div>
            <label htmlFor="group-filter" className="sr-only">
              المجموعة
            </label>
            <select
              id="group-filter"
              className="w-full rounded-[13px] border-2 border-[light-dark(#e2e8f4,#263453)] bg-[light-dark(#fcfdff,#101b31)] px-3.5 py-2.5 text-sm text-[light-dark(#0a1e46,#f2f6ff)] placeholder:text-[light-dark(#93a3bb,#7d90b3)] outline-none transition-colors focus:border-[#1457e6] disabled:opacity-60"
              value={groupFilter}
              onChange={(e) => setGroupFilter(e.target.value)}
            >
              <option value="all">كل المجموعات</option>
              <option value="none">بدون مجموعة</option>
              {groups.map((group) => (
                <option key={group.id} value={group.id}>
                  {group.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="payment-filter" className="sr-only">
              حالة الاشتراك
            </label>
            <select
              id="payment-filter"
              className="w-full rounded-[13px] border-2 border-[light-dark(#e2e8f4,#263453)] bg-[light-dark(#fcfdff,#101b31)] px-3.5 py-2.5 text-sm text-[light-dark(#0a1e46,#f2f6ff)] placeholder:text-[light-dark(#93a3bb,#7d90b3)] outline-none transition-colors focus:border-[#1457e6] disabled:opacity-60"
              value={paymentFilter}
              onChange={(e) => setPaymentFilter(e.target.value as "all" | PaymentStatus)}
            >
              <option value="all">كل حالات الاشتراك</option>
              <option value="paid">مدفوع</option>
              <option value="partial">مدفوع جزئيًا</option>
              <option value="unpaid">غير مدفوع</option>
            </select>
          </div>
          <label className="flex min-h-11 items-center gap-2 text-sm text-[light-dark(#334155,#c3d2ea)] md:col-span-4">
            <input
              type="checkbox"
              checked={showInactive}
              onChange={(e) => setShowInactive(e.target.checked)}
              className="h-4 w-4 accent-[#1457e6]"
            />
            إظهار الطلاب الموقوفين
          </label>
        </FilterBar>

        {filtered.length > 0 ? (
          <div className="nz-tbl-wrap" style={{ border: 0, borderRadius: 0, boxShadow: "none" }}>
            <table className="w-full border-collapse text-sm tabular-nums">
              <thead>
                <tr>
                  <th scope="col">الطالب</th>
                  <th scope="col">المجموعة</th>
                  <th scope="col">حضور اليوم</th>
                  <th scope="col">اشتراك {formatMonthLabel(month)}</th>
                  <th scope="col">هاتف ولي الأمر</th>
                  <th scope="col"><span className="sr-only">إجراءات</span></th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((student) => {
                  const payment = PAYMENT_LABELS[student.payment_status];
                  return (
                    <tr key={student.id} className={student.is_active ? "" : "nz-inactive-row"}>
                      <td>
                        <div className="flex items-center gap-2.5">
                          <AvatarInitials name={student.name} />
                          <div className="min-w-0">
                            <span className="block font-extrabold text-[light-dark(#0a1e46,#f2f6ff)]">{student.name}</span>
                            <span dir="ltr" className="font-latin text-xs tracking-wider text-[light-dark(#5d6d8c,#a9b8d2)]">
                              {student.student_code}
                            </span>
                          </div>
                        </div>
                        {!student.is_active ? (
                          <span className="mt-1 inline-block"><StatusPill tone="amber">موقوف</StatusPill></span>
                        ) : null}
                      </td>
                      <td>
                        {student.group_id ? groupNameById.get(student.group_id) ?? "—" : "—"}
                      </td>
                      <td>
                        {student.attendance_today === "present" ? (
                          <StatusPill tone="success">حضر</StatusPill>
                        ) : student.attendance_today === "absent" ? (
                          <StatusPill tone="danger">غاب</StatusPill>
                        ) : student.attendance_today === "late" ? (
                          <StatusPill tone="amber">متأخر</StatusPill>
                        ) : (
                          <span className="text-xs text-[light-dark(#5d6d8c,#a9b8d2)]">لسه</span>
                        )}
                      </td>
                      <td>
                        <StatusPill tone={payment.tone}>{payment.label}</StatusPill>
                        {student.payment_amount > 0 ? (
                          <span className="mt-1 block text-xs text-[light-dark(#5d6d8c,#a9b8d2)]">
                            {formatEGP(student.payment_amount)}
                          </span>
                        ) : null}
                      </td>
                      <td>
                        <span dir="ltr" className="font-latin text-[0.8125rem] tabular-nums text-[light-dark(#334155,#c3d2ea)]">
                          {student.parent_phone || "—"}
                        </span>
                      </td>
                      <td>
                        <div className="flex items-center justify-end gap-1.5">
                          {canManagePayments && student.is_active ? (
                            <button
                              type="button"
                              className="nz-ghost-btn px-2.5 py-1.5"
                              onClick={() => {
                                setModalError(null);
                                setPaymentForm({
                                  student,
                                  amount: student.payment_amount > 0 ? String(student.payment_amount) : "",
                                  status: student.payment_status === "unpaid" ? "paid" : student.payment_status,
                                });
                              }}
                              aria-label={`تسجيل دفع ${student.name}`}
                            >
                              <DemoIcon name="wallet" size={14} aria-hidden="true" />
                              دفع
                            </button>
                          ) : null}
                          <WhatsAppAction
                            phone={student.parent_phone}
                            compact
                            message={generalDraft({ studentName: student.name })}
                          />
                          <button
                            type="button"
                            className="flex size-11 items-center justify-center rounded-[12px] border border-[light-dark(#e2e8f4,#263453)] text-[light-dark(#334155,#c3d2ea)] hover:bg-[light-dark(#f5f8fd,#16243f)]"
                            onClick={() => {
                              setModalError(null);
                              setStudentForm({
                                id: student.id,
                                name: student.name,
                                student_code: student.student_code,
                                group_id: student.group_id ?? "",
                                student_phone: student.student_phone ?? "",
                                parent_phone: student.parent_phone,
                                is_active: student.is_active,
                              });
                            }}
                            aria-label={`تعديل ${student.name}`}
                          >
                            <DemoIcon name="pen" size={14} aria-hidden="true" />
                          </button>
                          {student.is_active ? (
                            <button
                              type="button"
                              className="flex size-11 items-center justify-center rounded-[12px] border border-[light-dark(#e2e8f4,#263453)] text-[light-dark(#5d6d8c,#a9b8d2)] hover:bg-danger-50 hover:text-danger-700"
                              onClick={() => void deactivateStudent(student)}
                              disabled={busy}
                              aria-label={`إيقاف ${student.name}`}
                            >
                              <DemoIcon name="userX" size={14} aria-hidden="true" />
                            </button>
                          ) : null}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <EmptyState
            icon="users"
            tone="teal"
            title={students.length === 0 ? "لسه مفيش طلاب" : "مفيش نتائج مطابقة للبحث"}
            body={students.length === 0 ? "ضيف طالب يدويًا أو استورد قائمتك من Excel/CSV، وهيظهروا هنا بحضورهم واشتراكهم." : "جرّب اسم أو كود أو رقم تاني، أو غيّر الفلاتر."}
          />
        )}
      </SectionCard>
      ) : null}

      {groupForm ? (
        <Modal title={groupForm.id ? "تعديل المجموعة" : "مجموعة جديدة"} onClose={closeModals}>
          <form onSubmit={submitGroup} className="space-y-4" noValidate>
            <div>
              <label htmlFor="group-name" className="mb-1.5 block text-sm font-semibold text-[light-dark(#334155,#c3d2ea)]">
                اسم المجموعة
              </label>
              <input
                id="group-name"
                className="w-full rounded-[13px] border-2 border-[light-dark(#e2e8f4,#263453)] bg-[light-dark(#fcfdff,#101b31)] px-3.5 py-2.5 text-sm text-[light-dark(#0a1e46,#f2f6ff)] placeholder:text-[light-dark(#93a3bb,#7d90b3)] outline-none transition-colors focus:border-[#1457e6] disabled:opacity-60"
                placeholder="مثال: مجموعة السبت والثلاثاء"
                value={groupForm.name}
                onChange={(e) => setGroupForm({ ...groupForm, name: e.target.value })}
                disabled={busy}
                required
              />
            </div>
            <div>
              <label htmlFor="group-grade" className="mb-1.5 block text-sm font-semibold text-[light-dark(#334155,#c3d2ea)]">
                المرحلة الدراسية
              </label>
              <input
                id="group-grade"
                className="w-full rounded-[13px] border-2 border-[light-dark(#e2e8f4,#263453)] bg-[light-dark(#fcfdff,#101b31)] px-3.5 py-2.5 text-sm text-[light-dark(#0a1e46,#f2f6ff)] placeholder:text-[light-dark(#93a3bb,#7d90b3)] outline-none transition-colors focus:border-[#1457e6] disabled:opacity-60"
                placeholder="مثال: الصف الثالث الثانوي"
                value={groupForm.grade_level}
                onChange={(e) => setGroupForm({ ...groupForm, grade_level: e.target.value })}
                disabled={busy}
                required
              />
            </div>
            <div>
              <label htmlFor="group-schedule" className="mb-1.5 block text-sm font-semibold text-[light-dark(#334155,#c3d2ea)]">
                المواعيد (اختياري)
              </label>
              <input
                id="group-schedule"
                className="w-full rounded-[13px] border-2 border-[light-dark(#e2e8f4,#263453)] bg-[light-dark(#fcfdff,#101b31)] px-3.5 py-2.5 text-sm text-[light-dark(#0a1e46,#f2f6ff)] placeholder:text-[light-dark(#93a3bb,#7d90b3)] outline-none transition-colors focus:border-[#1457e6] disabled:opacity-60"
                placeholder="مثال: السبت والثلاثاء 5 مساءً"
                value={groupForm.schedule_info}
                onChange={(e) => setGroupForm({ ...groupForm, schedule_info: e.target.value })}
                disabled={busy}
              />
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor="group-weekday" className="mb-1.5 block text-sm font-semibold text-[light-dark(#334155,#c3d2ea)]">
                  يوم المجموعة (اختياري)
                </label>
                <select
                  id="group-weekday"
                  className="w-full rounded-[13px] border-2 border-[light-dark(#e2e8f4,#263453)] bg-[light-dark(#fcfdff,#101b31)] px-3.5 py-2.5 text-sm text-[light-dark(#0a1e46,#f2f6ff)] placeholder:text-[light-dark(#93a3bb,#7d90b3)] outline-none transition-colors focus:border-[#1457e6] disabled:opacity-60"
                  value={groupForm.weekday}
                  onChange={(e) => setGroupForm({ ...groupForm, weekday: e.target.value })}
                  disabled={busy}
                >
                  <option value="">مفيش ميعاد</option>
                  <option value="0">السبت</option>
                  <option value="1">الأحد</option>
                  <option value="2">الاثنين</option>
                  <option value="3">الثلاثاء</option>
                  <option value="4">الأربعاء</option>
                  <option value="5">الخميس</option>
                  <option value="6">الجمعة</option>
                </select>
              </div>
              <div>
                <label htmlFor="group-starts" className="mb-1.5 block text-sm font-semibold text-[light-dark(#334155,#c3d2ea)]">
                  وقت البداية (اختياري)
                </label>
                <input
                  id="group-starts"
                  type="time"
                  dir="ltr"
                  className="w-full rounded-[13px] border-2 border-[light-dark(#e2e8f4,#263453)] bg-[light-dark(#fcfdff,#101b31)] px-3.5 py-2.5 text-sm text-[light-dark(#0a1e46,#f2f6ff)] placeholder:text-[light-dark(#93a3bb,#7d90b3)] outline-none transition-colors focus:border-[#1457e6] disabled:opacity-60"
                  value={groupForm.starts_at}
                  onChange={(e) => setGroupForm({ ...groupForm, starts_at: e.target.value })}
                  disabled={busy}
                />
              </div>
            </div>
            {modalError ? <ModalError message={modalError} /> : null}
            <div className="flex gap-2">
              <button type="submit" className="nz-btn nz-sm flex-1 py-2.5" disabled={busy}>
                {busy ? <DemoIcon name="loader" size={16} className="animate-spin" aria-hidden="true" /> : "حفظ"}
              </button>
              <button type="button" className="nz-ghost-btn px-5" onClick={closeModals} disabled={busy}>
                إلغاء
              </button>
            </div>
          </form>
        </Modal>
      ) : null}

      {studentForm ? (
        <Modal title={studentForm.id ? "تعديل بيانات الطالب" : "طالب جديد"} onClose={closeModals}>
          <form onSubmit={submitStudent} className="space-y-4" noValidate>
            <div>
              <label htmlFor="student-name" className="mb-1.5 block text-sm font-semibold text-[light-dark(#334155,#c3d2ea)]">
                اسم الطالب
              </label>
              <input
                id="student-name"
                className="w-full rounded-[13px] border-2 border-[light-dark(#e2e8f4,#263453)] bg-[light-dark(#fcfdff,#101b31)] px-3.5 py-2.5 text-sm text-[light-dark(#0a1e46,#f2f6ff)] placeholder:text-[light-dark(#93a3bb,#7d90b3)] outline-none transition-colors focus:border-[#1457e6] disabled:opacity-60"
                value={studentForm.name}
                onChange={(e) => setStudentForm({ ...studentForm, name: e.target.value })}
                disabled={busy}
                required
              />
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="student-parent" className="mb-1.5 block text-sm font-semibold text-[light-dark(#334155,#c3d2ea)]">
                  هاتف ولي الأمر
                </label>
                <input
                  id="student-parent"
                  type="tel"
                  dir="ltr"
                  className="w-full rounded-[13px] border-2 border-[light-dark(#e2e8f4,#263453)] bg-[light-dark(#fcfdff,#101b31)] px-3.5 py-2.5 text-sm text-[light-dark(#0a1e46,#f2f6ff)] placeholder:text-[light-dark(#93a3bb,#7d90b3)] outline-none transition-colors focus:border-[#1457e6] disabled:opacity-60 text-left"
                  placeholder="01012345678"
                  value={studentForm.parent_phone}
                  onChange={(e) => setStudentForm({ ...studentForm, parent_phone: e.target.value })}
                  disabled={busy}
                  required
                />
              </div>
              <div>
                <label htmlFor="student-phone" className="mb-1.5 block text-sm font-semibold text-[light-dark(#334155,#c3d2ea)]">
                  هاتف الطالب (اختياري)
                </label>
                <input
                  id="student-phone"
                  type="tel"
                  dir="ltr"
                  className="w-full rounded-[13px] border-2 border-[light-dark(#e2e8f4,#263453)] bg-[light-dark(#fcfdff,#101b31)] px-3.5 py-2.5 text-sm text-[light-dark(#0a1e46,#f2f6ff)] placeholder:text-[light-dark(#93a3bb,#7d90b3)] outline-none transition-colors focus:border-[#1457e6] disabled:opacity-60 text-left"
                  placeholder="01012345678"
                  value={studentForm.student_phone}
                  onChange={(e) => setStudentForm({ ...studentForm, student_phone: e.target.value })}
                  disabled={busy}
                />
              </div>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="student-group" className="mb-1.5 block text-sm font-semibold text-[light-dark(#334155,#c3d2ea)]">
                  المجموعة
                </label>
                <select
                  id="student-group"
                  className="w-full rounded-[13px] border-2 border-[light-dark(#e2e8f4,#263453)] bg-[light-dark(#fcfdff,#101b31)] px-3.5 py-2.5 text-sm text-[light-dark(#0a1e46,#f2f6ff)] placeholder:text-[light-dark(#93a3bb,#7d90b3)] outline-none transition-colors focus:border-[#1457e6] disabled:opacity-60"
                  value={studentForm.group_id}
                  onChange={(e) => setStudentForm({ ...studentForm, group_id: e.target.value })}
                  disabled={busy}
                >
                  <option value="">بدون مجموعة</option>
                  {groups.map((group) => (
                    <option key={group.id} value={group.id}>
                      {group.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="student-code-input" className="mb-1.5 block text-sm font-semibold text-[light-dark(#334155,#c3d2ea)]">
                  كود الطالب
                </label>
                <input
                  id="student-code-input"
                  dir="ltr"
                  className="w-full rounded-[13px] border-2 border-[light-dark(#e2e8f4,#263453)] bg-[light-dark(#fcfdff,#101b31)] px-3.5 py-2.5 text-sm text-[light-dark(#0a1e46,#f2f6ff)] placeholder:text-[light-dark(#93a3bb,#7d90b3)] outline-none transition-colors focus:border-[#1457e6] disabled:opacity-60 text-left"
                  placeholder="يُولَّد تلقائيًا إن تُرك فارغًا"
                  value={studentForm.student_code}
                  onChange={(e) => setStudentForm({ ...studentForm, student_code: e.target.value })}
                  disabled={busy}
                />
              </div>
            </div>
            {studentForm.id ? (
              <label className="flex min-h-11 items-center gap-2 text-sm text-[light-dark(#334155,#c3d2ea)]">
                <input
                  type="checkbox"
                  checked={studentForm.is_active}
                  onChange={(e) => setStudentForm({ ...studentForm, is_active: e.target.checked })}
                  disabled={busy}
                  className="h-4 w-4 accent-[#1457e6]"
                />
                الطالب نشط
              </label>
            ) : null}
            {modalError ? <ModalError message={modalError} /> : null}
            <div className="flex gap-2">
              <button type="submit" className="nz-btn nz-sm flex-1 py-2.5" disabled={busy}>
                {busy ? <DemoIcon name="loader" size={16} className="animate-spin" aria-hidden="true" /> : "حفظ"}
              </button>
              <button type="button" className="nz-ghost-btn px-5" onClick={closeModals} disabled={busy}>
                إلغاء
              </button>
            </div>
          </form>
        </Modal>
      ) : null}

      {paymentForm ? (
        <Modal title={`اشتراك ${paymentForm.student.name}`} onClose={closeModals}>
          <form onSubmit={submitPayment} className="space-y-4" noValidate>
            <p className="text-sm text-[light-dark(#5d6d8c,#a9b8d2)]">شهر {formatMonthLabel(month)}</p>
            <div>
              <label htmlFor="payment-status" className="mb-1.5 block text-sm font-semibold text-[light-dark(#334155,#c3d2ea)]">
                الحالة
              </label>
              <select
                id="payment-status"
                className="w-full rounded-[13px] border-2 border-[light-dark(#e2e8f4,#263453)] bg-[light-dark(#fcfdff,#101b31)] px-3.5 py-2.5 text-sm text-[light-dark(#0a1e46,#f2f6ff)] placeholder:text-[light-dark(#93a3bb,#7d90b3)] outline-none transition-colors focus:border-[#1457e6] disabled:opacity-60"
                value={paymentForm.status}
                onChange={(e) =>
                  setPaymentForm({ ...paymentForm, status: e.target.value as PaymentStatus })
                }
                disabled={busy}
              >
                <option value="paid">مدفوع بالكامل</option>
                <option value="partial">مدفوع جزئيًا</option>
                <option value="unpaid">غير مدفوع</option>
              </select>
            </div>
            {paymentForm.status !== "unpaid" ? (
              <div>
                <label htmlFor="payment-amount" className="mb-1.5 block text-sm font-semibold text-[light-dark(#334155,#c3d2ea)]">
                  المبلغ المسدد (جنيه)
                </label>
                <input
                  id="payment-amount"
                  type="text"
                  inputMode="decimal"
                  dir="ltr"
                  className="w-full rounded-[13px] border-2 border-[light-dark(#e2e8f4,#263453)] bg-[light-dark(#fcfdff,#101b31)] px-3.5 py-2.5 text-sm text-[light-dark(#0a1e46,#f2f6ff)] placeholder:text-[light-dark(#93a3bb,#7d90b3)] outline-none transition-colors focus:border-[#1457e6] disabled:opacity-60 text-left"
                  value={paymentForm.amount}
                  onChange={(e) => setPaymentForm({ ...paymentForm, amount: e.target.value })}
                  disabled={busy}
                />
              </div>
            ) : null}
            {modalError ? <ModalError message={modalError} /> : null}
            <div className="flex gap-2">
              <button type="submit" className="nz-btn nz-sm flex-1 py-2.5" disabled={busy}>
                {busy ? <DemoIcon name="loader" size={16} className="animate-spin" aria-hidden="true" /> : "حفظ"}
              </button>
              <button type="button" className="nz-ghost-btn px-5" onClick={closeModals} disabled={busy}>
                إلغاء
              </button>
            </div>
          </form>
        </Modal>
      ) : null}

      {importState ? (
        <Modal title="استيراد الطلاب" onClose={closeModals}>
          <div className="space-y-4">
            <p className="text-sm text-[light-dark(#334155,#c3d2ea)]">
              الملف <span dir="ltr" className="font-latin font-semibold">{importState.fileName}</span> يحتوي على{" "}
              <strong>{toArabicDigits(importState.rows.length)}</strong> صف.
            </p>

            <div className="nz-tbl-wrap max-h-48 overflow-auto rounded-[12px]">
              <table className="w-full border-collapse text-sm tabular-nums">
                <thead>
                  <tr>
                    <th scope="col">الاسم</th>
                    <th scope="col">هاتف ولي الأمر</th>
                    <th scope="col">المجموعة</th>
                  </tr>
                </thead>
                <tbody>
                  {importState.rows.slice(0, 5).map((row, index) => (
                    <tr key={`${row.name}-${index}`}>
                      <td>{row.name || "—"}</td>
                      <td>
                        <span dir="ltr" className="font-latin text-xs">
                          {row.parent_phone || "—"}
                        </span>
                      </td>
                      <td>{row.group_name ?? "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {importState.rows.length > 5 ? (
              <p className="text-xs text-[light-dark(#5d6d8c,#a9b8d2)]">
                معاينة لأول 5 صفوف من {toArabicDigits(importState.rows.length)}.
              </p>
            ) : null}

            <div>
              <label htmlFor="import-group" className="mb-1.5 block text-sm font-semibold text-[light-dark(#334155,#c3d2ea)]">
                مجموعة افتراضية للصفوف اللي ملهاش عمود مجموعة
              </label>
              <select
                id="import-group"
                className="w-full rounded-[13px] border-2 border-[light-dark(#e2e8f4,#263453)] bg-[light-dark(#fcfdff,#101b31)] px-3.5 py-2.5 text-sm text-[light-dark(#0a1e46,#f2f6ff)] placeholder:text-[light-dark(#93a3bb,#7d90b3)] outline-none transition-colors focus:border-[#1457e6] disabled:opacity-60"
                value={importState.defaultGroupId}
                onChange={(e) => setImportState({ ...importState, defaultGroupId: e.target.value })}
                disabled={busy}
              >
                <option value="">بدون مجموعة</option>
                {groups.map((group) => (
                  <option key={group.id} value={group.id}>
                    {group.name}
                  </option>
                ))}
              </select>
            </div>

            <p className="flex items-start gap-2.5 rounded-[14px] border-[1.5px] px-4 py-3 text-sm font-semibold leading-7 border-[light-dark(#c3d4f5,#35507f)] bg-[light-dark(#f5f9ff,#101b31)] text-[light-dark(#0d43b8,#9dc2ff)] text-xs">
              الأعمدة المعروفة: الاسم، رقم ولي الأمر، رقم الطالب، كود الطالب، المجموعة. الكود يُولَّد
              تلقائيًا إن كان فارغًا.
            </p>

            {modalError ? <ModalError message={modalError} /> : null}

            <div className="flex gap-2">
              <button
                type="button"
                className="nz-btn nz-sm flex-1 py-2.5"
                onClick={() => void confirmImport()}
                disabled={busy}
              >
                {busy ? (
                  <>
                    <DemoIcon name="loader" size={16} className="animate-spin" aria-hidden="true" />
                    بيستورد...
                  </>
                ) : (
                  "تأكيد الاستيراد"
                )}
              </button>
              <button type="button" className="nz-ghost-btn px-5" onClick={closeModals} disabled={busy}>
                إلغاء
              </button>
            </div>
          </div>
        </Modal>
      ) : null}

      {importResult ? (
        <Modal title="نتيجة الاستيراد" onClose={closeModals}>
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-3">
              <div className="rounded-[12px] border border-success-100 bg-success-50 p-3 text-center">
                <p className="text-2xl font-bold text-success-700">{toArabicDigits(importResult.imported)}</p>
                <p className="text-xs font-semibold text-success-700">تم استيرادهم</p>
              </div>
              <div className="rounded-[12px] border border-danger-100 bg-danger-50 p-3 text-center">
                <p className="text-2xl font-bold text-danger-700">{toArabicDigits(importResult.failed)}</p>
                <p className="text-xs font-semibold text-danger-700">مش راضيين يتستوردوا</p>
              </div>
            </div>

            {importResult.errors.length > 0 ? (
              <div className="nz-tbl-wrap max-h-56 overflow-auto rounded-[12px]">
                <table className="w-full border-collapse text-sm tabular-nums">
                  <thead>
                    <tr>
                      <th scope="col">الصف</th>
                      <th scope="col">السبب</th>
                    </tr>
                  </thead>
                  <tbody>
                    {importResult.errors.map((item) => (
                      <tr key={`${item.row}-${item.error}`}>
                        <td>{toArabicDigits(item.row)}</td>
                        <td>{item.error}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : null}

            <button type="button" className="nz-btn nz-sm w-full py-2.5" onClick={closeModals}>
              تم
            </button>
          </div>
        </Modal>
      ) : null}
    </div>
  );
}

function ModalError({ message }: { message: string }) {
  return (
    <p
      role="alert"
      className="flex items-start gap-2.5 rounded-[14px] border-[1.5px] px-4 py-3 text-sm font-semibold leading-7 border-[light-dark(#f3c2cd,#6d2438)] bg-[light-dark(#fdeef1,#3a1622)] text-[light-dark(#b02a45,#ff9db2)]"
    >
      <DemoIcon name="alert" size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
      <span>{message}</span>
    </p>
  );
           }
