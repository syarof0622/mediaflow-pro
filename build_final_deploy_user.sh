#!/bin/bash
echo "Building exactly according to the cPanel requirements..."
rm -rf deploy-payload mediaflow-pro-deploy.tar.gz
mkdir -p deploy-payload

# 1. Copy Frontend Build (dist)
cp -R dist/. deploy-payload/

# 2. Copy PHP API & Config
cp -R api deploy-payload/
cp -R config deploy-payload/
cp -R cron deploy-payload/

# 2.5 HAPUS CONFIG PRIBADI (Agar client dipaksa masuk Onboarding Wizard)
rm -f deploy-payload/config/runtime-config.json deploy-payload/config/storage-config.php

# 3. Create required PHP application folders
mkdir -p deploy-payload/storage
mkdir -p deploy-payload/releases
mkdir -p deploy-payload/logs
mkdir -p deploy-payload/cache
cp storage/.htaccess deploy-payload/storage/.htaccess

# 4. Secure the logs and cache folders as requested
echo "Deny from all" > deploy-payload/logs/.htaccess
echo "Deny from all" > deploy-payload/cache/.htaccess

# 5. BUST CACHE in index.html to bypass Cloudflare
timestamp=$(date +%s)
sed -i.bak -e "s/\.js\"/.js?v=${timestamp}\"/g" deploy-payload/index.html
sed -i.bak -e "s/\.css\"/.css?v=${timestamp}\"/g" deploy-payload/index.html
rm -f deploy-payload/index.html.bak

# 6. Remove macOS junk
find deploy-payload -name "._*" -type f -delete
find deploy-payload -name ".DS_Store" -type f -delete
rm -rf deploy-payload/__MACOSX

echo "Membuat arsip mediaflow-pro-installer.tar.gz (UNTUK KLIEN)..."
cd deploy-payload
export COPYFILE_DISABLE=1
tar -czvf ../mediaflow-pro-installer.tar.gz . > /dev/null
cd ..

rm -rf deploy-payload
echo "HASIL AKHIR ROOT FOLDER (Langsung Ekstrak di cPanel Klien):"
tar -tzf mediaflow-pro-installer.tar.gz | grep "^[^/]*/\?$" | sort
echo "Selesai! Berikan file mediaflow-pro-installer.tar.gz ini ke klien Anda."
