/**
 * Lyra Chrome Extension — Background Service Worker (MV3)
 *
 * Maintains a localhost-only WebSocket connection to the Lyra Electron app
 * and forwards YouTube Music playback events from content scripts.
 */

const WS_URL = 'ws://127.0.0.1:8765';
const AUTH_MESSAGE = {
  type: 'AUTH',
  client: 'lyra-ytm-extension',
  version: 1,
};

const RECONNECT_BASE_MS = 1500;
const RECONNECT_MAX_MS = 10000;

let ws = null;
let isAuthenticated = false;
let reconnectTimer = null;
let reconnectDelay = RECONNECT_BASE_MS;

/** Track active YouTube Music tab IDs */
const ytmTabs = new Set();

/** Cache latest playback state so we can re-send immediately on reconnect */
let latestPlaybackMessage = null;

function clearReconnectTimer() {
  if (reconnectTimer !== null) {
    clearTimeout(reconnectTimer);
    reconnectTimer = null;
  }
}

function sendJson(payload) {
  if (ws && ws.readyState === WebSocket.OPEN && isAuthenticated) {
    ws.send(JSON.stringify(payload));
    return true;
  }
  return false;
}

function scheduleReconnect() {
  if (reconnectTimer !== null) return;

  reconnectTimer = setTimeout(() => {
    reconnectTimer = null;
    connectWebSocket();
  }, reconnectDelay);

  reconnectDelay = Math.min(reconnectDelay * 1.5, RECONNECT_MAX_MS);
}

function connectWebSocket() {
  if (ws && (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING)) {
    return;
  }

  clearReconnectTimer();
  isAuthenticated = false;

  try {
    ws = new WebSocket(WS_URL);
  } catch {
    scheduleReconnect();
    return;
  }

  ws.onopen = () => {
    reconnectDelay = RECONNECT_BASE_MS;
    ws.send(JSON.stringify(AUTH_MESSAGE));
    isAuthenticated = true;

    if (latestPlaybackMessage && ytmTabs.size > 0) {
      sendJson(latestPlaybackMessage);
    }
  };

  ws.onmessage = (event) => {
    try {
      const cmd = JSON.parse(event.data);
      if (cmd && cmd.type === 'COMMAND') {
        const targetTabId = Array.from(ytmTabs).pop();
        if (typeof targetTabId === 'number') {
          chrome.tabs.sendMessage(targetTabId, cmd, () => {
            if (chrome.runtime.lastError) {
              // Fallback: query open YouTube Music tabs if cached tabId was stale
              chrome.tabs.query({ url: 'https://music.youtube.com/*' }, (tabs) => {
                const active = tabs.find((t) => t.audible) || tabs[0];
                if (active?.id) {
                  ytmTabs.add(active.id);
                  chrome.tabs.sendMessage(active.id, cmd, () => {
                    void chrome.runtime.lastError;
                  });
                }
              });
            }
          });
        } else {
          chrome.tabs.query({ url: 'https://music.youtube.com/*' }, (tabs) => {
            const active = tabs.find((t) => t.audible) || tabs[0];
            if (active?.id) {
              ytmTabs.add(active.id);
              chrome.tabs.sendMessage(active.id, cmd, () => {
                void chrome.runtime.lastError;
              });
            }
          });
        }
      }
    } catch {
      // Ignore malformed server messages
    }
  };

  ws.onclose = () => {
    isAuthenticated = false;
    ws = null;
    if (ytmTabs.size > 0) {
      scheduleReconnect();
    }
  };

  ws.onerror = () => {
    // onclose will handle cleanup and reconnection
  };
}

function disconnectIfNoTabs() {
  if (ytmTabs.size === 0) {
    latestPlaybackMessage = null;
    sendJson({ type: 'DISCONNECTED' });
    clearReconnectTimer();
    if (ws) {
      ws.close(1000, 'No YouTube Music tabs open');
      ws = null;
      isAuthenticated = false;
    }
  }
}

// Listen for messages from content.js on music.youtube.com
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  const tabId = sender.tab?.id;
  if (typeof tabId === 'number') {
    if (message?.type === 'TAB_CLOSED') {
      ytmTabs.delete(tabId);
      disconnectIfNoTabs();
      sendResponse({ ok: true });
      return;
    }
    ytmTabs.add(tabId);
  }

  if (!message || typeof message.type !== 'string') {
    sendResponse({ ok: false });
    return;
  }

  if (message.type === 'YTM_READY') {
    connectWebSocket();
    sendResponse({ ok: true });
    return;
  }

  const validTypes = new Set([
    'TRACK_CHANGED',
    'PLAYBACK_UPDATE',
    'PLAYBACK_PAUSED',
    'PLAYBACK_RESUMED',
  ]);

  if (validTypes.has(message.type)) {
    latestPlaybackMessage = message;
    if (!ws || ws.readyState !== WebSocket.OPEN) {
      connectWebSocket();
    } else {
      sendJson(message);
    }
    sendResponse({ ok: true });
  }
});

// Detect YouTube Music tab closures
chrome.tabs.onRemoved.addListener((tabId) => {
  if (ytmTabs.has(tabId)) {
    ytmTabs.delete(tabId);
    disconnectIfNoTabs();
  }
});

// Detect when a tracked tab navigates away from music.youtube.com
chrome.tabs.onUpdated.addListener((tabId, changeInfo) => {
  if (ytmTabs.has(tabId) && changeInfo.url && !changeInfo.url.startsWith('https://music.youtube.com/')) {
    ytmTabs.delete(tabId);
    disconnectIfNoTabs();
  }
});
