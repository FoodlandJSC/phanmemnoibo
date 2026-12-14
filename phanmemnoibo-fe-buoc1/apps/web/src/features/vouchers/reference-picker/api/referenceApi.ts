import { referenceDb } from '@/mocks/referenceDb';

/** Khi có backend chỉ thay thân hàm. */
export const referenceApi = {
  list: () => referenceDb.list(),
};
