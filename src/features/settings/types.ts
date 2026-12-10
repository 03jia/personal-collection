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
};

export type AiSettings = {
  accounts: PublicAiAccount[];
  activeId: string | null;
  prompt: string | null;
};
