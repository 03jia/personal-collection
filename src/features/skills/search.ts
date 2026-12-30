export const SKILL_SEARCH_MAX = 80;

export function validSkillQuery(keyword: string) {
  const length = keyword.trim().length;
  return length >= 2 && length <= SKILL_SEARCH_MAX;
}
