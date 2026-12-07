-- 1207 深夜·歌词工程(1126 五点方案补课,欢哥拍板)
-- 口径: 选填(纯器乐/Remix 无词不强填),≤2000 字,pre-wrap 原文存储(不拆行,CRLF 服务端归一为 \n)
-- 发表即冻结(同简介: 作品不可改,错字重发一版);无词=空串,展示层不渲染空区块
-- 机审: 拼进 publishText 数组,引擎内部分块送审(lib/moderation.js 600/片并行取最严)
-- 列级改动继承表权限,无需 GRANT(1207 晚下载列实测判例)
ALTER TABLE works ADD COLUMN IF NOT EXISTS lyrics text NOT NULL DEFAULT '';
