import { uid, type PartnerGroup, type PartnerGroupInput } from '@foodland/shared';
import { accountObjectsDb } from './accountObjectsDb';
import { clone, delay } from './delay';
import { PARTNER_GROUPS_SEED } from './partnerGroupsSeed';

let groups: PartnerGroup[] = clone(PARTNER_GROUPS_SEED);

function findGroup(id: string): PartnerGroup {
  const found = groups.find((g) => g.id === id);
  if (!found) throw new Error('Không tìm thấy nhóm.');
  return found;
}

function assertValid(input: PartnerGroupInput, exceptId?: string) {
  if (groups.some((g) => g.id !== exceptId && g.code.toLowerCase() === input.code.toLowerCase())) {
    throw new Error(`Mã "${input.code}" đã tồn tại.`);
  }
  // Nhóm cha không được là chính nó hoặc nhóm con cháu của nó.
  let parentId = input.parentId;
  while (parentId) {
    if (parentId === exceptId) throw new Error('Không thể đặt nhóm vào chính nó hoặc nhóm con của nó.');
    parentId = findGroup(parentId).parentId;
  }
}

export const partnerGroupsDb = {
  async list(): Promise<PartnerGroup[]> {
    await delay(80);
    return clone(groups);
  },

  async create({ memberIds, ...input }: PartnerGroupInput): Promise<PartnerGroup> {
    await delay();
    assertValid({ ...input, memberIds });
    const created: PartnerGroup = { ...input, id: `pg-${uid()}` };
    groups = [...groups, created];
    accountObjectsDb.setGroupMembers(created.code, created.code, memberIds);
    return clone(created);
  },

  async update(id: string, { memberIds, ...input }: PartnerGroupInput): Promise<PartnerGroup> {
    await delay();
    const current = findGroup(id);
    assertValid({ ...input, memberIds }, id);
    const updated: PartnerGroup = { ...input, id };
    groups = groups.map((g) => (g.id === id ? updated : g));
    accountObjectsDb.setGroupMembers(current.code, updated.code, memberIds);
    return clone(updated);
  },

  async setActive(id: string, isActive: boolean): Promise<void> {
    await delay();
    findGroup(id);
    groups = groups.map((g) => (g.id === id ? { ...g, isActive } : g));
  },

  /** [GIẢ ĐỊNH] Không xóa nhóm còn nhóm con hoặc còn đối tượng. */
  async remove(id: string): Promise<void> {
    await delay();
    const current = findGroup(id);
    if (groups.some((g) => g.parentId === id)) {
      throw new Error('Nhóm đang có nhóm con, không thể xóa. Hãy xóa nhóm con trước.');
    }
    if (accountObjectsDb.hasGroupMember(current.code)) {
      throw new Error('Nhóm đang có khách hàng, nhà cung cấp, không thể xóa. Hãy tích "Ngừng theo dõi".');
    }
    groups = groups.filter((g) => g.id !== id);
  },
};
