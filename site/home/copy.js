if (navigator.clipboard?.writeText) {
  const status = document.querySelector('#install [role="status"]');

  for (const command of document.querySelectorAll('.command')) {
    const button = command.querySelector('button');
    const code = command.querySelector('code');
    let reset;
    button.hidden = false;

    button.addEventListener('click', async () => {
      clearTimeout(reset);
      status.textContent = '';
      try {
        await navigator.clipboard.writeText(code.textContent);
        button.textContent = 'Copied';
        status.textContent = 'Copied to clipboard.';
      } catch {
        button.textContent = 'Copy failed';
        status.textContent = 'Copy failed. Select the command to copy it.';
      }
      reset = setTimeout(() => {
        button.textContent = 'Copy';
      }, 2500);
    });
  }
}
