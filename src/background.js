const FEISHU_API = {
  AUTH: 'https://open.feishu.cn/open-apis/auth/v3/tenant_access_token/internal',
  BITABLE: 'https://open.feishu.cn/open-apis/bitable/v1/apps/'
};

async function getFeishuToken() {
  const settings = await chrome.storage.local.get(['feishuAppId', 'feishuAppSecret']);
  if (!settings.feishuAppId || !settings.feishuAppSecret) return null;

  try {
    const res = await fetch(FEISHU_API.AUTH, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        app_id: settings.feishuAppId,
        app_secret: settings.feishuAppSecret
      })
    });
    const data = await res.json();
    return data.tenant_access_token;
  } catch (e) {
    console.error('Feishu Auth Error:', e);
    return null;
  }
}

const REQUIRED_FIELDS = [
  { name: 'Prompt Title', type: 1 }, // Text
  { name: 'Content', type: 1 },      // Text
  { name: 'Author', type: 1 },       // Text
  { name: 'Source URL', type: 1 },   // Text
  { name: 'Cover URL', type: 1 },    // Text
  { name: 'Created At', type: 2 },    // Number (timestamp)
  { name: 'Models', type: 4 },       // Multi-select
  { name: 'ID', type: 1 }            // Internal ID for matching
];

async function ensureFeishuFields(token, appToken, tableId) {
  try {
    const existingNames = new Set();
    let pageToken = null;
    let hasMore = true;

    // 1. Fetch all existing fields with pagination
    while (hasMore) {
      let listUrl = `${FEISHU_API.BITABLE}${appToken}/tables/${tableId}/fields?page_size=100`;
      if (pageToken) listUrl += `&page_token=${pageToken}`;

      const res = await fetch(listUrl, {
        method: 'GET',
        headers: { 'Authorization': `Bearer ${token}` }
      });
      const data = await res.json();

      if (data.code !== 0) {
        throw new Error(`List Fields Failed: ${data.msg} (${data.code})`);
      }

      if (data.data && data.data.items) {
        data.data.items.forEach(f => existingNames.add(f.field_name));
      }

      hasMore = data.data.has_more;
      pageToken = data.data.page_token;
    }

    // 2. Create missing fields
    for (const field of REQUIRED_FIELDS) {
      if (!existingNames.has(field.name)) {
        console.log(`Creating missing field: ${field.name}`);
        const createUrl = `${FEISHU_API.BITABLE}${appToken}/tables/${tableId}/fields`;

        // For MultiSelect, we must ensure options are handled or dynamic. 
        // Note: Writing new options to a MultiSelect field usually works if the user has permission, 
        // but creating the field with empty options is the correct start.
        const res = await fetch(createUrl, {
          method: 'POST',
          headers: {
            'Authorization': `Bearer ${token}`,
            'Content-Type': 'application/json'
          },
          body: JSON.stringify({
            field_name: field.name,
            type: field.type,
            property: field.type === 4 ? { options: [] } : {}
          })
        });

        const createData = await res.json();
        if (createData.code !== 0) {
          throw new Error(`Create Field '${field.name}' Failed: ${createData.msg} (${createData.code}). Check App Permissions (bitable:app:edit).`);
        }
      }
    }
  } catch (e) {
    console.error('Feishu Field Detection Error:', e);
    throw e; // Re-throw to Stop Sync
  }
}

async function syncToFeishu(promptData) {
  const settings = await chrome.storage.local.get(['feishuAppToken', 'feishuTableId']);
  if (!settings.feishuAppToken || !settings.feishuTableId) return { recordId: null, error: 'Configuration missing' };

  const token = await getFeishuToken();
  if (!token) return { recordId: null, error: 'Authentication failed (Check App ID/Secret)' };

  // Ensure fields
  try {
    await ensureFeishuFields(token, settings.feishuAppToken, settings.feishuTableId);
  } catch (e) {
    console.warn('Field check failed:', e);
    // If we can't ensure fields, insertion will likely fail with "Field not found" (1254045).
    // So we should fail early and return the specific error.
    return { recordId: null, error: e.message };
  }

  const fields = {
    'Prompt Title': promptData.prompt.title,
    'Content': promptData.prompt.original,
    'Author': promptData.metadata.author,
    'Source URL': promptData.metadata.sourceUrl,
    'Cover URL': promptData.display.cover || '',
    'Created At': new Date(promptData.metadata.timestamp).getTime(),
    'ID': promptData.id
  };

  if (promptData.metadata.models && promptData.metadata.models.length > 0) {
    fields['Models'] = promptData.metadata.models;
  }

  try {
    const url = `${FEISHU_API.BITABLE}${settings.feishuAppToken}/tables/${settings.feishuTableId}/records`;
    const res = await fetch(url, {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${token}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ fields })
    });
    const data = await res.json();
    if (data.code === 0) {
      return { recordId: data.data.record.record_id, error: null };
    } else {
      console.warn('Feishu Save Record Fail:', data);
      return { recordId: null, error: `Save failed: ${data.msg} (Code: ${data.code})` };
    }
  } catch (e) {
    console.error('Feishu Sync Error:', e);
    return { recordId: null, error: `Network error: ${e.message}` };
  }
}

async function deleteFromFeishu(recordId) {
  const settings = await chrome.storage.local.get(['feishuAppToken', 'feishuTableId']);
  if (!settings.feishuAppToken || !settings.feishuTableId || !recordId) return;

  const token = await getFeishuToken();
  if (!token) return;

  try {
    const url = `${FEISHU_API.BITABLE}${settings.feishuAppToken}/tables/${settings.feishuTableId}/records/${recordId}`;
    const res = await fetch(url, {
      method: 'DELETE',
      headers: { 'Authorization': `Bearer ${token}` }
    });
    const data = await res.json();
    // distinct handling: code 0 is success. 
    // If code is not 0, it might be 'record not found' or other error. 
    // Since we are doing one-way sync (Plugin -> Feishu), we ignore cloud errors to ensure local deletion proceeds.
    if (data.code !== 0) {
      console.warn('Feishu Delete Warning (Proceeding with local delete):', data.msg);
    }
  } catch (e) {
    console.error('Feishu Delete Network Error (Proceeding with local delete):', e);
  }
}

chrome.runtime.onInstalled.addListener(() => {
  console.log('Twitter Prompt Collector installed.');
});

chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  if (request.action === 'savePrompt') {
    handleSavePrompt(request.data, sendResponse);
    return true;
  }
  if (request.action === 'deletePrompt') {
    handleDeletePrompt(request.id, sendResponse);
    return true;
  }
  if (request.action === 'testFeishuConnection') {
    handleTestConnection(request.data, sendResponse);
    return true;
  }
  if (request.action === 'syncExistingPrompt') {
    handleSyncExistingPrompt(request.data, sendResponse);
    return true;
  }
  if (request.action === 'updateExistingPrompt') {
    handleUpdateExistingPrompt(request.data, sendResponse);
    return true;
  }
  if (request.action === 'fetchAllFeishuIds') {
    handleFetchAllFeishuIds(sendResponse);
    return true;
  }
});

async function handleSavePrompt(promptData, sendResponse) {
  // 1. Sync to Feishu first (optional: or do it in parallel)
  // syncToFeishu now returns { recordId, error }
  const syncResult = await syncToFeishu(promptData);
  const feishuRecordId = syncResult.recordId;
  const feishuError = syncResult.error;

  let feishuStatus = 'not_configured';

  // Check if Feishu is configured to distinguish between "not set up" and "failed"
  const settings = await chrome.storage.local.get(['feishuAppToken']);
  if (settings.feishuAppToken) {
    feishuStatus = feishuRecordId ? 'success' : 'failed';
  }

  if (feishuRecordId) {
    promptData.feishu_record_id = feishuRecordId;
  }

  // 2. Save locally
  chrome.storage.local.get({ collectedPrompts: [] }, (data) => {
    const newList = [...data.collectedPrompts, promptData];
    chrome.storage.local.set({ collectedPrompts: newList }, () => {
      sendResponse({ status: 'success', feishuStatus: feishuStatus, feishuError: feishuError });
    });
  });
}

async function handleDeletePrompt(id, sendResponse) {
  chrome.storage.local.get({ collectedPrompts: [] }, async (data) => {
    const itemToDelete = data.collectedPrompts.find(p => p.id === id);
    if (itemToDelete && itemToDelete.feishu_record_id) {
      await deleteFromFeishu(itemToDelete.feishu_record_id);
    }

    const newList = data.collectedPrompts.filter(p => p.id !== id);
    chrome.storage.local.set({ collectedPrompts: newList }, () => {
      sendResponse({ status: 'success' });
    });
  });
}

async function handleTestConnection(data, sendResponse) {
  const { feishuAppId, feishuAppSecret, feishuAppToken, feishuTableId } = data;

  try {
    // 1. Get Token
    const authRes = await fetch(FEISHU_API.AUTH, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        app_id: feishuAppId,
        app_secret: feishuAppSecret
      })
    });
    const authData = await authRes.json();

    if (authData.code !== 0) {
      sendResponse({ status: 'error', message: `Auth Failed: ${authData.msg} (Code: ${authData.code})` });
      return;
    }

    const token = authData.tenant_access_token;

    // 2. Validate Table Access (List Fields)
    const listUrl = `${FEISHU_API.BITABLE}${feishuAppToken}/tables/${feishuTableId}/fields`;
    const listRes = await fetch(listUrl, {
      method: 'GET',
      headers: { 'Authorization': `Bearer ${token}` }
    });
    const listData = await listRes.json();

    if (listData.code !== 0) {
      sendResponse({ status: 'error', message: `Table Access Failed: ${listData.msg} (Code: ${listData.code}). Check App Token and Table ID.` });
      return;
    }

    sendResponse({ status: 'success', message: 'Connection Successful! Table access verified.' });

  } catch (e) {
    sendResponse({ status: 'error', message: `Network/Unknown Error: ${e.message}` });
  }
}
async function handleSyncExistingPrompt(promptData, sendResponse) {
  const syncResult = await syncToFeishu(promptData);
  if (syncResult.recordId) {
    // Update local storage with new ID
    chrome.storage.local.get({ collectedPrompts: [] }, (data) => {
      const updatedList = data.collectedPrompts.map(p => {
        if (p.id === promptData.id) {
          return { ...p, feishu_record_id: syncResult.recordId };
        }
        return p;
      });
      chrome.storage.local.set({ collectedPrompts: updatedList }, () => {
        sendResponse({ status: 'success' });
      });
    });
  } else {
    sendResponse({ status: 'error', message: syncResult.error });
  }
}

async function handleUpdateExistingPrompt(promptData, sendResponse) {
  let feishuStatus = 'not_configured';
  let feishuError = null;

  // 1. Check if Feishu is configured
  const settings = await chrome.storage.local.get(['feishuAppToken', 'feishuTableId']);
  const isConfigured = settings.feishuAppToken && settings.feishuTableId;

  // 2. Update locally first
  chrome.storage.local.get({ collectedPrompts: [] }, async (data) => {
    const updatedList = data.collectedPrompts.map(p => {
      if (p.id === promptData.id) {
        return { ...p, ...promptData };
      }
      return p;
    });

    chrome.storage.local.set({ collectedPrompts: updatedList }, async () => {
      // 3. Attempt Feishu Sync if configured
      if (isConfigured) {
        const syncResult = await patchToFeishu(promptData);
        feishuStatus = syncResult.success ? 'success' : 'failed';
        feishuError = syncResult.error;
      }

      sendResponse({
        status: 'success',
        feishuStatus: feishuStatus,
        feishuError: feishuError
      });
    });
  });
}

async function patchToFeishu(promptData) {
  const settings = await chrome.storage.local.get(['feishuAppToken', 'feishuTableId']);
  if (!settings.feishuAppToken || !settings.feishuTableId) {
    return { success: false, error: 'Configuration missing' };
  }

  const token = await getFeishuToken();
  if (!token) return { success: false, error: 'Authentication failed' };

  let recordId = promptData.feishu_record_id;

  // 1. "通过 ID 寻找记录" - Always try to verify/find the record ID by our internal ID field first
  try {
    const searchUrl = `${FEISHU_API.BITABLE}${settings.feishuAppToken}/tables/${settings.feishuTableId}/records/search`;
    const searchRes = await fetch(searchUrl, {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${token}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        filter: {
          conjunction: 'and',
          conditions: [
            {
              field_name: 'ID',
              operator: 'is',
              value: [promptData.id]
            }
          ]
        }
      })
    });
    const searchData = await searchRes.json();

    if (searchData.code === 0 && searchData.data && searchData.data.items && searchData.data.items.length > 0) {
      recordId = searchData.data.items[0].record_id;

      // Update local storage if the ID was missing or different
      if (recordId !== promptData.feishu_record_id) {
        chrome.storage.local.get({ collectedPrompts: [] }, (data) => {
          const newList = data.collectedPrompts.map(p => {
            if (p.id === promptData.id) return { ...p, feishu_record_id: recordId };
            return p;
          });
          chrome.storage.local.set({ collectedPrompts: newList });
        });
      }
    } else {
      // 2. If NOT found via search, create a NEW record as requested
      console.log('Record not found in Feishu by ID, creating new one...');
      const syncResult = await syncToFeishu(promptData);
      if (syncResult.recordId) {
        // Update local to store the new cloud ID
        chrome.storage.local.get({ collectedPrompts: [] }, (data) => {
          const newList = data.collectedPrompts.map(p => {
            if (p.id === promptData.id) return { ...p, feishu_record_id: syncResult.recordId };
            return p;
          });
          chrome.storage.local.set({ collectedPrompts: newList });
        });
        return { success: true };
      } else {
        return { success: false, error: `新建记录失败: ${syncResult.error}` };
      }
    }
  } catch (e) {
    console.error('Feishu Search Error:', e);
    // If search fails, but we have a recordId locally, we could try to fallback
    if (!recordId) return { success: false, error: `查询记录失败: ${e.message}` };
  }

  const fields = {
    'Prompt Title': promptData.prompt.title,
    'Content': promptData.prompt.original,
    'ID': promptData.id
  };

  const models = (promptData.metadata && promptData.metadata.models) || [];
  if (models.length > 0) {
    fields['Models'] = models;
  }

  try {
    const url = `${FEISHU_API.BITABLE}${settings.feishuAppToken}/tables/${settings.feishuTableId}/records/${recordId}`;
    console.log('Patching Feishu Record:', url);

    const res = await fetch(url, {
      method: 'PATCH',
      headers: {
        'Authorization': `Bearer ${token}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ fields })
    });

    const responseText = await res.text();
    let data;
    try {
      data = JSON.parse(responseText);
    } catch (e) {
      if (res.status === 404) {
        return { success: false, error: 'URL 404: 更新时找不到记录。' };
      }
      return { success: false, error: `服务器响应异常 (HTTP ${res.status}): ${responseText.substring(0, 50)}` };
    }

    if (data.code === 0) {
      return { success: true };
    } else {
      return { success: false, error: `${data.msg} (代码: ${data.code})` };
    }
  } catch (e) {
    return { success: false, error: `网络更新失败: ${e.message}` };
  }
}

async function handleFetchAllFeishuIds(sendResponse) {
  const settings = await chrome.storage.local.get(['feishuAppToken', 'feishuTableId']);
  if (!settings.feishuAppToken || !settings.feishuTableId) {
    sendResponse({ status: 'error', message: 'Configuration missing' });
    return;
  }

  const token = await getFeishuToken();
  if (!token) {
    sendResponse({ status: 'error', message: 'Authentication failed' });
    return;
  }

  try {
    const allIds = [];
    let pageToken = null;
    let hasMore = true;

    while (hasMore) {
      let listUrl = `${FEISHU_API.BITABLE}${settings.feishuAppToken}/tables/${settings.feishuTableId}/records?page_size=100`;
      if (pageToken) listUrl += `&page_token=${pageToken}`;

      const res = await fetch(listUrl, {
        method: 'GET',
        headers: { 'Authorization': `Bearer ${token}` }
      });
      const data = await res.json();

      if (data.code !== 0) {
        // If list fails, we might just return what we have or error out. 
        // Let's error out to be safe.
        sendResponse({ status: 'error', message: `List Records Failed: ${data.msg}` });
        return;
      }

      if (data.data && data.data.items) {
        data.data.items.forEach(record => {
          allIds.push(record.record_id);
        });
      }

      hasMore = data.data.has_more;
      pageToken = data.data.page_token;
    }

    sendResponse({ status: 'success', ids: allIds });

  } catch (e) {
    console.error('Fetch All IDs Error:', e);
    sendResponse({ status: 'error', message: e.message });
  }
}
