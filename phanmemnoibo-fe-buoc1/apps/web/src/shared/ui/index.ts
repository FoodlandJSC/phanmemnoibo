/**
 * Lớp giao diện duy nhất được phép import từ 'antd'. Mọi nơi khác trong apps/web/src
 * import từ '@/shared/ui' (ESLint chặn import trực tiếp 'antd').
 * Mục đích: sau này muốn đổi thư viện hoặc chỉnh giao diện chỉ cần sửa ở lớp này.
 */
import { App } from 'antd';

export {
  Alert,
  Badge,
  Button,
  Checkbox,
  Col,
  ConfigProvider,
  DatePicker,
  Dropdown,
  Empty,
  Form,
  Input,
  InputNumber,
  Menu,
  Modal,
  Radio,
  Row,
  Segmented,
  Select,
  Space,
  Spin,
  Table,
  Tabs,
  Tag,
  Tooltip,
  theme,
} from 'antd';
export type { FormInstance, MenuProps, ThemeConfig } from 'antd';
export { default as antdViVN } from 'antd/locale/vi_VN';

/** Bọc ứng dụng để dùng message/modal có theme: `const { message, modal } = useAppApi()`. */
export const AntdApp = App;
export const useAppApi = App.useApp;

export { Toolbar, type ToolbarAction } from './Toolbar';
export { PeriodFilterBar, type PeriodValue } from './PeriodFilterBar';
export { AutoComplete } from './AutoComplete';
export { LookupSelect, type LookupColumn } from './LookupSelect';
export { FilterCards, type FilterCard } from './FilterCards';
export { TreePickerField, type TreeOption } from './TreePickerField';
export { NumberInput } from './NumberInput';
export { SaveButton } from './SaveButton';
export { withAccess } from './withAccess';
export { ReadOnlyArea } from './ReadOnlyArea';
