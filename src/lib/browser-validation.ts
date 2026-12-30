import { z } from "zod";

// 在创建首个共享 schema 前关闭动态代码探测，生产浏览器的 CSP 禁止 eval。
if (typeof window !== "undefined") z.config({ jitless: true });

export { z };
