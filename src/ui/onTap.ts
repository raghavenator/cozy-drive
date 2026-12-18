/**
 * Runs `action` on a click or tap. Browsers send no click for a second finger,
 * so plain click handlers would go dead while a thumb is on the joystick.
 */
export function onTap(element: HTMLElement, action: () => void): void {
  element.addEventListener('click', action);
  element.addEventListener('touchend', (e) => {
    // Stops the click that would follow and run the action twice.
    if (e.cancelable) e.preventDefault();
    const { clientX, clientY } = e.changedTouches[0];
    const under = document.elementFromPoint(clientX, clientY);
    if (under && element.contains(under)) action();
  });
}
