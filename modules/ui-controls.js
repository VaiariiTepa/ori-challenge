/* Contrôles réutilisables : choix exclusifs et focus conservé au rendu. */

export function rememberControlFocus(root) {
  const active = document.activeElement;
  if (!root?.contains(active)) return () => {};
  const value = active.dataset?.value;
  const id = active.id;
  return () => {
    const replacement = [...root.querySelectorAll('button, input, select')]
      .find((el) => id ? el.id === id : value !== undefined && el.dataset.value === value);
    replacement?.focus({ preventScroll: true });
  };
}

export function renderChoicePills(root, items, isSelected, onPick) {
  if (!root) return;
  const restoreFocus = rememberControlFocus(root);
  root.innerHTML = '';
  for (const item of items) {
    const selected = isSelected(item.value);
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'pill' + (selected ? ' selected' : '');
    button.dataset.value = String(item.value);
    button.setAttribute('aria-pressed', String(selected));
    button.textContent = item.label;
    button.addEventListener('click', () => onPick(item.value));
    root.appendChild(button);
  }
  restoreFocus();
}

export function syncRadioGroups(root = document) {
  root.querySelectorAll('[role="radiogroup"]').forEach((group) => {
    const radios = [...group.querySelectorAll('[role="radio"]')].filter((el) => !el.disabled);
    const checked = radios.find((el) => el.getAttribute('aria-checked') === 'true') || radios[0];
    radios.forEach((radio) => { radio.tabIndex = radio === checked ? 0 : -1; });
  });
}

export function initRadioKeyboard(root = document) {
  syncRadioGroups(root);
  root.addEventListener('click', (event) => {
    if (event.target.closest?.('[role="radio"]')) syncRadioGroups(root);
  });
  root.addEventListener('keydown', (event) => {
    const radio = event.target.closest?.('[role="radio"]');
    const group = radio?.closest('[role="radiogroup"]');
    if (!group || !['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End'].includes(event.key)) return;
    const radios = [...group.querySelectorAll('[role="radio"]')].filter((el) => !el.disabled);
    if (!radios.length) return;
    event.preventDefault();
    const at = radios.indexOf(radio);
    const delta = ['ArrowLeft', 'ArrowUp'].includes(event.key) ? -1 : 1;
    const next = event.key === 'Home' ? 0 : event.key === 'End' ? radios.length - 1
      : (at + delta + radios.length) % radios.length;
    radios[next].click();
    syncRadioGroups(root);
    radios[next].focus({ preventScroll: true });
  });
}
