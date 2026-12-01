// Shared commit boundary for object/tool numeric fields. Invalid values remain
// visible for correction and never reach individual geometry handlers.
let bound = false;
export function bindNumericInputs() {
  if (bound) return;
  bound = true;
  let errorSerial = 0;
  const before = new WeakMap();
  const field = (target) => target?.matches?.('input[type="number"]')
    && target.closest('#propsPanel, #toolOptions') ? target : null;
  const clear = (input) => {
    input.setCustomValidity(''); input.removeAttribute('aria-invalid'); input.removeAttribute('aria-errormessage');
    input.parentElement.querySelector('.wb-field-error')?.remove();
  };
  document.addEventListener('focusin', (event) => { const input = field(event.target); if (input && input.getAttribute('aria-invalid') !== 'true') before.set(input, input.value); });
  document.addEventListener('input', (event) => { const input = field(event.target); if (input) clear(input); });
  document.addEventListener('change', (event) => {
    const input = field(event.target);
    if (!input || !document.body.classList.contains('workbench-enabled')) return;
    const validity = input.validity;
    if (!validity.badInput && !validity.rangeUnderflow && !validity.rangeOverflow && !validity.valueMissing) return;
    event.preventDefault(); event.stopImmediatePropagation();
    const message = validity.badInput || validity.valueMissing ? 'Введите число' : `Допустимо ${input.min ? `от ${input.min}` : ''}${input.max ? ` до ${input.max}` : ''}`;
    input.setCustomValidity(message); input.setAttribute('aria-invalid', 'true');
    let error = input.parentElement.querySelector('.wb-field-error');
    if (!error) { error = document.createElement('span'); error.id = `wb-field-error-${++errorSerial}`; error.className = 'wb-field-error'; error.setAttribute('role', 'alert'); input.after(error); }
    input.setAttribute('aria-errormessage',error.id);
    error.textContent = message;
  }, true);
  window.addEventListener('keydown', (event) => {
    const input = field(event.target);
    if (!input || event.key !== 'Escape' || input.getAttribute('aria-invalid') !== 'true') return;
    event.preventDefault(); event.stopImmediatePropagation();
    input.value = before.get(input) ?? input.defaultValue; clear(input); input.blur();
  }, true);
}
