import assert from "node:assert/strict";
import {
  platformNotificationTitle,
  teacherAnnouncementMessage,
  teacherNotificationTitle,
} from "../src/lib/notification-copy";

assert.equal(
  teacherNotificationTitle({
    teacherName: "أحمد أبو صيام",
    subject: "الرياضيات",
    groupName: "السبت والثلاثاء",
    kind: "announcement",
    headline: "مراجعة نهائية",
  }),
  "📣 أحمد أبو صيام — الرياضيات | السبت والثلاثاء: إعلان — مراجعة نهائية"
);
assert.match(
  teacherNotificationTitle({ teacherName: "سارة", subject: "الكيمياء", groupName: "مجموعة أ", kind: "video" }),
  /^▶️ سارة — الكيمياء \| مجموعة أ: محاضرة فيديو جديدة$/
);
assert.equal(platformNotificationTitle("صيانة مجدولة"), "📣 إدارة نظملي: صيانة مجدولة");
assert.match(
  teacherAnnouncementMessage({
    teacherName: "أحمد أبو صيام",
    subject: "الرياضيات",
    groupName: "السبت والثلاثاء",
    title: "مراجعة نهائية",
    body: "الحصة بكرة الساعة ٦.",
  }),
  /^📣 أحمد أبو صيام — الرياضيات \| السبت والثلاثاء: إعلان — مراجعة نهائية\n\nالحصة بكرة الساعة ٦\.\n\n— نظملي$/
);
console.log("notification-copy: 4/4");
