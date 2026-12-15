// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright © 2026 Morten Øien Eriksen
import { el } from './dom.js';
import { pushEscapeLayer, popEscapeLayer } from '../ui/escape-stack.js';

let nextId = 0;

// One open list per dialog. Focus stays in the field while the arrow keys
// move the active option, so typing always edits the search.
export function createSuggestions(dialog, controller, filters) {
  let field, request, timer, selected = -1;
  const list = el('span', null, { role: 'listbox', class: 'mb-suggestions', id: 'mb-suggestions-' + ++nextId });
  const layer = { close, isOpen: () => list.isConnected };
  function close() {
    clearTimeout(timer);
    request?.abort();
    popEscapeLayer(layer);
    list.remove();
    selected = -1;
    field?.setAttribute('aria-expanded', 'false');
    field?.removeAttribute('aria-controls');
    field?.removeAttribute('aria-activedescendant');
  }
  function accept(option) {
    field.value = option.textContent;
    field.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertReplacementText' }));
    if (field.form?.classList.contains('mb-searchbar')) field.form.requestSubmit();
  }
  list.addEventListener('pointerdown', event => event.preventDefault());
  list.addEventListener('click', event => {
    if (event.target.parentElement === list) accept(event.target);
  });
  dialog.signal.addEventListener('abort', close);
  return function attach(input, key) {
    input.setAttribute('role', 'combobox');
    input.setAttribute('aria-autocomplete', 'list');
    input.setAttribute('aria-expanded', 'false');
    input.autocomplete = 'off';
    input.addEventListener('blur', close);
    input.addEventListener('input', event => {
      close();
      field = input;
      if (event.isComposing || event.inputType === 'insertReplacementText' || input.value.trim().length < 3) return;
      timer = setTimeout(async () => {
        request = new AbortController();
        const { signal } = request;
        let names;
        try { names = await controller.suggestions(key, input.value, filters(), signal); }
        catch { return; } // Suggestions never block a manual search.
        if (signal.aborted || document.activeElement !== input || !names.length) return;
        list.replaceChildren(...names.map((name, i) => el('span', name, {
          role: 'option', id: list.id + '-' + i, 'aria-selected': false,
        })));
        list.setAttribute('aria-label', input.getAttribute('aria-label') + ' suggestions');
        input.parentElement.append(list);
        input.setAttribute('aria-controls', list.id);
        input.setAttribute('aria-expanded', 'true');
        pushEscapeLayer(layer);
      }, 250);
    });
    dialog.onInputKey(input, event => {
      if (event.isComposing) return;
      if (event.key === 'Enter') {
        if (selected >= 0) {
          event.preventDefault();
          accept(list.children[selected]);
        } else close();
      } else if (list.isConnected && ['ArrowDown', 'ArrowUp'].includes(event.key)) {
        event.preventDefault();
        const n = list.children.length;
        list.children[selected]?.setAttribute('aria-selected', 'false');
        selected = event.key === 'ArrowDown' ? (selected + 1) % n : selected <= 0 ? n - 1 : selected - 1;
        const option = list.children[selected];
        option.setAttribute('aria-selected', 'true');
        input.setAttribute('aria-activedescendant', option.id);
        option.scrollIntoView({ block: 'nearest' });
      }
    });
  };
}
