/** What the student reads in each failure case. */
import { aiErrorMessage, aiErrorCode } from "@/lib/ai-errors";

const cases: Array<[string, string]> = [
  [
    "429 daily quota with retryDelay",
    '{"error":{"code":429,"message":"You exceeded your current quota... Quota exceeded for metric: generativelanguage.googleapis.com/generate_content_free_tier_requests, limit: 500, model: gemini-3.5-flash-lite, description: Generate content requests per day limit exceeded on Free Tier. Please retry in 15h56m34.467033424s.","status":"RESOURCE_EXHAUSTED","details":[{"@type":"type.googleapis.com/google.rpc.RetryInfo","retryDelay":"57394s"}]}}',
  ],
  [
    "429 per-minute with 42m retry",
    '{"error":{"code":429,"message":"You exceeded your current quota ... Please retry in 42m29.301764665s.","status":"RESOURCE_EXHAUSTED","details":[{"@type":"type.googleapis.com/google.rpc.RetryInfo","retryDelay":"2549s"}]}}',
  ],
  [
    "503 high demand",
    '{"error":{"code":503,"message":"This model is currently experiencing high demand. Spikes in demand are usually temporary. Please try again later.","status":"UNAVAILABLE"}}',
  ],
  [
    "404 retired model",
    '{"error":{"code":404,"message":"This model models/gemini-2.5-flash-lite is no longer available to new users. Please update your code to use models/gemini-3.5-flash-lite for the latest features and improvements.","status":"NOT_FOUND"}}',
  ],
  ["timeout", '{"error":{"code":504,"message":"deadline exceeded"}}'],
];

for (const [name, raw] of cases) {
  const error = new Error(raw);
  console.log(`${name.padEnd(38)} code=${aiErrorCode(error).padEnd(8)} -> ${aiErrorMessage(error)}`);
}
