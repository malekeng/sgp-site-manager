// The safety page has two tabs; the address (#forms) says which one is open.
function sgpSafetyTab(hash) {
  return hash === '#forms' ? 'forms' : 'trainings';
}

function sgpSafetyTabs() {
  const tabs = { trainings: ['tabTrainings', 'panelTrainings'], forms: ['tabForms', 'panelForms'] };
  const show = name => {
    for (const [key, [tab, panel]] of Object.entries(tabs)) {
      document.getElementById(tab).setAttribute('aria-selected', String(key === name));
      document.getElementById(panel).hidden = key !== name;
    }
  };
  for (const [key, [tab]] of Object.entries(tabs)) {
    document.getElementById(tab).addEventListener('click', () => {
      history.replaceState(null, '', key === 'forms' ? '#forms' : location.pathname + location.search);
      show(key);
    });
  }
  window.addEventListener('hashchange', () => show(sgpSafetyTab(location.hash)));
  show(sgpSafetyTab(location.hash));
}
