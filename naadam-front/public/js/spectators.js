// Shared SVG people for the stadium and phone demo. A mixed crowd, with some
// deel and traditional hats alongside jackets, shirts, caps and uncovered heads.
export function spectatorLook(index) {
  const choice = (index * 37 + 11) % 100;
  return {deel: choice < 38, hat: choice < 26, cap: choice >= 38 && choice < 54};
}

export function spectatorClothes(index) {
  const {deel} = spectatorLook(index);
  const cloth = 'var(--fan-shirt, #779599)';
  return deel
    ? `<path d="M-5-1Q-9 0-10 6L-11 16Q0 19 11 16L10 6Q9 0 5-1Z" fill="${cloth}" stroke="#253b3c" stroke-width=".8"/>
       <path d="M-3-1 3 4 5 15M-2-1 3 2 5-1" fill="none" stroke="#e4bf75" stroke-width="1.1" stroke-linejoin="round"/>
       <path d="M-9.8 9H9.8v2.7H-9.8Z" fill="#d9af66"/><path d="M5 11v6" stroke="#c59145" stroke-width="1.6"/>`
    : `<path d="M-5-1Q-9 0-9 5V13Q0 16 9 13V5Q9 0 5-1Z" fill="${cloth}" stroke="#253b3c" stroke-width=".8"/>
       <path d="M-3-1q3 6 6 0" fill="none" stroke="#e5dcc6" stroke-width="1.3"/>`;
}

export function spectatorFace(index, mouth = 1) {
  const {hat, cap} = spectatorLook(index);
  const skin = 'var(--fan-skin, #e7ba91)';
  const crown = ['#a5473c', '#42647a', '#957140'][index % 3];
  const headwear = hat
    ? `<path d="M-6.5-13Q-4-20 0-22Q4-20 6.5-13Z" fill="${crown}" stroke="#e6c57d" stroke-width=".7"/>
       <path d="M0-21v8m-3-2 3-4 3 4" fill="none" stroke="#e6c57d" stroke-width=".9"/>
       <path d="M-8-13q8-4 16 0l-1.5 3q-6.5-2-13 0Z" fill="#253747" stroke="#e6c57d" stroke-width=".65"/>
       <circle cy="-22.5" r="1.3" fill="#f2cf80"/>`
    : cap ? `<path d="M-6-11q0-7 8-5 5 1 5 5l4 1q-4 3-11 0Z" fill="#b8c3b4" stroke="#263c42" stroke-width=".8"/>` : '';
  return `<circle cx="-5.5" cy="-6" r="1.5" fill="${skin}"/><circle cx="5.5" cy="-6" r="1.5" fill="${skin}"/>
    <circle cy="-7" r="5.7" fill="${skin}" stroke="#684a39" stroke-width=".6"/>
    <path d="M-5.6-8.5q-1-7 5.6-5.5 6.7-1.5 5.6 5.5L3-10l-2-1-3.5 2Z" fill="#302b2a"/>
    <path d="M-2.1-6.7h.1m4 0h.1" stroke="#3a2b25" stroke-width="1.25" stroke-linecap="round"/>
    <ellipse class="wt-fan-mouth" cy="-3.5" rx="1.5" ry="${mouth}" fill="#51362b"/>
    ${headwear}`;
}
