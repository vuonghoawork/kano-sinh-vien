const DEFAULT_KANO_URL = 'https://vuonghoawork.github.io/kano-sinh-vien';
const LOCAL_KANO_URL = 'http://localhost:5500';

document.addEventListener('DOMContentLoaded', async () => {
  const urlInput = document.getElementById('kanoUrlInput');
  const saveBtn = document.getElementById('saveUrlBtn');
  const presetGithubBtn = document.getElementById('presetGithubBtn');
  const presetLocalBtn = document.getElementById('presetLocalBtn');
  const savedMsg = document.getElementById('savedMsg');
  const lastSyncBox = document.getElementById('lastSyncBox');
  const openHutechBtn = document.getElementById('openHutechBtn');
  const openHutechGradesBtn = document.getElementById('openHutechGradesBtn');
  const openHutechExamsBtn = document.getElementById('openHutechExamsBtn');
  const openKanoBtn = document.getElementById('openKanoBtn');

  const data = await chrome.storage.local.get(['kanoAppUrl', 'kano_last_sync_meta']);
  urlInput.value = data.kanoAppUrl || DEFAULT_KANO_URL;

  if (data.kano_last_sync_meta && data.kano_last_sync_meta.syncedAt) {
    const m = data.kano_last_sync_meta;
    const d = new Date(m.syncedAt);
    const timeTxt = d.toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' });
    lastSyncBox.textContent = `✓ Lần đồng bộ gần nhất: ${m.count} mục${m.weekLabel ? ` (${m.weekLabel})` : ''} lúc ${timeTxt}`;
    lastSyncBox.style.display = 'block';
  }

  async function saveUrl(valRaw) {
    const val = (valRaw || DEFAULT_KANO_URL).trim().replace(/\/+$/, '');
    await chrome.storage.local.set({ kanoAppUrl: val });
    urlInput.value = val;
    savedMsg.style.display = 'block';
    setTimeout(() => {
      savedMsg.style.display = 'none';
    }, 2000);
  }

  saveBtn.addEventListener('click', () => saveUrl(urlInput.value));
  if (presetGithubBtn) presetGithubBtn.addEventListener('click', () => saveUrl(DEFAULT_KANO_URL));
  if (presetLocalBtn) presetLocalBtn.addEventListener('click', () => saveUrl(LOCAL_KANO_URL));

  openHutechBtn.addEventListener('click', () => {
    chrome.tabs.create({ url: 'https://hocvudientu.hutech.edu.vn/sinh-vien/thoi-khoa-bieu' });
  });

  if (openHutechGradesBtn) {
    openHutechGradesBtn.addEventListener('click', () => {
      chrome.tabs.create({ url: 'https://hocvudientu.hutech.edu.vn/sinh-vien/bang-diem' });
    });
  }

  if (openHutechExamsBtn) {
    openHutechExamsBtn.addEventListener('click', () => {
      chrome.tabs.create({ url: 'https://hocvudientu.hutech.edu.vn/sinh-vien/lich-thi' });
    });
  }

  openKanoBtn.addEventListener('click', () => {
    const val = (urlInput.value || DEFAULT_KANO_URL).trim().replace(/\/+$/, '');
    chrome.tabs.create({ url: val });
  });
});
