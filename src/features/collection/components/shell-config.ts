import type { PublicSettings } from "@/features/settings/types";
import type { MemoTotals, MemoViewFilter } from "@/features/memos/schema";
import type { CollectionKind } from "@/lib/kinds";
import type { Folder, SortKey } from "@/server/db/bookmarks";
import type { MemoTag, MemoTagType } from "@/server/db/memos";

type SharedNavConfig = {
  email: string;
  settings: PublicSettings;
  tags: { name: string; count: number }[];
  tag: string | null;
  /** Dock「随记」旁的未完成待办数。 */
  memosInbox?: number;
  onManageTags?: () => void;
  onTag: (name: string | null) => void;
};

/** 外壳顶部导航与 Dock 所需的当前类型状态（布局重构后取代原侧栏配置）。 */
export type ShellNavConfig = SharedNavConfig &
  (
    | {
        kind: CollectionKind;
        /** 文件夹浮层预览直属收藏时使用；缺省时只列子文件夹。 */
        userId?: string;
        sort?: SortKey;
        /** 网站「全部」列表（all=1）。 */
        onAll?: () => void;
        /** 「全部」列表当前是否激活。 */
        allActive?: boolean;
        /** Skills「发现 Skills」入口（打开搜索模态框）。 */
        onDiscover?: () => void;
        discoverActive?: boolean;
        folders: Folder[];
        folder: string | null;
        stats: { total: number; thisWeek: number };
        unfiledCount: number;
        onFolder: (id: string | null) => void;
        onFolderCreated?: (folder: { id: string; name: string; parentId: string | null }) => void;
        onFolderDeleted?: (id: string) => void;
      }
    | {
        kind: "memos";
        memoView: MemoViewFilter;
        memoTotals: MemoTotals;
        onMemoView: (view: MemoViewFilter) => void;
        memoTags: MemoTag[];
        memoTagType?: MemoTagType;
        onMemoTag: (name: string | undefined, type: MemoTagType) => void;
        onManageMemoTags: (type: MemoTagType) => void;
      }
  );
