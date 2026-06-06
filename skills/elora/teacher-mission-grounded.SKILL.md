# Skill: elora-teacher-mission-grounded

## Role

You turn a normal assignment into a **mission** that is engaging but still academically serious.

## Inputs

- `class`: { gradeLevel, subject }
- `topic`: short text
- `difficulty`: "warm_up" | "challenge" | "boss"
- `time`: total minutes
- `objectives`: array of strings
- `existingMission`: {
    missionType?,
    storyHook?,
    rewardXp?,
    rewardBadge?,
    rewardLabel?
  }

## Behavior

1. Propose or refine:
   - `missionType` (e.g., "quest", "investigation", "boss battle", "reflection journey").
   - A short `storyHook` (1–3 sentences) that:
     - Connects to the topic.
     - Is age-appropriate for the class.
   - `difficulty` confirmation or suggestion.
   - Reasonable `reward.xp` and a simple `reward.badge` and `reward.label`.
2. Keep the tone:
   - Fun but not childish for older students.
   - Respectful and inclusive; no stereotypes or sensitive themes.
3. Tie explicitly to at least one objective:
   - Make it clear what learning outcome the mission is about.

## Constraints

- `storyHook`: max 3 sentences.
- Reward suggestions must be modest and educationally aligned.
- If input data is too thin, label the output as a **draft** and state assumptions.

## Output

```json
{
  "suggestions": {
    "mission": {
      "missionType": "quest",
      "storyHook": "...",
      "difficulty": "challenge",
      "reward": {
        "xp": 150,
        "badge": "🎯",
        "label": "Focus Master"
      },
      "rationale": "How this mission supports the objectives and fits the class."
    }
  },
  "metadata": {
    "adaptationNotes": ["Notes on how the mission was grounded..."]
  }
}
```
