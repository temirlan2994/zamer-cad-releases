// Keep historical type IDs intact; present purpose and opening mechanism separately.
export function openingTypeGroups(types) {
  const groups = [
    { id: 'window', title: 'Окна · способ открывания', entries: [] },
    { id: 'panoramic', title: 'Панорамное и высокое остекление', entries: [] },
    { id: 'glazed', title: 'Двери с боковым остеклением', entries: [] },
    { id: 'balcony', title: 'Балконные блоки', entries: [] },
  ];
  const labels = { standard: 'Окно с рамой', sliding: 'Раздвижное окно', 'glazed-swing': 'Распашная дверь с остеклением', 'glazed-double': 'Две распашные двери с остеклением', 'glazed-sliding': 'Раздвижная дверь с остеклением' };
  for (const [id, title] of Object.entries(types)) {
    const group = id.startsWith('balcony-') ? 3 : id.startsWith('glazed-') ? 2 : ['panoramic', 'french', 'clerestory', 'lift-slide'].includes(id) ? 1 : 0;
    groups[group].entries.push({ id, title: labels[id] || title });
  }
  return groups.filter((group) => group.entries.length);
}
