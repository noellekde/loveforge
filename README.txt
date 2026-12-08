LoveForge website
=================
Files: index.html, games.html, blog.html, post.html, admin.html (+ style.css, site.js, home.js, games.js, admin.js, assets/)

Host: upload the whole folder to any static host (GitHub Pages works). Open it through http(s), not by double-clicking the file,
because Google sign-in does not work from file:// addresses.

1. Download button: edit DOWNLOAD_URL at the top of site.js.
   Default is "dist/lfs.exe" (the dist folder next to the website). For a GitHub release use
   https://github.com/YOU/REPO/releases/latest/download/lfs.exe
2. Games come live from your Firebase project (loveforgelua1). Games, likes and featured are public to read.
3. Blog + admin login:
   - Publish the new firestore.rules (it adds a "posts" collection: anyone reads, only admins write).
   - In the Firebase console: Authentication > Settings > Authorized domains > add the domain the site lives on
     (for GitHub Pages: YOURNAME.github.io). "localhost" is already allowed for testing.
   - To test on your own computer: double-click serve.bat (needs Node.js), then use http://localhost:8080/admin.html.
   Open admin.html and press "Log in with LoveForge". Admins are the same people as in the app (the two owner emails,
     plus anyone added in the app's Admin panel). Everyone else sees "not an admin".
4. Branding: replace assets/logo.png and assets/favicon.png.
