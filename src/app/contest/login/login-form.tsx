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
      className="space-y-4 rounded-3xl border border-slate-200 bg-white p-6 shadow-sm"
      onSubmit={(event) => {
        event.preventDefault();
        if (!busy) void submit();
      }}
    >
      <label className="block">
        <span className="mb-1 block text-sm font-bold">البريد الإلكتروني</span>
        <input
          type="email"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          className="w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm outline-none focus:border-sky-500"
          autoComplete="email"
          dir="ltr"
          required
        />
      </label>
      <label className="block">
        <span className="mb-1 block text-sm font-bold">كلمة السر</span>
        <input
          type="password"
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          className="w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm outline-none focus:border-sky-500"
          autoComplete="current-password"
          dir="ltr"
          required
        />
      </label>
      {error ? (
        <p role="alert" className="rounded-xl bg-rose-50 px-4 py-3 text-sm font-semibold text-rose-800">
          {error}
        </p>
      ) : null}
      <button
        type="submit"
        disabled={busy || !email || !password}
        className="w-full rounded-xl bg-sky-600 px-5 py-3 text-sm font-extrabold text-white transition hover:bg-sky-700 disabled:bg-slate-300"
      >
        {busy ? "بندخل…" : "دخول"}
      </button>
    </form>
  );
}
