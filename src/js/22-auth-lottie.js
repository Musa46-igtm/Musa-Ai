/* The supplied Login Character Animation is stored locally under the Lottie
   Simple License. The organic orb remains available if the runtime or asset
   cannot load, so the welcome screen never depends on a network request. */
const authLottieHost = document.querySelector('#authLottie');
const authLottieScreen = document.querySelector('#authScreen');
if (authLottieHost && authLottieScreen) {
    let authLottie = null;
    let loadingLottie = null;
    const reducedLottie = () => document.body.classList.contains('reduce-motion') ||
        window.matchMedia?.('(prefers-reduced-motion: reduce)').matches === true;
    const loadRuntime = () => {
        const existing = window.lottie;
        if (existing)
            return Promise.resolve(existing);
        if (loadingLottie)
            return loadingLottie;
        loadingLottie = new Promise(resolve => {
            const script = document.createElement('script');
            script.src = './vendor/lottie/lottie.min.js';
            script.onload = () => resolve(window.lottie || null);
            script.onerror = () => resolve(null);
            document.head.appendChild(script);
        });
        return loadingLottie;
    };
    const showLottie = async () => {
        if (reducedLottie() || authLottieScreen.classList.contains('gone'))
            return;
        const runtime = await loadRuntime();
        if (!runtime || reducedLottie() || authLottieScreen.classList.contains('gone'))
            return;
        try {
            const data = await fetch('./src/media/login-character.json', { cache: 'force-cache' }).then(response => {
                if (!response.ok)
                    throw Error('Animation unavailable');
                return response.json();
            });
            if (authLottieScreen.classList.contains('gone'))
                return;
            authLottie = runtime.loadAnimation({ container: authLottieHost, renderer: 'svg', loop: true, autoplay: !reducedLottie(), animationData: data });
            authLottieHost.classList.add('ready');
        }
        catch { /* The CSS orb fallback stays visible. */ }
    };
    const stopLottie = () => {
        if (!authLottie)
            return;
        authLottie.destroy();
        authLottie = null;
        authLottieHost.classList.remove('ready');
    };
    new MutationObserver(() => {
        if (authLottieScreen.classList.contains('gone') || reducedLottie())
            stopLottie();
    }).observe(authLottieScreen, { attributes: true, attributeFilter: ['class'] });
    window.matchMedia?.('(prefers-reduced-motion: reduce)').addEventListener?.('change', event => {
        if (event.matches)
            stopLottie();
        else
            void showLottie();
    });
    void showLottie();
}
