import { llmClient } from "../models/LLMClient.js";

export abstract class Skill {
  abstract name: string;
  abstract description: string;

  /**
   * Run the skill logic with the given inputs.
   */
  abstract run(inputs: any): Promise<any>;

  /**
   * Helper to invoke the LLM via the abstraction layer.
   */
  protected async invokeLLM(messages: any[], tier: "fast" | "thinking" | "fallback", schema?: any) {
    return await llmClient.generate({
      messages,
      tier,
      schema
    });
  }
}

export class SkillRegistry {
  private skills: Map<string, Skill> = new Map();

  register(skill: Skill) {
    this.skills.set(skill.name, skill);
  }

  getSkill(name: string): Skill {
    const skill = this.skills.get(name);
    if (!skill) {
      throw new Error(`Skill ${name} not found in registry.`);
    }
    return skill;
  }

  async runSkill(name: string, inputs: any): Promise<any> {
    const skill = this.getSkill(name);
    return await skill.run(inputs);
  }
}

export const skillRegistry = new SkillRegistry();
