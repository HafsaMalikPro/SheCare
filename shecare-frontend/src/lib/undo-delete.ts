import { api } from './api';

/**
 * "Undo" for a just-deleted record (UC-03). Deleted records stay in Recently deleted for 30 days; this finds the
 * snapshot for `resourceId` and restores it. Resolves to false if it is no longer restorable.
 */
export async function undoDelete(resourceId: string): Promise<boolean> {
  const items = await api.get<{ id: string; resourceId: string }[]>('/trash');
  const item = items.find((i) => i.resourceId === resourceId);
  if (!item) return false;
  await api.post(`/trash/${item.id}/restore`);
  return true;
}
