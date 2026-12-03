/** Phần chung của một nhóm trong danh mục dạng cây. */
export interface GroupRecord {
  id: string;
  code: string;
  name: string;
  parentId: string | null;
  isActive: boolean;
  description?: string;
}

export type GroupFormMode = 'create' | 'edit' | 'copy';

export interface GroupFormState<G extends GroupRecord> {
  mode: GroupFormMode;
  source?: G;
  parentId?: string | null;
}

export interface GroupSaveValues {
  code: string;
  name: string;
  description: string;
  parentId: string | null;
  isActive: boolean;
  memberIds: string[];
}
