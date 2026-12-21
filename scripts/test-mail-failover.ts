/**
 * اختبار حقيقي للتبديل بين حسابين جيميل — من غير ما نبعته لحد.
 *
 * بيقوم سيرفر SMTP محلي بيقلّد رد جوجل بالحرف:
 *   "550 5.4.5 Daily user sending limit exceeded. For more information on Gmail
 *    sending limits, go to Gmail sending limits."
 * وبعدين بيمرّر الإرسال على src/lib/mailer.ts الحقيقي، والعدّاد على Supabase
 * الحقيقي (جدول mail_quota) — مفيش أي حاجة متزيّفة غير سيرفر SMTP.
 *
 * التشغيل:
 *   NEXT_PUBLIC_SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... npx tsx scripts/test-mail-failover.ts
 * ولو المتغيرين مش موجودين، السكربت بيشتغل بس على السيناريوهات اللي مش محتاجة عدّاد
 * (fail-open) وبينبّه إن العدّاد ماتختبرش.
 */
import net from "node:net";
import { sendMail } from "../src/lib/mailer";
import {
  isMailQuotaExhausted,
  MAIL_QUOTA_MESSAGE,
  pacificDayKey,
} from "../src/lib/mail-quota";

const GMAIL_QUOTA_TEXT =
  "550 5.4.5 Daily user sending limit exceeded. For more information on Gmail sending limits, go to Gmail sending limits.";

interface FakeServer {
  port: number;
  counts: Map<string, number>;
  /** كل مستخدم مسموح له بعدد رسايل؛ بعده السيرفر يردّ بنص جوجل. */
  allowPerUser: number;
  /** مستخدمين بيرفضوا المصادقة (535) عشان نتأكد إن الأخطاء التانية مش بتتشوّه. */
  authFailures: Set<string>;
  deliveries: Array<{ user: string; to: string; subject: string }>;
  close: () => Promise<void>;
}

function startFakeSmtp(allowPerUser: number, authFailures: string[] = []): Promise<FakeServer> {
  const counts = new Map<string, number>();
  const authFailSet = new Set(authFailures);
  const deliveries: Array<{ user: string; to: string; subject: string }> = [];
  const sockets = new Set<net.Socket>();

  const server = net.createServer((socket) => {
    sockets.add(socket);
    let buffer = "";
    let user = "";
    let inData = false;
    let dataLines: string[] = [];
    let authStep = "";

    const write = (line: string) => socket.write(`${line}\r\n`);
    write("220 test.local ESMTP ready");

    const handleData = () => {
      const body = dataLines.join("\n");
      dataLines = [];
      inData = false;
      const to = (/^To: (.*)$/im.exec(body)?.[1] ?? "").trim();
      const subject = (/^Subject: (.*)$/im.exec(body)?.[1] ?? "").trim();
      const used = counts.get(user) ?? 0;
      if (used >= allowPerUser) {
        write(GMAIL_QUOTA_TEXT);
        return;
      }
      counts.set(user, used + 1);
      deliveries.push({ user, to, subject });
      write("250 2.0.0 OK 1711111111 q1-20020a05620a2c4500b006a1d1e2e1e3sm1234567abc.1 - gsmtp");
    };

    socket.on("data", (chunk) => {
      buffer += chunk.toString("utf8");
      let index = buffer.indexOf("\r\n");
      while (index >= 0) {
        const line = buffer.slice(0, index);
        buffer = buffer.slice(index + 2);
        index = buffer.indexOf("\r\n");

        if (inData) {
          if (line === ".") {
            handleData();
          } else {
            dataLines.push(line.startsWith("..") ? line.slice(1) : line);
          }
          continue;
        }

        const upper = line.toUpperCase();
        if (authStep === "user") {
          user = Buffer.from(line, "base64").toString("utf8");
          authStep = "pass";
          write("334 UGFzc3dvcmQ6");
          continue;
        }
        if (authStep === "pass") {
          authStep = "";
          write(authFailSet.has(user) ? "535 5.5.1 Application-specific password required" : "235 2.7.0 Accepted");
          continue;
        }

        if (upper.startsWith("EHLO") || upper.startsWith("HELO")) {
          socket.write("250-test.local\r\n");
          socket.write("250-AUTH PLAIN LOGIN\r\n");
          socket.write("250-8BITMIME\r\n");
          socket.write("250 SIZE 35882577\r\n");
        } else if (upper.startsWith("AUTH PLAIN")) {
          const payload = line.split(/\s+/)[2] ?? "";
          const decoded = Buffer.from(payload, "base64").toString("utf8").split("\u0000");
          user = decoded[1] ?? "";
          write(authFailSet.has(user) ? "535 5.5.1 Application-specific password required" : "235 2.7.0 Accepted");
        } else if (upper.startsWith("AUTH LOGIN")) {
          write("334 VXNlcm5hbWU6");
          authStep = "user";
        } else if (upper.startsWith("MAIL FROM")) {
          write("250 2.1.0 OK");
        } else if (upper.startsWith("RCPT TO")) {
          write("250 2.1.5 OK");
        } else if (upper.startsWith("DATA")) {
          inData = true;
          write("354 End data with <CR><LF>.<CR><LF>");
        } else if (upper.startsWith("QUIT")) {
          write("221 2.0.0 Bye");
          socket.end();
        } else if (upper.startsWith("RSET") || upper.startsWith("NOOP")) {
          write("250 2.0.0 OK");
        } else {
          write("250 2.0.0 OK");
        }
      }
    });

    socket.on("error", () => socket.destroy());
  });

  return new Promise((resolve) => {
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      const port = typeof address === "object" && address ? address.port : 0;
      resolve({
        port,
        counts,
        allowPerUser,
        authFailures: authFailSet,
        deliveries,
        close: () =>
          new Promise<void>((done) => {
            for (const socket of sockets) socket.destroy();
            server.close(() => done());
          }),
      });
    });
  });
}

const results: Array<{ name: string; ok: boolean; detail: string }> = [];

function check(name: string, ok: boolean, detail: string) {
  results.push({ name, ok, detail });
  console.log(`${ok ? "PASS" : "FAIL"}  ${name} — ${detail}`);
}

function setBaseEnv(port: number) {
  process.env.SMTP_HOST = "127.0.0.1";
  process.env.SMTP_PORT = String(port);
  process.env.MAIL_FROM = "";
  delete process.env.RESEND_API_KEY;
  delete process.env.BREVO_API_KEY;
}

const mail = (to: string, n: number) => ({
  to,
  subject: `اختبار ${n}`,
  text: `رسالة اختبار رقم ${n}`,
  html: `<p>رسالة اختبار رقم ${n}</p>`,
});

async function scenarioCounterSwitch() {
  // العدّاد عنده ١٠، والسيرفر بيرفض بعد ٢ — يعني الرفض الحقيقي هو اللي بيحوّل،
  // وده اللي بيغطي حالة «جوجل عدّت أكتر من عدّادنا».
  const smtp = await startFakeSmtp(2);
  setBaseEnv(smtp.port);
  process.env.SMTP_USER = "test-a1@local";
  process.env.SMTP_PASS = "x";
  process.env.SMTP_USER_2 = "test-b1@local";
  process.env.SMTP_PASS_2 = "x";
  process.env.MAIL_DAILY_LIMIT = "10";

  const sent: string[] = [];
  let quotaError: unknown = null;
  for (let i = 1; i <= 6; i += 1) {
    try {
      await sendMail(mail("someone@example.com", i));
      sent.push(String(i));
    } catch (err) {
      quotaError = err;
      break;
    }
  }

  const fromA = smtp.deliveries.filter((d) => d.user === "test-a1@local").length;
  const fromB = smtp.deliveries.filter((d) => d.user === "test-b1@local").length;

  check(
    "الرفض ٥٥٠ ٥.٤.٥ بيتصاد والتبديل بيحصل",
    fromA === 2 && fromB === 2,
    `اتبعث من الأول ${fromA} ومن التاني ${fromB} (المتوقع ٢ و٢)`
  );
  check(
    "لما الاتنين يوصلوا حدهم بترمي MailQuotaExhaustedError",
    isMailQuotaExhausted(quotaError),
    quotaError ? String((quotaError as Error).message) : "مفيش خطأ — الرسالة السادسة عدّت!"
  );
  check(
    "رسالة الحد هي المطلوبة بالحرف",
    (quotaError as Error | null)?.message === MAIL_QUOTA_MESSAGE,
    JSON.stringify((quotaError as Error | null)?.message)
  );

  await smtp.close();
  return ["test-a1@local", "test-b1@local"];
}

async function scenarioCounterLimit() {
  // العدّاد هو اللي بيقفل عند ٣ (والسيرفر سامح بـ ١٠) — يعني بنمنع الرفض قبل ما يحصل.
  const smtp = await startFakeSmtp(10);
  setBaseEnv(smtp.port);
  process.env.SMTP_USER = "test-a2@local";
  process.env.SMTP_PASS = "x";
  process.env.SMTP_USER_2 = "test-b2@local";
  process.env.SMTP_PASS_2 = "x";
  process.env.MAIL_DAILY_LIMIT = "3";

  let quotaError: unknown = null;
  let ok = 0;
  for (let i = 1; i <= 7; i += 1) {
    try {
      await sendMail(mail("someone@example.com", i));
      ok += 1;
    } catch (err) {
      quotaError = err;
      break;
    }
  }
  const fromA = smtp.deliveries.filter((d) => d.user === "test-a2@local").length;
  const fromB = smtp.deliveries.filter((d) => d.user === "test-b2@local").length;

  check(
    "العدّاد بيقفل عند الحد وبيحوّل على التاني",
    ok === 6 && fromA === 3 && fromB === 3,
    `اتبعت ${ok} رسالة (${fromA} من الأول، ${fromB} من التاني) — المتوقع ٦ و٣ و٣`
  );
  check(
    "بعد ما الاتنين يقفلوا: رسالة «جرّب بكرة»",
    isMailQuotaExhausted(quotaError),
    quotaError ? String((quotaError as Error).message) : "مفيش خطأ"
  );

  await smtp.close();
  return ["test-a2@local", "test-b2@local"];
}

async function scenarioSingleAccount() {
  const smtp = await startFakeSmtp(10);
  setBaseEnv(smtp.port);
  process.env.SMTP_USER = "test-solo@local";
  process.env.SMTP_PASS = "x";
  delete process.env.SMTP_USER_2;
  delete process.env.SMTP_PASS_2;
  process.env.MAIL_DAILY_LIMIT = "2";

  let quotaError: unknown = null;
  let ok = 0;
  for (let i = 1; i <= 4; i += 1) {
    try {
      await sendMail(mail("someone@example.com", i));
      ok += 1;
    } catch (err) {
      quotaError = err;
      break;
    }
  }

  check(
    "حساب واحد بس: بيشتغل عادي لحد حده",
    ok === 2 && smtp.deliveries.length === 2,
    `اتبعت ${ok} رسالة على حساب واحد`
  );
  check(
    "حساب واحد خلص: نفس رسالة «جرّب بكرة»",
    isMailQuotaExhausted(quotaError),
    quotaError ? String((quotaError as Error).message) : "مفيش خطأ"
  );

  await smtp.close();
  return ["test-solo@local"];
}

async function scenarioCounterDown() {
  const smtp = await startFakeSmtp(10);
  setBaseEnv(smtp.port);
  process.env.SMTP_USER = "test-nodb@local";
  process.env.SMTP_PASS = "x";
  delete process.env.SMTP_USER_2;
  delete process.env.SMTP_PASS_2;
  process.env.MAIL_DAILY_LIMIT = "1";

  const savedUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const savedKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  process.env.NEXT_PUBLIC_SUPABASE_URL = "http://127.0.0.1:9";
  process.env.SUPABASE_SERVICE_ROLE_KEY = "broken";

  let error: unknown = null;
  let ok = 0;
  try {
    await sendMail(mail("someone@example.com", 1));
    ok += 1;
    await sendMail(mail("someone@example.com", 2));
    ok += 1;
  } catch (err) {
    error = err;
  }

  if (savedUrl !== undefined) process.env.NEXT_PUBLIC_SUPABASE_URL = savedUrl;
  if (savedKey !== undefined) process.env.SUPABASE_SERVICE_ROLE_KEY = savedKey;

  check(
    "العدّاد واقع: الإرسال بيكمل (fail-open)",
    ok === 2 && !error,
    error ? `اتقفل بالخطأ: ${String((error as Error).message)}` : `اتبعت ${ok} رسالة والعدّاد مش شغال`
  );

  await smtp.close();
  return ["test-nodb@local"];
}

async function scenarioOtherSmtpError() {
  const smtp = await startFakeSmtp(10, ["test-badauth@local"]);
  setBaseEnv(smtp.port);
  process.env.SMTP_USER = "test-badauth@local";
  process.env.SMTP_PASS = "wrong";
  delete process.env.SMTP_USER_2;
  delete process.env.SMTP_PASS_2;
  process.env.MAIL_DAILY_LIMIT = "5";

  let error: unknown = null;
  try {
    await sendMail(mail("someone@example.com", 1));
  } catch (err) {
    error = err;
  }

  check(
    "خطأ مش حد يومي (مصادقة) بيطلع زي ما هو، مش «جرّب بكرة»",
    Boolean(error) && !isMailQuotaExhausted(error),
    error ? String((error as Error).message).slice(0, 120) : "مفيش خطأ"
  );

  await smtp.close();
  return ["test-badauth@local"];
}

async function cleanup(accounts: string[]) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return;
  const filter = accounts.map((account) => `"${account}"`).join(",");
  const response = await fetch(
    `${url.replace(/\/+$/, "")}/rest/v1/mail_quota?account=in.(${filter})`,
    {
      method: "DELETE",
      headers: { apikey: key, Authorization: `Bearer ${key}`, Prefer: "return=minimal" },
    }
  );
  console.log(`تنضيف صفوف الاختبار: ${response.status}`);
}


async function seedCounter(account: string, sent: number) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return false;
  const response = await fetch(`${url.replace(/\/+$/, "")}/rest/v1/mail_quota`, {
    method: "POST",
    headers: {
      apikey: key,
      Authorization: `Bearer ${key}`,
      "Content-Type": "application/json",
      Prefer: "resolution=merge-duplicates,return=minimal",
    },
    body: JSON.stringify([{ day: pacificDayKey(), account, sent }]),
  });
  return response.ok;
}

async function scenarioAtFiveHundred() {
  // الحد الافتراضي الحقيقي (٥٠٠) من غير أي تجاوز: بنبدأ العدّاد من ٤٩٩
  // وبنشوف الرسالة رقم ٥٠٠ بتعدّي ورقم ٥٠١ بتترفض — من غير ٥٠١ دورة شبكة.
  const account = "test-500@local";
  const seeded = await seedCounter(account, 499);
  if (!seeded) {
    check("العدّاد بيرفض عند ٥٠٠ بالظبط", false, "معرفناش نزرع العدّاد على ٤٩٩");
    return [account];
  }

  const smtp = await startFakeSmtp(100000);
  setBaseEnv(smtp.port);
  process.env.SMTP_USER = account;
  process.env.SMTP_PASS = "x";
  delete process.env.SMTP_USER_2;
  delete process.env.SMTP_PASS_2;
  delete process.env.MAIL_DAILY_LIMIT;
  delete process.env.MAIL_DAILY_LIMIT_2;

  let firstOk = false;
  let quotaError: unknown = null;
  try {
    await sendMail(mail("someone@example.com", 500));
    firstOk = true;
  } catch (err) {
    quotaError = err;
  }
  try {
    await sendMail(mail("someone@example.com", 501));
  } catch (err) {
    quotaError = quotaError ?? err;
  }

  check(
    "العدّاد بيرفض عند ٥٠٠ بالظبط (الافتراضي)",
    firstOk && isMailQuotaExhausted(quotaError) && smtp.deliveries.length === 1,
    `الرسالة ٥٠٠ عدّت: ${firstOk}، السيرفر استلم ${smtp.deliveries.length}، والـ٥٠١ طلعت: ${
      quotaError ? (quotaError as Error).message : "مفيش خطأ — عدّت!"
    }`
  );

  await smtp.close();
  return [account];
}

async function cleanupLike(pattern: string) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return;
  await fetch(`${url.replace(/\/+$/, "")}/rest/v1/mail_quota?account=like.${pattern}`, {
    method: "DELETE",
    headers: { apikey: key, Authorization: `Bearer ${key}`, Prefer: "return=minimal" },
  });
}

async function main() {
  console.log(`يوم العدّاد الحالي (المحيط الهادي): ${pacificDayKey()}`);
  const hasDb = Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY);

  const touched: string[] = [];
  if (hasDb) await cleanupLike("test-%");
  if (hasDb) {
    touched.push(...(await scenarioCounterSwitch()));
    touched.push(...(await scenarioCounterLimit()));
    touched.push(...(await scenarioAtFiveHundred()));
  } else {
    console.log("تخطّي سيناريوهات العدّاد: NEXT_PUBLIC_SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY مش موجودين.");
  }
  touched.push(...(await scenarioSingleAccount()));
  touched.push(...(await scenarioCounterDown()));
  touched.push(...(await scenarioOtherSmtpError()));

  await cleanup(touched);

  const failed = results.filter((result) => !result.ok);
  console.log(`\n${results.length - failed.length}/${results.length} اختبار عدّى.`);
  if (failed.length) process.exitCode = 1;
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
