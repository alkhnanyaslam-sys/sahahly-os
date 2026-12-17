/**
 * خطة المعسكر: تُحسب من بيانات الطالب نفسها في كل فتح للصفحة.
 * لا تُخزَّن، لأن أي خطة محفوظة تصبح كذبًا أول ما يذاكر الطالب.
 */

export interface CampTopic {
  subject: string;
  topic: string;
  wrongs: number;
  rights: number;
  dueNow: number;
}

export interface CampExam {
  subject: string;
  examOn: string;
}

export interface CampDay {
  dayNumber: number;
  date: string;
  topics: string[];
  note?: string;
}

export interface CampPlan {
  subject: string;
  examOn: string;
  daysLeft: number;
  state: "plan" | "exam-today" | "exam-passed" | "thin-data";
  days: CampDay[];
  topicsRanked: CampTopic[];
}

const MAX_TOPICS_PER_DAY = 2;
const MAX_DAYS_SHOWN = 14;

function dayKey(date: Date): string {
  return date.toISOString().slice(0, 10);
}

export function rankTopics(topics: CampTopic[]): CampTopic[] {
  return [...topics].sort((a, b) => {
    if (b.dueNow !== a.dueNow) return b.dueNow - a.dueNow;
    if (b.wrongs !== a.wrongs) return b.wrongs - a.wrongs;
    return a.rights - b.rights;
  });
}

export function buildCampPlan(input: {
  exam: CampExam;
  topics: CampTopic[];
  today: Date;
  hasFinishedQuiz: boolean;
}): CampPlan {
  const { exam, today } = input;
  const examDate = new Date(`${exam.examOn}T00:00:00`);
  const start = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  const daysLeft = Math.round((examDate.getTime() - start.getTime()) / 86_400_000);
  const ranked = rankTopics(input.topics.filter((t) => t.subject === exam.subject));

  const base: CampPlan = {
    subject: exam.subject,
    examOn: exam.examOn,
    daysLeft,
    state: "plan",
    days: [],
    topicsRanked: ranked,
  };

  if (daysLeft < 0) return { ...base, state: "exam-passed" };
  if (daysLeft === 0) return { ...base, state: "exam-today" };

  // بيانات قليلة: لا نؤلّف خطة من الهوا.
  if (ranked.length < 2 && !input.hasFinishedQuiz) {
    return { ...base, state: "thin-data" };
  }

  const totalDays = Math.min(daysLeft, MAX_DAYS_SHOWN);
  const days: CampDay[] = [];
  const queue = ranked.map((t) => t.topic);

  for (let i = 0; i < totalDays; i += 1) {
    const date = new Date(start.getTime() + i * 86_400_000);
    const dayTopics: string[] = [];

    while (dayTopics.length < MAX_TOPICS_PER_DAY && queue.length > 0) {
      const next = queue.shift();
      if (next && !dayTopics.includes(next)) dayTopics.push(next);
    }

    const isLastDay = i === totalDays - 1;
    days.push({
      dayNumber: i + 1,
      date: dayKey(date),
      topics: dayTopics,
      note: dayTopics.length === 0
        ? "مراجعة عامة، أو كويز جديد على درس لسه مامتحنتهوش"
        : isLastDay && daysLeft > MAX_DAYS_SHOWN
          ? "وبعدها مراجعة سريعة لحد الامتحان"
          : undefined,
    });
  }

  return { ...base, days };
}
