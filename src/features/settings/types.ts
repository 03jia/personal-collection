export type PublicAiAccount = {
  id: string;
  label: string | null;
  keyHint: string;
  model: string;
  models: string[];
  createdAt: string;
};

export type PublicSettings = {
  displayName: string | null;
  avatarUrl: string | null;
  aiPrompt: string | null;
  aiActiveAccountId: string | null;
  aiAccounts: PublicAiAccount[];
};
