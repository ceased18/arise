# ARISE

A leveling-System fitness app for iPhone. Installable web app, free, no accounts. Data is saved on the phone (export a backup from More).

## Run it on your Mac
```
npm install
npm run dev
```
Open the "Network" URL it prints on your iPhone (same Wi-Fi) to try it.

## Put it on your phone for good (free, GitHub Pages)
1. Create an empty repo on github.com (e.g. `arise`).
2. In this folder: `git remote add origin https://github.com/<you>/arise.git && git push -u origin main`
3. On GitHub: repo Settings > Pages > Source: **GitHub Actions**. The included workflow deploys every push.
4. Open `https://<you>.github.io/arise/` in Safari > Share > **Add to Home Screen**.

Use it from the home-screen icon, not a Safari tab: iOS can clear website storage for sites you don't open for a while, but not for home-screen apps.
