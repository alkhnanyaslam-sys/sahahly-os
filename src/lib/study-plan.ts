/**
 * خطة مذاكرة لما قبل الامتحان.
 *
 * الخطة بتتبني من مادة الطالب نفسه: أجزاء الملف اللي اختاره بتتوزع على الأيام من
 * النهارده لحد يوم الامتحان، وآخر يومين مراجعة وأسئلة، ويوم الامتحان مراجعة خفيفة.
 * مفيش توليد ولا اختراع محتوى: الأجزاء هي أجزاء مادته.
 */
export interface StudyDay {
  date: string;
  label: string;
  task: string;
  kind: "study" | "practice" | "review" | "exam";
}

const DAY_NAMES = ["الأحد", "الاتنين", "التلات", "الأربع", "الخميس", "الجمعة", "السبت"];
const MAX_DAYS = 45;

function isoDate(date: Date): string {
  return date.toISOString().slice(0, 10);
}

export function buildStudyPlan(input: {
  today?: Date;
  examOn: string;
  subject: string;
  sections: string[];
}): StudyDay[] {
  const today = input.today ?? new Date();
  const start = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate()));
  const exam = new Date(`${input.examOn}T00:00:00Z`);
  if (Number.isNaN(exam.getTime())) return [];

  const totalDays = Math.min(
    MAX_DAYS,
    Math.max(1, Math.floor((exam.getTime() - start.getTime()) / 86_400_000))
  );

  const sections = input.sections.length > 0 ? input.sections : [`مذكرة ${input.subject}`];
  const days: StudyDay[] = [];

  for (let index = 0; index < totalDays; index += 1) {
    const date = new Date(start.getTime() + index * 86_400_000);
    const isExamDay = isoDate(date) === input.examOn;
    const daysLeft = totalDays - index;

    let kind: StudyDay["kind"] = "study";
    let task = `راجع «${sections[index % sections.length]}» وحلّ عليه 5 أسئلة.`;
    if (daysLeft <= 2 && !isExamDay) {
      kind = "practice";
      task = `جولة أسئلة على ${input.subject}، وراجع الأخطاء اللي طلعت لك.`;
    }
    if (isExamDay) {
      kind = "exam";
      task = `يوم الامتحان: راجع ملخصاتك وأخطاءك السابقة بس، من غير مادة جديدة.`;
    } else if (daysLeft === 3) {
      kind = "review";
      task = `مراجعة سريعة لكل أجزاء ${input.subject} اللي خلصتها.`;
    }

    days.push({
      date: isoDate(date),
      label: `${DAY_NAMES[date.getUTCDay()]} ${date.getUTCDate()}/${date.getUTCMonth() + 1}`,
      task,
      kind,
    });
  }

  return days;
}
