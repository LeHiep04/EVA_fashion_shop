import { reserveProviderCall } from "./ai-budget.js";
import { limits, aiError } from "../config/ai-security.js";

export async function generateBudgetedJson(models, {
  model, contents, instructions, schema, timeout = 30000, tokens = limits.outputTokens, temperature = 0.7,
}, reserve = reserveProviderCall) {
  const countTimeout = Math.min(10000, timeout);
  await reserve();
  const count = await models.countTokens({
    model, contents: [{ role: "user", parts: [{ text: instructions }] }, ...contents],
    config: { abortSignal: AbortSignal.timeout(countTimeout), httpOptions: { timeout: countTimeout, retryOptions: { attempts: 1 } } },
  });
  if (!Number.isSafeInteger(count.totalTokens) || count.totalTokens < 0 || count.totalTokens + 256 > limits.inputTokens) {
    throw aiError(400, "AI_INPUT_LIMIT");
  }

  await reserve();
  const response = await models.generateContent({
    model, contents,
    config: {
      systemInstruction: instructions,
      abortSignal: AbortSignal.timeout(timeout),
      temperature,
      maxOutputTokens: Math.min(tokens, limits.outputTokens),
      httpOptions: { timeout, retryOptions: { attempts: 1 } },
      responseMimeType: "application/json",
      responseJsonSchema: schema,
    },
  });
  return response.text;
}
