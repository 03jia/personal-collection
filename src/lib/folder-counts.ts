/** 页面初次加载和本地写入后都按整个子树计数。 */
export function withFolderCounts<T extends { id: string; parentId: string | null }>(
  folders: T[], direct: ReadonlyMap<string | null, number>,
) {
  const totals = new Map(direct);
  const parents = new Map(folders.map(folder => [folder.id, folder.parentId]));
  for (const [id, count] of direct) {
    if (!id || !count) continue;
    const seen = new Set([id]);
    let parent = parents.get(id);
    while (parent && !seen.has(parent)) {
      seen.add(parent);
      totals.set(parent, (totals.get(parent) ?? 0) + count);
      parent = parents.get(parent);
    }
  }
  return folders.map(folder => ({ ...folder, count: totals.get(folder.id) ?? 0 }));
}
