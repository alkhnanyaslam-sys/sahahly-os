/**
 * حالات ردّ دخول Google idempotent: جلسة قائمة (تبادل تلقائي من
 * العميل) لا تُبدَّل تاني، تبادل يدوي ناجح، فشل تبادل مع جلسة
 * صالحة يعدّي، وفشل حقيقي بلا جلسة يرمي رسالة الانتهاء.
 */
import { ensureGoogleSession, type CallbackAuth } from "../../src/lib/google-callback";

let failures = 0;
function check(name: string, ok: boolean) {
  console.log(`${ok ? "PASS" : "FAIL"} ${name}`);
  if (!ok) failures++;
}

function mockAuth(opts: {
  users: (string | null)[];
  exchangeError?: string | null;
  onExchange?: () => void;
}): CallbackAuth & { exchanges: number } {
  let call = 0;
  const auth = {
    exchanges: 0,
    async getUser() {
      const id = opts.users[Math.min(call++, opts.users.length - 1)];
      return { data: { user: id ? { id } : null } };
    },
    async exchangeCodeForSession() {
      auth.exchanges++;
      opts.onExchange?.();
      return {
        error: opts.exchangeError ? { message: opts.exchangeError } : null,
      };
    },
  };
  return auth;
}

async function main() {
  // 1) تبادل تلقائي عمل الجلسة قبلنا: لا تبادل ثانٍ
  const a1 = mockAuth({ users: ["u1"] });
  const r1 = await ensureGoogleSession(a1, "used-code");
  check("existing session, no second exchange", r1.userId === "u1" && a1.exchanges === 0);

  // 2) مفيش جلسة: تبادل يدوي مرة واحدة وينجح
  const a2 = mockAuth({ users: [null, "u2"] });
  const r2 = await ensureGoogleSession(a2, "fresh-code");
  check("manual exchange once", r2.userId === "u2" && a2.exchanges === 1);

  // 3) التبادل فشل (كود مستخدم) لكن الجلسة صالحة: نجاح بلا خطأ
  const a3 = mockAuth({ users: [null, "u3"], exchangeError: "code already used" });
  const r3 = await ensureGoogleSession(a3, "used-code");
  check("exchange error but session valid", r3.userId === "u3");

  // 4) فشل حقيقي بلا جلسة: رسالة الانتهاء
  const a4 = mockAuth({ users: [null, null], exchangeError: "expired" });
  let msg4 = "";
  try {
    await ensureGoogleSession(a4, "bad-code");
  } catch (e) {
    msg4 = e instanceof Error ? e.message : "";
  }
  check("real failure shows expired message", msg4.includes("انتهى أو اتستخدم"));

  // 5) بلا كود وبلا جلسة: رسالة لا جلسة، ولا تبادل
  const a5 = mockAuth({ users: [null] });
  let msg5 = "";
  try {
    await ensureGoogleSession(a5, null);
  } catch (e) {
    msg5 = e instanceof Error ? e.message : "";
  }
  check("no code no session", msg5.includes("مفيش جلسة") && a5.exchanges === 0);

  if (failures) process.exit(1);
}

void main();
