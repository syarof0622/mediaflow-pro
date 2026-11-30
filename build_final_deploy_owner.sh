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
rm -f deploy-payload/config/storage-config.php
rm -f deploy-payload/config/runtime-config.json

# Buat file storage-config.php default kosong agar end-user tidak perlu repot rename
cp deploy-payload/config/storage-config.example.php deploy-payload/config/storage-config.php
# Legacy configs may contain a browser-shared upload key. The hardened API no
# longer uses it, so never distribute it in an owner deployment archive.
if [ -f deploy-payload/config/runtime-config.json ]; then
  node -e "const fs=require('fs');const p='deploy-payload/config/runtime-config.json';const c=JSON.parse(fs.readFileSync(p,'utf8'));delete c.CPANEL_UPLOAD_KEY;fs.writeFileSync(p,JSON.stringify(c,null,2)+'\\n')"
fi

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

echo "Membuat arsip mediaflow-pro-deploy.tar.gz..."
cd deploy-payload
export COPYFILE_DISABLE=1
tar -czvf ../mediaflow-pro-deploy.tar.gz . > /dev/null
cd ..

rm -rf deploy-payload
echo "HASIL AKHIR ROOT FOLDER (Langsung Ekstrak di cPanel):"
tar -tzf mediaflow-pro-deploy.tar.gz | grep "^[^/]*/\?$" | sort
echo "Selesai!"
