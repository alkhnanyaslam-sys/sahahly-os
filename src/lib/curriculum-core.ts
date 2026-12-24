/**
 * نواة المناهج متعددة الصفوف والأنظمة — منطق نقي قابل للاختبار.
 * القاعدة: كل طالب يرى منهجه المنشور فقط (عام دراسي/نظام/صف/مسار/ترم)،
 * والمميزات نفسها متاحة لأولى وتانية وتالتة؛ الفرق في المحتوى المصنف
 * والمنشور، لا في قفل المميزات حسب الصف. غير المؤكد رسميًا يبقى draft.
 */
export type CurriculumStatus = "draft" | "published" | "archived";
export type LinkStatus = "suggested" | "confirmed" | "rejected";
export interface CurriculumRef { systemId:string; gradeId:string; trackId:string|null; academicYear:string; term:string|null; status:CurriculumStatus }
export interface StudentRef { systemId:string|null; gradeId:string|null; trackId:string|null; academicYear:string|null; term:string|null }
export const SECONDARY_FEATURES = ["bank","quiz","ministry-practice","exam-round","chat","study-plan","review","lessons","library","billing"] as const;
export function featuresForGrade(gradeName:string): readonly string[] {
  return /الثانوي|ثانوي/.test(gradeName) ? SECONDARY_FEATURES : SECONDARY_FEATURES;
}
export function curriculumVisibleToStudent(c:CurriculumRef,s:StudentRef):boolean{
  if(c.status!=="published") return false;
  if(!s.systemId||!s.gradeId) return false;
  if(c.systemId!==s.systemId||c.gradeId!==s.gradeId) return false;
  if(c.trackId && c.trackId!==s.trackId) return false;
  if(s.academicYear && c.academicYear!==s.academicYear) return false;
  if(c.term && s.term && c.term!==s.term && c.term!=="full_year") return false;
  return true;
}
export function questionVisibleViaCurriculum(link:LinkStatus,c:CurriculumRef,s:StudentRef):boolean{
  return link==="confirmed" && curriculumVisibleToStudent(c,s);
}
/** بوابة الزائر (الديمو المعتمد): الرئيسية لاندنج للزائر بلا تحويل
 * تسجيل وبلا شرط explore، ومسجل الدخول بيروح للوحته من page.tsx. */
export function visitorGate(_pathname:string,_hasSession:boolean,_explore=false):string|null{
  void _pathname; void _hasSession; void _explore;
  return null;
}
export const PUBLIC_INFO_PATHS=["/faq","/terms","/privacy","/pricing","/library","/login","/signup","/student/login","/student/signup"] as const;
export function isPublicInfoPath(p:string):boolean{return PUBLIC_INFO_PATHS.some(x=>p===x||p.startsWith(x+"/"));}
/** تصنيف دليل ربط سؤال قديم بمنهج: لا تصنيف بلا دليل. */
export function classifyEvidence(exactAlias:boolean,subjectMatches:boolean,partialTopic:boolean):"A"|"B"|"C"{
  if(exactAlias&&subjectMatches)return "A";
  if(subjectMatches&&partialTopic)return "B";
  return "C";
}
