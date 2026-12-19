"use strict";
/* ════════════════════════════════════════
   POLYFILLS
   ════════════════════════════════════════ */
if (!Array.prototype.findLastIndex) {
    Array.prototype.findLastIndex = function (fn) {
        for (let i = this.length - 1; i >= 0; i--) {
            if (fn(this[i], i, this))
                return i;
        }
        return -1;
    };
}
if (!CanvasRenderingContext2D.prototype.roundRect) {
    CanvasRenderingContext2D.prototype.roundRect = function (x, y, w, h, r) {
        r = Math.min(r, w / 2, h / 2);
        this.beginPath();
        this.moveTo(x + r, y);
        this.lineTo(x + w - r, y);
        this.arcTo(x + w, y, x + w, y + r, r);
        this.lineTo(x + w, y + h - r);
        this.arcTo(x + w, y + h, x + w - r, y + h, r);
        this.lineTo(x + r, y + h);
        this.arcTo(x, y + h, x, y + h - r, r);
        this.lineTo(x, y + r);
        this.arcTo(x, y, x + r, y, r);
        this.closePath();
        return this;
    };
}
/* ════════════════════════════════════════
   STATE
   ════════════════════════════════════════ */
let user = null, profileEmail = '', chatId = null, chatMsgs = [], busy = false;
let abortRequested = false, _stopSignal = null;
let selectedModel = 'gpt-5.4-nano';
let _modelRetryDepth = 0;
let _rateRetryTimer = null;
let currentTone = 'default';
let chaosMode = false;
let imageMode = false;
let ctxTarget = null;
let attachments = [];
let currentMode = 'norm';
let tempChat = false;
let temporaryPersonalized = false;
/* True while the active mode was adopted from the open chat. Remote/cloud
   mode updates must not override it, or opening a Dev chat would snap back
   to the remembered (norm) mode on the next 3s/15s sync. Cleared by an
   explicit user switch. */
let _modeLocked = false;
let activeFolder = null;
/* SpeechRecognition polyfill — defined early so welcome screen voice input can use it */
const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
/* Usage Limit Cache */
let _limitCache = null, _limitCacheTs = 0, _limitInFlight = false;
/* Network fetches of the model limits are throttled to this floor no matter
   how often renderUsageMeter is called. pollCloud() runs every 3s and used to
   hit Puter's getLimits() on every tick (force bypassed the 30s cache), which
   was a steady source of lag spikes on slow connections. The DOM countdown is
   still refreshed on every call — only the network round trip is rate-limited. */
const LIMIT_NET_MIN_MS = 30000;
