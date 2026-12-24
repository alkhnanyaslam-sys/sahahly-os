"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Link2 } from "lucide-react";

/** الانضمام لمدرس: الصق رابط الدعوة أو كوده، ونروح لصفحة الانضمام الحقيقية. */
export default function JoinTeacherForm() {
  const router = useRouter();
  const [value, setValue] = useState("");
  const [error, setError] = useState("");
  function submit() {
    const raw = value.trim();
    const match = raw.match(/\/join\/([A-Za-z0-9_-]+)/);
    const token = match?.[1] ?? (/^[A-Za-z0-9_-]{6,}$/.test(raw) ? raw : "");
    if (!token) { setError("الصق رابط الدعوة اللي مدرسك بعته، أو كود الدعوة نفسه."); return; }
    router.push(`/join/${token}`);
  }
  return (
    <div>
      <label htmlFor="join-token" className="label">رابط أو كود دعوة المدرس</label>
      <input id="join-token" dir="ltr" value={value} onChange={(e) => setValue(e.target.value)}
        onKeyDown={(e) => { if (e.key === "Enter") submit(); }}
        placeholder="https://…/join/…" className="input text-left" autoComplete="off" />
      {error ? <p role="alert" className="field-error">{error}</p> : null}
      <button type="button" onClick={submit} className="btn-primary mt-4 w-full px-5">
        <Link2 size={17} aria-hidden="true" /> افتح دعوة المدرس
      </button>
    </div>
  );
}
