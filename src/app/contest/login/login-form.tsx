"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

export default function ContestLoginForm() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit() {
    setBusy(true);
    setError(null);
    try {
      const supabase = createClient();
      const { error: signInError } = await supabase.auth.signInWithPassword({
        email: email.trim().toLowerCase(),
        password,
      });
      if (signInError) {
        setError(
          /confirm|verified/i.test(signInError.message)
            ? "لازم تأكد بريدك الأول من بوابة الطالب."
            : "البريد أو كلمة السر مش مظبوطين."
        );
        return;
      }
      router.replace("/contest");
      router.refresh();
    } catch {
      setError("الشبكة قطعت. جرّب تاني.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form
      className="card space-y-4 p-6"
      onSubmit={(event) => {
        event.preventDefault();
        if (!busy) void submit();
      }}
    >
      <label className="block">
        <span className="label">البريد الإلكتروني</span>
        <input
          type="email"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          className="input"
          autoComplete="email"
          dir="ltr"
          required
        />
      </label>
      <label className="block">
        <span className="label">كلمة السر</span>
        <input
          type="password"
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          className="input"
          autoComplete="current-password"
          dir="ltr"
          required
        />
      </label>
      {error ? (
        <p role="alert" className="alert-error">
          {error}
        </p>
      ) : null}
      <button
        type="submit"
        disabled={busy || !email || !password}
        className="btn-primary w-full py-3"
      >
        {busy ? "بندخل…" : "دخول"}
      </button>
    </form>
  );
}
