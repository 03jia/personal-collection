"use client";

import { useEffect, useMemo, useState } from "react";
import { ChevronIcon, CloseIcon } from "@/components/icons";
import { Modal } from "@/components/modal";
import { readMemoDays } from "../reads";
import { localDateKey, memoMonthRange } from "../dates";
import { computeMemoDays } from "../filter";
import type { Memo, MemoDayCount } from "@/server/db/memos";

export function MemoDatePicker({ dataset, userId, value, onSelect, onClose }: {
  dataset?: Memo[];
  userId: string;
  value?: string;
  onSelect: (date?: string) => void;
  onClose: () => void;
}) {
  const [month, setMonth] = useState(() => {
    const current = value && value <= localDateKey() ? new Date(`${value}T12:00:00`) : new Date();
    return new Date(current.getFullYear(), current.getMonth(), 1);
  });
  const [remoteDays, setDays] = useState<MemoDayCount[]>([]);
  const [remoteFirst, setFirstDate] = useState<string | null>(null);
  const [pending, setLoading] = useState(true);
  const [remoteError, setError] = useState("");
  const [retry, setRetry] = useState(0);
  const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const local = useMemo(() => dataset && computeMemoDays(dataset, memoMonthRange(month), timeZone),
    [dataset, month, timeZone]);
  const days = local?.days ?? remoteDays;
  const firstDate = local ? (local.firstCreatedAt ? localDateKey(new Date(local.firstCreatedAt)) : null) : remoteFirst;
  const loading = !local && pending;
  const error = local ? "" : remoteError;
  const today = localDateKey();
  const monthKey = localDateKey(month).slice(0, 7);

  useEffect(() => {
    if (!firstDate) return;
    const lastMonth = today.slice(0, 7);
    const firstMonth = firstDate > today ? lastMonth : firstDate.slice(0, 7);
    const targetMonth = monthKey < firstMonth ? firstMonth : monthKey > lastMonth ? lastMonth : monthKey;
    if (targetMonth !== monthKey) setMonth(new Date(targetMonth + "-01T12:00:00"));
  }, [firstDate, monthKey, today]);

  useEffect(() => {
    if (dataset) return;
    let active = true;
    const range = memoMonthRange(month);
    setLoading(true);
    setError("");
    setDays([]);
    void readMemoDays({ ...range, timeZone }, userId)
      .then((result) => {
        if (!active) return;
        if (result.ok) {
          setFirstDate(result.firstCreatedAt ? localDateKey(new Date(result.firstCreatedAt)) : null);
          setDays(result.days);
        } else setError(result.message);
        setLoading(false);
      }).catch(() => {
        if (!active) return;
        setError("日期统计暂时无法加载，请重试");
        setLoading(false);
      });
    return () => { active = false; };
  }, [dataset, month, retry, timeZone, userId]);
  const validDays = days.filter((day) => firstDate && day.date >= firstDate && day.date <= today);
  const counts = new Map(validDays.map((day) => [day.date, day]));
  const monthly = validDays.reduce((sum, day) => ({ inbox: sum.inbox + day.inbox, total: sum.total + day.total }), { inbox: 0, total: 0 });
  const firstDay = firstDate?.startsWith(monthKey) ? Number(firstDate.slice(-2)) : 1;
  const lastDay = today.startsWith(monthKey) ? Number(today.slice(-2)) : new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
  const leading = (new Date(month.getFullYear(), month.getMonth(), firstDay).getDay() + 6) % 7;
  const length = !loading && !error && firstDate ? Math.max(0, lastDay - firstDay + 1) : 0;
  return (
    <Modal labelledBy="memo-calendar-title" className="modal-backdrop" onEscape={onClose}>
      <div className="modal-panel sheet-in memo-calendar-panel">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 id="memo-calendar-title" className="modal-title">按日期查看</h2>
            <p className="modal-hint">待办 / 总数 · 全部随记，不受其他筛选影响</p>
          </div>
          <button type="button" className="icon-button shrink-0" aria-label="关闭日期选择器" onClick={onClose}><CloseIcon size={16} /></button>
        </div>
        <div className="memo-calendar-month">
          <button type="button" className="icon-button disabled:pointer-events-none disabled:opacity-30" aria-label="上一月" disabled={!firstDate || Boolean(error) || monthKey <= firstDate.slice(0, 7)} onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() - 1, 1))}><ChevronIcon size={18} className="rotate-180" /></button>
          <h3 aria-live="polite">{month.getFullYear()}年{month.getMonth() + 1}月</h3>
          <button type="button" className="icon-button disabled:pointer-events-none disabled:opacity-30" aria-label="下一月" disabled={!firstDate || Boolean(error) || monthKey >= today.slice(0, 7)} onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() + 1, 1))}><ChevronIcon size={18} /></button>
        </div>
        <div className="memo-calendar-week" aria-hidden="true">{["一", "二", "三", "四", "五", "六", "日"].map((day) => <span key={day}>{day}</span>)}</div>
        <div className="memo-calendar-grid" aria-label="选择记录日期" aria-busy={loading}>
          {Array.from({ length: length ? leading : 0 }, (_, index) => <span key={`empty-${index}`} aria-hidden="true" />)}
          {Array.from({ length }, (_, index) => {
            const day = firstDay + index;
            const date = localDateKey(new Date(month.getFullYear(), month.getMonth(), day));
            const count = counts.get(date) ?? { inbox: 0, total: 0 };
            return <button
              type="button" key={date} disabled={loading || Boolean(error)}
              className={`memo-calendar-day ${count.total ? "has-memos" : ""}`}
              aria-label={`${month.getFullYear()}年${month.getMonth() + 1}月${day}日，待办 ${count.inbox} / 总数 ${count.total}`}
              aria-pressed={value === date} aria-current={today === date ? "date" : undefined}
              onClick={() => onSelect(date)}
            >
              <span>{day}</span>
              <small>{count.inbox} / {count.total}</small>
            </button>;
          })}
        </div>
        {!loading && !error && !firstDate && <p className="py-6 text-center text-[13px] text-muted">还没有随记，记下第一条后即可按日期回看。</p>}
        {error && <p role="alert" className="mt-3 text-[13px] text-accent">{error} <button type="button" className="underline underline-offset-4" onClick={() => setRetry((value) => value + 1)}>重试</button></p>}
        <div className="memo-calendar-footer">
          <p aria-live="polite">{loading ? "正在读取记录数…" : error ? "统计未加载" : firstDate ? `本月 ${monthly.inbox} / ${monthly.total}` : "暂无记录"}</p>
          <button type="button" className="btn btn-secondary btn-sm" disabled={value === today} onClick={() => onSelect(localDateKey())}>今天</button>
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => onSelect(undefined)}>不限日期</button>
        </div>
      </div>
    </Modal>
  );
}
