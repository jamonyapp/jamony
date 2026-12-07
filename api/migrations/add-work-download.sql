-- 1207 下载工程(欢哥晚二/晚三拍板·付费体系前置工程)
-- 口径: 发表时一次性决定,发表后不支持更改(全库 works 无编辑端点=无修改路径,发表端点是唯一写入口)
-- 默认 FALSE: 存量作品与未勾选的新发表一律不开
--   开 = 全员(登录用户)可下载,不分免费付费(两轴正交,不碰 checkEntitlement)
--   关 = 仅参与者可下载(user_id ∈ work_authors;含匿名乐手=身份层雪花恒在;发表人无分轨亦不放行=发表动作零加权)
-- 列级改动继承表权限,无需 GRANT(0717 判例只涉新表)
ALTER TABLE works ADD COLUMN IF NOT EXISTS allow_public_download BOOLEAN NOT NULL DEFAULT FALSE;
