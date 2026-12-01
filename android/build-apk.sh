#!/usr/bin/env bash
# Gera android/porto-palmeira.apk: copia o jogo para assets/www, empacota com Apktool e assina (chave de debug).
# Precisa de Java 17+ e, na primeira vez, internet para baixar do GitHub:
#   Apktool 2.10.0 (empacotador + aapt2) e uber-apk-signer 1.3.0 (zipalign + assinatura).
set -euo pipefail
cd "$(dirname "$0")"
TOOLS="${TOOLS:-.tools}"; mkdir -p "$TOOLS"
[ -f "$TOOLS/apktool.jar" ] || curl -sSL -o "$TOOLS/apktool.jar" https://github.com/iBotPeaches/Apktool/releases/download/v2.10.0/apktool_2.10.0.jar
[ -f "$TOOLS/signer.jar" ] || curl -sSL -o "$TOOLS/signer.jar" https://github.com/patrickfav/uber-apk-signer/releases/download/v1.3.0/uber-apk-signer-1.3.0.jar
[ -d app/res/mipmap-xxxhdpi ] || python3 make_icon.py app/res
rm -rf app/assets && mkdir -p app/assets/www
cp -r ../index.html ../src ../vendor ../assets app/assets/www/
rm -rf build && mkdir -p build
java -jar "$TOOLS/apktool.jar" b app -o build/unsigned.apk --frame-path "$TOOLS/framework"
java -jar "$TOOLS/signer.jar" -a build/unsigned.apk -o build --allowResign
mv build/unsigned-aligned-debugSigned.apk porto-palmeira.apk
rm -rf app/assets
echo "APK: $(pwd)/porto-palmeira.apk"
