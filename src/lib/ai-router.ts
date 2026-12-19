import { createAdminClient } from "@/lib/supabase/server";

/**
 * راوتر مزوّدي الذكاء الاصطناعي.
 *
 * الفكرة: الطالب مالوش دعوة مين اللي رد. لو جوجل رجّعت 429 أو مهلة أو خطأ أو
 * رد فاضي، بنكمّل على Groq، وبعدها OpenRouter، بدل ما الطالب ياخد خطأ وهو
 * مستني. كل محاولة بتتسجل، والرد اللي بيوصل للطالب هو آخر رد فيه نص فعلي.
 *
 * حاجتين مقصودين:
 * 1) الرد الفاضي مش نجاح. موديلات التفكير (gpt-oss على Groq) بترجّع 200 و
 *    content فاضي لما max_tokens يبقى ضيق، والنص الحقيقي بيبقى في reasoning.
 *    بنعتبره فشل ونكمّل، وعمره ما يتعرض للطالب.
 * 2) جروق بترفض طلبات من غير User-Agent حقيقي (Cloudflare 1010). الطلب من
 *    غير UA بيبان كأنه عطل مزوّد، فبنبعت UA دايمًا.
 */

export type ProviderId = "google" | "groq" | "openrouter";

export interface AttemptRecord {
  provider: string;
  model: string;
  outcome: "ok" | "failed";
  code?: string;
  ms: number;
}

export interface FailoverInput {
  /** اسم الميزة في السجل: summary, quiz, grading… */
  feature: string;
  system?: string;
  prompt: string;
  /** مخطط الرد كـ JSON Schema (اختياري) — بيتبعت للمزوّدين التانيين كتلميح. */
  jsonSchema?: unknown;
  /** التحقق الفعلي من شكل الرد. الرد اللي مايعدّيش التحقق بيتعامل كفشل. */
  validate?: (text: string) => void;
  maxTokens?: number;
  /** سقف زمني كلي للتحويل بين المزوّدين، بالمللي ثانية. */
  totalBudgetMs?: number;
  /** محاولات جوجل اللي فشلت قبل ما نوصل هنا، عشان السجل يبقى كامل. */
  attempts?: AttemptRecord[];
}

export interface FailoverResult {
  text: string;
  provider: ProviderId;
  model: string;
}

const GROQ_URL = "https://api.groq.com/openai/v1/chat/completions";
const OPENROUTER_URL = "https://openrouter.ai/api/v1/chat/completions";

/** جروق بترفض أي طلب من غير User-Agent (Cloudflare 1010). */
const USER_AGENT =
  "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

/**
 * سلسلة جروق. gpt-oss-120b هو الأساسي لأنه أقوى، وبعده qwen، وبعدهم allam
 * (موديل عربي) كخط أخير. موديلات التفكير محتاجة max_tokens واسع، وده بيتظبط
 * في minTokensFor.
 */
const GROQ_CHAIN = ["openai/gpt-oss-120b", "qwen/qwen3.8-27b", "allam-2-7b"];

/**
 * سلسلة OpenRouter: آخر حل فقط، مش مزوّد مساوي للتاني.
 *
 * السبب مقيس: على نفس الطلب العربي، nemotron رد في 12-14 ثانية وflint في 62
 * ثانية. الطالب اللي مستني دقيقة اتأذى حتى لو الإجابة صح، فflint اتشال من
 * المسار. كل المحاولة هنا مسقوفة كمان بميزانية الوقت الكلية في
 * failoverAcrossProviders، فأي موديل بطيء بيتخطى بدل ما يعلّق الشاشة.
 */
const OPENROUTER_CHAIN = [
  "nvidia/nemotron-3.5-super-vl:free",
  "liquid/lfm-3-1.7b:free",
];

function envChain(name: string, fallback: string[]): string[] {
  const raw = (process.env[name] ?? "").trim();
  if (!raw) return fallback;
  const list = raw
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  return list.length > 0 ? list : fallback;
}

function groqChain(): string[] {
  return envChain("GROQ_MODELS", GROQ_CHAIN);
}

function openrouterChain(): string[] {
  return envChain("OPENROUTER_MODELS", OPENROUTER_CHAIN);
}

/** موديلات التفكير بتحرق توكنز في التفكير قبل ما تكتب الرد. */
function minTokensFor(provider: ProviderId, model: string): number {
  if (provider === "groq" && model.startsWith("openai/gpt-oss")) return 4096;
  return 2048;
}

type ErrorCode =
  | "rate"
  | "busy"
  | "timeout"
  | "auth"
  | "unavailable"
  | "empty"
  | "invalid"
  | "error";

function codeForStatus(status: number): ErrorCode {
  if (status === 429) return "rate";
  if (status === 401 || status === 403) return "auth";
  if (status === 404 || status === 400 || status === 422) return "unavailable";
  if (status >= 500) return "busy";
  return "error";
}

/** تحويل مخطط جوجل (Type بأحرف كبيرة) إلى JSON Schema عادي. */
export function geminiSchemaToJsonSchema(schema: unknown): unknown {
  if (!schema || typeof schema !== "object") return undefined;
  const src = schema as Record<string, unknown>;
  const type = typeof src.type === "string" ? src.type.toLowerCase() : undefined;
  const out: Record<string, unknown> = {};
  if (type) out.type = type;
  if (src.description) out.description = src.description;
  if (Array.isArray(src.enum)) out.enum = src.enum;
  if (src.items) out.items = geminiSchemaToJsonSchema(src.items);
  if (src.properties && typeof src.properties === "object") {
    const props: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(src.properties as Record<string, unknown>)) {
      props[key] = geminiSchemaToJsonSchema(value);
    }
    out.properties = props;
  }
  if (Array.isArray(src.required)) out.required = src.required;
  return out;
}

function schemaHint(input: FailoverInput): string {
  if (!input.jsonSchema) return "";
  let json = "";
  try {
    json = JSON.stringify(input.jsonSchema);
  } catch {
    return "";
  }
  if (json.length > 6000) json = json.slice(0, 6000);
  return `\n\nأرجع JSON صالح فقط بلا أي نص حوله، بنفس المفاتيح والأنواع دي:\n${json}`;
}

interface ChatCallInput {
  provider: ProviderId;
  url: string;
  apiKey: string;
  model: string;
  system?: string;
  prompt: string;
  maxTokens: number;
  jsonMode: boolean;
  timeoutMs: number;
  hint: string;
}

async function callOpenAiCompatible(input: ChatCallInput): Promise<string> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), input.timeoutMs);
  try {
    const messages: { role: string; content: string }[] = [];
    const system = [input.system ?? "", input.hint].filter(Boolean).join("\n\n");
    if (system) messages.push({ role: "system", content: system });
    messages.push({ role: "user", content: input.prompt });

    const body: Record<string, unknown> = {
      model: input.model,
      messages,
      max_tokens: input.maxTokens,
      temperature: 0.2,
    };
    if (input.jsonMode) body.response_format = { type: "json_object" };

    const response = await fetch(input.url, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${input.apiKey}`,
        "Content-Type": "application/json",
        "User-Agent": USER_AGENT,
        "HTTP-Referer": "https://sahahly-os.vercel.app",
        "X-Title": "NAZEMLY OS",
      },
      body: JSON.stringify(body),
      signal: controller.signal,
    });

    if (!response.ok) {
      const detail = (await response.text().catch(() => "")).slice(0, 300);
      const error = new Error(`${input.provider}_http_${response.status}: ${detail}`);
      (error as Error & { code?: ErrorCode }).code = codeForStatus(response.status);
      throw error;
    }

    const payload = (await response.json()) as {
      choices?: { message?: { content?: string | null; reasoning?: string | null } }[];
    };
    const message = payload.choices?.[0]?.message;
    const content = (message?.content ?? "").trim();

    // الرد الفاضي فشل، حتى لو فيه reasoning. التفكير مش إجابة.
    if (!content) {
      const error = new Error(`${input.provider}_empty_response`);
      (error as Error & { code?: ErrorCode }).code = "empty";
      throw error;
    }
    return content;
  } catch (error) {
    if (error instanceof Error && error.name === "AbortError") {
      const timeout = new Error(`${input.provider}_timeout`);
      (timeout as Error & { code?: ErrorCode }).code = "timeout";
      throw timeout;
    }
    throw error;
  } finally {
    clearTimeout(timer);
  }
}

function codeOf(error: unknown): ErrorCode {
  const explicit = (error as { code?: ErrorCode } | null)?.code;
  if (explicit) return explicit;
  const raw = (error instanceof Error ? error.message : String(error)).toLowerCase();
  if (/429|rate.?limit|quota/.test(raw)) return "rate";
  if (/timeout|timed out|aborted/.test(raw)) return "timeout";
  if (/401|403|unauthorized|invalid api key/.test(raw)) return "auth";
  if (/404|not.?found|no longer available|decommissioned/.test(raw)) return "unavailable";
  if (/empty_response|empty response/.test(raw)) return "empty";
  return "error";
}

async function logRequest(entry: {
  feature: string;
  provider: string | null;
  model: string | null;
  attempts: AttemptRecord[];
  outcome: string;
}): Promise<string | null> {
  try {
    const admin = createAdminClient();
    // eslint-disable-next-line
    const { error } = await (admin.from("ai_provider_log") as any).insert(entry);
    // Supabase مابترميش استثناء على فشل الإدخال، بترجّع error. لو مشفناهوش
    // السجل بيبقى فاضي وإحنا فاكرينه شغال.
    if (error) {
      const message = `${error.code ?? "no-code"}: ${error.message}`;
      console.error(`[ai-router] log insert failed: ${message}`);
      return message;
    }
    return null;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.warn(`[ai-router] log failed: ${message}`);
    return message;
  }
}

/**
 * بيكمّل على المزوّدين التانيين بعد ما محاولات جوجل تخلص.
 * بيرجّع أول رد فيه نص فعلي وعدّى التحقق؛ ولو كلهم فشلوا بيرمي آخر خطأ.
 * لو آخر رد كان فيه نص بس مش مطابق للمخطط، بيرجّعه لصاحبه عشان يرمي
 * خطأه هو (كل شاشة ليها رسالتها)، وأهم حاجة إنه مش بيرجّع نص فاضي.
 */
export async function failoverAcrossProviders(input: FailoverInput): Promise<FailoverResult> {
  const attempts: AttemptRecord[] = [...(input.attempts ?? [])];
  const jsonMode = Boolean(input.jsonSchema) || Boolean(input.validate);
  // الطالب بيستنى على الشاشة: مفيش مزوّد ياخد أكتر من الميزانية دي كلها.
  const deadlineAt = Date.now() + (input.totalBudgetMs ?? 25000);
  let lastError: unknown = null;
  let lastText = "";
  let lastProvider: { provider: ProviderId; model: string } | null = null;

  const providers: { provider: ProviderId; url: string; key: string | undefined; chain: string[] }[] = [
    { provider: "groq", url: GROQ_URL, key: process.env.GROQ_API_KEY, chain: groqChain() },
    { provider: "openrouter", url: OPENROUTER_URL, key: process.env.OPENROUTER_API_KEY, chain: openrouterChain() },
  ];

  for (const entry of providers) {
    if (!entry.key) {
      console.warn(`[ai-router] ${entry.provider} skipped: no API key configured`);
      continue;
    }
    for (const model of entry.chain) {
      const remaining = deadlineAt - Date.now();
      if (remaining < 3000) {
        console.warn(`[ai-router] ${entry.provider} skipped: ${remaining}ms left in the request budget`);
        break;
      }
      const startedAt = Date.now();
      const hint = schemaHint(input);
      try {
        const text = await callOpenAiCompatible({
          provider: entry.provider,
          url: entry.url,
          apiKey: entry.key,
          model,
          system: input.system,
          prompt: input.prompt,
          maxTokens: Math.max(input.maxTokens ?? 0, minTokensFor(entry.provider, model)),
          jsonMode,
          hint,
          timeoutMs: Math.min(entry.provider === "openrouter" ? 20000 : 25000, remaining),
        });

        if (input.validate) {
          try {
            input.validate(text);
          } catch (validationError) {
            lastText = text;
            lastProvider = { provider: entry.provider, model };
            attempts.push({
              provider: entry.provider,
              model,
              outcome: "failed",
              code: "invalid",
              ms: Date.now() - startedAt,
            });
            console.warn(`[ai-router] ${entry.provider}/${model} invalid payload: ${String(validationError).slice(0, 160)}`);
            continue;
          }
        }

        attempts.push({ provider: entry.provider, model, outcome: "ok", ms: Date.now() - startedAt });
        console.info(
          `[ai-router] feature=${input.feature} served by ${entry.provider}/${model} after ${attempts.length} attempt(s)`
        );
        await logRequest({
          feature: input.feature,
          provider: entry.provider,
          model,
          attempts,
          outcome: "ok",
        });
        return { text, provider: entry.provider, model };
      } catch (error) {
        lastError = error;
        const code = codeOf(error);
        attempts.push({
          provider: entry.provider,
          model,
          outcome: "failed",
          code,
          ms: Date.now() - startedAt,
        });
        console.error(
          `[ai-router] ${entry.provider}/${model} failed (${code}): ${error instanceof Error ? error.message.slice(0, 200) : String(error).slice(0, 200)}`
        );
      }
    }
  }

  // مفيش رد صالح من أي مزوّد. لو فيه نص أخير (مش مطابق للمخطط) بنرجّعه
  // لصاحبه عشان يرمي رسالته المعتادة؛ غير كده بنرمي آخر خطأ.
  if (lastText && lastProvider) {
    await logRequest({
      feature: input.feature,
      provider: lastProvider.provider,
      model: lastProvider.model,
      attempts,
      outcome: "invalid_payload",
    });
    return { text: lastText, ...lastProvider };
  }

  await logRequest({
    feature: input.feature,
    provider: null,
    model: null,
    attempts,
    outcome: "failed",
  });
  throw lastError ?? new Error("كل مزوّدي الذكاء الاصطناعي فشلوا.");
}

/** تسجيل طلب واحد: مين اللي رد، وإيه محاولات الطريق. */
export async function logAiRequest(input: {
  feature: string;
  provider: string | null;
  model: string | null;
  attempts: AttemptRecord[];
  outcome: string;
}): Promise<string | null> {
  return logRequest(input);
}
