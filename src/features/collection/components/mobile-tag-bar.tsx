/** 仅手机端（<768px）顶栏第二行常驻吸顶胶囊容器。 */
export function MobileTagBar({ children }: { children: React.ReactNode }) {
  return (
    <div className="mobile-tag-bar-wrap">
      <div className="mobile-tag-bar">{children}</div>
    </div>
  );
}
