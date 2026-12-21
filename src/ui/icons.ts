const line = (box: string, path: string) =>
  `<svg class="icon" viewBox="${box}" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${path}</svg>`;

/** Dashboard symbols follow the standard ones found in real cars. */
export const icons = {
  /** A circled P between two brake shoes. */
  parkingBrake: line('0 0 36 28', '<circle cx="18" cy="14" r="9"/><path d="M15.8 18.6V9.4h3.1a2.8 2.8 0 0 1 0 5.6h-3.1M7 5.2a14 14 0 0 0 0 17.6M29 5.2a14 14 0 0 1 0 17.6"/>'),
  /** Dipped beam: a lamp with its rays angled down at the road. */
  lowBeam: line('0 0 36 28', '<path d="M19.5 5C27.5 5 31 9.4 31 14s-3.5 9-11.5 9c-1.9-5.6-1.9-12.4 0-18ZM13.8 6.2 5 9M13 11.700l-8.8 2.800M13 17.2 4.2 20M13.8 22.7 5 25.5"/>'),
  /** Windscreen with a wiper. */
  wiper: line('0 0 36 28', '<path d="M4.5 9.500C12.5 4 23.5 4 31.5 9.500l-4.2 12c-5.6-2.6-13-2.6-18.6 0ZM18 23.5 12 10.5"/><circle cx="18" cy="24" r="1.2"/>'),
  /** Half sun, half dark. */
  dayNight: line('0 0 36 28', '<circle cx="18" cy="14" r="5.5"/><path d="M18 8.5a5.5 5.5 0 0 1 0 11Z" fill="currentColor"/><path d="M18 2.500v1.500M18 24v1.500M6.5 14H8M28 14h1.500M9.9 5.9 11 7M25 21l1.1 1.100M9.9 22.1 11 21M25 7l1.1-1.1"/>'),
  mute: line('0 0 36 28', '<path d="M7 11h4.500l6-5v16l-6-5H7ZM23 11l6 6M29 11l-6 6"/>'),
  miniature: line('0 0 36 28', '<path d="M6 5h24M6 23h24" opacity="0.5"/><path d="M8 18v-4l3-.8 2.6-3.700h7l3.4 3.7 4 .8v4Z"/><circle cx="13" cy="18" r="1.8"/><circle cx="23" cy="18" r="1.8"/>'),
  /** A joystick with an arrow to the right. */
  stickRight: line('0 0 36 28', '<circle cx="13" cy="14" r="9"/><circle cx="13" cy="14" r="3.6" fill="currentColor"/><path d="M26 14h6.500M29.5 10.500l3.500 3.500-3.500 3.500"/>'),
  volume: line('0 0 24 24', '<path d="M4 9.500h3.500l5-4.200v13.400l-5-4.200H4ZM16 9a4.2 4.2 0 0 1 0 6M18.6 6.300a8 8 0 0 1 0 11.4"/>'),
  music: line('0 0 24 24', '<circle cx="7" cy="17.5" r="2.7"/><circle cx="17" cy="15.5" r="2.7"/><path d="M9.7 17.500V6.500l10-2v11"/>'),
  wheel: line('0 0 24 24', '<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="2.3"/><path d="M3.8 10.5 9.7 12M20.2 10.5 14.3 12M12 14.300v6.2"/>'),
  wind: line('0 0 24 24', '<path d="M3 9h10.500a2.7 2.7 0 1 0-2.6-3.500M3 13h15a2.8 2.8 0 1 1-2.7 3.600M3 17h7.5"/>'),
  play: line('0 0 24 24', '<path d="M8 5.500v13l10.5-6.500Z" fill="currentColor"/>'),
  flag: line('0 0 24 24', '<path d="M6 20.500v-16M6 5c4-2 7 2 12 0v8.500c-5 2-8-2-12 0"/>'),
  home: line('0 0 24 24', '<path d="M4 11.5 12 5l8 6.500M6.5 10v9h11v-9"/>'),
  /** A speech bubble with a spark. */
  ai: line('0 0 24 24', '<path d="M4 5.500h16v11h-9l-4.500 3.500v-3.500H4Z"/><path d="M12 7.800l1 2.200 2.200 1-2.200 1-1 2.200-1-2.200-2.200-1 2.200-1Z" fill="currentColor" stroke-width="1"/>'),
  view: line('0 0 24 24', '<path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12Z"/><circle cx="12" cy="12" r="2.8"/>'),
  photo: line('0 0 24 24', '<path d="M4 8h3.500L9 5.500h6L16.5 8H20a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1Z"/><circle cx="12" cy="13" r="3.3"/>'),
  reset: line('0 0 24 24', '<path d="M5 12a7 7 0 1 0 2.2-5.1"/><path d="M4.5 4.500v4h4"/>'),
};
