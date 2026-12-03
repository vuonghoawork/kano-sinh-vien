const DEFAULT_KANO_URL = 'http://localhost:5173';

document.addEventListener('DOMContentLoaded', async () => {
  const urlInput = document.getElementById('kanoUrlInput');
  const saveBtn = document.getElementById('saveUrlBtn');
  const savedMsg = document.getElementById('savedMsg');
  const lastSyncBox = document.getElementById('lastSyncBox');
  const openHutechBtn = document.getElementById('openHutechBtn');
  const openKanoBtn = document.getElementById('openKanoBtn');

  const data = await chrome.storage.local.get(['kanoAppUrl', 'kano_last_sync_meta']);
  urlInput.value = data.kanoAppUrl || DEFAULT_KANO_URL;

  if (data.kano_last_sync_meta && data.kano_last_sync_meta.syncedAt) {
    const m = data.kano_last_sync_meta;
    const d = new Date(m.syncedAt);
    const timeTxt = d.toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' });
    lastSyncBox.textContent = `✓ Lần đồng bộ gần nhất: ${m.count} ca học${m.weekLabel ? ` (${m.weekLabel})` : ''} lúc ${timeTxt}`;
    lastSyncBox.style.display = 'block';
  }

  saveBtn.addEventListener('click', async () => {
    const val = (urlInput.value || DEFAULT_KANO_URL).trim().replace(/\/+$/, '');
    await chrome.storage.local.set({ kanoAppUrl: val });
    urlInput.value = val;
    savedMsg.style.display = 'block';
    setTimeout(() => {
      savedMsg.style.display = 'none';
    }, 2000);
  });

  openHutechBtn.addEventListener('click', () => {
    chrome.tabs.create({ url: 'https://hocvudientu.hutech.edu.vn/sinh-vien/thoi-khoa-bieu' });
  });

  openKanoBtn.addEventListener('click', () => {
    const val = (urlInput.value || DEFAULT_KANO_URL).trim().replace(/\/+$/, '');
    chrome.tabs.create({ url: val });
  });
});
