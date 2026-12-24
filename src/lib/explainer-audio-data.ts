// Exact Arabic narration MP3 bytes from the approved newer demo
// (artifact nzmly-ltjryby assets), embedded as base64 text in part files
// because the GitHub connector push path only carries UTF-8 contents.
import { STUDENT_1 } from "./explainer-audio-student-1";
import { STUDENT_2 } from "./explainer-audio-student-2";
import { TEACHER_1 } from "./explainer-audio-teacher-1";
import { TEACHER_2 } from "./explainer-audio-teacher-2";

export const STUDENT_AUDIO_B64 = [...STUDENT_1, ...STUDENT_2].join("");
export const TEACHER_AUDIO_B64 = [...TEACHER_1, ...TEACHER_2].join("");
