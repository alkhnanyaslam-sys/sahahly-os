// Complete Arabic narration MP3 bytes (student + teacher key features),
// regenerated with closing sentences so no scene ends abruptly, plus a
// 0.8s silent tail; embedded as base64 text in part files because the
// GitHub connector push path only carries UTF-8 contents.
import { STUDENT_1 } from "./explainer-audio-student-1";
import { STUDENT_2 } from "./explainer-audio-student-2";
import { STUDENT_3 } from "./explainer-audio-student-3";
import { STUDENT_4 } from "./explainer-audio-student-4";
import { STUDENT_5 } from "./explainer-audio-student-5";
import { STUDENT_6 } from "./explainer-audio-student-6";
import { STUDENT_7 } from "./explainer-audio-student-7";
import { STUDENT_8 } from "./explainer-audio-student-8";
import { TEACHER_1 } from "./explainer-audio-teacher-1";
import { TEACHER_2 } from "./explainer-audio-teacher-2";
import { TEACHER_3 } from "./explainer-audio-teacher-3";
import { TEACHER_4 } from "./explainer-audio-teacher-4";
import { TEACHER_5 } from "./explainer-audio-teacher-5";
import { TEACHER_6 } from "./explainer-audio-teacher-6";
import { TEACHER_7 } from "./explainer-audio-teacher-7";

export const STUDENT_AUDIO_B64 = [...STUDENT_1, ...STUDENT_2, ...STUDENT_3, ...STUDENT_4, ...STUDENT_5, ...STUDENT_6, ...STUDENT_7, ...STUDENT_8].join("");
export const TEACHER_AUDIO_B64 = [...TEACHER_1, ...TEACHER_2, ...TEACHER_3, ...TEACHER_4, ...TEACHER_5, ...TEACHER_6, ...TEACHER_7].join("");
export const EXPLAINER_AUDIO_STUDENT_B64 = STUDENT_AUDIO_B64;
export const EXPLAINER_AUDIO_TEACHER_B64 = TEACHER_AUDIO_B64;
