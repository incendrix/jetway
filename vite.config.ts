import { defineConfig } from 'vite';

// Vite is the build tool. While you work it runs a local web server that
// reloads the page every time a file changes. `npm run build` packs the
// game into the `dist` folder, ready to put on a website or in an app.
export default defineConfig({
  // './' makes every link in the build relative, so the same build works on
  // GitHub Pages (which serves it from /jetway/) and later inside the
  // iPhone app (which serves it from the phone itself).
  base: './',
});
