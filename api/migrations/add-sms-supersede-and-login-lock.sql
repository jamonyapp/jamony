-- 1128 验证码加固 + 密码试错锁定持久化(代码 commit 60fd4f8e; 2026-11-28 已在生产库手工执行,以 postgres 身份跑)
-- A1 新码顶旧码显式化(superseded) / B1 发码频控账本化(按 sms_codes 行数推导,需 ip 列+索引) / B2 密码锁定落库(重启不解锁)
-- 全部语句幂等,可重复执行; 新建表即 GRANT(0717 判例)
ALTER TABLE sms_codes ADD COLUMN IF NOT EXISTS superseded boolean NOT NULL DEFAULT false;
ALTER TABLE sms_codes ADD COLUMN IF NOT EXISTS ip text NOT NULL DEFAULT '';
CREATE INDEX IF NOT EXISTS idx_sms_codes_phone_created ON sms_codes(phone, created_at);
CREATE INDEX IF NOT EXISTS idx_sms_codes_ip_created ON sms_codes(ip, created_at);

CREATE TABLE IF NOT EXISTS failed_logins (
  account text PRIMARY KEY,
  fail_count int NOT NULL DEFAULT 0,
  locked_until timestamptz,
  updated_at timestamptz NOT NULL DEFAULT NOW()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON failed_logins TO jamony_api;
