-- 1205 乐器emoji自托管批:users.instrument_category 脏值归一
-- 实测对账(1205 Mac 跑批前 COUNT,生产):
--   11键内 1105 行正常;脏值 12 行 = string×5, 吉他×1, piano×1, 打击乐×1, 未设置×1, 空串×3
--   木吉他/鼓·小打(1127 档案记的历史脏值)生产实测 0 行,已不存在,无需处理
--   work_authors.instruments 快照 37 行全部在枚举内,零脏值
-- 归一方向:「吉他」按大众语境归原声吉他(欢哥可改电吉他);
--   「未设置」/空串归空串 ''(列有 NOT NULL 约束,判例=NOT NULL 置空串;渲染层空串落 emoji 兜底)
--   首跑踩坑留档:曾写 NULL 被 NOT NULL 约束拒绝,事务整体 ROLLBACK 零副作用
BEGIN;

UPDATE users SET instrument_category = '弦乐'    WHERE instrument_category = 'string';
UPDATE users SET instrument_category = '原声吉他' WHERE instrument_category = '吉他';
UPDATE users SET instrument_category = '键盘乐器' WHERE instrument_category = 'piano';
UPDATE users SET instrument_category = '打击乐器' WHERE instrument_category = '打击乐';
UPDATE users SET instrument_category = ''        WHERE instrument_category IN ('未设置', '');

-- 验证:应返回 0 行(空串=设计接受态,渲染层 emoji 兜底,不算脏值)
SELECT instrument_category, COUNT(*) FROM users
 WHERE instrument_category <> ''
   AND instrument_category NOT IN
       ('原声吉他','电吉他','贝斯','打击乐器','键盘乐器','主唱','弦乐','管乐','民乐','其他','听众')
 GROUP BY instrument_category;

COMMIT;
