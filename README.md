# Baatly: Phase 1 setup (Hinglish)

## Folder
    www/ (index.html, app.js, config.js)
    supabase/schema.sql
    .github/workflows/apk.yml
    package.json, capacitor.config.json, .gitignore

## 1. Supabase (free)
1. https://supabase.com/dashboard par sign in karke New project banayein.
2. SQL Editor mein poora supabase/schema.sql paste karke Run (sirf ek baar). Phir supabase/002_media.sql bhi Run karein.
3. Authentication > Sign In / Providers > Email: "Confirm email" OFF (sirf testing ke liye).
4. Project Settings > API Keys: Project URL aur publishable key copy karein.
5. Acode mein www/config.js mein dono daalein. (Yahi env settings hain.)

## 2. Termux + GitHub
https://github.com/new par khaali repo "baatly" banayein. Zip Download folder mein rakhein.

    pkg update && pkg install git gh unzip
    termux-setup-storage
    cd ~ && unzip storage/downloads/baatly.zip && cd baatly
    gh auth login
    git config --global user.name "Aapka Naam"
    git config --global user.email "aap@example.com"
    git init -b main && git add . && git commit -m "phase 1"
    git remote add origin https://github.com/USERNAME/baatly.git
    git push -u origin main

Acode mein edit karne ke liye folder ko Acode ke "Open folder" se Termux storage chun kar kholein.

## 3. APK
GitHub repo > Actions > Build APK > green tick > Artifacts > baatly-apk download, unzip, install.
Nayi debug APK install na ho to purani uninstall karein (chat server par safe rahti hai).

## 4. Test
Do phone, alag internet (WiFi aur mobile data), do accounts:
search, message, typing, online, unread count, ✓✓, app restart, doosre phone se login.
Error aaye to uska screenshot bhejein. Actions fail ho to laal step ka log bhejein.
