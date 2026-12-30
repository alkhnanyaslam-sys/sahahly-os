import ForgotPasswordFormPage from "./forgot-password-form";

export default async function ForgotPasswordPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; audience?: string }>;
}) {
  const params = await searchParams;
  return <ForgotPasswordFormPage linkErrorCode={params.error} audience={params.audience} />;
}
