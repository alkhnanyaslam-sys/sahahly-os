import TeacherSignupForm from "./signup-form";

export default async function SignupPage({
  searchParams,
}: {
  searchParams: Promise<{ complete?: string }>;
}) {
  const params = await searchParams;
  return <TeacherSignupForm complete={params.complete === "1"} />;
}
