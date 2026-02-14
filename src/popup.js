/* popup.js */

document.getElementById('openDashboard').addEventListener('click', () => {
    chrome.tabs.create({ url: chrome.runtime.getURL('dashboard.html') });
});
const injectionToggle = document.getElementById('injectionToggle');
const twitterActions = document.getElementById('twitterActions');
const genericActions = document.getElementById('genericActions');

// Detect current page
chrome.tabs.query({ active: true, currentWindow: true }, ([tab]) => {
    if (tab && tab.url) {
        const isTwitter = tab.url.includes('twitter.com') || tab.url.includes('x.com');
        if (isTwitter) {
            if (twitterActions) twitterActions.style.display = 'block';
            if (genericActions) genericActions.style.display = 'none';
        } else {
            if (twitterActions) twitterActions.style.display = 'none';
            if (genericActions) genericActions.style.display = 'block';
        }
    }
});

// Load settings
chrome.storage.local.get({ enableInjection: true }, (data) => {
    if (injectionToggle) injectionToggle.checked = data.enableInjection;
});

// Save settings
if (injectionToggle) {
    injectionToggle.addEventListener('change', () => {
        const isEnabled = injectionToggle.checked;
        chrome.storage.local.set({ enableInjection: isEnabled });
    });
}

document.getElementById('collectPage').addEventListener('click', async () => {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (tab) {
        chrome.tabs.sendMessage(tab.id, { action: 'genericCollect' }, (response) => {
            if (chrome.runtime.lastError) {
                alert('无法在当前页面进行收集。请尝试刷新页面。');
            } else if (response && response.status === 'success') {
                // Refresh list if needed (though it takes time for storage to update)
                setTimeout(loadRecentPrompts, 1000);
            }
        });
    }
});

function loadRecentPrompts() {
    chrome.storage.local.get({ collectedPrompts: [] }, (data) => {
        const list = document.getElementById('promptList');
        list.innerHTML = '';

        // Show only the latest 10 or all
        const prompts = data.collectedPrompts.reverse().slice(0, 20);

        prompts.forEach(item => {
            const card = document.createElement('div');
            card.className = 'mini-card';

            const title = (item.prompt && item.prompt.title) || item.name || "Unknown";
            const timestamp = (item.metadata && item.metadata.timestamp) || item.timestamp;
            const cover = (item.display && item.display.cover) || item.cover || 'https://via.placeholder.com/60x60?text=No+Img';

            card.innerHTML = `
        <img src="${cover}">
        <div class="mini-card-content">
          <div class="mini-card-title">${title}</div>
          <div class="mini-card-date">${timestamp ? new Date(timestamp).toLocaleDateString() : 'Unknown'}</div>
        </div>
      `;

            card.addEventListener('click', () => {
                // For simplicity, navigate to dashboard
                // We could pass an ID in the hash to open details automatically
                chrome.tabs.create({ url: chrome.runtime.getURL(`dashboard.html#${item.id}`) });
            });

            list.appendChild(card);
        });

        if (prompts.length === 0) {
            list.innerHTML = '<div style="text-align:center;color:#8e8e93;margin-top:20px;">暂无收藏</div>';
        }
    });
}

loadRecentPrompts();
