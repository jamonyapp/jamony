#!/bin/bash
# jamony web 全量构建(T0 铁律:rm .next 后全量——弗兰肯斯坦判例:增量 build 新旧 chunk 共存,客户端缓存旧 HTML 会一直加载旧码)
# 产物守卫:BUILD_ID 缺失即 exit 9(1205 deploy 事故判例:产物存在才许动手)
# 用法: deploy/build-web.sh
set -e
REPO="$(cd "$(dirname "$0")/.." && pwd)"
cd "$REPO/web"
rm -rf .next
npm run build
if [ ! -f .next/BUILD_ID ]; then echo "FATAL: BUILD_ID 缺失,产物不完整,禁止部署"; exit 9; fi
echo "BUILD OK: $(cat .next/BUILD_ID)"
