/* dashboard.js */

let currentPrompts = [];
let activePrompt = null;

const AI_MODELS = [
    'Midjourney', 'Nano Banana', 'JiMeng', 'KeLing', 'GPT Image', 'Flux',
    'Sora', 'Veo', 'Wan', 'Vidu', 'Hailuo', 'LTXV', 'Grok'
];

const promptGrid = document.getElementById('promptGrid');
const modal = document.getElementById('modal');
const modalName = document.getElementById('modalName');
const modalPrompt = document.getElementById('modalPrompt');
const confirmModal = document.getElementById('confirmModal');
const confirmTitle = document.getElementById('confirmTitle');
const confirmDesc = document.getElementById('confirmDesc');
const confirmDeleteBtn = document.getElementById('confirmDelete');
let deleteId = null; // null for 'Delete All', or specific ID
const modalMedia = document.getElementById('modalMedia');
const sourceLink = document.getElementById('sourceLink');
const closeBtn = document.querySelector('.close');
const settingsModal = document.getElementById('settingsModal');
const showSettingsBtn = document.getElementById('showSettings');
const closeSettingsBtn = document.getElementById('closeSettings');
const saveSettingsBtn = document.getElementById('saveSettings');

const feishuFields = ['feishuAppId', 'feishuAppSecret', 'feishuAppToken', 'feishuTableId'];

// Load data from storage
function loadData() {
    chrome.storage.local.get({ collectedPrompts: [] }, (data) => {
        currentPrompts = data.collectedPrompts;
        renderGrid(currentPrompts);
    });
}

let currentMediaIndex = 0;

function renderGrid(prompts) {
    promptGrid.innerHTML = '';
    prompts.forEach((item) => {
        const card = document.createElement('div');
        card.className = 'card';

        const title = (item.prompt && item.prompt.title) || item.name;
        const date = new Date((item.metadata && item.metadata.timestamp) || item.timestamp).toLocaleDateString();
        const cover = (item.display && item.display.cover) || item.cover || 'https://via.placeholder.com/400x200?text=No+Media';
        const models = (item.metadata && item.metadata.models) || item.models || [];

        card.innerHTML = `
            <div class="card-media-container">
                <img src="${cover}" class="card-media">
            </div>
            <button class="delete-card" title="删除">×</button>
            <div class="card-content">
                <div class="card-title">${title}</div>
                <div class="card-date">${date}</div>
                <div class="card-models">
                    ${models.map(m => `<span class="card-model-tag">${m}</span>`).join('')}
                </div>
            </div>
        `;

        card.addEventListener('click', (e) => {
            if (e.target.classList.contains('delete-card')) return;
            openModal(item);
        });

        card.querySelector('.delete-card').addEventListener('click', (e) => {
            e.stopPropagation();
            deleteId = item.id;
            confirmTitle.innerText = "Delete Prompt?";
            confirmDesc.innerText = "This will permanently remove this prompt from your collection.";
            confirmDeleteBtn.innerText = "Delete Prompt";
            confirmModal.style.display = 'flex';
            document.body.style.overflow = 'hidden';
        });

        promptGrid.appendChild(card);
    });
}

function deletePrompt(id) {
    const newList = currentPrompts.filter(p => p.id !== id);
    chrome.storage.local.set({ collectedPrompts: newList }, () => {
        loadData();
    });
}

const modalTags = document.getElementById('modalTags');
const sliderDots = document.getElementById('sliderDots');
const modelPicker = document.getElementById('modelPicker');

function renderModelPicker(item) {
    if (!modelPicker) return;
    modelPicker.innerHTML = '';

    // Get existing models or empty array
    const selectedModels = (item.metadata && item.metadata.models) || item.models || [];

    AI_MODELS.forEach(model => {
        const btn = document.createElement('button');
        btn.className = `model-picker-btn ${selectedModels.includes(model) ? 'active' : ''}`;
        btn.innerText = model;
        btn.onclick = () => toggleModel(item.id, model);
        modelPicker.appendChild(btn);
    });
}

function toggleModel(id, model) {
    const promptIndex = currentPrompts.findIndex(p => p.id === id);
    if (promptIndex === -1) return;

    const item = currentPrompts[promptIndex];
    if (!item.metadata) item.metadata = {};
    if (!item.metadata.models) item.metadata.models = item.models || [];

    const index = item.metadata.models.indexOf(model);
    if (index > -1) {
        item.metadata.models.splice(index, 1);
    } else {
        item.metadata.models.push(model);
    }

    // Also sync the legacy models field just in case
    item.models = item.metadata.models;

    chrome.storage.local.set({ collectedPrompts: currentPrompts }, () => {
        // Refresh UI
        renderGrid(currentPrompts);
        renderModelPicker(item);

        // Refresh modal tags
        modalTags.innerHTML = '';
        item.metadata.models.forEach(m => {
            const span = document.createElement('span');
            span.className = 'model-tag';
            span.innerText = m;
            modalTags.appendChild(span);
        });
    });
}

function openModal(item) {
    activePrompt = item;
    modalName.innerText = (item.prompt && item.prompt.title) || item.name;
    document.getElementById('modalId').innerText = `ID: ${item.id}`;
    updatePromptView();

    // Render Tags
    modalTags.innerHTML = '';
    const models = (item.metadata && item.metadata.models) || item.models || [];
    if (models.length > 0) {
        models.forEach(model => {
            const span = document.createElement('span');
            span.className = 'model-tag';
            span.innerText = model;
            modalTags.appendChild(span);
        });
    }

    // Render Slider
    currentMediaIndex = 0;
    modalMedia.innerHTML = '';
    sliderDots.innerHTML = '';
    const mediaItems = item.media || [];

    if (mediaItems.length > 0) {
        mediaItems.forEach((m, idx) => {
            const wrapper = document.createElement('div');
            wrapper.className = 'media-wrapper';
            const isVideo = typeof m === 'object' ? m.type === 'video' : (m.includes('.mp4') || m.includes('video'));
            const url = typeof m === 'object' ? m.url : m;

            if (isVideo) {
                const poster = m.poster ? `poster="${m.poster}"` : "";
                wrapper.innerHTML = `<video src="${url}" ${poster} controls playsinline style="max-width:100%; max-height:100%;"></video>`;
            } else {
                wrapper.innerHTML = `<img src="${url}" style="max-width:100%; max-height:100%; object-fit:contain;">`;
            }
            modalMedia.appendChild(wrapper);

            // Create dot
            const dot = document.createElement('div');
            dot.className = `dot ${idx === 0 ? 'active' : ''}`;
            dot.addEventListener('click', () => goToSlide(idx));
            sliderDots.appendChild(dot);
        });

    }

    updateSlider();

    // Slider navigation buttons
    const sliderPrev = document.getElementById('sliderPrev');
    const sliderNext = document.getElementById('sliderNext');
    if (mediaItems.length > 1) {
        sliderPrev.style.display = 'flex';
        sliderNext.style.display = 'flex';
        sliderPrev.onclick = (e) => {
            e.stopPropagation();
            goToSlide((currentMediaIndex - 1 + mediaItems.length) % mediaItems.length);
        };
        sliderNext.onclick = (e) => {
            e.stopPropagation();
            goToSlide((currentMediaIndex + 1) % mediaItems.length);
        };
    } else {
        sliderPrev.style.display = 'none';
        sliderNext.style.display = 'none';
    }

    renderModelPicker(item);
    sourceLink.href = (item.metadata && item.metadata.sourceUrl) || item.sourceUrl || '#';
    modal.style.display = 'flex';
    document.body.style.overflow = 'hidden';
    document.getElementById('modalPrev').style.display = 'flex';
    document.getElementById('modalNext').style.display = 'flex';
}

function switchPrompt(direction) {
    if (!activePrompt || currentPrompts.length <= 1) return;
    const currentIndex = currentPrompts.findIndex(p => p.id === activePrompt.id);
    let nextIndex = currentIndex + direction;

    if (nextIndex < 0) nextIndex = currentPrompts.length - 1;
    if (nextIndex >= currentPrompts.length) nextIndex = 0;

    openModal(currentPrompts[nextIndex]);
}

function goToSlide(index) {
    currentMediaIndex = index;
    updateSlider();
}

function updateSlider() {
    const offset = -currentMediaIndex * 100;
    modalMedia.style.transform = `translateX(${offset}%)`;

    // Update dots
    const dots = sliderDots.querySelectorAll('.dot');
    dots.forEach((dot, idx) => {
        dot.classList.toggle('active', idx === currentMediaIndex);
    });
}



function updatePromptView() {
    if (!activePrompt) return;
    const text = (activePrompt.prompt && activePrompt.prompt.original) || activePrompt.originalText;
    modalPrompt.value = text;
}

// Events
closeBtn.onclick = () => {
    modal.style.display = 'none';
    document.body.style.overflow = '';
    document.getElementById('modalPrev').style.display = 'none';
    document.getElementById('modalNext').style.display = 'none';
};

window.onclick = (event) => {
    if (event.target == modal) {
        modal.style.display = 'none';
        document.body.style.overflow = '';
        document.getElementById('modalPrev').style.display = 'none';
        document.getElementById('modalNext').style.display = 'none';
    }
};

document.getElementById('modalPrev').onclick = () => switchPrompt(-1);
document.getElementById('modalNext').onclick = () => switchPrompt(1);

// Settings Modal Events
showSettingsBtn.onclick = () => {
    chrome.storage.local.get(feishuFields, (data) => {
        feishuFields.forEach(field => {
            document.getElementById(field).value = data[field] || '';
        });
        settingsModal.style.display = 'flex';
        document.body.style.overflow = 'hidden';
    });
};

const testConnectionBtn = document.getElementById('testConnection');
const connectionStatus = document.getElementById('connectionStatus');

closeSettingsBtn.onclick = () => {
    settingsModal.style.display = 'none';
    document.body.style.overflow = '';
    connectionStatus.innerText = '';
    connectionStatus.className = 'connection-status';
};

testConnectionBtn.onclick = () => {
    connectionStatus.innerText = 'Testing connection...';
    connectionStatus.className = 'connection-status';

    const data = {};
    feishuFields.forEach(field => {
        data[field] = document.getElementById(field).value.trim();
    });

    if (!data.feishuAppId || !data.feishuAppSecret || !data.feishuAppToken || !data.feishuTableId) {
        connectionStatus.innerText = 'Please fill in all fields.';
        connectionStatus.classList.add('error');
        return;
    }

    chrome.runtime.sendMessage({ action: 'testFeishuConnection', data: data }, (response) => {
        if (response.status === 'success') {
            connectionStatus.innerText = response.message;
            connectionStatus.classList.add('success');
        } else {
            connectionStatus.innerText = response.message;
            connectionStatus.classList.add('error');
        }
    });
};

saveSettingsBtn.onclick = () => {
    const data = {};
    feishuFields.forEach(field => {
        data[field] = document.getElementById(field).value.trim();
    });

    chrome.storage.local.set(data, () => {
        alert('配置已保存！');
        settingsModal.style.display = 'none';
        document.body.style.overflow = '';
    });
};

// Theme Toggle
const themeToggle = document.getElementById('themeToggle');
function setTheme(theme) {
    if (theme === 'dark') {
        document.documentElement.setAttribute('data-theme', 'dark');
        document.body.classList.add('dark-mode');
        document.body.classList.remove('light-mode');
    } else {
        document.documentElement.setAttribute('data-theme', 'light');
        document.body.classList.add('light-mode');
        document.body.classList.remove('dark-mode');
    }
    localStorage.setItem('theme', theme);
}

themeToggle.addEventListener('click', () => {
    const currentTheme = localStorage.getItem('theme') || (window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
    const newTheme = currentTheme === 'dark' ? 'light' : 'dark';
    setTheme(newTheme);
});

// Load saved theme or system preferred
const savedTheme = localStorage.getItem('theme') || (window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
setTheme(savedTheme);

document.getElementById('copyPrompt').onclick = () => {
    const text = modalPrompt.value;
    navigator.clipboard.writeText(text).then(() => {
        const btn = document.getElementById('copyPrompt');
        const oldText = btn.innerText;
        btn.innerText = '已复制！';
        setTimeout(() => btn.innerText = oldText, 2000);
    });
};

document.getElementById('saveEdit').onclick = () => {
    if (!activePrompt) return;

    const newTitle = modalName.innerText.trim();
    const newContent = modalPrompt.value.trim();

    if (!newTitle || !newContent) {
        alert('标题和内容不能为空');
        return;
    }

    // Update activePrompt object
    if (!activePrompt.prompt) activePrompt.prompt = {};
    activePrompt.prompt.title = newTitle;
    activePrompt.prompt.original = newContent;

    // Send to background to save
    const btn = document.getElementById('saveEdit');
    const originalHtml = btn.innerHTML;
    btn.innerText = '正在保存...';
    btn.disabled = true;

    chrome.runtime.sendMessage({ action: 'updateExistingPrompt', data: activePrompt }, (response) => {
        btn.disabled = false;
        btn.innerText = originalHtml;

        if (response && response.status === 'success') {
            let msg = '✅ 本地保存成功！';

            if (response.feishuStatus === 'success') {
                msg += '\n☁️ 飞书同步成功！';
            } else if (response.feishuStatus === 'failed') {
                msg += `\n❌ 飞书同步失败！\n原因: ${response.feishuError || '原因未知'}`;
                console.error('Feishu Sync Detailed Error:', response.feishuError);
            } else if (response.feishuStatus === 'not_configured') {
                msg += '\n⚠️ 飞书未配置，修改仅同步至本地存储';
            }

            alert(msg);

            // Update local UI
            const idx = currentPrompts.findIndex(p => p.id === activePrompt.id);
            if (idx !== -1) {
                currentPrompts[idx] = JSON.parse(JSON.stringify(activePrompt));
                renderGrid(currentPrompts);
            }
        } else {
            alert('🚫 系统错误：保存失败，请检查插件状态或联系开发人员。');
        }
    });
};

document.getElementById('searchInput').oninput = (e) => {
    const query = e.target.value.toLowerCase();
    const filtered = currentPrompts.filter(p => {
        const title = ((p.prompt && p.prompt.title) || p.name || "").toLowerCase();
        const text = ((p.prompt && p.prompt.original) || p.originalText || "").toLowerCase();
        return title.includes(query) || text.includes(query);
    });
    renderGrid(filtered);
};

document.getElementById('cancelDelete').onclick = () => {
    confirmModal.style.display = 'none';
    if (modal.style.display !== 'flex') {
        document.body.style.overflow = '';
    }
};

document.getElementById('confirmDelete').onclick = () => {
    // Only handling single delete now
    if (deleteId) {
        chrome.runtime.sendMessage({ action: 'deletePrompt', id: deleteId }, (response) => {
            if (response && response.status === 'success') {
                confirmModal.style.display = 'none';
                document.body.style.overflow = '';
                loadData(); // Re-load and render

                if (activePrompt && activePrompt.id === deleteId) {
                    modal.style.display = 'none';
                }
            }
        });
    }
};

// Sync UI Elements
const syncModal = document.getElementById('syncModal');
const syncTitle = document.getElementById('syncTitle');
const syncDesc = document.getElementById('syncDesc');
const syncProgress = document.getElementById('syncProgress');
const syncProgressBar = document.getElementById('syncProgressBar');
const syncFooter = document.getElementById('syncFooter');
const syncConfirmBtn = document.getElementById('syncConfirmBtn');
const syncCancelBtn = document.getElementById('syncCancelBtn');
const syncIconContainer = document.getElementById('syncIconContainer');

let syncRunning = false;

function resetSyncModal() {
    syncModal.style.display = 'none';
    syncProgress.style.display = 'none';
    syncFooter.style.display = 'flex';
    syncProgressBar.style.width = '0%';
    syncRunning = false;
    document.body.style.overflow = '';
}

syncCancelBtn.onclick = resetSyncModal;

document.getElementById('syncAll').onclick = async () => {
    const btn = document.getElementById('syncAll');
    const originalHtml = btn.innerHTML;

    // 1. Verify Cloud State First
    btn.innerHTML = 'Scan...';
    btn.disabled = true;

    try {
        const checkResponse = await new Promise(resolve => {
            chrome.runtime.sendMessage({ action: 'fetchAllFeishuIds' }, resolve);
        });

        if (checkResponse && checkResponse.status === 'success') {
            const cloudIds = new Set(checkResponse.ids);
            console.log(`Cloud Scan: Found ${cloudIds.size} records in Feishu.`);

            let stateChanged = false;
            let resetCount = 0;

            // Reset local status if cloud record is missing
            currentPrompts.forEach((p, index) => {
                if (p.feishu_record_id) {
                    if (!cloudIds.has(p.feishu_record_id)) {
                        console.warn(`[Fix] Item ${index} (ID: ${p.id}) has local RecordID ${p.feishu_record_id} but NOT found in Cloud. Resetting.`);
                        p.feishu_record_id = null;
                        stateChanged = true;
                        resetCount++;
                    } else {
                        // Debug: Log the first few that ARE found to verify
                        if (index < 10) {
                            console.log(`[OK] Item ${index} (ID: ${p.id}) verified in Cloud.`);
                        }
                    }
                } else {
                    if (index < 10) console.log(`[Info] Item ${index} (ID: ${p.id}) is explicitly unsynced (no RecordID).`);
                }
            });

            if (stateChanged) {
                console.log(`State Repair: Reset ${resetCount} items that were missing in cloud.`);
                await new Promise(resolve => {
                    chrome.storage.local.set({ collectedPrompts: currentPrompts }, resolve);
                });
                renderGrid(currentPrompts);
            }
        } else {
            console.warn('Could not verify cloud state, proceeding with local assumption.', checkResponse);
        }

    } catch (e) {
        console.error('Cloud check error:', e);
    }

    btn.innerHTML = originalHtml;
    btn.disabled = false;

    // 2. Prepare Sync
    const unsynced = currentPrompts.filter(p => !p.feishu_record_id);

    if (unsynced.length === 0) {
        syncTitle.innerText = "All Synced!";
        syncDesc.innerText = "All your prompts are already synced to Feishu.";
        syncProgress.style.display = 'none';
        syncFooter.style.display = 'flex';
        syncConfirmBtn.style.display = 'none'; // Hide start button
        syncCancelBtn.innerText = "Close";
        syncModal.style.display = 'flex';
        document.body.style.overflow = 'hidden';

        syncCancelBtn.onclick = () => {
            resetSyncModal();
            syncConfirmBtn.style.display = 'block'; // Reset
            syncCancelBtn.innerText = "Cancel";
        };
        return;
    }

    // Show Confirmation in Modal
    syncTitle.innerText = "Sync to Feishu";
    syncDesc.innerText = `Found ${unsynced.length} unsynced prompts. Ready to sync?`;
    syncProgress.style.display = 'none';
    syncFooter.style.display = 'flex';
    syncConfirmBtn.style.display = 'block';
    syncConfirmBtn.innerText = "Start Sync";
    syncModal.style.display = 'flex';
    document.body.style.overflow = 'hidden';

    syncConfirmBtn.onclick = async () => {
        if (syncRunning) return;
        syncRunning = true;

        // UI to Syncing State
        syncTitle.innerText = "Syncing...";
        syncDesc.innerText = `Syncing 1 of ${unsynced.length}...`;
        syncProgress.style.display = 'block';
        syncFooter.style.display = 'none'; // Hide buttons during sync

        // Animation
        syncIconContainer.innerHTML = `<svg viewBox="0 0 24 24" fill="none" class="animate-spin" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="width:50px;height:50px;color:var(--primary-color);animation: spin 1s linear infinite;"><path d="M21 12a9 9 0 1 1-6.219-8.56"/></svg>`;

        let successCount = 0;
        let failCount = 0;
        let firstError = null;

        for (let i = 0; i < unsynced.length; i++) {
            const prompt = unsynced[i];

            // Update Progress
            const pct = Math.round(((i + 1) / unsynced.length) * 100);
            syncProgressBar.style.width = `${pct}%`;
            syncDesc.innerText = `Syncing ${i + 1} of ${unsynced.length}...`;

            await new Promise(resolve => {
                chrome.runtime.sendMessage({ action: 'syncExistingPrompt', data: prompt }, (response) => {
                    if (response && response.status === 'success') {
                        successCount++;
                    } else {
                        failCount++;
                        if (!firstError && response && response.message) {
                            firstError = response.message;
                        }
                    }
                    resolve();
                });
            });
        }

        // Sync Complete State
        syncRunning = false;
        syncIconContainer.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="color:#00c853; width:50px; height:50px;"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"></path><polyline points="22 4 12 14.01 9 11.01"></polyline></svg>`;

        syncTitle.innerText = "Sync Complete!";
        let resultMsg = `Successfully synced ${successCount} prompts.`;
        if (failCount > 0) {
            syncIconContainer.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="color:#f4212e; width:50px; height:50px;"><circle cx="12" cy="12" r="10"></circle><line x1="15" y1="9" x2="9" y2="15"></line><line x1="9" y1="9" x2="15" y2="15"></line></svg>`;
            syncTitle.innerText = "Sync Finished with Errors";
            resultMsg += ` Failed: ${failCount}.`;
            if (firstError) {
                resultMsg += `\nError: ${firstError}`;
            }
        }

        syncDesc.innerText = resultMsg;
        syncFooter.style.display = 'flex';
        syncConfirmBtn.style.display = 'none'; // Only close button needed
        syncCancelBtn.innerText = "Close";
        syncCancelBtn.onclick = () => {
            resetSyncModal();
            // Reset Icon
            syncIconContainer.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="color:var(--primary-color)"><path d="M21.5 2v6h-6M2.5 22v-6h6M2 11.5a10 10 0 0 1 18.8-4.3M22 12.5a10 10 0 0 1-18.8 4.2"/></svg>`;
            syncConfirmBtn.style.display = 'block';
            syncCancelBtn.innerText = "Cancel";
            loadData();
        };
    };
};

function exportToMarkdown() {
    if (currentPrompts.length === 0) {
        alert('没有可以导出的 Prompt');
        return;
    }

    let md = '# Collected Prompts Export\n\n';

    currentPrompts.forEach((p, index) => {
        const title = (p.prompt && p.prompt.title) || p.name || 'Untitled';
        const content = (p.prompt && p.prompt.original) || p.originalText || '';
        const author = (p.metadata && p.metadata.author) || p.author || 'Unknown';
        const date = new Date((p.metadata && p.metadata.timestamp) || p.timestamp).toLocaleString();
        const url = (p.metadata && p.metadata.sourceUrl) || p.sourceUrl || '';
        const models = ((p.metadata && p.metadata.models) || p.models || []).join(', ');

        md += `## ${index + 1}. ${title}\n\n`;
        md += `**Date:** ${date}  \n`;
        md += `**Author:** ${author}  \n`;
        md += `**Source:** [Link](${url})  \n`;
        if (models) md += `**Models:** ${models}  \n`;

        md += `\n### Prompt Content\n`;
        md += `\`\`\`\n${content}\n\`\`\`\n`;

        if (p.media && p.media.length > 0) {
            md += `\n### Media\n`;
            p.media.forEach(m => {
                const mediaUrl = typeof m === 'object' ? m.url : m;
                const mediaType = typeof m === 'object' && m.type === 'video' ? 'Video' : 'Image';
                md += `- [${mediaType}](${mediaUrl})\n`;
                if (mediaType === 'Image') {
                    md += `  ![](${mediaUrl})\n`;
                }
            });
        }

        md += `\n---\n\n`;
    });

    const blob = new Blob([md], { type: 'text/markdown' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `twitter-prompts-${new Date().toISOString().split('T')[0]}.md`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
}

document.getElementById('exportXML').onclick = exportToMarkdown;

// Initial Load
function syncDelete(id) {
    chrome.runtime.sendMessage({ action: 'deletePrompt', id: id }, (response) => {
        if (response && response.status === 'success') {
            loadData();
        }
    });
}
chrome.storage.local.get({ collectedPrompts: [] }, (data) => {
    currentPrompts = data.collectedPrompts;
    renderGrid(currentPrompts);

    // Check for hash
    const hash = window.location.hash.slice(1);
    if (hash) {
        const item = currentPrompts.find(p => p.id === hash);
        if (item) openModal(item);
    }
});
