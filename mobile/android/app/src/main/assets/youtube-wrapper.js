(() => {
    if (window !== window.top || location.protocol !== 'https:' || location.port !== ''
        || !['youtube.com', 'www.youtube.com', 'm.youtube.com'].includes(location.hostname)) return;
    const applied = Symbol.for('browsercore-android-youtube-v1');
    if (window[applied]) return;
    Object.defineProperty(window, applied, { value: true });
    const shared = {};
    /*SCRIPTLETS*/
})();
