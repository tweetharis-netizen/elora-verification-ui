import { skillRegistry } from "../skills/core/SkillRegistry.js";
import { llmClient } from "../skills/models/LLMClient.js";
import { MockProvider } from "../skills/providers/MockProvider.js";
import { TeacherAssignmentCreator } from "../skills/skills/TeacherAssignmentCreator.js";

async function run() {
  llmClient.registerProvider(new MockProvider("gemini-thinking"));

  const skill = new TeacherAssignmentCreator();
  skillRegistry.register(skill);

  const result = await skillRegistry.runSkill("teacher-assignment-creator", {
    topic: "Fractions",
    grade: "4th",
    standard: "CCSS.MATH.CONTENT.4.NF.A.1",
    expectedDuration: "45m"
  });

  console.log("Skill executed successfully!");
  console.log(result);
}

run();
