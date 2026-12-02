import {access, rm} from 'node:fs/promises';

await access(new URL('../public/index.html', import.meta.url));
// Tournament state is streamed by the backend; remove the obsolete one-minute fallback.
await rm(new URL('../public/js/wrestling-demo.js', import.meta.url), {force: true});
console.log('Frontend ready in naadam-front/public');
