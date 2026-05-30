/**
 * 光言 · API 存根（本地演示无需配置）
 */
(function (global) {
  'use strict';

  global.GuangyanAPI = {
    async fetchDailyQuote() {
      return { quote: null };
    },
    async loginWithPhone() {
      return { token: 'demo', userId: 'local' };
    },
    async loginOAuth() {
      return { token: 'demo', userId: 'local' };
    },
    async syncDiaries(diaries) {
      return { ok: true, count: diaries.length };
    },
    async searchDiaries() {
      return { ids: [] };
    },
  };
})(typeof window !== 'undefined' ? window : globalThis);
