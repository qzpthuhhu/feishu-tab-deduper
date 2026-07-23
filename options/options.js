const DEFAULT_OPTIONS = {
  enabled: true,
  searchInAllWindows: false,
  ignoreHashPart: true,
  ignoreSearchPart: false,
  ignorePathPart: false,
  ignoreWww: true,
  caseInsensitive: true,
  keepTabWithHttps: true,
  keepPinnedTab: true,
  prioritizeActiveWindow: true,
  activateKeptTab: true,
  defaultTabBehavior: false,
  skipBlankTabs: true,
  whiteList: "",
  badgeColorDuplicateTabs: "#f22121",
  badgeColorNoDuplicateTabs: "#1e90ff",
  showBadgeIfNoDuplicateTabs: true,
  feishuSmartMatch: true,
  feishuOnly: false
};

const elements = {};

async function loadOptions() {
  const response = await chrome.runtime.sendMessage({ action: 'getOptions' });
  const opts = response.options;

  for (const key of Object.keys(DEFAULT_OPTIONS)) {
    const el = elements[key];
    if (!el) continue;
    if (typeof opts[key] === 'boolean') {
      el.checked = opts[key];
    } else if (key === 'whiteList') {
      el.value = opts[key] || '';
    } else if (key.startsWith('badgeColor')) {
      el.value = opts[key];
    }
  }

  elements.scopeCurrent.checked = !opts.searchInAllWindows;
  elements.scopeAll.checked = opts.searchInAllWindows;
}

async function saveOptions() {
  const data = {};

  for (const key of Object.keys(DEFAULT_OPTIONS)) {
    const el = elements[key];
    if (!el) continue;
    if (typeof DEFAULT_OPTIONS[key] === 'boolean') {
      data[key] = el.checked;
    } else if (key === 'whiteList') {
      data[key] = el.value;
    } else if (key.startsWith('badgeColor')) {
      data[key] = el.value;
    }
  }

  data.searchInAllWindows = elements.scopeAll.checked;

  await chrome.runtime.sendMessage({ action: 'updateOptions', data });
  showStatus('设置已保存', 'success');
}

function resetOptions() {
  for (const key of Object.keys(DEFAULT_OPTIONS)) {
    const el = elements[key];
    if (!el) continue;
    if (typeof DEFAULT_OPTIONS[key] === 'boolean') {
      el.checked = DEFAULT_OPTIONS[key];
    } else if (key === 'whiteList') {
      el.value = DEFAULT_OPTIONS[key];
    } else if (key.startsWith('badgeColor')) {
      el.value = DEFAULT_OPTIONS[key];
    }
  }
  elements.scopeCurrent.checked = !DEFAULT_OPTIONS.searchInAllWindows;
  elements.scopeAll.checked = DEFAULT_OPTIONS.searchInAllWindows;
  showStatus('已恢复默认值（点击保存生效）', 'success');
}

function showStatus(message, type = 'success') {
  const status = document.getElementById('status');
  status.textContent = message;
  status.className = `status show ${type}`;
  setTimeout(() => {
    status.classList.remove('show');
  }, 2000);
}

document.addEventListener('DOMContentLoaded', () => {
  const optionKeys = Object.keys(DEFAULT_OPTIONS);
  for (const key of optionKeys) {
    elements[key] = document.getElementById(key);
  }
  elements.scopeCurrent = document.getElementById('scopeCurrent');
  elements.scopeAll = document.getElementById('scopeAll');

  loadOptions();

  document.getElementById('saveBtn').addEventListener('click', saveOptions);
  document.getElementById('resetBtn').addEventListener('click', resetOptions);
});
