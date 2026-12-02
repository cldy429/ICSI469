// Shared line icons for the three Naadam disciplines.
const paths = {
  wrestling: '<circle cx="9" cy="7" r="2.5"/><circle cx="23" cy="7" r="2.5"/><path d="m7 12 6 3 3-3 3 3 6-3M9 11l-3 9 5 3-3 5m15-17 3 9-5 3 3 5M6 20l-3 7m23-7 3 7M12 15l4 5 4-5"/>',
  racing: '<path d="m9 28 2-9-4-3 4-9 5-4 4 3 5 1 3 7-4 4-6-2-2 12M11 7l3 5 7 1m-5-10 1 6m3-3 1 3M5 28h18"/><circle cx="23" cy="11" r=".8" fill="currentColor" stroke="none"/>',
  archery: '<path d="M10 3q17 13 0 26M10 3l6 13-6 13M3 16h25m-5-4 5 4-5 4M4 13l3 3-3 3"/>',
};
export function sportIcon(name, className = '') {
  return `<svg class="na-sport-icon ${className}" viewBox="0 0 32 32" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths[name] ?? ''}</svg>`;
}
export function knotMark(className = '') {
  return `<svg class="na-knot ${className}" viewBox="0 0 48 48" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="miter" aria-hidden="true"><path d="M24 3 45 24 24 45 3 24ZM12 12h24v24H12ZM24 3v12l9 9-9 9-9-9 9-9m21 9H33M24 45V33M3 24h12"/></svg>`;
}
