-- 清死列：notices.duration_days（0716第1步地基的1/3/7天有效期，同日第7步改为服务端自动时效后成死列）
-- 全项目零代码引用（api/web/electron/admin 均无），仅建表migration留有定义；库内恒为默认值7，有误导性（1204诊断实锤）
-- 有效期真身 = expire_at（服务端算死：线上24h / 线下15天，server.js POST /api/notices）
-- 2026-12-04 欢哥拍板清掉
-- 手动执行：cat drop-notices-duration-days.sql | sudo -u postgres psql -d jamony（/root 下 postgres 无读权限，走 stdin）

ALTER TABLE notices DROP COLUMN IF EXISTS duration_days;
