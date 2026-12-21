import { createAdminClient } from "@/lib/supabase/server";

/**
 * وصول المسابقة لقاعدة البيانات.
 *
 * الجداول الجديدة (contest_*) مش موجودة في src/types/database.ts، والملف ده
 * مكتوب باليد ومش بيتولّد. عشان ما نكتبش any في كل سطر، بنعرّف هنا واجهة
 * صغيرة بأنواع صفوفنا، وبنمرّر الاستعلامات من خلالها. لو الجدول اختلف عن
 * النوع ده، الترحيل هو اللي بيبوظ مش الكود، وده اللي عايزينه.
 */

export interface QueryResult<T> {
  data: T | null;
  error: { message?: string; code?: string } | null;
  count?: number | null;
}

export interface ContestQuery<T> extends PromiseLike<QueryResult<T[]>> {
  select: (columns?: string, options?: { count?: "exact" | "planned"; head?: boolean }) => ContestQuery<T>;
  insert: (values: unknown) => ContestQuery<T>;
  update: (values: unknown) => ContestQuery<T>;
  upsert: (values: unknown, options?: { onConflict?: string; ignoreDuplicates?: boolean }) => ContestQuery<T>;
  delete: () => ContestQuery<T>;
  eq: (column: string, value: unknown) => ContestQuery<T>;
  neq: (column: string, value: unknown) => ContestQuery<T>;
  in: (column: string, values: unknown[]) => ContestQuery<T>;
  gte: (column: string, value: unknown) => ContestQuery<T>;
  lte: (column: string, value: unknown) => ContestQuery<T>;
  is: (column: string, value: unknown) => ContestQuery<T>;
  like: (column: string, pattern: string) => ContestQuery<T>;
  order: (column: string, options?: { ascending?: boolean }) => ContestQuery<T>;
  limit: (count: number) => ContestQuery<T>;
  single: () => Promise<QueryResult<T>>;
  maybeSingle: () => Promise<QueryResult<T>>;
}

export interface ContestDbClient {
  from: <T = Record<string, unknown>>(table: string) => ContestQuery<T>;
  rpc: <T = unknown>(fn: string, args?: Record<string, unknown>) => Promise<QueryResult<T>>;
  storage: ReturnType<typeof createAdminClient>["storage"];
}

/** عميل الخدمة بشكل واجهة المسابقة. السيرفر فقط. */
export function contestDb(): ContestDbClient {
  return createAdminClient() as unknown as ContestDbClient;
}
