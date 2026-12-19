"use strict";
/* Ambient particle field for the welcome screen. It is intentionally local,
   lightweight, and canvas-based so auth remains usable offline on Android. */
const authParticleCanvas = document.querySelector('#authParticles');
const authParticleScreen = document.querySelector('#authScreen');
if (authParticleCanvas && authParticleScreen) {
    const particleContext = authParticleCanvas.getContext('2d', { alpha: true });
    if (particleContext) {
        const particles = [];
        const pointer = { x: 0.5, y: 0.5, active: false };
        let width = 0;
        let height = 0;
        let frame = 0;
        let running = false;
        let reduced = false;
        const isReduced = () => document.body.classList.contains('reduce-motion') ||
            window.matchMedia?.('(prefers-reduced-motion: reduce)').matches === true;
        const particleCount = () => Math.min(92, Math.max(36, Math.round((width * height) / 14500)));
        const resize = () => {
            const rect = authParticleScreen.getBoundingClientRect();
            width = Math.max(1, rect.width);
            height = Math.max(1, rect.height);
            const scale = Math.min(window.devicePixelRatio || 1, 1.5);
            authParticleCanvas.width = Math.round(width * scale);
            authParticleCanvas.height = Math.round(height * scale);
            authParticleCanvas.style.width = width + 'px';
            authParticleCanvas.style.height = height + 'px';
            particleContext.setTransform(scale, 0, 0, scale, 0, 0);
            while (particles.length < particleCount())
                particles.push({
                    x: Math.random() * width, y: Math.random() * height,
                    vx: (Math.random() - .5) * .18, vy: (Math.random() - .5) * .18,
                    r: Math.random() * 1.35 + .35, phase: Math.random() * Math.PI * 2,
                    tone: Math.random()
                });
            particles.length = particleCount();
        };
        const resetParticle = (p) => {
            p.x = Math.random() * width;
            p.y = Math.random() * height;
            p.vx = (Math.random() - .5) * .18;
            p.vy = (Math.random() - .5) * .18;
        };
        const draw = () => {
            if (!running)
                return;
            particleContext.clearRect(0, 0, width, height);
            const accent = getComputedStyle(authParticleScreen).getPropertyValue('--accent').trim() || '#b88755';
            for (const p of particles) {
                if (!reduced) {
                    p.phase += .008;
                    p.x += p.vx + Math.sin(p.phase) * .035;
                    p.y += p.vy + Math.cos(p.phase * .83) * .035;
                    if (pointer.active) {
                        p.x += (pointer.x - p.x / width) * .045;
                        p.y += (pointer.y - p.y / height) * .045;
                    }
                    if (p.x < -12 || p.x > width + 12 || p.y < -12 || p.y > height + 12)
                        resetParticle(p);
                }
                particleContext.beginPath();
                particleContext.fillStyle = accent;
                particleContext.globalAlpha = .16 + p.tone * .2;
                particleContext.arc(p.x, p.y, p.r, 0, Math.PI * 2);
                particleContext.fill();
            }
            particleContext.globalAlpha = 1;
            const linkDistance = Math.min(150, Math.max(100, width * .16));
            for (let i = 0; i < particles.length; i++)
                for (let j = i + 1; j < particles.length; j++) {
                    const a = particles[i], b = particles[j];
                    const dx = a.x - b.x, dy = a.y - b.y, distance = Math.hypot(dx, dy);
                    if (distance > linkDistance)
                        continue;
                    particleContext.beginPath();
                    particleContext.strokeStyle = accent;
                    particleContext.globalAlpha = (1 - distance / linkDistance) * .13;
                    particleContext.lineWidth = .7;
                    particleContext.moveTo(a.x, a.y);
                    particleContext.lineTo(b.x, b.y);
                    particleContext.stroke();
                }
            particleContext.globalAlpha = 1;
            frame = requestAnimationFrame(draw);
        };
        const setRunning = () => {
            reduced = isReduced();
            const hidden = authParticleScreen.matches('.gone, .auth-checking') || document.visibilityState === 'hidden';
            if (hidden || reduced) {
                running = false;
                cancelAnimationFrame(frame);
                particleContext.clearRect(0, 0, width, height);
            }
            else if (!running) {
                running = true;
                frame = requestAnimationFrame(draw);
            }
        };
        resize();
        window.addEventListener('resize', resize, { passive: true });
        window.addEventListener('resize', setRunning, { passive: true });
        document.addEventListener('visibilitychange', setRunning);
        window.matchMedia?.('(prefers-reduced-motion: reduce)').addEventListener?.('change', setRunning);
        authParticleScreen.addEventListener('pointermove', (event) => {
            const rect = authParticleScreen.getBoundingClientRect();
            pointer.x = (event.clientX - rect.left) / rect.width;
            pointer.y = (event.clientY - rect.top) / rect.height;
            pointer.active = true;
        }, { passive: true });
        authParticleScreen.addEventListener('pointerleave', () => { pointer.active = false; }, { passive: true });
        new MutationObserver(setRunning).observe(authParticleScreen, { attributes: true, attributeFilter: ['class'] });
        setRunning();
    }
}
