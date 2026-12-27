import type { KeyboardEvent } from 'react';

/** Arrow keys and Enter move on from a text field to the item before or after it (the menu navigator leaves text fields alone). */
export function leaveFieldWithArrows(e: KeyboardEvent<HTMLInputElement | HTMLTextAreaElement>): void {
  if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp' && e.key !== 'Enter') return;
  const scope = e.currentTarget.closest('[data-nav-scope]');
  if (!scope) return;
  const items = Array.from(scope.querySelectorAll<HTMLElement>('[data-focusable]')).filter((el) => !(el as HTMLButtonElement).disabled);
  const i = items.indexOf(e.currentTarget);
  const next = items[e.key === 'ArrowUp' ? i - 1 : i + 1];
  if (next) {
    e.preventDefault();
    next.focus();
  }
}
