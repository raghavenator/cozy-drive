import '@fontsource-variable/nunito';
import './ui/style.css';
import { Game } from './Game';

const game = new Game(
  document.querySelector<HTMLCanvasElement>('#scene')!,
  document.querySelector<HTMLElement>('#ui')!,
);
game.start();

// Handy in the browser console while developing.
if (import.meta.env.DEV) Object.assign(window, { game });
