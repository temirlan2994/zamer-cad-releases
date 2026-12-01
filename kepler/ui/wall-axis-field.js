// Illustrated wall-axis selector. Values keep the existing wall geometry API.
const choices = [
  {value:'left',label:'Наружная поверхность',line:4},
  {value:'center',label:'По центру',line:12},
  {value:'right',label:'Внутренняя поверхность',line:20},
];

window.addEventListener('resize',()=>{
  for(const menu of document.querySelectorAll('.wall-axis-menu:popover-open')) menu.hidePopover();
});

function icon(value) {
  const y = choices.find(choice=>choice.value===value)?.line || 12;
  return `<svg class="wall-axis-icon" viewBox="0 0 24 24" width="22" height="22" fill="none" aria-hidden="true">
    <path d="M3 4h18v16H3z" fill="var(--surface-2)" stroke="currentColor" stroke-width="1"/>
    <path d="m3 9 5-5M3 14 13 4M3 19 18 4M7 20 21 6M12 20l9-9M17 20l4-4" stroke="currentColor" stroke-width=".65" opacity=".55"/>
    <path d="M1 ${y}h22" stroke="currentColor" stroke-width="2.2"/>
  </svg>`;
}

export function wallAxisField(id, value = 'center', label = 'Ось') {
  const selected = choices.find(choice=>choice.value===value) || choices[1];
  return `<div class="prop-field wall-axis-field"><span id="${id}-label">${label}</span>
    <button id="${id}" class="wall-axis-trigger" type="button" role="combobox" value="${selected.value}"
      aria-haspopup="listbox" aria-expanded="false" aria-controls="${id}-menu" aria-labelledby="${id}-label ${id}-value">
      <span class="wall-axis-current">${icon(selected.value)}<span id="${id}-value">${selected.label}</span></span>
      <svg width="12" height="12" viewBox="0 0 12 12" fill="none" stroke="currentColor" aria-hidden="true"><path d="m3 4.5 3 3 3-3"/></svg>
    </button>
    <div id="${id}-menu" class="wall-axis-menu" popover="auto" role="listbox" aria-labelledby="${id}-label">
      ${choices.map(choice=>`<button type="button" role="option" tabindex="-1" data-axis-value="${choice.value}"
        aria-selected="${choice.value===selected.value}">${icon(choice.value)}<span>${choice.label}</span></button>`).join('')}
    </div></div>`;
}

export function bindWallAxisField(root, id) {
  const trigger = root.querySelector(`#${id}`);
  const menu = root.querySelector(`#${id}-menu`);
  const options = [...menu.querySelectorAll('[data-axis-value]')];
  const isOpen = () => menu.matches(':popover-open');
  const close = (restoreFocus = true) => {
    menu.hidePopover(); trigger.setAttribute('aria-expanded','false');
    if(restoreFocus) trigger.focus({preventScroll:true});
  };
  const open = () => {
    menu.showPopover(); trigger.setAttribute('aria-expanded','true');
    const anchor = trigger.getBoundingClientRect();
    const box = menu.getBoundingClientRect();
    menu.style.left = `${Math.max(8,Math.min(anchor.left,innerWidth-box.width-8))}px`;
    menu.style.top = `${Math.max(8,anchor.bottom+box.height+4>innerHeight-8?anchor.top-box.height-4:anchor.bottom+4)}px`;
    options.find(option=>option.dataset.axisValue===trigger.value)?.focus({preventScroll:true});
  };
  menu.addEventListener('toggle',()=>trigger.setAttribute('aria-expanded',String(isOpen())));
  trigger.addEventListener('click',()=>isOpen()?close():open());
  trigger.addEventListener('keydown',event=>{
    if(['ArrowDown','ArrowUp','Home','End'].includes(event.key)){
      event.preventDefault();event.stopPropagation();open();
      if(event.key==='Home')options[0].focus();
      if(event.key==='End')options.at(-1).focus();
    } else if(['Enter',' ','Escape'].includes(event.key)) {
      event.stopPropagation();
      if(event.key==='Escape'){event.preventDefault();if(isOpen())close();}
    }
  });
  menu.addEventListener('keydown',event=>{
    // Menu navigation must not finish the active wall chain.
    event.stopPropagation();
    const index = options.indexOf(document.activeElement);
    if(['ArrowDown','ArrowUp','Home','End'].includes(event.key)){
      event.preventDefault();
      const next = event.key==='Home'?0:event.key==='End'?options.length-1:(index+(event.key==='ArrowDown'?1:-1)+options.length)%options.length;
      options[next].focus();
    } else if(event.key==='Escape') {event.preventDefault();close();}
    else if(event.key==='Tab')close(false);
  });
  for(const option of options)option.addEventListener('click',()=>{
    const value = option.dataset.axisValue;
    const selected = choices.find(choice=>choice.value===value);
    trigger.value = value;
    trigger.querySelector('.wall-axis-current').innerHTML = `${icon(value)}<span id="${id}-value">${selected.label}</span>`;
    for(const item of options)item.setAttribute('aria-selected',String(item===option));
    close();
    trigger.dispatchEvent(new Event('change',{bubbles:true}));
  });
}
