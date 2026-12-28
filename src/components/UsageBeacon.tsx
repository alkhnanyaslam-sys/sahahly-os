"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";

/**
 * عدّاد استخدام مجمّع يحترم الخصوصية: يبعت اسم قسم من قائمة مغلقة
 * مرة واحدة لكل قسم في اليوم (sessionStorage على الجهاز فقط)،
 * بلا كوكيز وبلا أي معرّف. الخادم يزيد عدّاد يوم×حدث×دور فقط.
 */

const SECTION_EVENTS: [string, string][] = [
  ["/student/bank", "student_bank"],
  ["/student/quiz", "student_quiz"],
  ["/student/results", "student_results"],
  ["/student/homework", "student_homework"],
  ["/student/lessons", "student_lessons"],
  ["/student/notifications", "student_notifications"],
  ["/student", "student_home"],
  ["/dashboard/students", "teacher_students"],
  ["/dashboard/grading", "teacher_grading"],
  ["/dashboard/assessments", "teacher_assessments"],
  ["/dashboard/notifications", "teacher_notifications"],
  ["/dashboard", "teacher_home"],
  ["/owner/analytics", "owner_analytics"],
  ["/owner", "owner_home"],
];

export default function UsageBeacon() {
  const pathname = usePathname();

  useEffect(() => {
    if (!pathname) return;
    const match = SECTION_EVENTS.find(
      ([prefix]) => pathname === prefix || pathname.startsWith(`${prefix}/`)
    );
    if (!match) return;
    const event = match[1];
    const day = new Intl.DateTimeFormat("en-CA", {
      timeZone: "Africa/Cairo",
    }).format(new Date());
    const key = `nazemly-usage:${day}:${event}`;
    try {
      if (window.sessionStorage.getItem(key)) return;
      window.sessionStorage.setItem(key, "1");
    } catch {
      /* التخزين اختياري */
    }
    const body = JSON.stringify({ event });
    if (navigator.sendBeacon) {
      navigator.sendBeacon(
        "/api/usage",
        new Blob([body], { type: "application/json" })
      );
    } else {
      void fetch("/api/usage", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body,
        keepalive: true,
      }).catch(() => null);
    }
  }, [pathname]);

  return null;
}
