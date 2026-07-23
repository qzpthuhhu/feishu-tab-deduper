document.addEventListener('DOMContentLoaded', async () => {
  const enabledToggle = document.getElementById('enabledToggle');
  const preventedCount = document.getElementById('preventedCount');
  const deduplicateBtn = document.getElementById('deduplicateBtn');
  const sortTabsBtn = document.getElementById('sortTabsBtn');
  const openOptions = document.getElementById('openOptions');

  const ignoreHash = document.getElementById('ignoreHash');
  const ignoreSearch = document.getElementById('ignoreSearch');
  const ignoreWww = document.getElementById('ignoreWww');
  const caseInsensitive = document.getElementById('caseInsensitive');
  const scopeCurrent = document.getElementById('scopeCurrent');
  const scopeAll = document.getElementById('scopeAll');
  const feishuSmartMatch = document.getElementById('feishuSmartMatch');
  const feishuOnly = document.getElementById('feishuOnly');

  const response = await chrome.runtime.sendMessage({ action: 'getStatus' });
  const { enabled, preventedCount: count, options: opts } = response;

  enabledToggle.checked = enabled;
  preventedCount.textContent = count;

  ignoreHash.checked = opts.ignoreHashPart;
  ignoreSearch.checked = opts.ignoreSearchPart;
  ignoreWww.checked = opts.ignoreWww;
  caseInsensitive.checked = opts.caseInsensitive;
  scopeCurrent.checked = !opts.searchInAllWindows;
  scopeAll.checked = opts.searchInAllWindows;
  feishuSmartMatch.checked = opts.feishuSmartMatch;
  feishuOnly.checked = opts.feishuOnly;

  enabledToggle.addEventListener('change', async () => {
    const res = await chrome.runtime.sendMessage({ action: 'toggleEnabled' });
    preventedCount.textContent = res.preventedCount;
  });

  deduplicateBtn.addEventListener('click', async () => {
    await chrome.runtime.sendMessage({ action: 'deduplicateAll' });
    window.close();
  });

  sortTabsBtn.addEventListener('click', async () => {
    await chrome.runtime.sendMessage({ action: 'sortTabsByDomain' });
    window.close();
  });

  openOptions.addEventListener('click', () => {
    chrome.runtime.openOptionsPage();
  });

  const saveOption = async (key, value) => {
    await chrome.runtime.sendMessage({
      action: 'updateOptions',
      data: { [key]: value }
    });
  };

  ignoreHash.addEventListener('change', () => saveOption('ignoreHashPart', ignoreHash.checked));
  ignoreSearch.addEventListener('change', () => saveOption('ignoreSearchPart', ignoreSearch.checked));
  ignoreWww.addEventListener('change', () => saveOption('ignoreWww', ignoreWww.checked));
  caseInsensitive.addEventListener('change', () => saveOption('caseInsensitive', caseInsensitive.checked));
  scopeCurrent.addEventListener('change', () => saveOption('searchInAllWindows', false));
  scopeAll.addEventListener('change', () => saveOption('searchInAllWindows', true));
  feishuSmartMatch.addEventListener('change', () => saveOption('feishuSmartMatch', feishuSmartMatch.checked));
  feishuOnly.addEventListener('change', () => saveOption('feishuOnly', feishuOnly.checked));
});
