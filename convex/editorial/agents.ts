"use node";
/** The four Mastra agents, each answering with schema-checked objects. */
import { Agent } from "@mastra/core/agent";
import type { z } from "zod";
import {
  CITY_EDITOR,
  GUIDE_EDITOR,
  NEWS_EDITOR,
  STANDARDS_EDITOR,
} from "./prompts";
import {
  cityScript,
  claimChecks,
  guideExtraction,
  newsSelection,
  type Editors,
} from "./schemas";

export type EditorModel = ConstructorParameters<typeof Agent>[0]["model"];

export function createEditors(model: EditorModel): Editors {
  const editor = <T extends z.ZodType>(
    id: string,
    name: string,
    instructions: string,
    schema: T,
  ) => {
    const agent = new Agent({ id, name, instructions, model });
    return async (prompt: string): Promise<z.infer<T>> => {
      const response = await agent.generate(prompt, {
        structuredOutput: { schema, jsonPromptInjection: "auto" },
        modelSettings: {
          temperature: 0.2,
          maxOutputTokens: 3000,
          maxRetries: 2,
        },
      });
      // Re-parsed so a provider that ignores the schema cannot slip through.
      return schema.parse(response.object);
    };
  };

  return {
    selectStories: editor(
      "news-editor",
      "News editor",
      NEWS_EDITOR,
      newsSelection,
    ),
    writeScript: editor("city-editor", "City editor", CITY_EDITOR, cityScript),
    checkClaims: editor(
      "standards-editor",
      "Standards editor",
      STANDARDS_EDITOR,
      claimChecks,
    ),
    extractGuide: editor(
      "guide-editor",
      "Guide editor",
      GUIDE_EDITOR,
      guideExtraction,
    ),
  };
}
