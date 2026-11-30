import {
  ArrowUpRight,
  Bookmark,
  CalendarDays,
  Check,
  ChevronRight,
  Copy,
  Eye,
  EyeOff,
  Folder,
  Globe,
  Inbox,
  LayoutGrid,
  List,
  LogOut,
  Menu,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  Pencil,
  Pin,
  Plus,
  RefreshCw,
  Search,
  Settings,
  Sparkles,
  Sun,
  Tag,
  TriangleAlert,
  Trash2,
  Upload,
  X,
  type LucideIcon,
} from "lucide-react";

type IconProps = { size?: number; className?: string };

function createIcon(Icon: LucideIcon, defaultSize: number) {
  return function IconComponent({ size = defaultSize, className }: IconProps) {
    return <Icon size={size} strokeWidth={1.6} className={className} aria-hidden />;
  };
}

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
export const CloseIcon = createIcon(X, 14);
export const ChevronIcon = createIcon(ChevronRight, 12);
export const GridIcon = createIcon(LayoutGrid, 14);
export const ListIcon = createIcon(List, 14);
export const MenuIcon = createIcon(Menu, 14);
export const PanelLeftCloseIcon = createIcon(PanelLeftClose, 14);
export const PanelLeftOpenIcon = createIcon(PanelLeftOpen, 14);
export const LogoutIcon = createIcon(LogOut, 14);
export const SettingsIcon = createIcon(Settings, 14);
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
