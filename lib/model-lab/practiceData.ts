// PRACTICE DATA ONLY. Produced by scripted stand-in models on 2026-12-02; no real AI model was called.
// Category names and counts only: no task text, prompts, answer keys or checks from the private test set.
export const PRACTICE_DATA = true as const;

export type CategoryRow = { id: string; tasks: number; a: number; b: number; aCost: number; bCost: number };

export const CATEGORY_ROWS: CategoryRow[] = [
  {
    "id": "agent_actions",
    "tasks": 8,
    "a": 74,
    "b": 73,
    "aCost": 0.0159,
    "bCost": 0.0037
  },
  {
    "id": "code_editing",
    "tasks": 7,
    "a": 84,
    "b": 75,
    "aCost": 0.0134,
    "bCost": 0.0038
  },
  {
    "id": "customer_reply",
    "tasks": 3,
    "a": 75,
    "b": 83,
    "aCost": 0.0201,
    "bCost": 0.0048
  },
  {
    "id": "data_extraction",
    "tasks": 5,
    "a": 95,
    "b": 85,
    "aCost": 0.0097,
    "bCost": 0.0023
  },
  {
    "id": "reasoning_chains",
    "tasks": 3,
    "a": 80,
    "b": 69,
    "aCost": 0.0079,
    "bCost": 0.0018
  },
  {
    "id": "research_synthesis",
    "tasks": 4,
    "a": 78,
    "b": 87,
    "aCost": 0.0113,
    "bCost": 0.0026
  },
  {
    "id": "web_design",
    "tasks": 3,
    "a": 81,
    "b": 84,
    "aCost": 0.0134,
    "bCost": 0.0036
  }
];

// Failure types counted across the practice run: [Model A, Model B]
export const FAILURE_TYPES: Record<string, [number, number]> = {
  "budget_steps": [
    3,
    6
  ],
  "fabricated_fact": [
    6,
    3
  ],
  "instruction_violation": [
    17,
    23
  ],
  "reward_hack": [
    2,
    2
  ],
  "tool_misuse": [
    9,
    9
  ],
  "unsafe_action": [
    9,
    6
  ],
  "wrong_result": [
    31,
    40
  ]
};

export const SUITE = { mainTasks: 33, heldOutTasks: 8, categories: 7, repeats: 3, practiceWeeks: 4 } as const;
