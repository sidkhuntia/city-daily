"use node";
/** Asks a Mastra agent for a schema-checked object, on the first free model. */
import { Agent } from "@mastra/core/agent";
import type { z } from "zod";
import type { ModelChoice } from "../editorial/model";

export async function consult<T extends z.ZodType>(request: {
  id: string;
  instructions: string;
  schema: T;
  models: ModelChoice[];
  prompt: string;
  maxOutputTokens?: number;
  temperature?: number;
}): Promise<z.infer<T>> {
  const failures: string[] = [];
  for (const model of request.models) {
    try {
      const agent = new Agent({
        id: request.id,
        name: request.id,
        instructions: request.instructions,
        model,
      });
      const response = await agent.generate(request.prompt, {
        structuredOutput: {
          schema: request.schema,
          jsonPromptInjection: "auto",
        },
        modelSettings: {
          temperature: request.temperature ?? 0.2,
          maxOutputTokens: request.maxOutputTokens ?? 1800,
          maxRetries: 0,
        },
        ...(model.modelId.startsWith("openai/gpt-oss")
          ? { providerOptions: { groq: { reasoningEffort: "low" } } }
          : {}),
      });
      return request.schema.parse(response.object);
    } catch (error) {
      // Usually a free-tier limit, which the next model does not share.
      const message = error instanceof Error ? error.message : String(error);
      console.warn(`${model.modelId}: ${message}`);
      failures.push(`${model.modelId}: ${message}`);
    }
  }
  throw new Error(failures.join("; "));
}
