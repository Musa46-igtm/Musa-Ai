"use strict";
/* The supplied Login Character Animation is stored locally under the Lottie
   Simple License. If it cannot load, the sculpture area stays clean rather
   than substituting another illustration. */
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
        if (authLottieScreen.matches('.gone, .auth-checking'))
            return;
        const runtime = await loadRuntime();
        if (!runtime || authLottieScreen.matches('.gone, .auth-checking'))
            return;
        try {
            const data = await fetch('./src/media/login-character.json', { cache: 'force-cache' }).then(response => {
                if (!response.ok)
                    throw Error('Animation unavailable');
                return response.json();
            });
            if (authLottieScreen.matches('.gone, .auth-checking'))
                return;
            authLottie = runtime.loadAnimation({ container: authLottieHost, renderer: 'svg', loop: true, autoplay: !reducedLottie(), animationData: data });
            authLottieHost.classList.add('ready');
        }
        catch { /* Keep the sculpture area clean if the asset cannot load. */ }
    };
    const stopLottie = () => {
        if (!authLottie)
            return;
        authLottie.destroy();
        authLottie = null;
        authLottieHost.classList.remove('ready');
    };
    new MutationObserver(() => {
        if (authLottieScreen.matches('.gone, .auth-checking'))
            stopLottie();
        else if (!authLottie)
            void showLottie();
    }).observe(authLottieScreen, { attributes: true, attributeFilter: ['class'] });
    window.matchMedia?.('(prefers-reduced-motion: reduce)').addEventListener?.('change', event => {
        if (authLottie)
            authLottie.setSpeed(event.matches ? 0 : 1);
        else
            void showLottie();
    });
    void showLottie();
}
