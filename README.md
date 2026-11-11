# 收藏夹

登录后使用的个人书签库。多用户、数据按账号隔离，部署在 Vercel，数据库为 Supabase Postgres。

## 技术栈

- Next.js 15 App Router + React 19 + TypeScript + Tailwind CSS v4
- Supabase Postgres，Drizzle ORM（`pg` 驱动，Node runtime）
- 自建邮箱密码登录：scrypt 哈希，Session 存库，httpOnly Cookie

## 本地运行

```bash
npm install
cp .env.example .env.local   # 填入 DATABASE_URL 与 SIGNUP_INVITE_CODE
npm run db:migrate -- drizzle/0000_loud_shotgun.sql
npm run dev
```

打开 http://localhost:3000 ，用邀请码注册第一个账号。

## 环境变量

| 变量 | 说明 |
| --- | --- |
| `DATABASE_URL` | Supabase 连接串，Vercel 上应使用 pooler 6543 端口。未设置时依次回退到 `POSTGRES_URL`（池化）/ `POSTGRES_URL_NON_POOLING` |
| `SIGNUP_INVITE_CODE` | 注册邀请码。留空则完全关闭注册 |

连接串不要再带 `sslmode` 参数：代码会去掉它并显式关闭证书校验（Supabase pooler 用自签证书）。

## 常用命令

```bash
npm run check                          # ESLint + tsc
npm run build
npm run db:generate                    # 改完 schema 后生成迁移
npm run db:migrate -- drizzle/xxx.sql
npm run user:reset -- <email> <新密码>
npm run user:delete -- <email>         # 删除账号及其全部收藏
```

## 部署到 Vercel

1. Vercel 项目已连接本仓库，推送到 `master` 即触发构建。
2. 在 Project Settings → Environment Variables 配置 `DATABASE_URL` 与 `SIGNUP_INVITE_CODE`（Production / Preview 都建议配置）。
3. 首次部署前在本地对同一个数据库执行一次迁移。

## 安全说明

- 早期提交曾包含 `.env.local`（数据库密码、service role key、JWT secret）。这些密钥应视为已泄露，需要到 Supabase 轮换，并同步更新本地与 Vercel 的环境变量。
- 本应用只用 Postgres 连接串，`SUPABASE_ANON_KEY` / `SERVICE_ROLE_KEY` / `JWT_SECRET` 不需要配置到 Vercel。
