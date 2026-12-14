import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { ToolBulkRow, ToolInput, ToolSourceKind } from '@foodland/shared';
import { toolsApi } from '../api/toolsApi';

export function useTools() {
  return useQuery({ queryKey: ['tools'], queryFn: toolsApi.list, staleTime: 0 });
}

export function useTool(id: string | null) {
  return useQuery({ queryKey: ['tool', id], queryFn: () => toolsApi.get(id as string), enabled: id !== null, staleTime: 0 });
}

export function useToolSourceLines(kind: ToolSourceKind, from: string, to: string) {
  return useQuery({ queryKey: ['tool-source-lines', kind, from, to], queryFn: () => toolsApi.sourceLines(kind, from, to), staleTime: 0 });
}

export function useToolSourceVouchers(from: string, to: string) {
  return useQuery({ queryKey: ['tool-source-vouchers', from, to], queryFn: () => toolsApi.sourceVouchers(from, to), staleTime: 0 });
}

function useInvalidate() {
  const queryClient = useQueryClient();
  return () => {
    for (const key of ['tools', 'tool']) void queryClient.invalidateQueries({ queryKey: [key] });
  };
}

export function useSaveTool() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: ({ id, input }: { id?: string; input: ToolInput }) => (id ? toolsApi.update(id, input) : toolsApi.create(input)),
    onSuccess: invalidate,
  });
}

export function useDeleteTool() {
  const invalidate = useInvalidate();
  return useMutation({ mutationFn: (id: string) => toolsApi.remove(id), onSuccess: invalidate });
}

export function useCreateManyTools() {
  const invalidate = useInvalidate();
  return useMutation({ mutationFn: (rows: ToolBulkRow[]) => toolsApi.createMany(rows), onSuccess: invalidate });
}
