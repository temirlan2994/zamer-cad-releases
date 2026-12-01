// Display settings belong to the active view and remain available while an
// object is selected. The existing controls and storage handlers are reused.
import { bindViewSettings, viewAppearanceSettingsHtml, viewDisplaySettingsHtml } from './props-views.js';

export function bindViewDisplayMenu() {
  bindSettingsMenu('viewDisplay', viewDisplaySettingsHtml);
  bindSettingsMenu('viewAppearance', viewAppearanceSettingsHtml);
}

function bindSettingsMenu(id, settingsHtml) {
  const trigger = document.getElementById(`${id}Toggle`);
  if (!trigger || trigger.dataset.bound) return;
  trigger.dataset.bound = 'true';
  const menu = document.getElementById(`${id}Menu`);
  const body = document.getElementById(`${id}Body`);
  const isOpen = () => menu.matches(':popover-open');
  const close = (focus = false) => {
    if(isOpen()) menu.hidePopover();
    trigger.setAttribute('aria-expanded','false');
    if(focus)trigger.focus({preventScroll:true});
  };
  function position() {
    const rect = trigger.getBoundingClientRect();
    const box = menu.getBoundingClientRect();
    menu.style.left = `${Math.max(8,Math.min(rect.right-box.width,innerWidth-box.width-8))}px`;
    menu.style.top = `${rect.bottom+6}px`;
  }
  function render() {
    const focused = body.contains(document.activeElement) ? document.activeElement : null;
    // Live range updates must keep the same input under the mouse/thumb.
    if (focused?.type === 'range') return;
    const focusId = focused?.id;
    const name = focused?.name;
    const value = focused?.value;
    body.innerHTML = settingsHtml();
    bindViewSettings(body,render);
    const replacement = focusId ? body.querySelector(`#${CSS.escape(focusId)}`)
      : name ? [...body.querySelectorAll('input')].find(input=>input.name===name&&input.value===value) : null;
    replacement?.focus({preventScroll:true});
    if(isOpen()) position();
  }
  function sync() {
    trigger.hidden = !settingsHtml();
    if(trigger.hidden)close();
  }
  trigger.addEventListener('click',()=>{
    if(isOpen()){close();return;}
    render();menu.showPopover();position();
    trigger.setAttribute('aria-expanded','true');
    body.querySelector('select, input, button')?.focus({preventScroll:true});
  });
  menu.addEventListener('toggle',()=>trigger.setAttribute('aria-expanded',String(isOpen())));
  menu.addEventListener('keydown',event=>{
    if(event.key==='Escape'){event.preventDefault();event.stopPropagation();close(true);}
  });
  document.getElementById(`${id}Close`).addEventListener('click',()=>close(true));
  document.addEventListener('kepler:view',()=>{close();sync();});
  document.addEventListener('kepler:project-change',()=>{sync();if(isOpen())render();});
  document.addEventListener('kepler:project-replaced',()=>{close();sync();});
  window.addEventListener('resize',()=>{if(isOpen())position();});
  sync();
}
