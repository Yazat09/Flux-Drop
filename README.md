# FluxDrop — Native Desktop File Transfer Software

Instant, private, two-way drag-and-drop file transfer between your **phone** and **PC/Mac** over local Wi-Fi — created by **Yajat Bhavsar**.

Built with **Electron (JavaScript / Node.js)** — **100% zero Python**. Installs and runs just like commercial desktop software with a full Windows Setup Wizard (`FluxDrop-Setup.exe`), macOS disk image (`FluxDrop-macOS.dmg`), and Linux `AppImage`.

## Software Highlights
- **Real Installer & Native Experience:** Full Windows Setup Wizard (choose install folder, Desktop & Start Menu shortcuts, uninstaller), integrated native titlebar, System Tray icon, and desktop arrival notifications.
- **Zero Dependencies Required by Users:** Works on any Windows, Mac, or Linux computer out of the box.
- **Instant QR Pairing:** Scan the QR code inside the app with your iPhone or Android camera on the same Wi-Fi — connects immediately with no mandatory PIN.
- **Zero-Click Auto-Save:** Files and entire folders sent from your phone stream directly into your chosen computer folder (preserving subfolder structure).
- **Pro Workspace Tools:** Live Peak Speed & Session Volume, filename filter, List/Grid views, native **Show in Explorer/Finder**, `Ctrl+V` screenshot/text paste, batch **ZIP All**, Clipboard beam, and 3 themes (**Midnight Pro**, **Aurora Prism**, **Studio Light**).

## Download Ready-to-Install Software
1. Open the **Releases** page on the right side of this GitHub repository.
2. Download the installer for your computer:
   - **Windows:** `FluxDrop-Setup-5.0.0.exe` (or `FluxDrop-Portable-5.0.0.exe`)
   - **macOS:** `FluxDrop-macOS-5.0.0.dmg`
   - **Linux:** `FluxDrop-Linux-5.0.0.AppImage`
3. Run the installer, launch **FluxDrop**, and scan the QR code with your phone.

## Auto-Build All Installers on GitHub (Free)
1. Upload all files from this project to your GitHub repository.
2. Open the **Actions** tab → click **Build FluxDrop Installers (Win / Mac / Linux)** → click **Run workflow**.
3. Wait ~4 minutes — GitHub automatically compiles and attaches the Windows Setup `.exe`, Windows Portable `.exe`, macOS `.dmg`, and Linux `.AppImage` to your **Releases** page.

## Local Build (Optional)
```bash
npm install
npm run dist
```

## Author
Created by **Yajat Bhavsar**.

## License
MIT License
