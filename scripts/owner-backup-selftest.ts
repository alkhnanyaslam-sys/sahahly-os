/**
 * اختبار ذاتي لمنطق منشئ اختبار المالك والنسخ المجزأ (من غير قاعدة بيانات).
 * التشغيل: npx tsx scripts/owner-backup-selftest.ts
 */
import assert from "node:assert/strict";
import { gzipSync, gunzipSync } from "node:zlib";
import { createHash } from "node:crypto";
import {
  buildOwnerQuizRows,
  isMissingOwnerSchemaError,
  publishBlockers,
} from "../src/lib/owner-quiz-core";
import {
  countPartLines,
  fallbackSpecs,
  manifestTotals,
  newManifest,
  orderedParts,
  partPath,
} from "../src/lib/backup-core";

let passed = 0;
function check(name: string, fn: () => void) {
  fn();
  passed += 1;
  console.log(`ok - ${name}`);
}

const q = (id: string, extra: Record<string, unknown> = {}) => ({
  id,
  question: `سؤال ${id}`,
  options: ["أ", "ب", "ج", "د"],
  correct_index: 1,
  answer_status: "official",
  has_figure: false,
  needs_figure: false,
  ...extra,
});

check("owner quiz rows keep order, points and provenance", () => {
  const built = buildOwnerQuizRows(["b", "a"], [q("a"), q("b")], 2);
  assert.equal(built.ok, true);
  if (built.ok) {
    assert.deepEqual(built.rows.map((row) => row.bank_question_id), ["b", "a"]);
    assert.deepEqual(built.rows.map((row) => row.position), [1, 2]);
    assert.equal(built.totalMarks, 4);
    assert.equal(built.heldCount, 0);
  }
});

check("held question saves as draft-counted but blocks publish", () => {
  const built = buildOwnerQuizRows(["a"], [q("a", { answer_status: "held" })], 1);
  assert.equal(built.ok, true);
  if (built.ok) assert.equal(built.heldCount, 1);
  assert.equal(
    publishBlockers([{ bank_question_id: "a", answer_status: "held" }]).length,
    1
  );
  assert.deepEqual(
    publishBlockers([{ bank_question_id: "a", answer_status: "derived" }]),
    []
  );
  assert.equal(publishBlockers([]).length, 1);
  assert.equal(
    publishBlockers([{ bank_question_id: null, answer_status: "official" }]).length,
    1
  );
});

check("figure, invalid options, missing and duplicate questions are rejected", () => {
  assert.equal(buildOwnerQuizRows(["a"], [q("a", { needs_figure: true })], 1).ok, false);
  assert.equal(buildOwnerQuizRows(["a"], [q("a", { correct_index: 9 })], 1).ok, false);
  assert.equal(buildOwnerQuizRows(["a"], [q("a", { options: ["واحد"] })], 1).ok, false);
  assert.equal(buildOwnerQuizRows(["a", "x"], [q("a")], 1).ok, false);
  assert.equal(buildOwnerQuizRows(["a", "a"], [q("a")], 1).ok, false);
  assert.equal(buildOwnerQuizRows([], [], 1).ok, false);
});

check("missing-schema detection only for owner columns", () => {
  assert.equal(
    isMissingOwnerSchemaError("column assessments.owner_id does not exist"),
    true
  );
  assert.equal(isMissingOwnerSchemaError("connection timeout"), false);
  assert.equal(isMissingOwnerSchemaError(null), false);
});

check("fallback backup specs include question_bank and missing tables", () => {
  const tables = fallbackSpecs().map((spec) => spec.table);
  for (const required of [
    "question_bank",
    "assessment_questions",
    "assessment_attempts",
    "exam_rounds",
    "source_books",
    "ingestion_files",
    "ingestion_jobs",
    "ingestion_logs",
    "ai_provider_log",
    "bank_subjects_cache",
    "ministry_counts_cache",
    "assessments",
  ]) {
    assert.ok(tables.includes(required), required);
  }
  assert.equal(new Set(tables).size, tables.length);
});

check("manifest totals, part order and gzip round-trip with sha256", () => {
  const manifest = newManifest(
    "20261222-180000-test1234",
    "full",
    fallbackSpecs(["question_bank", "assessments"]),
    "fallback"
  );
  const rows = [{ id: "1", question: "س" }, { id: "2", question: "ص" }];
  const ndjson = rows.map((row) => JSON.stringify({ table: "question_bank", row })).join("\n");
  const body = gzipSync(Buffer.from(ndjson, "utf8"));
  const table = manifest.tables.find((item) => item.table === "question_bank");
  assert.ok(table);
  table.status = "done";
  table.rows = rows.length;
  table.parts.push({
    table: "question_bank",
    seq: 0,
    path: partPath(manifest.runId, "question_bank", 0),
    rows: rows.length,
    bytes: body.byteLength,
    sha256: createHash("sha256").update(body).digest("hex"),
  });
  const totals = manifestTotals(manifest);
  assert.equal(totals.rows, 2);
  assert.equal(totals.tablesDone, 1);
  assert.equal(orderedParts(manifest).length, 1);
  assert.equal(countPartLines(gunzipSync(body).toString("utf8"), "question_bank"), 2);
  assert.throws(() => countPartLines(ndjson, "assessments"));
  assert.throws(() => countPartLines("{bad json", "question_bank"));
});

console.log(`\n${passed} checks passed`);
