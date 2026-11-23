for (const input of document.querySelectorAll('[data-import-target]')) {
  input.addEventListener('change', async () => {
    const target = document.querySelector(input.dataset.importTarget);
    const file = input.files[0];
    const status = input.parentElement.querySelector('[role=status]');
    if (!file) return;
    if (file.size > Number(input.dataset.maxBytes)) {
      status.textContent = 'File troppo grande.';
      return;
    }
    try {
      target.value = await file.text();
      status.textContent = 'File caricato nella bozza. Salva la revisione per conservarlo.';
    } catch {
      status.textContent = 'Impossibile leggere il file.';
    }
  });
}
