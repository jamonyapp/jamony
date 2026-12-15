-- 1215 用户画像(admin BFF): jamony_admin 对画像聚合涉及的表补 SELECT 权限
-- 事故实证: 详情页首访 500, pm2 日志报 permission denied for table chat_messages
-- 同批盘点: 16 张表中 chat_messages/follows 两张漏 GRANT(其余 14 张已有), 一次补齐不踩地鼠
GRANT SELECT ON chat_messages, follows TO jamony_admin;
