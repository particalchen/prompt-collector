/* content_script.js */

let isEnabled = true;
const IS_TWITTER = window.location.host.includes('twitter.com') || window.location.host.includes('x.com');

// Initial sync
chrome.storage.local.get({ enableInjection: true }, (data) => {
    isEnabled = data.enableInjection;
    if (!isEnabled) removeButtons();
});

// Listen for storage changes
chrome.storage.onChanged.addListener((changes) => {
    if (changes.enableInjection) {
        isEnabled = changes.enableInjection.newValue;
        if (!isEnabled) {
            removeButtons();
        } else {
            injectButtons();
        }
    }
});

function removeButtons() {
    document.querySelectorAll('.prompt-collect-btn-wrapper').forEach(btn => btn.remove());
}

// Function to create and inject the "Add" button
function injectButtons() {
    if (!isEnabled) return;
    if (!window.location.href.includes('/status/')) return;

    const tweets = document.querySelectorAll('[data-testid="tweet"]');

    tweets.forEach(tweet => {
        const actionBar = tweet.querySelector('[role="group"]');
        if (actionBar && !actionBar.querySelector('.prompt-collect-btn-wrapper')) {
            const collectBtn = document.createElement('div');
            collectBtn.className = 'prompt-collect-btn-wrapper';
            collectBtn.innerHTML = `
        <button class="prompt-add-btn" title="Add Prompt">
          <svg viewBox="0 0 24 24" aria-hidden="true" class="btn-icon"><g><path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm5 11h-4v4h-2v-4H7v-2h4V7h2v4h4v2z"></path></g></svg>
          <span class="btn-text">添加</span>
        </button>
      `;

            collectBtn.addEventListener('click', (e) => {
                e.preventDefault();
                e.stopPropagation();
                handleCollect(tweet);
            });

            actionBar.appendChild(collectBtn);
        }
    });
}

function showToast(message) {
    let toast = document.getElementById('prompt-collector-toast');
    if (!toast) {
        toast = document.createElement('div');
        toast.id = 'prompt-collector-toast';
        document.body.appendChild(toast);
    }
    toast.innerText = message;
    toast.classList.add('show');

    setTimeout(() => {
        toast.classList.remove('show');
    }, 3000);
}

// Helper to capture a frame from a video at a specific time (default 2s)
async function captureVideoFrame(videoUrl, time = 2) {
    if (!videoUrl) return null;
    return new Promise((resolve) => {
        const video = document.createElement('video');
        video.style.display = 'none';
        video.muted = true;
        video.playsInline = true;
        video.crossOrigin = 'anonymous';

        const timeout = setTimeout(() => {
            cleanup();
            resolve(null);
        }, 8000);

        const cleanup = () => {
            clearTimeout(timeout);
            video.pause();
            video.src = "";
            video.load();
            video.remove();
        };

        video.onloadedmetadata = () => {
            video.currentTime = Math.min(time, video.duration > 0 ? video.duration : time);
        };

        video.onseeked = () => {
            try {
                const canvas = document.createElement('canvas');
                canvas.width = video.videoWidth;
                canvas.height = video.videoHeight;
                if (canvas.width === 0 || canvas.height === 0) {
                    cleanup();
                    resolve(null);
                    return;
                }
                const ctx = canvas.getContext('2d');
                ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
                const dataUrl = canvas.toDataURL('image/jpeg', 0.8);
                cleanup();
                resolve(dataUrl);
            } catch (e) {
                console.warn("Frame capture failed:", e);
                cleanup();
                resolve(null);
            }
        };

        video.onerror = (e) => {
            console.warn("Video load error for capture:", e);
            cleanup();
            resolve(null);
        };

        video.src = videoUrl;
        // Optimization: Do NOT append to body, which can be dangerous and heavy
        video.load();
    });
}

function detectModels(text) {
    const models = {
        'Midjourney': /midjourney|mj/i,
        'Nano Banana': /nano banana|nano/i,
        'JiMeng': /jimeng|即梦/i,
        'KeLing': /keling|可灵/i,
        'GPT Image': /gpt|dall-e|dalle|chatgpt/i,
        'Flux': /flux/i,
        'Sora': /sora/i,
        'Veo': /veo/i,
        'Wan': /wan\s?2\.1|wan/i,
        'Vidu': /vidu/i,
        'Hailuo': /hailuo|海螺/i,
        'LTXV': /ltxv/i,
        'Grok': /grok/i
    };
    const found = [];
    for (const [name, regex] of Object.entries(models)) {
        if (regex.test(text)) found.push(name);
    }
    return found;
}

async function handleCollect(tweet) {
    const queryText = (el) => {
        if (!el) return "";
        const clone = el.cloneNode(true);
        const selectorsToRemove = [
            '[role="link"][dir="ltr"]',
            'a[href*="/status/"]',
            'time',
            '[data-testid="caret"]',
            'span[dir="ltr"]',
        ];
        selectorsToRemove.forEach(selector => {
            clone.querySelectorAll(selector).forEach(n => {
                const innerT = n.innerText.toLowerCase();
                if (selector !== 'span[dir="ltr"]' || innerT.includes('translate') || innerT.includes('翻译')) {
                    n.remove();
                }
            });
        });
        let text = clone.innerText.trim();
        const jsonMatch = text.match(/\{[\s\S]*\}/);
        if (jsonMatch) {
            try {
                const parsed = JSON.parse(jsonMatch[0]);
                return JSON.stringify(parsed, null, 2);
            } catch (e) { }
        }
        const lines = text.split('\n').map(l => l.trim()).filter(line => {
            const l = line.toLowerCase();
            const noise = ['translate post', '翻译推文', '翻译', 'show more', '显示更多'];
            return !noise.some(n => l === n) && line.length > 0;
        });
        return lines.join('\n').trim();
    };

    const authorNameEl = tweet.querySelector('[data-testid="User-Name"]');
    const authorName = authorNameEl ? authorNameEl.innerText.split('\n')[0] : "Unknown";
    const tweetTextElement = tweet.querySelector('[data-testid="tweetText"]');
    const tweetOriginalRaw = queryText(tweetTextElement);
    const modelsFound = detectModels(tweetOriginalRaw);

    const videoElements = Array.from(tweet.querySelectorAll('video'));
    const videos = [];
    let videoCover = null;

    for (const v of videoElements) {
        let src = v.src || v.querySelector('source')?.src;
        // If it's a blob, try to see if it's already in our list or if we can find a better URL
        if (src && (src.startsWith('http') || src.startsWith('blob'))) {
            videos.push({ type: 'video', url: src, poster: v.poster });
            // CRITICAL FIX: Removed captureVideoFrame call here. 
            // Twitter's video blobs are NOT standard file blobs and attempting to load them
            // into a new video element can cause major browser instability/crashes.
            // We'll rely on the existing poster or images captured below.
        }
    }

    const images = Array.from(tweet.querySelectorAll('img[src*="media"]'))
        .map(img => {
            try {
                const url = new URL(img.src);
                const format = url.searchParams.get('format') || 'jpg';
                return `${url.origin}${url.pathname}?format=${format}&name=large`;
            } catch (e) { return img.src; }
        })
        .filter((value, index, self) => self.indexOf(value) === index);

    const media = [
        ...videos,
        ...images.map(v => ({ type: 'image', url: v }))
    ];

    const cover = videoCover || (videos.length > 0 ? videos[0].poster : (images.length > 0 ? images[0] : ""));

    const collectedData = {
        id: Date.now().toString(),
        prompt: {
            original: tweetOriginalRaw,
            title: `${authorName}'s Prompt`
        },
        metadata: {
            author: authorName,
            models: modelsFound,
            timestamp: new Date().toISOString(),
            sourceUrl: window.location.href
        },
        media: media,
        display: {
            cover: cover
        }
    };

    try {
        if (!chrome.runtime?.id) {
            showToast('插件已更新，请刷新页面后重试');
            return;
        }
        chrome.runtime.sendMessage({ action: 'savePrompt', data: collectedData }, (response) => {
            if (chrome.runtime.lastError) {
                console.warn('SendMessage Error:', chrome.runtime.lastError);
                showToast('保存失败，请刷新页面');
                return;
            }
            if (response && response.status === 'success') {
                if (response.feishuStatus === 'success') {
                    showToast('✅ 已收集 (飞书同步成功)');
                } else if (response.feishuStatus === 'failed') {
                    const errorMsg = response.feishuError ? `: ${response.feishuError}` : '';
                    showToast(`⚠️ 已本地收集 (飞书同步失败${errorMsg})`);
                } else {
                    showToast('✅ 已本地收集');
                }
            }
        });
    } catch (e) {
        console.error('Extension context invalidated:', e);
        showToast('插件连接已断开，请刷新页面');
    }
}

const observer = new MutationObserver(() => { injectButtons(); });
observer.observe(document.body, { childList: true, subtree: true });
injectButtons();

let lastUrl = location.href;
setInterval(() => {
    if (location.href !== lastUrl) {
        lastUrl = location.href;
        injectButtons();
    }
}, 1000);

// ===== PROMPT QUICK INSERT FEATURE =====

let activeInputElement = null;
let promptInsertBtn = null;
let promptSelectorModal = null;

// Create the floating insert button
function createPromptInsertButton() {
    if (promptInsertBtn) return promptInsertBtn;

    promptInsertBtn = document.createElement('div');
    promptInsertBtn.className = 'prompt-insert-btn';
    promptInsertBtn.innerHTML = `
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <path d="M12 2L2 7l10 5 10-5-10-5z"></path>
            <path d="M2 17l10 5 10-5"></path>
            <path d="M2 12l10 5 10-5"></path>
        </svg>
    `;
    promptInsertBtn.title = '插入收藏的 Prompt';
    promptInsertBtn.style.display = 'none';
    document.body.appendChild(promptInsertBtn);

    promptInsertBtn.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        showPromptSelector();
    });

    return promptInsertBtn;
}

// Position the button near the active input
function positionInsertButton(inputEl) {
    if (!promptInsertBtn) createPromptInsertButton();

    const rect = inputEl.getBoundingClientRect();
    const scrollY = window.scrollY || window.pageYOffset;
    const scrollX = window.scrollX || window.pageXOffset;

    promptInsertBtn.style.top = `${rect.top + scrollY}px`;
    promptInsertBtn.style.left = `${rect.right + scrollX + 8}px`;
    promptInsertBtn.style.display = 'flex';
}

// Hide the button
function hideInsertButton() {
    if (promptInsertBtn) {
        promptInsertBtn.style.display = 'none';
    }
}

// Show prompt selector modal
function showPromptSelector() {
    chrome.storage.local.get({ collectedPrompts: [] }, (data) => {
        const prompts = data.collectedPrompts;

        if (prompts.length === 0) {
            showToast('暂无收藏的 Prompt');
            return;
        }

        createPromptSelectorModal(prompts);
    });
}

// Create the prompt selector modal
function createPromptSelectorModal(prompts) {
    // Remove existing modal if any
    if (promptSelectorModal) {
        promptSelectorModal.remove();
    }

    promptSelectorModal = document.createElement('div');
    promptSelectorModal.className = 'prompt-selector-modal';

    const modalContent = document.createElement('div');
    modalContent.className = 'prompt-selector-content';

    // Header
    const header = document.createElement('div');
    header.className = 'prompt-selector-header';
    header.innerHTML = `
        <h3>选择 Prompt</h3>
        <button class="prompt-selector-close">×</button>
    `;

    // Search box
    const searchBox = document.createElement('input');
    searchBox.type = 'text';
    searchBox.className = 'prompt-selector-search';
    searchBox.placeholder = '搜索 Prompt...';

    // Mode toggle
    const modeToggle = document.createElement('div');
    modeToggle.className = 'prompt-insert-mode';
    modeToggle.innerHTML = `
        <label>
            <input type="radio" name="insertMode" value="replace" checked>
            <span>替换</span>
        </label>
        <label>
            <input type="radio" name="insertMode" value="append">
            <span>追加</span>
        </label>
    `;

    // Prompt list
    const listContainer = document.createElement('div');
    listContainer.className = 'prompt-selector-list';

    const renderPrompts = (filteredPrompts) => {
        listContainer.innerHTML = '';

        if (filteredPrompts.length === 0) {
            listContainer.innerHTML = '<div class="no-prompts">未找到匹配的 Prompt</div>';
            return;
        }

        filteredPrompts.forEach(item => {
            const title = (item.prompt && item.prompt.title) || item.name || 'Untitled';
            const content = (item.prompt && item.prompt.original) || item.content || '';
            const preview = content.substring(0, 100) + (content.length > 100 ? '...' : '');
            const models = (item.metadata && item.metadata.models) || item.models || [];

            const promptItem = document.createElement('div');
            promptItem.className = 'prompt-selector-item';
            promptItem.innerHTML = `
                <div class="prompt-item-title">${title}</div>
                <div class="prompt-item-preview">${preview}</div>
                <div class="prompt-item-models">
                    ${models.map(m => `<span class="model-tag-small">${m}</span>`).join('')}
                </div>
            `;

            promptItem.addEventListener('click', () => {
                const mode = modeToggle.querySelector('input[name="insertMode"]:checked').value;
                insertPromptToInput(content, mode);
                closePromptSelector();
            });

            listContainer.appendChild(promptItem);
        });
    };

    // Initial render
    renderPrompts(prompts);

    // Search functionality
    searchBox.addEventListener('input', (e) => {
        const query = e.target.value.toLowerCase();
        const filtered = prompts.filter(item => {
            const title = ((item.prompt && item.prompt.title) || item.name || '').toLowerCase();
            const content = ((item.prompt && item.prompt.original) || item.content || '').toLowerCase();
            return title.includes(query) || content.includes(query);
        });
        renderPrompts(filtered);
    });

    // Close button
    header.querySelector('.prompt-selector-close').addEventListener('click', closePromptSelector);

    // Assemble modal
    modalContent.appendChild(header);
    modalContent.appendChild(searchBox);
    modalContent.appendChild(modeToggle);
    modalContent.appendChild(listContainer);
    promptSelectorModal.appendChild(modalContent);
    document.body.appendChild(promptSelectorModal);

    // Close on background click
    promptSelectorModal.addEventListener('click', (e) => {
        if (e.target === promptSelectorModal) {
            closePromptSelector();
        }
    });

    // Focus search box
    setTimeout(() => searchBox.focus(), 100);
}

// Close prompt selector
function closePromptSelector() {
    if (promptSelectorModal) {
        promptSelectorModal.remove();
        promptSelectorModal = null;
    }
}

// Insert prompt into the active input
function insertPromptToInput(content, mode) {
    if (!activeInputElement) return;

    const isContentEditable = activeInputElement.isContentEditable;

    if (isContentEditable) {
        // Handle contenteditable elements
        if (mode === 'replace') {
            activeInputElement.textContent = content;
        } else {
            activeInputElement.textContent += '\n' + content;
        }

        // Trigger input event
        activeInputElement.dispatchEvent(new Event('input', { bubbles: true }));
    } else {
        // Handle input/textarea elements
        if (mode === 'replace') {
            activeInputElement.value = content;
        } else {
            const currentValue = activeInputElement.value;
            const separator = currentValue ? '\n' : '';
            activeInputElement.value = currentValue + separator + content;
        }

        // Trigger input and change events
        activeInputElement.dispatchEvent(new Event('input', { bubbles: true }));
        activeInputElement.dispatchEvent(new Event('change', { bubbles: true }));
    }

    showToast(`✅ Prompt 已${mode === 'replace' ? '替换' : '追加'}到输入框`);
}

// Track focus on input elements
function attachInputListeners() {
    const inputSelectors = 'input[type="text"], input:not([type]), textarea, [contenteditable="true"]';

    document.addEventListener('focusin', (e) => {
        const target = e.target;
        if (target.matches(inputSelectors)) {
            activeInputElement = target;
            positionInsertButton(target);
        }
    });

    document.addEventListener('focusout', (e) => {
        // Delay hiding to allow button click
        setTimeout(() => {
            if (document.activeElement !== promptInsertBtn &&
                !promptInsertBtn?.contains(document.activeElement)) {
                hideInsertButton();
            }
        }, 200);
    });

    // Reposition button on scroll or resize
    window.addEventListener('scroll', () => {
        if (activeInputElement && promptInsertBtn?.style.display !== 'none') {
            positionInsertButton(activeInputElement);
        }
    }, { passive: true });

    window.addEventListener('resize', () => {
        if (activeInputElement && promptInsertBtn?.style.display !== 'none') {
            positionInsertButton(activeInputElement);
        }
    }, { passive: true });
}

// Initialize
createPromptInsertButton();
attachInputListeners();

// ===== END PROMPT QUICK INSERT FEATURE =====

// Message Listener for Generic Collection
chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
    if (request.action === 'genericCollect') {
        handleGenericCollect().then(result => sendResponse(result));
        return true; // Keep channel open for async
    }
});

async function handleGenericCollect() {
    // 1. Get Text (Priority: Selection > Meta Description > Title)
    let promptText = window.getSelection().toString().trim();
    let isFromSelection = true;

    if (!promptText) {
        isFromSelection = false;
        // Try to find large text blocks that might be prompts (common on AI image sites)
        const possiblePrompts = Array.from(document.querySelectorAll('p, div, span'))
            .filter(el => {
                const text = el.innerText.trim();
                return text.length > 50 && text.length < 2000 && !el.children.length;
            })
            .sort((a, b) => b.innerText.length - a.innerText.length);

        if (possiblePrompts.length > 0) {
            promptText = possiblePrompts[0].innerText.trim();
        } else {
            const metaDesc = document.querySelector('meta[name="description"]')?.content;
            const ogDesc = document.querySelector('meta[property="og:description"]')?.content;
            promptText = metaDesc || ogDesc || document.title;
        }
    }

    // Heuristic Check: If it's too short and NOT from selection, it's likely truncated or bad metadata
    if (!isFromSelection && promptText.length < 30) {
        showToast('无法提取完整 Prompt，请手动选中文本后再试');
        return { status: 'error', message: 'Incomplete prompt' };
    }

    // 2. Get Media (Images > 200px or Videos)
    let images = Array.from(document.querySelectorAll('img'))
        .filter(img => img.naturalWidth > 200 || img.width > 200)
        .map(img => img.src);

    // Add og:image if available
    const ogImage = document.querySelector('meta[property="og:image"]')?.content;
    if (ogImage && !images.includes(ogImage)) images.unshift(ogImage);

    const videos = Array.from(document.querySelectorAll('video'))
        .map(v => ({ type: 'video', url: v.src || v.querySelector('source')?.src, poster: v.poster }))
        .filter(v => v.url);

    // Filter duplicates
    images = [...new Set(images)];

    // 3. Validate - MUST have both text and media
    if (!promptText || (images.length === 0 && videos.length === 0)) {
        showToast('内容不全（缺少文字或媒体），无法收集');
        return { status: 'error', message: 'Incomplete content' };
    }

    // 4. Construct Data
    const media = [
        ...videos,
        ...images.map(url => ({ type: 'image', url }))
    ];

    const collectedData = {
        id: Date.now().toString(),
        prompt: {
            original: promptText,
            title: document.title || 'Collected Page'
        },
        metadata: {
            author: 'Web Page',
            models: detectModels(promptText),
            timestamp: new Date().toISOString(),
            sourceUrl: window.location.href
        },
        media: media,
        display: {
            cover: videos.length > 0 ? videos[0].poster : images[0]
        }
    };

    // 5. Send to background
    return new Promise((resolve) => {
        chrome.runtime.sendMessage({ action: 'savePrompt', data: collectedData }, (response) => {
            if (chrome.runtime.lastError) {
                console.warn('Generic Collect Error:', chrome.runtime.lastError);
                showToast('插件连接失效，请刷新页面');
                resolve({ status: 'error' });
                return;
            }
            if (response && response.status === 'success') {
                if (response.feishuStatus === 'success') {
                    showToast('✅ 已收集 (飞书同步成功)');
                } else if (response.feishuStatus === 'failed') {
                    const errorMsg = response.feishuError ? `: ${response.feishuError}` : '';
                    showToast(`⚠️ 已本地收集 (飞书同步失败${errorMsg})`);
                } else {
                    showToast('✅ 已本地收集');
                }
                resolve({ status: 'success' });
            } else {
                showToast('搜集失败');
                resolve({ status: 'error' });
            }
        });
    });
}
