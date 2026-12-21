import { touchConfig } from '../config/touch';
import { stickToDrive } from '../core/stick';
import type { DriveKeys } from '../vehicle/DriveInput';
import { icons } from './icons';
import { onTap } from './onTap';

export interface TouchHooks {
  onCamera(): void;
  onPhoto(): void;
  onReset(): void;
  onHeadlights(): void;
}

export type TouchMode = 'drive' | 'photo' | 'hidden';

/**
 * On-screen joystick and buttons. They show on touch screens,
 * and swap with the keyboard hints on devices that have both.
 */
export class TouchControls {
  private readonly root = document.createElement('div');
  private readonly zone: HTMLElement;
  private readonly stick: HTMLElement;
  private readonly knob: HTMLElement;
  private readonly brake: HTMLElement;
  private readonly lights: HTMLElement;
  private mode: TouchMode = 'hidden';
  private stickId: number | null = null;
  private brakeId: number | null = null;
  private centreX = 0;
  private centreY = 0;
  private x = 0;
  private y = 0;

  constructor(parent: HTMLElement, hooks: TouchHooks) {
    this.root.className = 'touch-controls';
    this.root.dataset.mode = this.mode;
    this.root.innerHTML = `
      <div class="stick-zone"><div class="stick"><i></i></div></div>
      <button class="touch-brake" aria-label="Handbrake">${icons.parkingBrake}</button>
      <button class="touch-lights" aria-label="Headlights" aria-pressed="false">${icons.lowBeam}</button>
      <div class="touch-tools">
        <button data-tool="onReset" aria-label="Reset car">${icons.reset}</button>
        <button data-tool="onCamera" aria-label="Change camera">${icons.view}</button>
        <button data-tool="onPhoto" aria-label="Photo mode">${icons.photo}</button>
      </div>
      <button class="touch-done">Done</button>`;
    parent.append(this.root);
    this.zone = this.root.querySelector('.stick-zone')!;
    this.stick = this.root.querySelector('.stick')!;
    this.knob = this.root.querySelector('.stick i')!;
    this.brake = this.root.querySelector('.touch-brake')!;
    this.lights = this.root.querySelector('.touch-lights')!;

    for (const button of this.root.querySelectorAll<HTMLElement>('[data-tool]')) {
      onTap(button, () => hooks[button.dataset.tool as keyof TouchHooks]());
    }
    onTap(this.lights, () => hooks.onHeadlights());
    onTap(this.root.querySelector('.touch-done')!, () => hooks.onPhoto());

    this.zone.addEventListener('pointerdown', (e) => this.grab(e));
    this.brake.addEventListener('pointerdown', (e) => {
      this.brakeId = e.pointerId;
      this.brake.classList.add('held');
    });
    window.addEventListener('pointermove', (e) => e.pointerId === this.stickId && this.push(e));
    for (const event of ['pointerup', 'pointercancel'] as const) {
      window.addEventListener(event, (e) => {
        if (e.pointerId === this.stickId) this.releaseStick();
        if (e.pointerId === this.brakeId) this.releaseBrake();
      });
    }
    window.addEventListener('blur', () => this.release());
    // A long press would otherwise open the browser's menu.
    this.root.addEventListener('contextmenu', (e) => e.preventDefault());

    const use = (touch: boolean) => document.body.classList.toggle('touch', touch);
    use(window.matchMedia('(hover: none) and (pointer: coarse)').matches);
    window.addEventListener('pointerdown', (e) => e.pointerType === 'touch' && use(true), true);
    window.addEventListener('keydown', (e) => {
      // A phone's own keyboard sends these too.
      if (e.target instanceof HTMLInputElement && e.target.type === 'text') return;
      this.release();
      use(false);
    });
  }

  setMode(mode: TouchMode): void {
    if (mode === this.mode) return;
    this.mode = mode;
    this.root.dataset.mode = mode;
    this.release();
  }

  /** Swaps the whole touch layout, for steering with the right thumb. */
  setStickRight(right: boolean): void {
    document.body.classList.toggle('stick-right', right);
  }

  setHeadlights(on: boolean): void {
    this.lights.setAttribute('aria-pressed', String(on));
  }

  read(): DriveKeys {
    return { ...stickToDrive(this.x, this.y), handbrake: Number(this.brakeId !== null) };
  }

  /** The stick centres itself under the thumb, so there is no need to look for it. */
  private grab(e: PointerEvent): void {
    if (this.stickId !== null) return;
    this.stickId = e.pointerId;
    this.centreX = e.clientX;
    this.centreY = e.clientY;
    const zone = this.zone.getBoundingClientRect();
    this.stick.style.left = `${e.clientX - zone.left}px`;
    this.stick.style.top = `${e.clientY - zone.top}px`;
    this.stick.classList.add('held');
  }

  private push(e: PointerEvent): void {
    const dx = (e.clientX - this.centreX) / touchConfig.radius;
    const dy = (e.clientY - this.centreY) / touchConfig.radius;
    const scale = 1 / Math.max(1, Math.hypot(dx, dy));
    this.x = dx * scale;
    this.y = -dy * scale;
    this.moveKnob();
  }

  private release(): void {
    this.releaseStick();
    this.releaseBrake();
  }

  private releaseStick(): void {
    this.stickId = null;
    this.x = this.y = 0;
    this.stick.style.left = this.stick.style.top = '';
    this.stick.classList.remove('held');
    this.moveKnob();
  }

  private releaseBrake(): void {
    this.brakeId = null;
    this.brake.classList.remove('held');
  }

  private moveKnob(): void {
    const { radius } = touchConfig;
    this.knob.style.transform = `translate(${this.x * radius}px, ${-this.y * radius}px)`;
  }
}
