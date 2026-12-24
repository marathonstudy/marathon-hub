/* 20261225d — 화면 스크립트(assets/*.js · (function (global) { … })(window))를 서버 함수에서 그대로 쓰려고 window 를 둔다 */
globalThis.window = globalThis;
