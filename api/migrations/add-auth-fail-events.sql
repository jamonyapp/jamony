-- 1129 登录类失败频控账本化(代码同批提交; 2026-11-29 在生产库手工执行,以 postgres 身份跑)
-- 原 /api/login(每IP 10/时)与 /api/forgot-password(每IP 5/时)的频控是内存计数,pm2 重启即清零——挪库后重启免疫
-- 只记认证失败事件行(401),滚动1小时窗口计数;过期行由6h清理任务删除(留1天);全部语句幂等
CREATE TABLE IF NOT EXISTS auth_fail_events (
  id bigint PRIMARY KEY,              -- 应用层雪花ID(nextId),不用自增序列(免 sequence 授权坑)
  ip text NOT NULL,
  kind text NOT NULL,                 -- login / forgot
  at timestamptz NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_auth_fail_events_ip_kind_at ON auth_fail_events(ip, kind, at);
GRANT SELECT, INSERT, DELETE ON auth_fail_events TO jamony_api;
