"use strict";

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

const FEISHU_DOMAINS = [
  "feishu.cn",
  "larksuite.com",
  "larkoffice.com",
  "bytedance.com",
  "bytedance.net",
  "doubao.com",
  "volcengine.com",
  "jianshu.io"
];

let options = {};
let monitoringPaused = false;
let preventedCount = 0;

const closingTabs = new Set();
const storedTabs = new Map();
const nbDuplicateTabs = new Map();
const lastNavigate = new Map();

const init = async () => {
  await loadOptions();
  await initStoredTabs();
  await updateAllBadges();
  setupContextMenus();
};

const loadOptions = async () => {
  const stored = await chrome.storage.local.get(null);
  options = { ...DEFAULT_OPTIONS, ...stored };
  if (options.whiteList && typeof options.whiteList === "string") {
    options.whiteListPatterns = parseWhiteList(options.whiteList);
  } else {
    options.whiteListPatterns = [];
  }
};

const saveOptions = async (newOptions) => {
  options = { ...options, ...newOptions };
  await chrome.storage.local.set(newOptions);
  if (newOptions.whiteList !== undefined) {
    options.whiteListPatterns = parseWhiteList(newOptions.whiteList);
  }
};

const parseWhiteList = (text) => {
  if (!text) return [];
  return text.split("\n")
    .map(line => line.trim())
    .filter(line => line && !line.startsWith("#"))
    .map(pattern => {
      if (pattern.startsWith("/") && pattern.endsWith("/")) {
        return { type: "regex", regex: new RegExp(pattern.slice(1, -1)) };
      }
      const regexStr = pattern.replace(/[.+?^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*");
      return { type: "wildcard", regex: new RegExp(`^${regexStr}$`) };
    });
};

const isUrlWhiteListed = (url) => {
  if (!options.whiteListPatterns) return false;
  return options.whiteListPatterns.some(p => p.regex.test(url));
};

const initStoredTabs = async () => {
  const tabs = await chrome.tabs.query({ windowType: "normal" });
  for (const tab of tabs) {
    storedTabs.set(tab.id, { url: tab.url, complete: tab.status === "complete", lastComplete: tab.status === "complete" ? Date.now() : null });
  }
};

const isBlankURL = (url) => {
  return url === "about:blank" || url === "about:newtab" || url === "about:home" || url === "chrome://newtab/";
};

const isBrowserURL = (url) => {
  return url.startsWith("about:") || url.startsWith("chrome://") || url.startsWith("edge://") || url.startsWith("chrome-extension://");
};

const isValidURL = (url) => {
  return /^((f|ht)tps?|file):\/\//i.test(url);
};

const isFeishuDomain = (url) => {
  try {
    const hostname = new URL(url).hostname;
    return FEISHU_DOMAINS.some(domain => hostname === domain || hostname.endsWith("." + domain));
  } catch {
    return false;
  }
};

const getMatchingURL = (url) => {
  if (!isValidURL(url)) return url;
  let matchingURL = url;

  if (options.feishuSmartMatch && isFeishuDomain(url)) {
    try {
      const u = new URL(url);
      const spm = u.searchParams.get("spm");
      if (spm) {
        u.searchParams.delete("spm");
        matchingURL = u.toString();
      }
    } catch {}
  }

  if (options.ignorePathPart) {
    try {
      const uri = new URL(matchingURL);
      if (uri.protocol !== "file:") matchingURL = uri.origin;
    } catch {}
  } else {
    if (options.ignoreSearchPart) {
      matchingURL = matchingURL.split("?")[0];
    }
    if (options.ignoreHashPart) {
      matchingURL = matchingURL.split("#")[0];
    }
  }

  if (options.keepTabWithHttps) {
    matchingURL = matchingURL.replace(/^http:\/\//i, "https://");
  }
  if (options.ignoreWww) {
    matchingURL = matchingURL.replace(/(:\/\/)www\./i, "$1");
  }
  if (options.caseInsensitive) {
    matchingURL = matchingURL.toLowerCase();
  }
  matchingURL = matchingURL.replace(/\/$/, "");
  return matchingURL;
};

const getMatchPatternURL = (url) => {
  if (!isValidURL(url)) return null;
  try {
    const uri = new URL(url);
    if (uri.protocol === "file:") return null;
    let urlPattern = `*://${uri.hostname}`;
    if (options.ignorePathPart) {
      urlPattern += "/*";
    } else {
      urlPattern += uri.pathname;
      if (uri.search || uri.hash) {
        urlPattern += "*";
      }
    }
    return urlPattern;
  } catch {
    return null;
  }
};

const getTabs = (queryInfo) => {
  return new Promise((resolve) => {
    chrome.tabs.query({ ...queryInfo, windowType: "normal" }, (tabs) => {
      if (chrome.runtime.lastError) {
        resolve([]);
      } else {
        resolve(tabs);
      }
    });
  });
};

const getTab = (tabId) => {
  return new Promise((resolve) => {
    chrome.tabs.get(tabId, (tab) => {
      if (chrome.runtime.lastError) {
        resolve(null);
      } else {
        resolve(tab);
      }
    });
  });
};

const focusTab = async (tabId, windowId) => {
  await Promise.all([
    chrome.tabs.update(tabId, { active: true }),
    chrome.windows.update(windowId, { focused: true })
  ]);
};

const moveTab = (tabId, moveProperties) => {
  return new Promise((resolve) => {
    chrome.tabs.move(tabId, moveProperties, () => resolve());
  });
};

const removeTab = (tabId) => {
  return new Promise((resolve) => {
    chrome.tabs.remove(tabId, () => resolve());
  });
};

const getActiveWindowId = () => {
  return new Promise((resolve) => {
    chrome.windows.getLastFocused(null, (window) => {
      if (chrome.runtime.lastError) {
        resolve(null);
      } else {
        resolve(window.id);
      }
    });
  });
};

const shouldSkipTab = (tab) => {
  if (closingTabs.has(tab.id)) return true;
  if (options.skipBlankTabs && isBlankURL(tab.url)) return true;
  if (tab.url.startsWith("view-source:")) return true;
  if (isUrlWhiteListed(tab.url)) return true;
  return false;
};

const getCloseInfo = (observedTab, openedTab, activeWindowId) => {
  let retainedTabId = null;

  if (options.keepPinnedTab) {
    if (observedTab.pinned && !openedTab.pinned) retainedTabId = observedTab.id;
    else if (openedTab.pinned && !observedTab.pinned) retainedTabId = openedTab.id;
  }

  if (!retainedTabId && options.keepTabWithHttps) {
    const observedHttps = observedTab.url?.startsWith("https://");
    const openedHttps = openedTab.url?.startsWith("https://");
    if (observedHttps && !openedHttps) retainedTabId = observedTab.id;
    else if (openedHttps && !observedHttps) retainedTabId = openedTab.id;
  }

  if (!retainedTabId) {
    const observedLastComplete = storedTabs.get(observedTab.id)?.lastComplete;
    const openedLastComplete = storedTabs.get(openedTab.id)?.lastComplete;
    if (observedLastComplete === null) retainedTabId = openedTab.id;
    else if (openedLastComplete === null) retainedTabId = observedTab.id;
    else retainedTabId = (observedLastComplete < openedLastComplete) ? observedTab.id : openedTab.id;

    if (options.prioritizeActiveWindow && activeWindowId && observedTab.windowId !== openedTab.windowId) {
      if (observedTab.windowId === activeWindowId) retainedTabId = observedTab.id;
      else if (openedTab.windowId === activeWindowId) retainedTabId = openedTab.id;
    }
  }

  if (retainedTabId === observedTab.id) {
    return {
      tabToCloseId: openedTab.id,
      keepTabId: observedTab.id,
      keepWindowId: observedTab.windowId,
      observedTabClosed: false,
      active: openedTab.active,
      tabIndex: openedTab.index
    };
  } else {
    return {
      tabToCloseId: observedTab.id,
      keepTabId: openedTab.id,
      keepWindowId: openedTab.windowId,
      observedTabClosed: true,
      active: observedTab.active,
      tabIndex: observedTab.index
    };
  }
};

const searchForDuplicateTabsToClose = async (observedTab, loadingUrl) => {
  const observedTabUrl = loadingUrl || observedTab.url;
  const observedWindowId = observedTab.windowId;

  if (monitoringPaused || !options.enabled) return;

  if (options.feishuOnly && !isFeishuDomain(observedTabUrl)) return;

  if (isBlankURL(observedTabUrl) || isBrowserURL(observedTabUrl)) return;
  if (observedTabUrl.startsWith("view-source:")) return;
  if (isUrlWhiteListed(observedTabUrl)) return;

  if (closingTabs.has(observedTab.id)) return;

  const queryInfo = {};
  const matchPattern = getMatchPatternURL(observedTabUrl);
  if (matchPattern) queryInfo.url = matchPattern;
  queryInfo.windowId = options.searchInAllWindows ? null : observedWindowId;

  const openedTabs = await getTabs(queryInfo);
  if (!openedTabs || openedTabs.length <= 1) return;

  const matchingObservedTabUrl = getMatchingURL(observedTabUrl);
  const activeWindowId = (options.prioritizeActiveWindow && options.searchInAllWindows)
    ? await getActiveWindowId()
    : null;

  for (const openedTab of openedTabs) {
    if (openedTab.id === observedTab.id) continue;
    if (shouldSkipTab(openedTab)) continue;

    if (getMatchingURL(openedTab.url) === matchingObservedTabUrl) {
      const closeInfo = getCloseInfo(observedTab, openedTab, activeWindowId);
      await closeDuplicateTab(closeInfo);
      preventedCount++;
      updateBadge();
      break;
    }
  }
};

const closeDuplicateTab = async (closeInfo) => {
  try {
    closingTabs.add(closeInfo.tabToCloseId);
    await removeTab(closeInfo.tabToCloseId);
  } catch (e) {
    closingTabs.delete(closeInfo.tabToCloseId);
    return;
  }

  closingTabs.delete(closeInfo.tabToCloseId);
  await handleRemainingTab(closeInfo);
};

const handleRemainingTab = async (details) => {
  if (options.defaultTabBehavior && details.observedTabClosed) {
    if (details.tabIndex > 0) {
      try { await moveTab(details.keepTabId, { index: details.tabIndex }); } catch {}
    }
    if (details.active) {
      try { await chrome.tabs.update(details.keepTabId, { active: true }); } catch {}
    }
  } else if (options.activateKeptTab) {
    try { await focusTab(details.keepTabId, details.keepWindowId); } catch {}
  }
  await updateAllBadges();
};

const onCreatedTab = async (tab) => {
  storedTabs.set(tab.id, { url: tab.url || "", complete: tab.status === "complete", lastComplete: tab.status === "complete" ? Date.now() : null });
  if (!nbDuplicateTabs.has(tab.windowId)) {
    nbDuplicateTabs.set(tab.windowId, 0);
  }

  if (monitoringPaused || !options.enabled) return;

  if (tab.url && !isBlankURL(tab.url)) {
    await searchForDuplicateTabsToClose(tab);
  }
};

const onBeforeNavigate = async (details) => {
  if (monitoringPaused || !options.enabled) return;
  if (details.frameId !== 0 || details.tabId === -1) return;

  const prev = lastNavigate.get(details.tabId);
  if (prev && prev.url === details.url && (Date.now() - prev.ts) < 1000) return;
  lastNavigate.set(details.tabId, { url: details.url, ts: Date.now() });

  if (isBlankURL(details.url) || details.url.startsWith("view-source:")) return;

  const tab = await getTab(details.tabId);
  if (!tab) return;

  if (!storedTabs.has(tab.id)) {
    storedTabs.set(tab.id, { url: details.url, complete: false, lastComplete: null });
  }

  if (details.transitionQualifiers &&
      (details.transitionQualifiers.includes("server_redirect") ||
       details.transitionQualifiers.includes("client_redirect"))) {
    return;
  }

  await searchForDuplicateTabsToClose(tab, details.url);
};

const onCompletedTab = async (details) => {
  if (details.frameId !== 0 || details.tabId === -1) return;

  const tab = await getTab(details.tabId);
  if (!tab) return;

  storedTabs.set(tab.id, { url: tab.url, complete: true, lastComplete: Date.now() });

  if (!monitoringPaused && options.enabled) {
    if (!closingTabs.has(tab.id) && tab.url && !isBlankURL(tab.url)) {
      const prevUrl = storedTabs.get(tab.id)?.url;
      if (prevUrl !== tab.url) {
        await searchForDuplicateTabsToClose(tab);
      }
    }
  }
  await updateBadgeForWindow(tab.windowId);
};

const onUpdatedTab = async (tabId, changeInfo, tab) => {
  if (closingTabs.has(tabId)) return;

  const stored = storedTabs.get(tabId) || { url: "", complete: false, lastComplete: null };

  if (changeInfo.url !== undefined) {
    stored.url = changeInfo.url;
  }
  if (changeInfo.status === "complete") {
    stored.complete = true;
    stored.lastComplete = Date.now();
  } else if (changeInfo.status === "loading") {
    stored.complete = false;
  }
  storedTabs.set(tabId, stored);

  if (monitoringPaused || !options.enabled) return;
  if (changeInfo.url && tab.url && !isBlankURL(tab.url)) {
    await searchForDuplicateTabsToClose(tab);
  }
  if (changeInfo.status === "complete") {
    await updateBadgeForWindow(tab.windowId);
  }
};

const onRemovedTab = (removedTabId, removeInfo) => {
  storedTabs.delete(removedTabId);
  lastNavigate.delete(removedTabId);
  closingTabs.delete(removedTabId);
  if (removeInfo.isWindowClosing) {
    nbDuplicateTabs.delete(removeInfo.windowId);
  }
};

const onActivatedTab = async (activeInfo) => {
  if (!monitoringPaused) {
    setBadge(activeInfo.windowId, activeInfo.tabId);
  }
};

const countDuplicateTabs = async (windowId) => {
  const queryInfo = { windowType: "normal" };
  if (!options.searchInAllWindows) queryInfo.windowId = windowId;

  const tabs = await getTabs(queryInfo);
  const seen = new Map();
  let count = 0;

  for (const tab of tabs) {
    if (shouldSkipTab(tab)) continue;
    if (!tab.url || isBlankURL(tab.url)) continue;

    const key = getMatchingURL(tab.url);
    if (seen.has(key)) {
      count++;
    } else {
      seen.set(key, tab);
    }
  }
  return count;
};

const updateBadge = () => {
  chrome.action.setBadgeText({
    text: options.enabled ? (preventedCount > 0 ? String(preventedCount) : "") : "OFF"
  });
  chrome.action.setBadgeBackgroundColor({
    color: options.enabled ? "#933EC5" : "#888888"
  });
};

const setBadge = async (windowId, tabId) => {
  if (monitoringPaused) {
    if (tabId != null) {
      chrome.action.setBadgeText({ tabId, text: "⏸" });
      chrome.action.setBadgeBackgroundColor({ tabId, color: "#888888" });
    }
    return;
  }
  const count = nbDuplicateTabs.get(windowId) ?? 0;
  const badgeText = (count === 0 && !options.showBadgeIfNoDuplicateTabs) ? "" : String(count);
  const color = count !== 0 ? options.badgeColorDuplicateTabs : options.badgeColorNoDuplicateTabs;
  if (tabId != null) {
    chrome.action.setBadgeText({ tabId, text: badgeText });
    chrome.action.setBadgeBackgroundColor({ tabId, color });
  }
};

const updateBadgeForWindow = async (windowId) => {
  const count = await countDuplicateTabs(windowId);
  nbDuplicateTabs.set(windowId, count);
  const tabs = await getTabs({ windowId, active: true });
  if (tabs && tabs.length > 0) {
    setBadge(windowId, tabs[0].id);
  }
};

const updateAllBadges = async () => {
  const windows = await chrome.windows.getAll({});
  for (const w of windows) {
    await updateBadgeForWindow(w.id);
  }
};

const setupContextMenus = () => {
  chrome.contextMenus.removeAll(() => {
    chrome.contextMenus.create({
      id: "force-new-tab",
      title: "强制在新标签打开",
      contexts: ["link"]
    });
    chrome.contextMenus.create({
      id: "whitelist-domain",
      title: "将此域名加入白名单",
      contexts: ["page"]
    });
    chrome.contextMenus.create({
      id: "toggle-dedupe",
      title: "开启/关闭去重",
      contexts: ["action"]
    });
    chrome.contextMenus.create({
      id: "deduplicate-all",
      title: "清理当前窗口重复标签",
      contexts: ["action"]
    });
    chrome.contextMenus.create({
      id: "sort-tabs-by-domain",
      title: "整理标签页（按域名排序）",
      contexts: ["action"]
    });
  });
};

const deduplicateAll = async (windowId) => {
  const tabs = await getTabs({ windowId, windowType: "normal" });
  const seen = new Map();
  const toClose = [];

  const sortedTabs = [...tabs].sort((a, b) => {
    if (a.pinned && !b.pinned) return -1;
    if (!a.pinned && b.pinned) return 1;
    return a.id - b.id;
  });

  for (const tab of sortedTabs) {
    if (shouldSkipTab(tab)) continue;
    if (!tab.url || isBlankURL(tab.url)) continue;

    const key = getMatchingURL(tab.url);
    if (seen.has(key)) {
      toClose.push(tab.id);
    } else {
      seen.set(key, tab);
    }
  }

  for (const tabId of toClose) {
    closingTabs.add(tabId);
    try { await removeTab(tabId); } catch {}
    closingTabs.delete(tabId);
  }
  preventedCount += toClose.length;
  updateBadge();
  await updateAllBadges();
};

const getDomain = (url) => {
  if (!url || !isValidURL(url)) return "";
  try {
    const u = new URL(url);
    let domain = u.hostname.toLowerCase();
    if (domain.startsWith("www.")) {
      domain = domain.slice(4);
    }
    return domain;
  } catch {
    return "";
  }
};

const getSecondLevelDomain = (domain) => {
  if (!domain) return "";
  const parts = domain.split(".");
  if (parts.length <= 2) return domain;
  const tld = parts[parts.length - 1];
  const sld = parts[parts.length - 2];
  const commonTLDs = ["com", "org", "net", "io", "co", "cn", "com.cn", "net.cn", "org.cn", "gov.cn"];
  if (commonTLDs.includes(tld) || commonTLDs.includes(`${sld}.${tld}`)) {
    if (parts.length === 3 || `${sld}.${tld}` in commonTLDs) {
      return `${sld}.${tld}`;
    }
    return `${parts[parts.length - 3]}.${sld}.${tld}`;
  }
  return `${sld}.${tld}`;
};

const sortTabsByDomain = async (windowId) => {
  const tabs = await getTabs({ windowId, windowType: "normal" });
  if (!tabs || tabs.length <= 1) return;

  const domainGroups = new Map();
  const pinnedTabs = [];
  const blankTabs = [];
  const otherTabs = [];

  for (const tab of tabs) {
    if (tab.pinned) {
      pinnedTabs.push(tab);
    } else if (isBlankURL(tab.url) || !isValidURL(tab.url)) {
      blankTabs.push(tab);
    } else {
      otherTabs.push(tab);
    }
  }

  for (const tab of otherTabs) {
    const domain = getDomain(tab.url);
    const sld = getSecondLevelDomain(domain);
    if (!domainGroups.has(sld)) {
      domainGroups.set(sld, []);
    }
    domainGroups.get(sld).push({ ...tab, domain });
  }

  const sortedGroups = Array.from(domainGroups.entries()).sort((a, b) => {
    return a[0].localeCompare(b[0]);
  });

  const sortedTabs = [];
  for (const [, group] of sortedGroups) {
    group.sort((a, b) => {
      return a.domain.localeCompare(b.domain) || a.url.localeCompare(b.url);
    });
    sortedTabs.push(...group);
  }

  const finalOrder = [...pinnedTabs, ...sortedTabs, ...blankTabs];

  let newIndex = 0;
  for (const tab of finalOrder) {
    if (tab.index !== newIndex) {
      try {
        await moveTab(tab.id, { index: newIndex, windowId });
      } catch {}
    }
    newIndex++;
  }
};

const toggleDedupe = async () => {
  options.enabled = !options.enabled;
  await saveOptions({ enabled: options.enabled });
  updateBadge();
  if (options.enabled) {
    await updateAllBadges();
  }
};

chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  if (request.action === "toggleEnabled") {
    toggleDedupe().then(() => sendResponse({ enabled: options.enabled, preventedCount }));
    return true;
  }
  if (request.action === "getStatus") {
    sendResponse({ enabled: options.enabled, preventedCount, options });
    return true;
  }
  if (request.action === "deduplicateAll") {
    (async () => {
      const win = await chrome.windows.getCurrent();
      await deduplicateAll(win.id);
      sendResponse({ success: true });
    })();
    return true;
  }
  if (request.action === "sortTabsByDomain") {
    (async () => {
      const win = await chrome.windows.getCurrent();
      await sortTabsByDomain(win.id);
      sendResponse({ success: true });
    })();
    return true;
  }
  if (request.action === "updateOptions") {
    (async () => {
      await saveOptions(request.data);
      await updateAllBadges();
      sendResponse({ success: true });
    })();
    return true;
  }
  if (request.action === "getOptions") {
    sendResponse({ options });
    return true;
  }
});

chrome.contextMenus.onClicked.addListener(async (info, tab) => {
  if (info.menuItemId === "force-new-tab") {
    const originalEnabled = options.enabled;
    options.enabled = false;
    await chrome.tabs.create({ url: info.linkUrl, active: true });
    if (originalEnabled) {
      options.enabled = true;
    }
  } else if (info.menuItemId === "whitelist-domain") {
    try {
      const url = new URL(tab.url);
      const pattern = `*://${url.hostname}/*`;
      const newWhiteList = options.whiteList ? options.whiteList + "\n" + pattern : pattern;
      await saveOptions({ whiteList: newWhiteList });
    } catch {}
  } else if (info.menuItemId === "toggle-dedupe") {
    await toggleDedupe();
  } else if (info.menuItemId === "deduplicate-all") {
    await deduplicateAll(tab.windowId);
  } else if (info.menuItemId === "sort-tabs-by-domain") {
    await sortTabsByDomain(tab.windowId);
  }
});

chrome.commands.onCommand.addListener(async (command) => {
  if (command === "toggle-dedupe") {
    await toggleDedupe();
  } else if (command === "deduplicate-all") {
    const win = await chrome.windows.getCurrent();
    await deduplicateAll(win.id);
  } else if (command === "sort-tabs-by-domain") {
    const win = await chrome.windows.getCurrent();
    await sortTabsByDomain(win.id);
  }
});

chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== "local") return;
  loadOptions().then(() => updateAllBadges());
});

chrome.tabs.onCreated.addListener(onCreatedTab);
chrome.tabs.onUpdated.addListener(onUpdatedTab);
chrome.tabs.onRemoved.addListener(onRemovedTab);
chrome.tabs.onActivated.addListener(onActivatedTab);
chrome.webNavigation.onBeforeNavigate.addListener(onBeforeNavigate);
chrome.webNavigation.onCompleted.addListener(onCompletedTab);

chrome.runtime.onStartup.addListener(() => init());

init();
