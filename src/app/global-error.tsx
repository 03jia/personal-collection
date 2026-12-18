"use client";

import { useEffect } from "react";

export default function GlobalError({
  error,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <html lang="zh-CN">
      <body
        style={{
          minHeight: "100vh",
          margin: 0,
          display: "grid",
          placeItems: "center",
          padding: 24,
          background: "#f2ede5",
          color: "#1b1917",
          fontFamily:
            '-apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "Microsoft YaHei", sans-serif',
        }}
      >
        <main style={{ width: "100%", maxWidth: 420, textAlign: "center" }}>
          <h1 style={{ margin: 0, fontSize: 24, fontWeight: 500 }}>页面出了点问题</h1>
          <p
            style={{
              margin: "10px 0 0",
              color: "#746a5e",
              fontSize: 14,
              lineHeight: 1.7,
            }}
          >
            可能是网络或服务暂时不可用。你的收藏没有受影响。
          </p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            style={{
              marginTop: 24,
              border: 0,
              borderRadius: 10,
              padding: "10px 18px",
              background: "#1b1917",
              color: "#f2ede5",
              font: "inherit",
              cursor: "pointer",
            }}
          >
            重试
          </button>
        </main>
      </body>
    </html>
  );
}
