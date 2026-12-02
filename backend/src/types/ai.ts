import type { UserRole } from "./rbac.js";

export const aiActions = {
  student: [
    "general",
    "homework-explanation",
    "homework-summary",
    "practice-quiz",
    "notes-summary",
    "incorrect-answer",
    "study-plan",
    "homework-deadlines",
    "learning-progress",
    "message-summary",
    "school-information"
  ],
  teacher: [
    "general",
    "lesson-plan",
    "quiz-generation",
    "topic-explanation",
    "writing-improvement",
    "announcement-draft",
    "parent-message-draft",
    "class-performance",
    "support-needs",
    "revision-material",
    "message-summary",
    "school-information"
  ],
  parent: [
    "general",
    "child-progress",
    "homework-explanation",
    "upcoming-homework",
    "attendance-summary",
    "learning-support",
    "announcement-summary",
    "weekly-summary",
    "school-information",
    "message-summary"
  ],
  admin: [
    "general",
    "school-activity",
    "pending-approvals",
    "academic-report",
    "incomplete-admin-tasks",
    "announcement-summary",
    "user-statistics"
  ]
} as const satisfies Record<UserRole, readonly string[]>;

export type AiAction = typeof aiActions[keyof typeof aiActions][number];

export interface AiSuggestion {
  action: AiAction;
  label: string;
  prompt: string;
}

export const aiSuggestions: Record<UserRole, readonly AiSuggestion[]> = {
  student: [
    { action: "homework-explanation", label: "Explain my homework", prompt: "Explain my current homework in simple steps. Don't just give me the final answer." },
    { action: "homework-summary", label: "Summarize homework", prompt: "Summarize my current homework and list its key requirements." },
    { action: "practice-quiz", label: "Create a practice quiz", prompt: "Create a short practice quiz about the topic I mention, with answers at the end." },
    { action: "notes-summary", label: "Summarize my notes", prompt: "Summarize the study notes I attached and list the most important ideas." },
    { action: "study-plan", label: "Plan my revision", prompt: "Help me make a realistic study and revision plan." },
    { action: "homework-deadlines", label: "Show my deadlines", prompt: "Summarize my upcoming homework and deadlines." },
    { action: "learning-progress", label: "Review my progress", prompt: "Summarize my learning progress using my school assignment data." },
    { action: "school-information", label: "Explain school updates", prompt: "Summarize recent school announcements available to my account." }
  ],
  teacher: [
    { action: "lesson-plan", label: "Generate a lesson plan", prompt: "Help me draft a lesson plan for the topic I provide." },
    { action: "quiz-generation", label: "Create quiz questions", prompt: "Create quiz questions and an answer key for the topic I provide." },
    { action: "parent-message-draft", label: "Draft a parent message", prompt: "Draft a clear, professional message to a parent based on the details I provide." },
    { action: "class-performance", label: "Summarize class performance", prompt: "Summarize assignment completion for my assigned classes." },
    { action: "support-needs", label: "Find students needing support", prompt: "Identify students in my assigned classes with incomplete assignments that may need support." },
    { action: "revision-material", label: "Create revision material", prompt: "Create age-appropriate revision material for the topic I provide." },
    { action: "school-information", label: "Review school updates", prompt: "Summarize recent school announcements for my assigned classes." }
  ],
  parent: [
    { action: "child-progress", label: "Summarize my child's progress", prompt: "Summarize the progress of my linked child or children using their school data." },
    { action: "upcoming-homework", label: "Review upcoming homework", prompt: "Summarize upcoming homework and deadlines for my linked child or children." },
    { action: "attendance-summary", label: "Ask about attendance", prompt: "Summarize my child's attendance." },
    { action: "announcement-summary", label: "Explain school updates", prompt: "Summarize recent school announcements available to my linked child or children." },
    { action: "learning-support", label: "Get learning-support ideas", prompt: "Suggest ways I can support my child's learning at home." },
    { action: "school-information", label: "Ask about school information", prompt: "Answer my question using only verified school announcements available to my account." }
  ],
  admin: [
    { action: "school-activity", label: "Summarize school activity", prompt: "Summarize current school activity using authorized aggregate school data." },
    { action: "pending-approvals", label: "Summarize pending approvals", prompt: "Summarize pending account approvals by requested role." },
    { action: "academic-report", label: "Generate an academic report", prompt: "Summarize assignment completion and available academic activity. State clearly if grades or attendance are unavailable." },
    { action: "incomplete-admin-tasks", label: "Find incomplete admin tasks", prompt: "Summarize pending approvals, unverified profiles, and other available administrative follow-ups." },
    { action: "announcement-summary", label: "Summarize announcements", prompt: "Summarize recent school announcements." },
    { action: "user-statistics", label: "Summarize user statistics", prompt: "Summarize users and account statuses using aggregate counts only." }
  ]
};

export function isAiActionAllowed(role: UserRole, action: string): action is AiAction {
  return (aiActions[role] as readonly string[]).includes(action);
}
