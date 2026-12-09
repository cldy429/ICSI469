import {access, rm, mkdir, copyFile} from 'node:fs/promises';

await access(new URL('../public/index.html', import.meta.url));
// Tournament state is streamed by the backend; remove the obsolete one-minute fallback.
await rm(new URL('../public/js/wrestling-demo.js', import.meta.url), {force: true});
await mkdir(new URL('../public/vendor/', import.meta.url), {recursive: true});
await copyFile(new URL('../node_modules/qrcode-generator/dist/qrcode.mjs', import.meta.url), new URL('../public/vendor/qrcode.mjs', import.meta.url));
console.log('Frontend ready in naadam-front/public');
