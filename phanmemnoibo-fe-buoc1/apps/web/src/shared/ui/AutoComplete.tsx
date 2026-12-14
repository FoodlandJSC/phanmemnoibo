import { AutoComplete as AntAutoComplete, type AutoCompleteProps } from 'antd';
import { toSlug } from '@/shared/lib/slug';

/**
 * Ô gõ tự do có gợi ý. Gợi ý lọc theo chữ đang gõ (không phân biệt dấu), để khi gõ giá trị mới thì
 * danh sách tự đóng, không che nút bên dưới. Đang đúng bằng một gợi ý thì hiện đủ để chọn cái khác.
 */
export function AutoComplete(props: AutoCompleteProps) {
  return (
    <AntAutoComplete
      filterOption={(input, option) =>
        (props.options ?? []).some((o) => o.value === input) ||
        toSlug(String(option?.value ?? '')).includes(toSlug(input))
      }
      {...props}
    />
  );
}
