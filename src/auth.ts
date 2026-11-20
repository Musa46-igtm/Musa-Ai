/**
 * Musa AI - Authentication
 * Handles Puter.js sign-in/out and user state
 */

import { setUser, getUser, isLoading, setLoading, getSettings } from './state';
import type { User } from './types';

/* ═══════════════════════════════════════════
   AUTH ELEMENTS
   ═══════════════════════════════════════════ */

let authScreen: HTMLElement | null = null;
let googleBtn: HTMLButtonElement | null = null;
let authErrMsg: HTMLElement | null = null;

/* ═══════════════════════════════════════════
   INITIALIZATION
   ═══════════════════════════════════════════ */

export async function initAuth(): Promise<void> {
  authScreen = document.getElementById('authScreen');
  googleBtn = document.getElementById('googleBtn') as HTMLButtonElement;
  authErrMsg = document.getElementById('authErrMsg');
  
  if (!authScreen || !googleBtn || !authErrMsg) {
    console.warn('[Auth] Auth elements not found');
    return;
  }
  
  // Check for existing session
  await checkAuthState();
  
  // Bind events
  googleBtn.addEventListener('click', handleSignIn);
  
  // Listen for auth changes from Puter
  if (window.puter?.auth?.onAuthStateChange) {
    window.puter.auth.onAuthStateChange(handleAuthChange);
  }
}

async function checkAuthState(): Promise<void> {
  try {
    const user = await window.puter?.auth?.getUser();
    if (user) {
      await handleAuthChange(user);
    } else {
      showAuthScreen();
    }
  } catch (e) {
    console.error('[Auth] Failed to check auth state:', e);
    showAuthScreen();
  }
  setLoading(false);
}

async function handleAuthChange(user: User | null): Promise<void> {
  if (user) {
    setUser({
      id: user.id || '',
      name: user.name || 'User',
      email: user.email || '',
      avatar: user.avatar,
      isGuest: false,
    });
    hideAuthScreen();
    await initializeApp();
  } else {
    setUser(null);
    showAuthScreen();
  }
}

function showAuthScreen(): void {
  authScreen?.classList.remove('hidden');
  document.body.classList.add('on-welcome');
}

function hideAuthScreen(): void {
  authScreen?.classList.add('hidden');
  document.body.classList.remove('on-welcome');
}

async function handleSignIn(): Promise<void> {
  if (!googleBtn) return;
  
  googleBtn.disabled = true;
  googleBtn.classList.add('loading');
  hideError();
  
  try {
    const user = await window.puter.auth.signIn();
    await handleAuthChange(user);
  } catch (e: any) {
    console.error('[Auth] Sign in failed:', e);
    showError(e.message || 'Sign in failed. Please try again.');
    googleBtn.disabled = false;
    googleBtn.classList.remove('loading');
  }
}

function showError(message: string): void {
  if (authErrMsg) {
    authErrMsg.textContent = message;
    authErrMsg.style.display = 'block';
  }
}

function hideError(): void {
  if (authErrMsg) {
    authErrMsg.style.display = 'none';
  }
}

/* ═══════════════════════════════════════════
   APP INITIALIZATION AFTER AUTH
   ═══════════════════════════════════════════ */

async function initializeApp(): Promise<void> {
  // Load user's chats, settings, etc. from Puter KV
  try {
    // This will be expanded to load from cloud
    console.log('[Auth] App initialized for user:', getUser()?.name);
  } catch (e) {
    console.error('[Auth] Failed to initialize app:', e);
  }
}

/* ═══════════════════════════════════════════
   SIGN OUT
   ═══════════════════════════════════════════ */

export async function signOut(): Promise<void> {
  try {
    await window.puter.auth.signOut();
    setUser(null);
    showAuthScreen();
  } catch (e) {
    console.error('[Auth] Sign out failed:', e);
  }
}
