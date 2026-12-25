import { redirect } from "next/navigation";

/**
 * «النهاردة» هي رئيسية الطالب في الديمو المعتمد، ومسارها
 * /student/today — الجذر بيحوّل لها بدل جسم قديم مكرر.
 */
export default function StudentHomePage() {
  redirect("/student/today");
}
