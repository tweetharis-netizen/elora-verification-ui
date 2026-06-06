import { Skill } from "../../core/SkillRegistry";
import { safetyFilter } from "../../safety/SafetyFilter";

export class ParentProgressTranslator extends Skill {
  name = "parent-progress-translator";
  description = "Translates rubric scores into plain-language updates for parents.";

  async run(inputs: any): Promise<any> {
    const { rubricScores, teacherComments } = inputs;

    const response = await this.invokeLLM(
      [{ role: "user", content: `Translate these scores for a parent using growth mindset. Scores: ${JSON.stringify(rubricScores)}` }],
      "thinking"
    );

    const postCheck = safetyFilter.checkOutput(response.content, "parent");
    if (!postCheck.isSafe) {
      return { status: "fallback", message: postCheck.fallbackMessage };
    }

    return {
      status: "success",
      generatedOutput: response.content,
      modelUsed: response.modelUsed
    };
  }
}
