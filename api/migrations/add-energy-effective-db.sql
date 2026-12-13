-- 1213 四道闸④·参数域终审留档列: energy_audit.effective_db
-- 语义: 有效电平 = 文件区间RMS + 20*log10(轨推子gain) + 20*log10(master) (dB)——推子拉多少导致的最终在场电平
-- 顺序纪律(与清死列「先发 api 再 ALTER」正序相反): 先 ALTER(可空列,旧代码零影响) 再发引用列的 api
ALTER TABLE energy_audit ADD COLUMN IF NOT EXISTS effective_db numeric(8,1);
