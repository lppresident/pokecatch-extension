(() => {
  if (new URLSearchParams(location.search).has("inlineRun")) return;
  const site = 'https://lppresident.github.io/pokecatch-extension';
  const installed = chrome.runtime.getManifest().version;
  const status = document.querySelector('#update-status');
  const check = document.querySelector('#check-update');
  const download = document.querySelector('#download-update');
  const instructions = document.querySelector('#update-instructions');

  if (!status || !check || !download || !instructions) return;
  function showState(state, text) {
    status.textContent = text;
    status.dataset.updateState = state;
    check.dataset.updateState = state;
  }

  function compareVersions(left, right) {
    const a = left.split('.').map(Number);
    const b = right.split('.').map(Number);
    for (let i = 0; i < 4; i++) {
      const difference = (a[i] ?? 0) - (b[i] ?? 0);
      if (difference) return Math.sign(difference);
    }
    return 0;
  }

  async function checkVersion() {
    check.disabled = true;
    download.hidden = true;
    instructions.hidden = true;
    showState("checking", `v${installed} · 확인 중…`);
    try {
      const response = await fetch(`${site}/downloads/extension-version.json`, {
        cache: 'no-store',
        credentials: 'omit',
        redirect: 'error',
        signal: AbortSignal.timeout(5000)
      });
      if (!response.ok) throw new Error('Version request failed');
      const { version } = await response.json();
      if (typeof version !== 'string' || !/^\d{1,5}(\.\d{1,5}){0,3}$/.test(version)) {
        throw new Error('Invalid version');
      }
      const comparison = compareVersions(version, installed);
      if (comparison > 0) {
        showState("available", `v${installed} · 새 v${version}`);
        download.href = `${site}/downloads/pokecatch-guide-extension.zip?v=${version}`;
        download.hidden = false;
        instructions.hidden = false;
      } else {
        showState(comparison === 0 ? "current" : "ahead", comparison === 0
          ? `v${installed} · 최신`
          : `v${installed} · 배포 v${version}`);
      }
    } catch {
      showState("error", `v${installed} · 확인 실패`);
    } finally {
      check.disabled = false;
    }
  }

  check.addEventListener('click', checkVersion);
  checkVersion();
})();
