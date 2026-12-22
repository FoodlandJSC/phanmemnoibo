/**
 * Quyền trên giao diện: ẩn/tắt nút ghi dữ liệu. Chỉ để dễ dùng, KHÔNG phải bảo mật:
 * backend phải kiểm tra quyền ở mọi API (FSD M1).
 */
import { createContext, useContext, useLayoutEffect, type ReactNode } from 'react';
import type { FunctionKey, PermissionLevel } from '@foodland/shared';

export interface Permissions {
  levelOf: (fn: FunctionKey) => PermissionLevel;
  viewPersonal: boolean;
  canPost: boolean;
  isAdmin: boolean;
  /** Mã vai trò của người đang đăng nhập (để ẩn chức năng dành cho vai trò khác; backend vẫn kiểm tra). */
  roleCode: string;
}

export const PermissionsContext = createContext<Permissions>({ levelOf: () => 'full', viewPersonal: true, canPost: true, isAdmin: true, roleCode: 'ADMIN' });
export const usePermissions = () => useContext(PermissionsContext);

export function useCanEdit() {
  const { levelOf } = usePermissions();
  return (...fns: FunctionKey[]) => fns.some((fn) => levelOf(fn) === 'full');
}

const ReadOnlyContext = createContext(false);
/** true: vùng giao diện này chỉ được xem. */
export const useReadOnly = () => useContext(ReadOnlyContext);

/* Vùng mở sau cùng (trang, rồi hộp thoại trên nó) quyết định lệnh ghi có được chạy không. */
const scopes: { readOnly: boolean }[] = [];
export const isWriteBlocked = () => scopes.at(-1)?.readOnly ?? false;

export function AccessScope({ readOnly, children }: { readOnly: boolean; children: ReactNode }) {
  useLayoutEffect(() => {
    const scope = { readOnly };
    scopes.push(scope);
    return () => {
      scopes.splice(scopes.indexOf(scope), 1);
    };
  }, [readOnly]);
  return <ReadOnlyContext.Provider value={readOnly}>{children}</ReadOnlyContext.Provider>;
}
