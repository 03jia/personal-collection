// 从 Lucide 图标库按需导入图标
import {
  ArrowUpRight,
  Bold,
  Bookmark,
  CalendarDays,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ClipboardPaste,
  Code,
  Ellipsis,
  CircleCheckBig,
  Cloud,
  CloudCheck,
  CloudOff,
  CloudUpload,
  Copy,
  CornerDownLeft,
  Eye,
  EyeOff,
  Folder,
  Globe,
  Hash,
  HardDrive,
  Heading2,
  Inbox,
  Italic,
  LayoutGrid,
  Link2,
  List,
  ListTodo,
  LogOut,
  NotebookPen,
  Menu,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  Pencil,
  Pin,
  Plus,
  Quote,
  RefreshCw,
  Search,
  Settings,
  Shield,
  Sparkles,
  Sun,
  Tag,
  Tags,
  TextSelect,
  ToolCase,
  TagPlus,
  TriangleAlert,
  Trash2,
  Undo2,
  Upload,
  UserRound,
  X,
  type LucideIcon,
} from "lucide-react";

type IconProps = { size?: number; className?: string };

function createIcon(Icon: LucideIcon, defaultSize: number) {
  return function IconComponent({ size = defaultSize, className }: IconProps) {
    return (
      <Icon size={size} strokeWidth={1.6} className={className} aria-hidden />
    );
  };
}

// 注册图标组件
export const PlusIcon = createIcon(Plus, 14);
export const BookmarkIcon = createIcon(Bookmark, 14);
export const SearchIcon = createIcon(Search, 14);
export const ArrowUpRightIcon = createIcon(ArrowUpRight, 14);
export const PenIcon = createIcon(Pencil, 14);
export const PinIcon = createIcon(Pin, 14);
export const TrashIcon = createIcon(Trash2, 14);
export const FolderIcon = createIcon(Folder, 14);
export const InboxIcon = createIcon(Inbox, 14);
export const CheckIcon = createIcon(Check, 14);
export const CloudIcon = createIcon(Cloud, 18);
export const CloudCheckIcon = createIcon(CloudCheck, 14);
export const CloudOffIcon = createIcon(CloudOff, 14);
export const CloudUploadIcon = createIcon(CloudUpload, 14);
export const HardDriveIcon = createIcon(HardDrive, 14);
export const CloseIcon = createIcon(X, 14);
export const ChevronIcon = createIcon(ChevronRight, 12);
export const ChevronDownIcon = createIcon(ChevronDown, 12);
export const ChevronLeftIcon = createIcon(ChevronLeft, 12);
export const EllipsisIcon = createIcon(Ellipsis, 14);
export const GridIcon = createIcon(LayoutGrid, 14);
export const ListIcon = createIcon(List, 14);
export const MenuIcon = createIcon(Menu, 14);
export const PanelLeftCloseIcon = createIcon(PanelLeftClose, 14);
export const PanelLeftOpenIcon = createIcon(PanelLeftOpen, 14);
export const LogoutIcon = createIcon(LogOut, 14);
export const SettingsIcon = createIcon(Settings, 14);
export const ShieldIcon = createIcon(Shield, 14);
export const EyeIcon = createIcon(Eye, 14);
export const EyeOffIcon = createIcon(EyeOff, 14);
export const GlobeIcon = createIcon(Globe, 14);
export const SparklesIcon = createIcon(Sparkles, 14);
export const WarningIcon = createIcon(TriangleAlert, 14);
export const CopyIcon = createIcon(Copy, 14);
export const RefreshIcon = createIcon(RefreshCw, 14);
export const UploadIcon = createIcon(Upload, 14);
export const CalendarIcon = createIcon(CalendarDays, 14);
export const TagIcon = createIcon(Tag, 14);
export const MoonIcon = createIcon(Moon, 14);
export const SunIcon = createIcon(Sun, 14);
export const NotebookPenIcon = createIcon(NotebookPen, 14);
export const ListTodoIcon = createIcon(ListTodo, 14);
export const CircleCheckBigIcon = createIcon(CircleCheckBig, 14);
export const TagPlusIcon = createIcon(TagPlus, 14);
export const CornerDownLeftIcon = createIcon(CornerDownLeft, 14);
export const TagsIcon = createIcon(Tags, 14);
export const HashIcon = createIcon(Hash, 14);
export const ToolCaseIcon = createIcon(ToolCase, 14);
export const UserIcon = createIcon(UserRound, 20);
export const BoldIcon = createIcon(Bold, 14);
export const ItalicIcon = createIcon(Italic, 14);
export const Heading2Icon = createIcon(Heading2, 14);
export const CodeIcon = createIcon(Code, 14);
export const QuoteIcon = createIcon(Quote, 14);
export const LinkIcon = createIcon(Link2, 14);
export const ClipboardPasteIcon = createIcon(ClipboardPaste, 14);
export const TextSelectIcon = createIcon(TextSelect, 14);
export const UndoIcon = createIcon(Undo2, 14);
