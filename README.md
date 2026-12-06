# ARISE

A leveling-System fitness app for iPhone. Installable web app, free, no accounts. Data is saved on the phone (export a backup from More).

## Run it on your Mac
```
npm install
npm run dev
```
Open the "Network" URL it prints on your iPhone (same Wi-Fi) to try it.

## Update the live app
```
npm run deploy
```
Builds and pushes to the `gh-pages` branch. Live at https://ceased18.github.io/arise/ about a minute later. Close and reopen the home-screen app to pick up the new version.

## Install on iPhone
Open https://ceased18.github.io/arise/ in Safari > Share > **Add to Home Screen**. Use it from the icon, not a Safari tab: iOS can clear storage for websites you haven't opened in a while, but not for home-screen apps.
