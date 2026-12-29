// Tiny progressive enhancement for code panels: reveal + wire copy buttons.
const buttons = document.querySelectorAll<HTMLButtonElement>('[data-copy-target]');

async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const area = document.createElement('textarea');
    area.value = text;
    area.setAttribute('readonly', '');
    area.style.position = 'fixed';
    area.style.opacity = '0';
    document.body.appendChild(area);
    area.select();
    let ok = false;
    try {
      ok = document.execCommand('copy');
    } catch {
      ok = false;
    }
    area.remove();
    return ok;
  }
}

for (const button of buttons) {
  button.hidden = false;
  button.addEventListener('click', async () => {
    const targetId = button.dataset.copyTarget ?? '';
    const target = document.getElementById(targetId);
    const text = target?.querySelector('code')?.textContent ?? '';
    if (!text) return;
    const ok = await copyText(text);
    const original = button.dataset.label ?? button.textContent ?? 'Copy code';
    button.dataset.label = original;
    button.textContent = ok ? 'Copied!' : 'Press Ctrl+C';
    button.classList.toggle('is-copied', ok);
    const status = target?.parentElement?.querySelector<HTMLElement>('[data-copy-status]');
    if (status) status.textContent = ok ? 'Code copied to clipboard.' : 'Copy failed.';
    window.setTimeout(() => {
      button.textContent = original;
      button.classList.remove('is-copied');
      if (status) status.textContent = '';
    }, 1800);
  });
}
