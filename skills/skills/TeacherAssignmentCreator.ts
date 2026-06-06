import { Skill } from "../core/SkillRegistry";

export class TeacherAssignmentCreator extends Skill {
  name = "teacher-assignment-creator";
  description = "Generates a complete, engaging, standard-aligned assignment.";

  async run(inputs: any): Promise<any> {
    const { topic, grade, standard, expectedDuration } = inputs;

    // In a real implementation we would dynamically route based on complexity,
    // or just default to thinking
    const response = await this.invokeLLM(
      [{ role: "user", content: `Create a ${expectedDuration} lesson on ${topic} for grade ${grade} aligned to ${standard}` }],
      "thinking"
    );

    return {
      status: "success",
      generatedOutput: response.content,
      modelUsed: response.modelUsed
    };
  }
}
